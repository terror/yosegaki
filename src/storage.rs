use super::*;

const IMAGE_ID_TO_IMAGE: TableDefinition<&str, &[u8]> =
  TableDefinition::new("IMAGE_ID_TO_IMAGE");

const ROOM_ID_AND_SEQUENCE_TO_UPDATE: TableDefinition<(&str, u64), &[u8]> =
  TableDefinition::new("ROOM_ID_AND_SEQUENCE_TO_UPDATE");

const ROOM_ID_TO_VIEW_ID: TableDefinition<&str, &str> =
  TableDefinition::new("ROOM_ID_TO_VIEW_ID");

const VIEW_ID_TO_ROOM_ID: TableDefinition<&str, &str> =
  TableDefinition::new("VIEW_ID_TO_ROOM_ID");

#[derive(Clone)]
pub(crate) struct Storage {
  database: Arc<Database>,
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
      let mut images = transaction.open_table(IMAGE_ID_TO_IMAGE)?;
      let mut table = transaction.open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?;
      let mut rooms = transaction.open_table(VIEW_ID_TO_ROOM_ID)?;
      let mut views = transaction.open_table(ROOM_ID_TO_VIEW_ID)?;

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
          Request::Image { image, reply } => {
            let id = ImageId::random();

            images.insert(id.as_str(), image.as_slice())?;

            added += image.len() as u64;

            completions.push(Completion::Image { id, reply });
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
          Request::Resolve { reply, view } => {
            let room = rooms
              .get(view.as_str())?
              .map(|room| room.value().parse::<RoomId>().unwrap());

            completions.push(Completion::Resolve { reply, room });
          }
          Request::View { reply, room } => {
            let existing = views
              .get(room.as_str())?
              .map(|view| view.value().parse::<ViewId>().unwrap());

            let view = if let Some(view) = existing {
              view
            } else {
              let view = ViewId::random();

              rooms.insert(view.as_str(), room.as_str())?;
              views.insert(room.as_str(), view.as_str())?;

              view
            };

            completions.push(Completion::View { reply, view });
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
        Completion::Image { id, reply } => {
          reply.send(id).ok();
        }
        Completion::Load { reply, updates } => {
          reply.send(updates).ok();
        }
        Completion::Resolve { reply, room } => {
          reply.send(room).ok();
        }
        Completion::View { reply, view } => {
          reply.send(view).ok();
        }
      }
    }

    Ok(())
  }

  pub(crate) async fn image(&self, id: ImageId) -> Result<Option<Vec<u8>>> {
    let database = self.database.clone();

    task::spawn_blocking(move || Self::read_image(&database, &id))
      .await
      .context(error::StorageTask)?
      .context(error::ReadDatabase)
  }

  pub(crate) async fn insert_image(&self, image: Vec<u8>) -> Result<ImageId> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(Request::Image { image, reply });

    response.await.ok().context(error::StorageClosed)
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

    let updates = transaction
      .open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?
      .iter()?
      .map(|result| result.map(|(_key, update)| update.value().len() as u64))
      .sum::<Result<u64, redb::StorageError>>()?;

    let images = transaction
      .open_table(IMAGE_ID_TO_IMAGE)?
      .iter()?
      .map(|result| result.map(|(_key, image)| image.value().len() as u64))
      .sum::<Result<u64, redb::StorageError>>()?;

    transaction.commit()?;

    Ok(images + updates)
  }

  pub(crate) fn open(
    path: &Utf8Path,
    limit: u64,
  ) -> Result<(Self, JoinHandle<Result>)> {
    let database =
      Arc::new(Database::create(path).context(error::OpenDatabase { path })?);

    let size = Arc::new(AtomicU64::new(
      Self::measure(&database).context(error::ReadDatabase)?,
    ));

    let (sender, receiver) = mpsc::channel(Self::CAPACITY);

    Ok((
      Self {
        database: database.clone(),
        limit,
        sender,
        size: size.clone(),
      },
      task::spawn_blocking(move || Self::run(&database, receiver, &size)),
    ))
  }

  fn read_image(
    database: &Database,
    id: &ImageId,
  ) -> Result<Option<Vec<u8>>, redb::Error> {
    Ok(
      database
        .begin_read()?
        .open_table(IMAGE_ID_TO_IMAGE)?
        .get(id.as_str())?
        .map(|image| image.value().to_vec()),
    )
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

  pub(crate) async fn resolve(&self, view: ViewId) -> Result<Option<RoomId>> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(Request::Resolve { reply, view });

    response.await.ok().context(error::StorageClosed)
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

  pub(crate) async fn view(&self, room: RoomId) -> Result<ViewId> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(Request::View { reply, room });

    response.await.ok().context(error::StorageClosed)
  }
}
