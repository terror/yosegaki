use super::*;

pub(crate) struct Room {
  id: RoomId,
  state: Mutex<State>,
  storage: Storage,
}

struct State {
  document: LoroDoc,
  members: BTreeMap<u64, Outbox>,
  presence: Presence,
}

impl Room {
  const COMPACTION_THRESHOLD: usize = 128;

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

    if let Some((sequence, _update)) = updates.last() {
      let sequence = *sequence;

      let count = updates.len();

      let updates = updates
        .into_iter()
        .map(|(_sequence, update)| update)
        .collect::<Vec<Vec<u8>>>();

      document
        .import_batch(&updates)
        .context(error::LoadRoom { room: id.clone() })?;

      if count >= Self::COMPACTION_THRESHOLD {
        let snapshot = document
          .export(ExportMode::Snapshot)
          .context(error::ExportRoom { room: id.clone() })?;

        storage.reserve().await?.send(Request::Compact {
          room: id.clone(),
          sequence,
          snapshot,
        });
      }
    }

    Ok(Self {
      id,
      state: Mutex::new(State {
        document,
        members: BTreeMap::new(),
        presence: Presence::new(),
      }),
      storage,
    })
  }

  pub(crate) fn people(&self) -> BTreeSet<Person> {
    self.state.lock().unwrap().presence.people()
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

        let state = self.state.lock().unwrap();

        let before = state.document.oplog_vv();

        let valid = updates
          .iter()
          .all(|update| state.document.import(update).is_ok());

        let update = if state.document.oplog_vv() == before {
          None
        } else {
          Some(
            state
              .document
              .export(ExportMode::updates(&before))
              .context(error::ExportRoom {
                room: self.id.clone(),
              })?,
          )
        };

        if let Some(update) = &update {
          self.broadcast(channel, &state.members, outbox.id(), update);
        }

        let status = if valid {
          UpdateStatusCode::Ok
        } else {
          UpdateStatusCode::InvalidUpdate
        };

        permit.send(Request::Append {
          ack: self.ack(channel, batch_id, status),
          outbox: outbox.clone(),
          room: self.id.clone(),
          update,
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
}
