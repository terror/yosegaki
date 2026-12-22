use super::*;

const ROOM_ID_AND_SEQUENCE_TO_UPDATE: TableDefinition<(&str, u64), &[u8]> =
  TableDefinition::new("ROOM_ID_AND_SEQUENCE_TO_UPDATE");

#[derive(Clone)]
pub(crate) struct Storage {
  limit: u64,
  sender: mpsc::Sender<Request>,
  size: Arc<AtomicU64>,
}

impl Storage {
  const BATCH_SIZE: usize = 256;

  const CAPACITY: usize = 1024;

  fn commit(
    database: &Database,
    requests: Vec<Request>,
    size: &AtomicU64,
  ) -> Result<(), redb::Error> {
    let transaction = database.begin_write()?;

    let mut added = 0;
    let mut removed = 0;

    let mut completions = Vec::new();

    {
      let mut table = transaction.open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?;

      for request in requests {
        match request {
          Request::Append {
            ack,
            outbox,
            room,
            write,
          } => {
            match write {
              Some(Write::Append(update)) => {
                let sequence = table
                  .range((room.as_str(), 0)..=(room.as_str(), u64::MAX))?
                  .next_back()
                  .transpose()?
                  .map_or(0, |(key, _update)| key.value().1 + 1);

                table.insert((room.as_str(), sequence), update.as_slice())?;

                added += update.len() as u64;
              }
              Some(Write::Compact(snapshot)) => {
                removed += Self::replace(&mut table, &room, &snapshot)?;
                added += snapshot.len() as u64;
              }
              None => {}
            }

            completions.push(Completion::Ack { ack, outbox });
          }
          Request::Compact { room, snapshot } => {
            removed += Self::replace(&mut table, &room, &snapshot)?;
            added += snapshot.len() as u64;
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

    size.fetch_add(added, atomic::Ordering::Relaxed);
    size.fetch_sub(removed, atomic::Ordering::Relaxed);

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

  pub(crate) fn is_full(&self) -> bool {
    self.size.load(atomic::Ordering::Relaxed) >= self.limit
  }

  pub(crate) async fn load(&self, room: RoomId) -> Result<Vec<(u64, Vec<u8>)>> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(Request::Load { reply, room });

    response.await.ok().context(error::StorageClosed)
  }

  fn measure(database: &Database) -> Result<u64, redb::Error> {
    let transaction = database.begin_write()?;

    let size = transaction
      .open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?
      .iter()?
      .map(|result| result.map(|(_key, update)| update.value().len() as u64))
      .sum::<Result<u64, redb::StorageError>>()?;

    transaction.commit()?;

    Ok(size)
  }

  pub(crate) fn open(
    path: &Utf8Path,
    limit: u64,
  ) -> Result<(Self, JoinHandle<Result>)> {
    let database =
      Database::create(path).context(error::OpenDatabase { path })?;

    let size = Arc::new(AtomicU64::new(
      Self::measure(&database).context(error::ReadDatabase)?,
    ));

    let (sender, receiver) = mpsc::channel(Self::CAPACITY);

    Ok((
      Self {
        limit,
        sender,
        size: size.clone(),
      },
      task::spawn_blocking(move || Self::run(&database, receiver, &size)),
    ))
  }

  fn replace(
    table: &mut Table<(&str, u64), &[u8]>,
    room: &RoomId,
    snapshot: &[u8],
  ) -> Result<u64, redb::StorageError> {
    let mut removed = 0;

    table.retain_in(
      (room.as_str(), 0)..=(room.as_str(), u64::MAX),
      |_key, update| {
        removed += update.len() as u64;
        false
      },
    )?;

    table.insert((room.as_str(), 0), snapshot)?;

    Ok(removed)
  }

  pub(crate) async fn reserve(&self) -> Result<Permit<'_, Request>> {
    self
      .sender
      .reserve()
      .await
      .ok()
      .context(error::StorageClosed)
  }

  fn run(
    database: &Database,
    mut receiver: mpsc::Receiver<Request>,
    size: &AtomicU64,
  ) -> Result {
    while let Some(request) = receiver.blocking_recv() {
      let requests = iter::once(request)
        .chain(iter::from_fn(|| receiver.try_recv().ok()))
        .take(Self::BATCH_SIZE)
        .collect();

      Self::commit(database, requests, size).context(error::WriteDatabase)?;
    }

    Ok(())
  }
}
