use super::*;

pub(crate) struct Server;

impl Server {
  async fn document(rooms: &Rooms, address: String) -> StatusCode {
    let Ok(address) = address.parse::<Address>() else {
      return StatusCode::BAD_REQUEST;
    };

    match rooms.storage().is_gone(address).await {
      Ok(false) => StatusCode::NO_CONTENT,
      Ok(true) => StatusCode::GONE,
      Err(error) => Self::internal(&error),
    }
  }

  fn internal(error: &Error) -> StatusCode {
    tracing::error!("{error}");
    StatusCode::INTERNAL_SERVER_ERROR
  }

  fn people(
    rooms: &Rooms,
    query: Vec<(String, String)>,
  ) -> Result<BTreeMap<String, BTreeSet<Person>>, RoomIdError> {
    let ids = query
      .into_iter()
      .map(|(_key, id)| id.parse::<RoomId>())
      .collect::<Result<BTreeSet<RoomId>, RoomIdError>>()?;

    Ok(
      ids
        .into_iter()
        .filter_map(|id| Some((id.to_string(), rooms.people(&id)?)))
        .collect(),
    )
  }

  async fn remove<F: Future<Output = Result<bool>> + Send + 'static>(
    id: String,
    remove: impl FnOnce(RoomId) -> F,
  ) -> StatusCode {
    let Ok(id) = id.parse::<RoomId>() else {
      return StatusCode::BAD_REQUEST;
    };

    match task::spawn(remove(id)).await {
      Ok(Ok(true)) => StatusCode::NO_CONTENT,
      Ok(Ok(false)) => StatusCode::NOT_FOUND,
      Ok(Err(error)) => Self::internal(&error),
      Err(error) => {
        tracing::error!("{error}");
        StatusCode::INTERNAL_SERVER_ERROR
      }
    }
  }

  fn router(context: Context) -> Router {
    Router::new()
      .route(
        "/api/documents/{*address}",
        get(async |State(context): State<Context>, Path(address)| {
          Self::document(&context.rooms, address).await
        })
        .delete(async |State(context): State<Context>, Path(id)| {
          Self::remove(id, |id| context.rooms.delete(id)).await
        }),
      )
      .route(
        "/api/images/{room}",
        post(
          async |State(Context { clients, rooms }): State<Context>,
                 ConnectInfo(peer): ConnectInfo<SocketAddr>,
                 Path(room): Path<String>,
                 headers: HeaderMap,
                 body: Body| {
            match clients.connect(&headers, peer.ip()) {
              Some(throttle) => {
                Images::post(&rooms, &throttle, &room, body).await
              }
              None => StatusCode::TOO_MANY_REQUESTS.into_response(),
            }
          },
        ),
      )
      .route(
        "/api/people",
        get(async |State(context): State<Context>, Query(query)| {
          Self::people(&context.rooms, query)
            .map(Json)
            .map_err(|error| (StatusCode::BAD_REQUEST, error.to_string()))
        }),
      )
      .route(
        "/api/sync",
        get(
          async |State(Context { clients, rooms }): State<Context>,
                 ConnectInfo(peer): ConnectInfo<SocketAddr>,
                 headers: HeaderMap,
                 upgrade: WebSocketUpgrade| {
            match clients.connect(&headers, peer.ip()) {
              Some(throttle) => {
                upgrade.max_message_size(MAX_MESSAGE_SIZE).on_upgrade(
                  |socket| Connection::new(rooms, socket, throttle).run(),
                )
              }
              None => StatusCode::TOO_MANY_REQUESTS.into_response(),
            }
          },
        ),
      )
      .route(
        "/api/view/{id}",
        post(async |State(context): State<Context>, Path(id)| {
          Self::view(&context.rooms, id).await
        })
        .delete(async |State(context): State<Context>, Path(id)| {
          Self::remove(id, |id| context.rooms.hide(id)).await
        }),
      )
      .route("/health", get(async || "ok"))
      .route(
        "/images/{id}",
        get(
          async |State(context): State<Context>, Path(id): Path<String>| {
            Images::get(&context.rooms, &id).await
          },
        ),
      )
      .fallback_service(get(async |uri: Uri| Assets::respond(&uri)))
      .layer(CompressionLayer::new())
      .layer(TraceLayer::new_for_http())
      .with_state(context)
  }

  pub(crate) async fn run(
    address: SocketAddr,
    clients: Clients,
    database: &Utf8Path,
    storage_limit: u64,
  ) -> Result {
    let listener = TcpListener::bind(address)
      .await
      .context(error::BindListener { address })?;

    let (storage, task) = Storage::open(database, storage_limit)?;

    println!(
      "listening on http://{}",
      listener.local_addr().context(error::ListenerAddress)?,
    );

    let router = Self::router(Context {
      clients,
      rooms: Rooms::new(storage),
    });

    let server = axum::serve(
      listener,
      router.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(Self::shutdown());

    select! {
      result = server => result.context(error::Serve),
      result = task => result.context(error::StorageTask)?,
    }
  }

  async fn shutdown() {
    let interrupt = async {
      if signal::ctrl_c().await.is_err() {
        future::pending::<()>().await;
      }
    };

    #[cfg(unix)]
    let terminate = async {
      match signal::unix::signal(signal::unix::SignalKind::terminate()) {
        Ok(mut signal) => {
          signal.recv().await;
        }
        Err(_) => future::pending().await,
      }
    };

    #[cfg(not(unix))]
    let terminate = future::pending::<()>();

    select! {
      () = interrupt => {}
      () = terminate => {}
    }
  }

  async fn view(rooms: &Rooms, id: String) -> Result<String, StatusCode> {
    let id = id
      .parse::<RoomId>()
      .map_err(|_error| StatusCode::BAD_REQUEST)?;

    match rooms.view(id).await {
      Ok(Some(address)) => Ok(address.to_string()),
      Ok(None) => Err(StatusCode::NOT_FOUND),
      Err(error) => Err(Self::internal(&error)),
    }
  }
}

#[cfg(test)]
mod tests {
  use {
    super::*,
    axum::{
      body::{self, Body},
      http::Request,
    },
    tempfile::TempDir,
    tower::ServiceExt,
  };

  #[tokio::test]
  async fn routes() {
    #[track_caller]
    fn check(actual: (StatusCode, String), status: StatusCode, body: &str) {
      assert_eq!(actual, (status, body.into()));
    }

    async fn get(path: &str) -> (StatusCode, String) {
      let directory = TempDir::new().unwrap();

      let database = directory.path().join("foo.redb");

      let (storage, _task) =
        Storage::open(Utf8Path::from_path(&database).unwrap(), 0).unwrap();

      let response = Server::router(Context {
        clients: Clients::new(None, 0),
        rooms: Rooms::new(storage),
      })
      .oneshot(Request::get(path).body(Body::empty()).unwrap())
      .await
      .unwrap();

      let status = response.status();

      let body = body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();

      (status, String::from_utf8(body.into()).unwrap())
    }

    let index = std::fs::read_to_string("www/dist/index.html").unwrap();
    let worker = std::fs::read_to_string("www/dist/sw.js").unwrap();

    check(get("/health").await, StatusCode::OK, "ok");
    check(get("/api/people?id=foo").await, StatusCode::OK, "{}");
    check(
      get("/api/people?id=").await,
      StatusCode::BAD_REQUEST,
      &RoomIdError::Empty.to_string(),
    );
    check(get("/").await, StatusCode::OK, &index);
    check(get("/foo").await, StatusCode::OK, &index);
    check(get("/sw.js").await, StatusCode::OK, &worker);
    check(get("/assets/foo.js").await, StatusCode::NOT_FOUND, "");
  }
}
