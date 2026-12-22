use super::*;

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

    let mut tables = Tables::open(&transaction)?;

    let mut completions = Vec::new();

    for request in requests {
      completions.extend(Self::handle(request, &mut tables)?);
    }

    let (added, removed) = tables.sizes();

    drop(tables);

    transaction.commit()?;

    size.fetch_add(added, atomic::Ordering::Relaxed);
    size.fetch_sub(removed, atomic::Ordering::Relaxed);

    for completion in completions {
      completion.send();
    }

    Ok(())
  }

  fn handle(
    request: Request,
    tables: &mut Tables,
  ) -> Result<Option<Completion>, redb::StorageError> {
    Ok(match request {
      Request::Append {
        ack,
        images,
        outbox,
        room,
        write,
      } => {
        match write {
          Some(Write::Append(update)) => tables.append(&room, &update)?,
          Some(Write::Compact(snapshot)) => tables.compact(&room, &snapshot)?,
          None => {}
        }

        tables.reference(&images, &room)?;

        Some(Completion::Ack { ack, outbox })
      }
      Request::Compact { room, snapshot } => {
        tables.compact(&room, &snapshot)?;
        None
      }
      Request::Delete { reply, room } => {
        tables.delete(&room)?;
        Some(Completion::Delete { reply })
      }
      Request::Hide { reply, room } => Some(Completion::View {
        reply,
        view: tables.hide(&room)?,
      }),
      Request::Image { image, reply, room } => Some(Completion::Image {
        id: tables.insert_image(&image, &room)?,
        reply,
      }),
      Request::Load { reply, room } => Some(Completion::Load {
        reply,
        updates: tables.load(&room)?,
      }),
      Request::Reference { images, room } => {
        tables.reference(&images, &room)?;
        None
      }
      Request::Resolve { reply, view } => Some(Completion::Resolve {
        reply,
        room: tables.resolve(&view)?,
      }),
      Request::View { reply, room } => Some(Completion::View {
        reply,
        view: tables.view(&room)?,
      }),
    })
  }

  pub(crate) async fn hide(&self, room: RoomId) -> Result<Option<ViewId>> {
    self.request(|reply| Request::Hide { reply, room }).await
  }

  pub(crate) async fn image(&self, id: ImageId) -> Result<Option<Vec<u8>>> {
    self
      .read(move |database| Tables::read_image(database, &id))
      .await
  }

  pub(crate) async fn insert_image(
    &self,
    image: Vec<u8>,
    room: RoomId,
  ) -> Result<Option<ImageId>> {
    self
      .request(|reply| Request::Image { image, reply, room })
      .await
  }

  pub(crate) fn is_full(&self) -> bool {
    self.size.load(atomic::Ordering::Relaxed) >= self.limit
  }

  pub(crate) async fn is_gone(&self, address: Address) -> Result<bool> {
    self
      .read(move |database| Tables::is_gone(database, &address))
      .await
  }

  pub(crate) async fn load(
    &self,
    room: RoomId,
  ) -> Result<Option<Vec<Vec<u8>>>> {
    self.request(|reply| Request::Load { reply, room }).await
  }

  fn measure(database: &Database) -> Result<u64, redb::Error> {
    let transaction = database.begin_write()?;

    let size = Tables::open(&transaction)?.size()?;

    transaction.commit()?;

    Ok(size)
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

  async fn read<T: Send + 'static>(
    &self,
    read: impl FnOnce(&Database) -> Result<T, redb::Error> + Send + 'static,
  ) -> Result<T> {
    let database = self.database.clone();

    task::spawn_blocking(move || read(&database))
      .await
      .context(error::StorageTask)?
      .context(error::ReadDatabase)
  }

  async fn request<T>(
    &self,
    request: impl FnOnce(oneshot::Sender<T>) -> Request,
  ) -> Result<T> {
    let (reply, response) = oneshot::channel();

    self.reserve().await?.send(request(reply));

    response.await.ok().context(error::StorageClosed)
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
    self.request(|reply| Request::Resolve { reply, view }).await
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

  pub(crate) async fn view(&self, room: RoomId) -> Result<Option<ViewId>> {
    self.request(|reply| Request::View { reply, room }).await
  }
}
