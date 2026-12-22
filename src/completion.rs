use super::*;

pub(crate) enum Completion {
  Ack {
    ack: ProtocolMessage,
    outbox: Outbox,
  },
  Image {
    id: ImageId,
    reply: oneshot::Sender<ImageId>,
  },
  Load {
    reply: oneshot::Sender<Vec<(u64, Vec<u8>)>>,
    updates: Vec<(u64, Vec<u8>)>,
  },
  Resolve {
    reply: oneshot::Sender<Option<RoomId>>,
    room: Option<RoomId>,
  },
  View {
    reply: oneshot::Sender<ViewId>,
    view: ViewId,
  },
}
