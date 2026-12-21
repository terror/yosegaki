use super::*;

pub(crate) enum Request {
  Append {
    ack: ProtocolMessage,
    outbox: Outbox,
    room: RoomId,
    update: Option<Vec<u8>>,
  },
  Compact {
    room: RoomId,
    sequence: u64,
    snapshot: Vec<u8>,
  },
  Load {
    reply: oneshot::Sender<Vec<(u64, Vec<u8>)>>,
    room: RoomId,
  },
}
