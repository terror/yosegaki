use super::*;

#[derive(Clone)]
pub(crate) struct Rooms {
  cells: Arc<Mutex<BTreeMap<RoomId, Weak<OnceCell<Room>>>>>,
  storage: Storage,
}

impl Rooms {
  fn cell(&self, id: &RoomId) -> Arc<OnceCell<Room>> {
    let mut cells = self.cells.lock().unwrap();

    if let Some(cell) = cells.get(id).and_then(Weak::upgrade) {
      return cell;
    }

    cells.retain(|_id, cell| cell.strong_count() > 0);

    let cell = Arc::new(OnceCell::new());

    cells.insert(id.clone(), Arc::downgrade(&cell));

    cell
  }

  pub(crate) async fn delete(self, id: RoomId) -> Result<bool> {
    let Some(cell) = self.loaded(&id) else {
      return Ok(false);
    };

    cell.get().unwrap().delete().await?;

    Ok(true)
  }

  pub(crate) async fn get(
    &self,
    address: &Address,
  ) -> Result<Option<Arc<OnceCell<Room>>>> {
    let id = match address {
      Address::Edit(id) => id.clone(),
      Address::View(view) => {
        let Some(id) = self.storage.resolve(view.clone()).await? else {
          return Ok(None);
        };

        id
      }
    };

    let cell = self.cell(&id);

    cell
      .get_or_try_init(|| Room::load(id, self.storage.clone()))
      .await?;

    Ok(Some(cell))
  }

  pub(crate) async fn hide(self, id: RoomId) -> Result<bool> {
    let Some(cell) = self.loaded(&id) else {
      return Ok(false);
    };

    if let Some(view) = self.storage.hide(id).await? {
      cell.get().unwrap().revoke(view);
    }

    Ok(true)
  }

  pub(crate) fn is_loaded(&self, id: &RoomId) -> bool {
    self.loaded(id).is_some()
  }

  fn loaded(&self, id: &RoomId) -> Option<Arc<OnceCell<Room>>> {
    self
      .cells
      .lock()
      .unwrap()
      .get(id)
      .and_then(Weak::upgrade)
      .filter(|cell| cell.initialized())
  }

  pub(crate) fn new(storage: Storage) -> Self {
    Self {
      cells: Arc::new(Mutex::new(BTreeMap::new())),
      storage,
    }
  }

  pub(crate) fn people(&self, id: &RoomId) -> Option<BTreeSet<Person>> {
    Some(self.loaded(id)?.get()?.people())
  }

  pub(crate) fn storage(&self) -> &Storage {
    &self.storage
  }

  pub(crate) async fn view(&self, id: RoomId) -> Result<Option<Address>> {
    if !self.is_loaded(&id) {
      return Ok(None);
    }

    Ok(self.storage.view(id).await?.map(Address::View))
  }
}
