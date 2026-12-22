use super::*;

pub(crate) struct Presence {
  _subscription: Subscription,
  changed: Arc<Mutex<Vec<String>>>,
  members: Members,
  owners: BTreeMap<String, u64>,
  store: EphemeralStore,
}

impl Presence {
  const MAX_KEYS: usize = 256;

  const MAX_UPDATE_SIZE: usize = 64 * 1024;

  const TIMEOUT_MILLISECONDS: i64 = 5 * 60 * 1000;

  pub(crate) fn apply(
    &mut self,
    id: u64,
    update: &[u8],
  ) -> Result<(), UpdateStatusCode> {
    let keys = self.owners.values().filter(|owner| **owner == id).count();

    if update.len() > Self::MAX_UPDATE_SIZE || keys > Self::MAX_KEYS {
      return Err(UpdateStatusCode::PayloadTooLarge);
    }

    self
      .store
      .apply(update)
      .map_err(|_message| UpdateStatusCode::InvalidUpdate)?;

    for key in self.changed.lock().unwrap().drain(..) {
      self.owners.insert(key, id);
    }

    Ok(())
  }

  pub(crate) fn encode(&self) -> Vec<u8> {
    self.store.encode_all()
  }

  pub(crate) fn insert(&mut self, address: Address, outbox: Outbox) {
    self.store.remove_outdated();

    self.owners.retain(|key, _id| self.store.get(key).is_some());

    self.members.insert((outbox.id(), address), outbox);
  }

  pub(crate) fn members(&self) -> &Members {
    &self.members
  }

  pub(crate) fn new() -> Self {
    let changed = Arc::new(Mutex::new(Vec::new()));

    let store = EphemeralStore::new(Self::TIMEOUT_MILLISECONDS);

    let subscription = store.subscribe(Box::new({
      let changed = changed.clone();

      move |event| {
        if matches!(event.by, EphemeralEventTrigger::Import) {
          changed
            .lock()
            .unwrap()
            .extend(event.added.iter().chain(event.updated.iter()).cloned());
        }

        true
      }
    }));

    Self {
      _subscription: subscription,
      changed,
      members: BTreeMap::new(),
      owners: BTreeMap::new(),
      store,
    }
  }

  pub(crate) fn people(&self) -> BTreeSet<Person> {
    self
      .store
      .get_all_states()
      .values()
      .filter_map(Person::from_value)
      .collect()
  }

  pub(crate) fn remove(&mut self, address: &Address, id: u64) -> Vec<Vec<u8>> {
    self.members.remove(&(id, address.clone()));

    if address.permission() == Permission::Read {
      return Vec::new();
    }

    self
      .owners
      .extract_if(.., |_key, owner| *owner == id)
      .filter_map(|(key, _owner)| Self::tombstone(&self.store.encode(&key)))
      .filter(|tombstone| self.store.apply(tombstone).is_ok())
      .collect()
  }

  fn tombstone(entry: &[u8]) -> Option<Vec<u8>> {
    let (key, _value, timestamp) =
      postcard::from_bytes::<Vec<(String, Option<LoroValue>, i64)>>(entry)
        .ok()?
        .pop()?;

    postcard::to_allocvec(&vec![(
      key,
      None::<LoroValue>,
      timestamp.saturating_add(1),
    )])
    .ok()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn apply_limits_size() {
    let client = EphemeralStore::new(Presence::TIMEOUT_MILLISECONDS);

    let mut presence = Presence::new();

    client.set("foo", "a".repeat(Presence::MAX_UPDATE_SIZE));

    assert_eq!(
      presence.apply(0, &client.encode("foo")),
      Err(UpdateStatusCode::PayloadTooLarge),
    );

    for i in 0..=Presence::MAX_KEYS {
      client.set(&i.to_string(), 0);
      assert_eq!(presence.apply(0, &client.encode(&i.to_string())), Ok(()));
    }

    assert_eq!(
      presence.apply(0, &client.encode("0")),
      Err(UpdateStatusCode::PayloadTooLarge),
    );
    assert_eq!(presence.apply(1, &client.encode("0")), Ok(()));
  }

  #[test]
  fn remove_deletes_owned_keys() {
    let client = EphemeralStore::new(Presence::TIMEOUT_MILLISECONDS);

    let mut presence = Presence::new();

    client.set("foo", 1);

    presence.apply(0, &client.encode("foo")).unwrap();

    let ahead = postcard::to_allocvec(&vec![(
      "bar",
      Some(LoroValue::from(2)),
      i64::MAX - 1,
    )])
    .unwrap();

    client.apply(&ahead).unwrap();

    presence.apply(1, &client.encode_all()).unwrap();

    for update in presence.remove(&"foo".parse().unwrap(), 1) {
      client.apply(&update).unwrap();
    }

    assert_eq!(client.keys(), ["foo"]);
    assert_eq!(presence.store.keys(), ["foo"]);
  }
}
