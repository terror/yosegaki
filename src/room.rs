use super::*;

pub(crate) struct Room {
  id: RoomId,
  state: Mutex<State>,
  storage: Storage,
}

struct State {
  compacted: usize,
  document: LoroDoc,
  members: BTreeMap<u64, Outbox>,
  pending: usize,
  presence: Presence,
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
    &self,
    channel: Channel,
    members: &BTreeMap<u64, Outbox>,
    sender: u64,
    update: &[u8],
  ) {
    let frames = self.frames(channel, update);

    for (id, outbox) in members {
      if *id != sender {
        outbox.send_frames(frames.clone());
      }
    }
  }

  fn frames(
    &self,
    channel: Channel,
    update: &[u8],
  ) -> Result<Vec<Message>, String> {
    static NEXT_BATCH_ID: AtomicU64 = AtomicU64::new(0);

    let batch_id = NEXT_BATCH_ID.fetch_add(1, atomic::Ordering::Relaxed);

    Frame::update(
      BatchId(batch_id.to_be_bytes()),
      channel,
      &self.id,
      update.into(),
    )
  }

  pub(crate) fn join(&self, channel: Channel, outbox: &Outbox, version: &[u8]) {
    let mut state = self.state.lock().unwrap();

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
            room_id: self.id.to_string(),
          });

          return;
        };

        outbox.send(&self.joined(channel, server.encode()));

        if !client.includes_vv(&server) {
          let update = state
            .document
            .export(ExportMode::updates(&client))
            .map_err(|error| error.to_string());

          outbox.send_frames(
            update.and_then(|update| self.frames(channel, &update)),
          );
        }

        state.members.insert(outbox.id(), outbox.clone());
      }
      Channel::Presence => {
        state.presence.insert(outbox.clone());
        outbox.send(&self.joined(channel, Vec::new()));
        outbox.send_frames(self.frames(channel, &state.presence.encode()));
      }
    }
  }

  fn joined(&self, channel: Channel, version: Vec<u8>) -> ProtocolMessage {
    ProtocolMessage::JoinResponseOk {
      crdt: channel.crdt(),
      extra: None,
      permission: Permission::Write,
      room_id: self.id.to_string(),
      version,
    }
  }

  pub(crate) fn leave(&self, channel: Channel, id: u64) {
    let Ok(mut state) = self.state.lock() else {
      return;
    };

    match channel {
      Channel::Document => {
        state.members.remove(&id);
      }
      Channel::Presence => {
        for update in state.presence.remove(id) {
          self.broadcast(channel, state.presence.members(), id, &update);
        }
      }
    }
  }

  pub(crate) async fn load(id: RoomId, storage: Storage) -> Result<Self> {
    let updates = storage.load(id.clone()).await?;

    let document = LoroDoc::new();

    let compacted = updates
      .first()
      .map_or(0, |(_sequence, update)| update.len());

    let pending = updates
      .iter()
      .skip(1)
      .map(|(_sequence, update)| update.len())
      .sum();

    let count = updates.len();

    if count > 0 {
      let updates = updates
        .into_iter()
        .map(|(_sequence, update)| update)
        .collect::<Vec<Vec<u8>>>();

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

    Ok(Self {
      id,
      state: Mutex::new(State {
        compacted,
        document,
        members: BTreeMap::new(),
        pending,
        presence: Presence::new(),
      }),
      storage,
    })
  }

  pub(crate) fn people(&self) -> BTreeSet<Person> {
    self.state.lock().unwrap().presence.people()
  }

  fn refusal(&self, state: &State) -> Option<UpdateStatusCode> {
    if state.compacted > Self::MAX_SIZE {
      Some(UpdateStatusCode::PayloadTooLarge)
    } else if self.storage.is_full() {
      Some(UpdateStatusCode::AppError)
    } else {
      None
    }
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

        permit.send(Request::Append {
          ack: self.ack(channel, batch_id, status),
          outbox: outbox.clone(),
          room: self.id.clone(),
          write,
        });
      }
      Channel::Presence => {
        let mut state = self.state.lock().unwrap();

        let result = updates.iter().try_for_each(|update| {
          state.presence.apply(outbox.id(), update)?;

          self.broadcast(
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

    self.broadcast(Channel::Document, &state.members, sender, &update);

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

      let rows = storage.load(id.clone()).await.unwrap().len();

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
