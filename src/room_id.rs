use super::*;

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct RoomId(String);

impl RoomId {
  const MAX_LENGTH: usize = 64;

  const RANDOM_LENGTH: usize = 22;

  pub(crate) fn as_str(&self) -> &str {
    &self.0
  }

  pub(crate) fn random() -> Self {
    Self(Alphanumeric.sample_string(&mut rand::rng(), Self::RANDOM_LENGTH))
  }
}

impl Display for RoomId {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for RoomId {
  type Err = RoomIdError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    ensure! {
      !s.is_empty(),
      room_id_error::Empty,
    }

    ensure! {
      s.len() <= Self::MAX_LENGTH,
      room_id_error::Length { length: s.len(), maximum: Self::MAX_LENGTH },
    }

    if let Some(character) = s
      .chars()
      .find(|c| !c.is_ascii_alphanumeric() && !matches!(c, '-' | '_'))
    {
      return Err(room_id_error::Character { character }.build());
    }

    Ok(Self(s.into()))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(s: &str, expected: Result<&str, RoomIdError>) {
      assert_eq!(
        s.parse::<RoomId>(),
        expected.map(|expected| RoomId(expected.into())),
      );
    }

    case("foo-BAR_0", Ok("foo-BAR_0"));
    case("", Err(RoomIdError::Empty));
    case(
      &"a".repeat(65),
      Err(RoomIdError::Length {
        length: 65,
        maximum: 64,
      }),
    );
    case("foo/bar", Err(RoomIdError::Character { character: '/' }));
  }
}
