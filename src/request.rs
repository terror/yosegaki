use super::*;

pub(crate) enum Request {
  Append {
    ack: ProtocolMessage,
    outbox: Outbox,
    room: RoomId,
    write: Option<Write>,
  },
  Compact {
    room: RoomId,
    snapshot: Vec<u8>,
  },
  Image {
    image: Vec<u8>,
    reply: oneshot::Sender<ImageId>,
  },
  Load {
    reply: oneshot::Sender<Vec<(u64, Vec<u8>)>>,
    room: RoomId,
  },
  Resolve {
    reply: oneshot::Sender<Option<RoomId>>,
    view: ViewId,
  },
  View {
    reply: oneshot::Sender<ViewId>,
    room: RoomId,
  },
}
