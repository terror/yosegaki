use super::*;

pub(crate) enum Completion {
  Ack {
    ack: ProtocolMessage,
    outbox: Outbox,
  },
  Delete {
    reply: oneshot::Sender<()>,
  },
  Image {
    id: Option<ImageId>,
    reply: oneshot::Sender<Option<ImageId>>,
  },
  Load {
    reply: oneshot::Sender<Option<Vec<Vec<u8>>>>,
    updates: Option<Vec<Vec<u8>>>,
  },
  Resolve {
    reply: oneshot::Sender<Option<RoomId>>,
    room: Option<RoomId>,
  },
  View {
    reply: oneshot::Sender<Option<ViewId>>,
    view: Option<ViewId>,
  },
}

impl Completion {
  pub(crate) fn send(self) {
    match self {
      Self::Ack { ack, outbox } => outbox.send(&ack),
      Self::Delete { reply } => {
        reply.send(()).ok();
      }
      Self::Image { id, reply } => {
        reply.send(id).ok();
      }
      Self::Load { reply, updates } => {
        reply.send(updates).ok();
      }
      Self::Resolve { reply, room } => {
        reply.send(room).ok();
      }
      Self::View { reply, view } => {
        reply.send(view).ok();
      }
    }
  }
}
