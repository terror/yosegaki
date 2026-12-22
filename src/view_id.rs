use super::*;

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct ViewId(RoomId);

impl ViewId {
  const LENGTH: usize = 22;

  pub(crate) fn as_str(&self) -> &str {
    self.0.as_str()
  }

  pub(crate) fn random() -> Self {
    Alphanumeric
      .sample_string(&mut rand::rng(), Self::LENGTH)
      .parse()
      .unwrap()
  }
}

impl Display for ViewId {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for ViewId {
  type Err = RoomIdError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    s.parse().map(Self)
  }
}
