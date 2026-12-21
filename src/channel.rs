use super::*;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum Channel {
  Document,
  Presence,
}

impl Channel {
  pub(crate) fn crdt(self) -> CrdtType {
    match self {
      Self::Document => CrdtType::Loro,
      Self::Presence => CrdtType::LoroEphemeralStore,
    }
  }

  pub(crate) fn from_crdt(crdt: CrdtType) -> Option<Self> {
    match crdt {
      CrdtType::Loro => Some(Self::Document),
      CrdtType::LoroEphemeralStore => Some(Self::Presence),
      CrdtType::Elo
      | CrdtType::Flock
      | CrdtType::LoroEphemeralStorePersisted
      | CrdtType::Yjs
      | CrdtType::YjsAwareness => None,
    }
  }
}
