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

  pub(crate) async fn get(&self, id: &RoomId) -> Result<Arc<OnceCell<Room>>> {
    let cell = self.cell(id);

    cell
      .get_or_try_init(|| Room::load(id.clone(), self.storage.clone()))
      .await?;

    Ok(cell)
  }

  pub(crate) fn new(storage: Storage) -> Self {
    Self {
      cells: Arc::new(Mutex::new(BTreeMap::new())),
      storage,
    }
  }

  pub(crate) fn people(&self, id: &RoomId) -> Option<BTreeSet<Person>> {
    let cell = self.cells.lock().unwrap().get(id).and_then(Weak::upgrade)?;

    Some(cell.get()?.people())
  }
}
