use super::*;

#[derive(Clone, Debug)]
pub(crate) struct ImageId(RoomId);

impl ImageId {
  pub(crate) fn as_str(&self) -> &str {
    self.0.as_str()
  }

  pub(crate) fn random() -> Self {
    Self(RoomId::random())
  }
}

impl Display for ImageId {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for ImageId {
  type Err = RoomIdError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    s.parse().map(Self)
  }
}
