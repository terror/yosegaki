use super::*;

pub(crate) enum Completion {
  Ack {
    ack: ProtocolMessage,
    outbox: Outbox,
  },
  Load {
    reply: oneshot::Sender<Vec<(u64, Vec<u8>)>>,
    updates: Vec<(u64, Vec<u8>)>,
  },
}
