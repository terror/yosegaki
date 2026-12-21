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

    match Self::get(Self::INDEX) {
      Some(file) => Self::response(Self::INDEX, file),
      None => StatusCode::NOT_FOUND.into_response(),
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
      ],
      file.data,
    )
      .into_response()
  }
}
