use super::*;

const ROOM_ID_AND_SEQUENCE_TO_UPDATE: TableDefinition<(&str, u64), &[u8]> =
  TableDefinition::new("ROOM_ID_AND_SEQUENCE_TO_UPDATE");

#[derive(Clone)]
pub(crate) struct Storage {
  sender: mpsc::Sender<Request>,
}

impl Storage {
  const BATCH_SIZE: usize = 256;

  const CAPACITY: usize = 1024;

  fn commit(
    database: &Database,
    requests: Vec<Request>,
  ) -> Result<(), redb::Error> {
    let transaction = database.begin_write()?;

    let mut completions = Vec::new();

    {
      let mut table = transaction.open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?;

      for request in requests {
        match request {
          Request::Append {
            ack,
            outbox,
            room,
            update,
          } => {
            if let Some(update) = update {
              let sequence = table
                .range((room.as_str(), 0)..=(room.as_str(), u64::MAX))?
                .next_back()
                .transpose()?
                .map_or(0, |(key, _update)| key.value().1 + 1);

              table.insert((room.as_str(), sequence), update.as_slice())?;
            }

            completions.push(Completion::Ack { ack, outbox });
          }
          Request::Compact {
            room,
            sequence,
            snapshot,
          } => {
            table.retain_in(
              (room.as_str(), 0)..=(room.as_str(), sequence),
              |_key, _update| false,
            )?;

            table.insert((room.as_str(), sequence), snapshot.as_slice())?;
          }
          Request::Load { reply, room } => {
            let updates = table
              .range((room.as_str(), 0)..=(room.as_str(), u64::MAX))?
              .map(|result| {
                result
                  .map(|(key, update)| (key.value().1, update.value().to_vec()))
              })
              .collect::<Result<Vec<(u64, Vec<u8>)>, redb::StorageError>>()?;

            completions.push(Completion::Load { reply, updates });
          }
        }
      }
    }

    transaction.commit()?;

    for completion in completions {
      match completion {
        Completion::Ack { ack, outbox } => outbox.send(&ack),
        Completion::Load { reply, updates } => {
          reply.send(updates).ok();
        }
      }
    }

    Ok(())
  }

  pub(crate) async fn load(&self, room: RoomId) -> Result<Vec<(u64, Vec<u8>)>> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(Request::Load { reply, room });

    response.await.ok().context(error::StorageClosed)
  }

  pub(crate) fn open(path: &Utf8Path) -> Result<(Self, JoinHandle<Result>)> {
    let database =
      Database::create(path).context(error::OpenDatabase { path })?;

    let (sender, receiver) = mpsc::channel(Self::CAPACITY);

    Ok((
      Self { sender },
      task::spawn_blocking(move || Self::run(&database, receiver)),
    ))
  }

  pub(crate) async fn reserve(&self) -> Result<Permit<'_, Request>> {
    self
      .sender
      .reserve()
      .await
      .ok()
      .context(error::StorageClosed)
  }

  fn run(database: &Database, mut receiver: mpsc::Receiver<Request>) -> Result {
    while let Some(request) = receiver.blocking_recv() {
      let requests = iter::once(request)
        .chain(iter::from_fn(|| receiver.try_recv().ok()))
        .take(Self::BATCH_SIZE)
        .collect();

      Self::commit(database, requests).context(error::WriteDatabase)?;
    }

    Ok(())
  }
}
