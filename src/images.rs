use super::*;

pub(crate) struct Images;

impl Images {
  const MAX_SIZE: usize = 10 * 1024 * 1024;

  pub(crate) async fn get(rooms: &Rooms, id: &str) -> Response {
    let Ok(id) = id.parse::<ImageId>() else {
      return StatusCode::NOT_FOUND.into_response();
    };

    let image = match rooms.storage().image(id).await {
      Ok(image) => image,
      Err(error) => return Self::internal(&error),
    };

    let Some((ty, image)) =
      image.and_then(|image| Some((ImageType::detect(&image)?, image)))
    else {
      return StatusCode::NOT_FOUND.into_response();
    };

    (
      [
        (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        (
          header::CONTENT_SECURITY_POLICY,
          "default-src 'none'; sandbox",
        ),
        (header::CONTENT_TYPE, ty.mime()),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (HeaderName::from_static("x-robots-tag"), "noindex"),
      ],
      image,
    )
      .into_response()
  }

  fn internal(error: &Error) -> Response {
    tracing::error!("{error}");
    StatusCode::INTERNAL_SERVER_ERROR.into_response()
  }

  pub(crate) async fn post(
    rooms: &Rooms,
    throttle: &Mutex<Throttle>,
    room: &str,
    body: Body,
  ) -> Response {
    let Ok(image) = body::to_bytes(body, Self::MAX_SIZE).await else {
      return StatusCode::PAYLOAD_TOO_LARGE.into_response();
    };

    let Some(room) = room
      .parse::<RoomId>()
      .ok()
      .filter(|room| rooms.is_loaded(room))
    else {
      return StatusCode::NOT_FOUND.into_response();
    };

    if ImageType::detect(&image).is_none() {
      return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
    }

    let resume = throttle.lock().unwrap().charge(
      u32::try_from(image.len()).unwrap_or(u32::MAX),
      Instant::now(),
    );

    sleep_until(resume).await;

    if rooms.storage().is_full() {
      return StatusCode::INSUFFICIENT_STORAGE.into_response();
    }

    match rooms.storage().insert_image(image.into(), room).await {
      Ok(Some(id)) => format!("{}{id}", ImageId::PATH).into_response(),
      Ok(None) => StatusCode::NOT_FOUND.into_response(),
      Err(error) => Self::internal(&error),
    }
  }
}

#[cfg(test)]
mod tests {
  use {super::*, tempfile::TempDir};

  #[tokio::test]
  async fn post() {
    let directory = TempDir::new().unwrap();

    let path = directory.path().join("foo.redb");

    let image = [b"GIF89a".as_slice(), &[0; 1024]].concat();

    let (storage, _task) = Storage::open(
      Utf8Path::from_path(&path).unwrap(),
      image.len().try_into().unwrap(),
    )
    .unwrap();

    let rooms = Rooms::new(storage);

    let throttle = Mutex::new(Throttle::new(Instant::now()));

    let post = async |room, image: &[u8]| {
      Images::post(&rooms, &throttle, room, Body::from(image.to_vec()))
        .await
        .status()
    };

    assert_eq!(post("foo", &image).await, StatusCode::NOT_FOUND);

    let _room = rooms.get(&"foo".parse().unwrap()).await.unwrap();

    assert_eq!(
      post("foo", b"<svg>").await,
      StatusCode::UNSUPPORTED_MEDIA_TYPE,
    );
    assert_eq!(
      post("foo", &vec![0; Images::MAX_SIZE + 1]).await,
      StatusCode::PAYLOAD_TOO_LARGE,
    );
    assert_eq!(post("v/foo", &image).await, StatusCode::NOT_FOUND);
    assert_eq!(post("foo", &image).await, StatusCode::OK);
    assert_eq!(post("foo", &image).await, StatusCode::INSUFFICIENT_STORAGE);
  }
}
