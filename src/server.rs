use super::*;

pub(crate) struct Server;

impl Server {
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

  fn router(rooms: Rooms) -> Router {
    Router::new()
      .route(
        "/api/people",
        get(async |State(rooms): State<Rooms>, Query(query)| {
          Self::people(&rooms, query)
            .map(Json)
            .map_err(|error| (StatusCode::BAD_REQUEST, error.to_string()))
        }),
      )
      .route(
        "/api/sync",
        get(
          async |State(rooms): State<Rooms>, upgrade: WebSocketUpgrade| {
            upgrade
              .max_message_size(MAX_MESSAGE_SIZE)
              .on_upgrade(|socket| Connection::new(rooms, socket).run())
          },
        ),
      )
      .route("/health", get(async || "ok"))
      .fallback_service(get(async |uri: Uri| Assets::respond(&uri)))
      .layer(CompressionLayer::new())
      .layer(TraceLayer::new_for_http())
      .with_state(rooms)
  }

  pub(crate) async fn run(address: SocketAddr, database: &Utf8Path) -> Result {
    let listener = TcpListener::bind(address)
      .await
      .context(error::BindListener { address })?;

    let (storage, task) = Storage::open(database)?;

    println!(
      "listening on http://{}",
      listener.local_addr().context(error::ListenerAddress)?,
    );

    let server = axum::serve(listener, Self::router(Rooms::new(storage)))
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
        Storage::open(Utf8Path::from_path(&database).unwrap()).unwrap();

      let response = Server::router(Rooms::new(storage))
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
