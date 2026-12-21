use super::*;

pub(crate) struct Membership {
  cell: Arc<OnceCell<Room>>,
  channel: Channel,
  id: u64,
}

impl Membership {
  pub(crate) fn new(
    cell: Arc<OnceCell<Room>>,
    channel: Channel,
    outbox: &Outbox,
    version: &[u8],
  ) -> Self {
    let membership = Self {
      cell,
      channel,
      id: outbox.id(),
    };

    membership.room().join(channel, outbox, version);

    membership
  }

  pub(crate) fn room(&self) -> &Room {
    self.cell.get().unwrap()
  }
}

impl Drop for Membership {
  fn drop(&mut self) {
    self.room().leave(self.channel, self.id);
  }
}
