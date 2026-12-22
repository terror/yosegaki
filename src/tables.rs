use super::*;

const DELETED_ROOM_IDS: TableDefinition<&str, ()> =
  TableDefinition::new("DELETED_ROOM_IDS");

const IMAGE_ID_AND_ROOM_ID: TableDefinition<(&str, &str), ()> =
  TableDefinition::new("IMAGE_ID_AND_ROOM_ID");

const IMAGE_ID_TO_IMAGE: TableDefinition<&str, &[u8]> =
  TableDefinition::new("IMAGE_ID_TO_IMAGE");

const ROOM_ID_AND_IMAGE_ID: TableDefinition<(&str, &str), ()> =
  TableDefinition::new("ROOM_ID_AND_IMAGE_ID");

const ROOM_ID_AND_SEQUENCE_TO_UPDATE: TableDefinition<(&str, u64), &[u8]> =
  TableDefinition::new("ROOM_ID_AND_SEQUENCE_TO_UPDATE");

const ROOM_ID_TO_VIEW_ID: TableDefinition<&str, &str> =
  TableDefinition::new("ROOM_ID_TO_VIEW_ID");

const VIEW_ID_TO_ROOM_ID: TableDefinition<&str, &str> =
  TableDefinition::new("VIEW_ID_TO_ROOM_ID");

pub(crate) struct Tables<'a> {
  added: u64,
  deleted: Table<'a, &'static str, ()>,
  image_rooms: Table<'a, (&'static str, &'static str), ()>,
  images: Table<'a, &'static str, &'static [u8]>,
  removed: u64,
  room_images: Table<'a, (&'static str, &'static str), ()>,
  rooms: Table<'a, &'static str, &'static str>,
  updates: Table<'a, (&'static str, u64), &'static [u8]>,
  views: Table<'a, &'static str, &'static str>,
}

impl<'a> Tables<'a> {
  pub(crate) fn append(
    &mut self,
    room: &RoomId,
    update: &[u8],
  ) -> Result<(), redb::StorageError> {
    let sequence = self
      .updates
      .range((room.as_str(), 0)..=(room.as_str(), u64::MAX))?
      .next_back()
      .transpose()?
      .map_or(0, |(key, _update)| key.value().1 + 1);

    self.updates.insert((room.as_str(), sequence), update)?;

    self.added += update.len() as u64;

    Ok(())
  }

  fn clear(&mut self, room: &RoomId) -> Result<(), redb::StorageError> {
    let removed = &mut self.removed;

    self.updates.retain_in(
      (room.as_str(), 0)..=(room.as_str(), u64::MAX),
      |_key, update| {
        *removed += update.len() as u64;
        false
      },
    )
  }

  pub(crate) fn compact(
    &mut self,
    room: &RoomId,
    snapshot: &[u8],
  ) -> Result<(), redb::StorageError> {
    self.clear(room)?;

    self.updates.insert((room.as_str(), 0), snapshot)?;

    self.added += snapshot.len() as u64;

    Ok(())
  }

  pub(crate) fn delete(
    &mut self,
    room: &RoomId,
  ) -> Result<(), redb::StorageError> {
    self.clear(room)?;

    self.hide(room)?;

    self.deleted.insert(room.as_str(), ())?;

    let images = self
      .room_images
      .range((room.as_str(), "")..)?
      .map(|result| {
        result.map(|(key, _value)| {
          let (room, image) = key.value();
          (room.to_string(), image.to_string())
        })
      })
      .take_while(|result| {
        result
          .as_ref()
          .map_or(true, |(other, _)| other == room.as_str())
      })
      .map(|result| result.map(|(_room, image)| image))
      .collect::<Result<Vec<String>, redb::StorageError>>()?;

    for image in images {
      self.room_images.remove((room.as_str(), image.as_str()))?;
      self.image_rooms.remove((image.as_str(), room.as_str()))?;

      let used = self
        .image_rooms
        .range((image.as_str(), "")..)?
        .next()
        .transpose()?
        .is_some_and(|(key, _value)| key.value().0 == image);

      if !used && let Some(image) = self.images.remove(image.as_str())? {
        self.removed += image.value().len() as u64;
      }
    }

    Ok(())
  }

  pub(crate) fn hide(
    &mut self,
    room: &RoomId,
  ) -> Result<Option<ViewId>, redb::StorageError> {
    let view = self
      .views
      .remove(room.as_str())?
      .map(|view| view.value().parse::<ViewId>().unwrap());

    if let Some(view) = &view {
      self.rooms.remove(view.as_str())?;
    }

    Ok(view)
  }

  pub(crate) fn insert_image(
    &mut self,
    image: &[u8],
    room: &RoomId,
  ) -> Result<Option<ImageId>, redb::StorageError> {
    if self.is_deleted(room)? {
      return Ok(None);
    }

    let id = ImageId::random();

    self.images.insert(id.as_str(), image)?;

    self.added += image.len() as u64;

    self.reference(&BTreeSet::from([id.clone()]), room)?;

    Ok(Some(id))
  }

  fn is_deleted(&self, room: &RoomId) -> Result<bool, redb::StorageError> {
    Ok(self.deleted.get(room.as_str())?.is_some())
  }

  pub(crate) fn is_gone(
    database: &Database,
    address: &Address,
  ) -> Result<bool, redb::Error> {
    let transaction = database.begin_read()?;

    Ok(match address {
      Address::Edit(room) => transaction
        .open_table(DELETED_ROOM_IDS)?
        .get(room.as_str())?
        .is_some(),
      Address::View(view) => transaction
        .open_table(VIEW_ID_TO_ROOM_ID)?
        .get(view.as_str())?
        .is_none(),
    })
  }

  pub(crate) fn load(
    &self,
    room: &RoomId,
  ) -> Result<Option<Vec<Vec<u8>>>, redb::StorageError> {
    if self.is_deleted(room)? {
      return Ok(None);
    }

    self
      .updates
      .range((room.as_str(), 0)..=(room.as_str(), u64::MAX))?
      .map(|result| result.map(|(_key, update)| update.value().to_vec()))
      .collect::<Result<Vec<Vec<u8>>, redb::StorageError>>()
      .map(Some)
  }

  pub(crate) fn open(
    transaction: &'a WriteTransaction,
  ) -> Result<Self, redb::TableError> {
    Ok(Self {
      added: 0,
      deleted: transaction.open_table(DELETED_ROOM_IDS)?,
      image_rooms: transaction.open_table(IMAGE_ID_AND_ROOM_ID)?,
      images: transaction.open_table(IMAGE_ID_TO_IMAGE)?,
      removed: 0,
      room_images: transaction.open_table(ROOM_ID_AND_IMAGE_ID)?,
      rooms: transaction.open_table(VIEW_ID_TO_ROOM_ID)?,
      updates: transaction.open_table(ROOM_ID_AND_SEQUENCE_TO_UPDATE)?,
      views: transaction.open_table(ROOM_ID_TO_VIEW_ID)?,
    })
  }

  pub(crate) fn read_image(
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

  pub(crate) fn reference(
    &mut self,
    images: &BTreeSet<ImageId>,
    room: &RoomId,
  ) -> Result<(), redb::StorageError> {
    for image in images {
      if self.images.get(image.as_str())?.is_some() {
        self
          .image_rooms
          .insert((image.as_str(), room.as_str()), ())?;
        self
          .room_images
          .insert((room.as_str(), image.as_str()), ())?;
      }
    }

    Ok(())
  }

  pub(crate) fn resolve(
    &self,
    view: &ViewId,
  ) -> Result<Option<RoomId>, redb::StorageError> {
    Ok(
      self
        .rooms
        .get(view.as_str())?
        .map(|room| room.value().parse::<RoomId>().unwrap()),
    )
  }

  pub(crate) fn size(&self) -> Result<u64, redb::StorageError> {
    let images = self
      .images
      .iter()?
      .map(|result| result.map(|(_key, image)| image.value().len() as u64))
      .sum::<Result<u64, redb::StorageError>>()?;

    let updates = self
      .updates
      .iter()?
      .map(|result| result.map(|(_key, update)| update.value().len() as u64))
      .sum::<Result<u64, redb::StorageError>>()?;

    Ok(images + updates)
  }

  pub(crate) fn sizes(&self) -> (u64, u64) {
    (self.added, self.removed)
  }

  pub(crate) fn view(
    &mut self,
    room: &RoomId,
  ) -> Result<Option<ViewId>, redb::StorageError> {
    if self.is_deleted(room)? {
      return Ok(None);
    }

    let existing = self
      .views
      .get(room.as_str())?
      .map(|view| view.value().parse::<ViewId>().unwrap());

    if existing.is_some() {
      return Ok(existing);
    }

    let view = ViewId::random();

    self.rooms.insert(view.as_str(), room.as_str())?;
    self.views.insert(room.as_str(), view.as_str())?;

    Ok(Some(view))
  }
}
