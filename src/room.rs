use super::*;

pub(crate) struct Room {
  id: RoomId,
  state: Mutex<State>,
  storage: Storage,
}

struct State {
  _subscription: Subscription,
  compacted: usize,
  deleted: bool,
  document: LoroDoc,
  images: Arc<Mutex<BTreeSet<ImageId>>>,
  members: Members,
  pending: usize,
  presence: Presence,
  revoked: BTreeSet<ViewId>,
}

impl Room {
  const COMPACTION_SIZE: usize = 1024 * 1024;

  const COMPACTION_THRESHOLD: usize = 128;

  const MAX_SIZE: usize = 16 * 1024 * 1024;

  fn ack(
    &self,
    channel: Channel,
    ref_id: BatchId,
    status: UpdateStatusCode,
  ) -> ProtocolMessage {
    ProtocolMessage::Ack {
      crdt: channel.crdt(),
      ref_id,
      room_id: self.id.to_string(),
      status,
    }
  }

  fn broadcast(
    channel: Channel,
    members: &Members,
    sender: u64,
    update: &[u8],
  ) {
    let mut frames = BTreeMap::new();

    for ((id, address), outbox) in members {
      if *id != sender || address.permission() == Permission::Read {
        let frames = frames
          .entry(address)
          .or_insert_with(|| Self::frames(address, channel, update));

        outbox.send_frames(frames.clone());
      }
    }
  }

  pub(crate) async fn delete(&self) -> Result {
    let (reply, response) = oneshot::channel();

    {
      let permit = self.storage.reserve().await?;

      let mut state = self.state.lock().unwrap();

      state.deleted = true;

      permit.send(Request::Delete {
        reply,
        room: self.id.clone(),
      });
    }

    response.await.ok().context(error::StorageClosed)?;

    let state = self.state.lock().unwrap();

    Self::evict(&state, |_address| true);

    Ok(())
  }

  fn evict(state: &State, is_evicted: impl Fn(&Address) -> bool) {
    for ((_id, address), outbox) in
      state.members.iter().chain(state.presence.members())
    {
      if is_evicted(address) {
        outbox.close();
      }
    }
  }

  fn frames(
    address: &Address,
    channel: Channel,
    update: &[u8],
  ) -> Result<Vec<Message>, String> {
    static NEXT_BATCH_ID: AtomicU64 = AtomicU64::new(0);

    let batch_id = NEXT_BATCH_ID.fetch_add(1, atomic::Ordering::Relaxed);

    Frame::update(
      address,
      BatchId(batch_id.to_be_bytes()),
      channel,
      update.into(),
    )
  }

  pub(crate) fn join(
    &self,
    address: &Address,
    channel: Channel,
    outbox: &Outbox,
    version: &[u8],
  ) -> bool {
    let mut state = self.state.lock().unwrap();

    if state.deleted
      || matches!(address, Address::View(view) if state.revoked.contains(view))
    {
      return false;
    }

    match channel {
      Channel::Document => {
        let server = state.document.oplog_vv();

        let client = if version.is_empty() {
          Ok(VersionVector::new())
        } else {
          VersionVector::decode(version)
        };

        let Ok(client) = client else {
          outbox.send(&ProtocolMessage::JoinError {
            app_code: None,
            code: JoinErrorCode::VersionUnknown,
            crdt: channel.crdt(),
            message: "invalid version".into(),
            receiver_version: Some(server.encode()),
            room_id: address.to_string(),
          });

          return true;
        };

        outbox.send(&Self::joined(address, channel, server.encode()));

        if !client.includes_vv(&server) {
          let update = state
            .document
            .export(ExportMode::updates(&client))
            .map_err(|error| error.to_string());

          outbox.send_frames(
            update.and_then(|update| Self::frames(address, channel, &update)),
          );
        }

        state
          .members
          .insert((outbox.id(), address.clone()), outbox.clone());
      }
      Channel::Presence => {
        state.presence.insert(address.clone(), outbox.clone());
        outbox.send(&Self::joined(address, channel, Vec::new()));
        outbox.send_frames(Self::frames(
          address,
          channel,
          &state.presence.encode(),
        ));
      }
    }

    true
  }

  fn joined(
    address: &Address,
    channel: Channel,
    version: Vec<u8>,
  ) -> ProtocolMessage {
    ProtocolMessage::JoinResponseOk {
      crdt: channel.crdt(),
      extra: None,
      permission: address.permission(),
      room_id: address.to_string(),
      version,
    }
  }

  pub(crate) fn leave(&self, address: &Address, channel: Channel, id: u64) {
    let Ok(mut state) = self.state.lock() else {
      return;
    };

    match channel {
      Channel::Document => {
        state.members.remove(&(id, address.clone()));
      }
      Channel::Presence => {
        for update in state.presence.remove(address, id) {
          Self::broadcast(channel, state.presence.members(), id, &update);
        }
      }
    }
  }

  pub(crate) async fn load(id: RoomId, storage: Storage) -> Result<Self> {
    let updates = storage.load(id.clone()).await?;

    let deleted = updates.is_none();

    let updates = updates.unwrap_or_default();

    let document = LoroDoc::new();

    let compacted = updates.first().map_or(0, Vec::len);

    let pending = updates.iter().skip(1).map(Vec::len).sum();

    let count = updates.len();

    if count > 0 {
      document
        .import_batch(&updates)
        .context(error::LoadRoom { room: id.clone() })?;
    }

    let (compacted, pending) = if count >= Self::COMPACTION_THRESHOLD {
      let snapshot = document
        .export(ExportMode::Snapshot)
        .context(error::ExportRoom { room: id.clone() })?;

      let size = snapshot.len();

      storage.reserve().await?.send(Request::Compact {
        room: id.clone(),
        snapshot,
      });

      (size, 0)
    } else {
      (compacted, pending)
    };

    let text = document.get_text("text");

    let images = ImageId::find(&text.to_string());

    if !images.is_empty() {
      storage.reserve().await?.send(Request::Reference {
        images,
        room: id.clone(),
      });
    }

    let images = Arc::new(Mutex::new(BTreeSet::new()));

    let subscription = document.subscribe(
      &text.id(),
      Arc::new({
        let images = images.clone();

        move |event| {
          for diff in event.events {
            if let Diff::Text(deltas) = diff.diff {
              for delta in deltas {
                if let TextDelta::Insert { insert, .. } = delta {
                  images.lock().unwrap().extend(ImageId::find(&insert));
                }
              }
            }
          }
        }
      }),
    );

    Ok(Self {
      id,
      state: Mutex::new(State {
        _subscription: subscription,
        compacted,
        deleted,
        document,
        images,
        members: BTreeMap::new(),
        pending,
        presence: Presence::new(),
        revoked: BTreeSet::new(),
      }),
      storage,
    })
  }

  pub(crate) fn people(&self) -> BTreeSet<Person> {
    self.state.lock().unwrap().presence.people()
  }

  fn refusal(&self, state: &State) -> Option<UpdateStatusCode> {
    if state.deleted {
      Some(UpdateStatusCode::PermissionDenied)
    } else if state.compacted > Self::MAX_SIZE {
      Some(UpdateStatusCode::PayloadTooLarge)
    } else if self.storage.is_full() {
      Some(UpdateStatusCode::AppError)
    } else {
      None
    }
  }

  pub(crate) fn revoke(&self, view: ViewId) {
    let mut state = self.state.lock().unwrap();

    Self::evict(
      &state,
      |address| matches!(address, Address::View(other) if *other == view),
    );

    state.revoked.insert(view);
  }

  pub(crate) async fn update(
    &self,
    batch_id: BatchId,
    channel: Channel,
    outbox: &Outbox,
    updates: &[Vec<u8>],
  ) -> Result {
    match channel {
      Channel::Document => {
        let permit = self.storage.reserve().await?;

        let mut state = self.state.lock().unwrap();

        if let Some(status) = self.refusal(&state) {
          outbox.send(&self.ack(channel, batch_id, status));
          return Ok(());
        }

        let before = state.document.oplog_vv();

        let valid = updates
          .iter()
          .all(|update| state.document.import(update).is_ok());

        let write = if state.document.oplog_vv() == before {
          None
        } else {
          Some(self.write(&mut state, &before, outbox.id())?)
        };

        let status = if valid {
          UpdateStatusCode::Ok
        } else {
          UpdateStatusCode::InvalidUpdate
        };

        let images = mem::take(&mut *state.images.lock().unwrap());

        permit.send(Request::Append {
          ack: self.ack(channel, batch_id, status),
          images,
          outbox: outbox.clone(),
          room: self.id.clone(),
          write,
        });
      }
      Channel::Presence => {
        let mut state = self.state.lock().unwrap();

        let result = updates.iter().try_for_each(|update| {
          state.presence.apply(outbox.id(), update)?;

          Self::broadcast(
            channel,
            state.presence.members(),
            outbox.id(),
            update,
          );

          Ok(())
        });

        outbox.send(&self.ack(
          channel,
          batch_id,
          result.err().unwrap_or(UpdateStatusCode::Ok),
        ));
      }
    }

    Ok(())
  }

  fn write(
    &self,
    state: &mut State,
    before: &VersionVector,
    sender: u64,
  ) -> Result<Write> {
    let export = |mode| {
      state.document.export(mode).context(error::ExportRoom {
        room: self.id.clone(),
      })
    };

    let update = export(ExportMode::updates(before))?;

    Self::broadcast(Channel::Document, &state.members, sender, &update);

    let pending = state.pending + update.len();

    if pending <= state.compacted.max(Self::COMPACTION_SIZE) {
      state.pending = pending;

      return Ok(Write::Append(update));
    }

    let snapshot = export(ExportMode::Snapshot)?;

    state.compacted = snapshot.len();
    state.pending = 0;

    Ok(Write::Compact(snapshot))
  }
}

#[cfg(test)]
mod tests {
  use {super::*, tempfile::TempDir};

  #[tokio::test]
  async fn updates() {
    async fn case(
      storage_limit: u64,
      prepare: impl FnOnce(&mut State),
      expected: (UpdateStatusCode, usize, &str),
    ) {
      let directory = TempDir::new().unwrap();

      let path = directory.path().join("foo.redb");

      let (storage, _task) =
        Storage::open(Utf8Path::from_path(&path).unwrap(), storage_limit)
          .unwrap();

      let id = "foo".parse::<RoomId>().unwrap();

      let room = Room::load(id.clone(), storage.clone()).await.unwrap();

      let (outbox, mut receiver) = Outbox::new();

      let client = LoroDoc::new();

      let mut update = async |s, before: &VersionVector| {
        client.get_text("text").push_str(s).unwrap();

        client.commit();

        let updates = [client.export(ExportMode::updates(before)).unwrap()];

        room
          .update(BatchId([0; 8]), Channel::Document, &outbox, &updates)
          .await
          .unwrap();

        let Some(Message::Binary(bytes)) = receiver.recv().await else {
          panic!("expected binary message");
        };

        let ProtocolMessage::Ack { status, .. } =
          Frame::decode(&bytes).unwrap()
        else {
          panic!("expected ack");
        };

        (status, client.oplog_vv())
      };

      let (status, version) = update("foo", &VersionVector::new()).await;

      assert_eq!(status, UpdateStatusCode::Ok);

      prepare(&mut room.state.lock().unwrap());

      let (status, _version) = update("bar", &version).await;

      let rows = storage.load(id.clone()).await.unwrap().unwrap().len();

      let room = Room::load(id, storage).await.unwrap();

      let text = room.state.lock().unwrap().document.get_text("text");

      assert_eq!((status, rows, text.to_string().as_str()), expected);
    }

    case(1024, |_state| {}, (UpdateStatusCode::Ok, 2, "foobar")).await;

    case(
      1024,
      |state| state.pending = Room::COMPACTION_SIZE,
      (UpdateStatusCode::Ok, 1, "foobar"),
    )
    .await;

    case(
      1024,
      |state| state.compacted = Room::MAX_SIZE + 1,
      (UpdateStatusCode::PayloadTooLarge, 1, "foo"),
    )
    .await;

    case(1, |_state| {}, (UpdateStatusCode::AppError, 1, "foo")).await;
  }
}
