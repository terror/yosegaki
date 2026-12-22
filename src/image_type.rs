#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum ImageType {
  Avif,
  Gif,
  Jpeg,
  Png,
  Webp,
}

impl ImageType {
  pub(crate) fn detect(bytes: &[u8]) -> Option<Self> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
      Some(Self::Png)
    } else if bytes.starts_with(b"\xff\xd8\xff") {
      Some(Self::Jpeg)
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
      Some(Self::Gif)
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
      Some(Self::Webp)
    } else if matches!(bytes.get(4..12), Some(b"ftypavif" | b"ftypavis")) {
      Some(Self::Avif)
    } else {
      None
    }
  }

  pub(crate) fn mime(self) -> &'static str {
    match self {
      Self::Avif => "image/avif",
      Self::Gif => "image/gif",
      Self::Jpeg => "image/jpeg",
      Self::Png => "image/png",
      Self::Webp => "image/webp",
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn detect() {
    #[track_caller]
    fn case(bytes: &[u8], expected: Option<ImageType>) {
      assert_eq!(ImageType::detect(bytes), expected);
    }

    case(b"\x89PNG\r\n\x1a\nfoo", Some(ImageType::Png));
    case(b"\xff\xd8\xfffoo", Some(ImageType::Jpeg));
    case(b"GIF87afoo", Some(ImageType::Gif));
    case(b"GIF89afoo", Some(ImageType::Gif));
    case(b"RIFF\0\0\0\0WEBPfoo", Some(ImageType::Webp));
    case(b"\0\0\0\0ftypavif", Some(ImageType::Avif));
    case(b"\0\0\0\0ftypavis", Some(ImageType::Avif));
    case(b"RIFF\0\0\0\0WAVEfoo", None);
    case(b"<svg>", None);
    case(b"", None);
  }
}
