use super::*;

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum Address {
  Edit(RoomId),
  View(ViewId),
}

impl Address {
  const VIEW_PREFIX: &str = "v/";

  pub(crate) fn permission(&self) -> Permission {
    match self {
      Self::Edit(_) => Permission::Write,
      Self::View(_) => Permission::Read,
    }
  }
}

impl Display for Address {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    match self {
      Self::Edit(room) => write!(f, "{room}"),
      Self::View(view) => write!(f, "{}{view}", Self::VIEW_PREFIX),
    }
  }
}

impl FromStr for Address {
  type Err = RoomIdError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    match s.strip_prefix(Self::VIEW_PREFIX) {
      Some(view) => view.parse().map(Self::View),
      None => s.parse().map(Self::Edit),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(s: &str, expected: Address) {
      assert_eq!(s.parse::<Address>().unwrap(), expected);
      assert_eq!(expected.to_string(), s);
    }

    case("foo", Address::Edit("foo".parse().unwrap()));
    case("v/foo", Address::View("foo".parse().unwrap()));

    assert_eq!("v/".parse::<Address>(), Err(RoomIdError::Empty));
    assert_eq!(
      "foo/bar".parse::<Address>(),
      Err(RoomIdError::Character { character: '/' }),
    );
  }
}
