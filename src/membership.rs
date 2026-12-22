use super::*;

pub(crate) struct Membership {
  address: Address,
  cell: Arc<OnceCell<Room>>,
  channel: Channel,
  id: u64,
}

impl Membership {
  pub(crate) fn new(
    address: Address,
    cell: Arc<OnceCell<Room>>,
    channel: Channel,
    outbox: &Outbox,
    version: &[u8],
  ) -> Self {
    let membership = Self {
      address,
      cell,
      channel,
      id: outbox.id(),
    };

    membership
      .room()
      .join(&membership.address, channel, outbox, version);

    membership
  }

  pub(crate) fn room(&self) -> &Room {
    self.cell.get().unwrap()
  }
}

impl Drop for Membership {
  fn drop(&mut self) {
    self.room().leave(&self.address, self.channel, self.id);
  }
}
