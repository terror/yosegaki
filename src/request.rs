use super::*;

pub(crate) enum Request {
  Append {
    ack: ProtocolMessage,
    images: BTreeSet<ImageId>,
    outbox: Outbox,
    room: RoomId,
    write: Option<Write>,
  },
  Compact {
    room: RoomId,
    snapshot: Vec<u8>,
  },
  Delete {
    reply: oneshot::Sender<()>,
    room: RoomId,
  },
  Hide {
    reply: oneshot::Sender<Option<ViewId>>,
    room: RoomId,
  },
  Image {
    image: Vec<u8>,
    reply: oneshot::Sender<Option<ImageId>>,
    room: RoomId,
  },
  Load {
    reply: oneshot::Sender<Option<Vec<Vec<u8>>>>,
    room: RoomId,
  },
  Reference {
    images: BTreeSet<ImageId>,
    room: RoomId,
  },
  Resolve {
    reply: oneshot::Sender<Option<RoomId>>,
    view: ViewId,
  },
  View {
    reply: oneshot::Sender<Option<ViewId>>,
    room: RoomId,
  },
}
