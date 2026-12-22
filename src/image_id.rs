use super::*;

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct ImageId(RoomId);

impl ImageId {
  pub(crate) const PATH: &str = "/images/";

  pub(crate) fn as_str(&self) -> &str {
    self.0.as_str()
  }

  pub(crate) fn find(text: &str) -> BTreeSet<Self> {
    text
      .split(Self::PATH)
      .skip(1)
      .filter_map(|rest| {
        rest
          .split(|c: char| !c.is_ascii_alphanumeric())
          .next()?
          .parse()
          .ok()
      })
      .collect()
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

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn find() {
    #[track_caller]
    fn case(text: &str, expected: &[&str]) {
      assert_eq!(
        ImageId::find(text)
          .iter()
          .map(ImageId::as_str)
          .collect::<Vec<&str>>(),
        expected,
      );
    }

    case("", &[]);
    case("foo", &[]);
    case("/images/", &[]);
    case("![foo](/images/bar) /images/baz", &["bar", "baz"]);
    case("/images/foo/images/foo", &["foo"]);
    case(&format!("/images/{}", "a".repeat(65)), &[]);
  }
}
