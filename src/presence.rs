use super::*;

pub(crate) struct Presence {
  _subscription: Subscription,
  changed: Arc<Mutex<Vec<String>>>,
  members: BTreeMap<u64, Outbox>,
  owners: BTreeMap<String, u64>,
  store: EphemeralStore,
}

impl Presence {
  const TIMEOUT_MILLISECONDS: i64 = 5 * 60 * 1000;

  pub(crate) fn apply(
    &mut self,
    id: u64,
    update: &[u8],
  ) -> Result<(), UpdateStatusCode> {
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

  pub(crate) fn insert(&mut self, outbox: Outbox) {
    self.store.remove_outdated();

    self.owners.retain(|key, _id| self.store.get(key).is_some());

    self.members.insert(outbox.id(), outbox);
  }

  pub(crate) fn members(&self) -> &BTreeMap<u64, Outbox> {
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

  pub(crate) fn remove(&mut self, id: u64) -> Vec<Vec<u8>> {
    self.members.remove(&id);

    self
      .owners
      .extract_if(.., |_key, owner| *owner == id)
      .map(|(key, _owner)| {
        self.store.delete(&key);
        self.store.encode(&key)
      })
      .collect()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn remove_deletes_owned_keys() {
    let client = EphemeralStore::new(Presence::TIMEOUT_MILLISECONDS);

    let mut presence = Presence::new();

    client.set("foo", 1);

    presence.apply(0, &client.encode("foo")).unwrap();

    client.set("bar", 2);

    presence.apply(1, &client.encode_all()).unwrap();

    presence.remove(1);

    assert_eq!(presence.store.keys(), ["foo"]);
  }
}
