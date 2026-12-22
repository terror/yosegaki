use super::*;

#[derive(RustEmbed)]
#[allow_missing = true]
#[folder = "www/dist"]
pub(crate) struct Assets;

impl Assets {
  const HASHED: &str = "assets/";

  const INDEX: &str = "index.html";

  pub(crate) fn respond(uri: &Uri) -> Response {
    let path = uri.path().trim_start_matches('/');

    if let Some(file) = Self::get(path) {
      return Self::response(path, file);
    }

    if path.starts_with(Self::HASHED) {
      return StatusCode::NOT_FOUND.into_response();
    }

    let Some(file) = Self::get(Self::INDEX) else {
      return StatusCode::NOT_FOUND.into_response();
    };

    let response = Self::response(Self::INDEX, file);

    if path.is_empty() {
      response
    } else {
      ([("x-robots-tag", "noindex")], response).into_response()
    }
  }

  fn response(path: &str, file: EmbeddedFile) -> Response {
    let cache_control = if path.starts_with(Self::HASHED) {
      "public, max-age=31536000, immutable"
    } else {
      "no-cache"
    };

    (
      [
        (header::CACHE_CONTROL, cache_control),
        (header::CONTENT_TYPE, file.metadata.mimetype()),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
      ],
      file.data,
    )
      .into_response()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn documents_are_private() {
    #[track_caller]
    fn case(path: &'static str, robots: Option<&str>) {
      let response = Assets::respond(&Uri::from_static(path));

      let header = |name| {
        response
          .headers()
          .get(name)
          .map(|value: &HeaderValue| value.to_str().unwrap())
      };

      assert_eq!(header("referrer-policy"), Some("no-referrer"));
      assert_eq!(header("x-robots-tag"), robots);
    }

    case("/", None);
    case("/d/foo", Some("noindex"));
  }
}
