use super::*;

pub(crate) struct Server;

impl Server {
  fn router() -> Router {
    Router::new()
      .route("/health", get(async || "ok"))
      .fallback_service(get(async |uri: Uri| Assets::respond(&uri)))
      .layer(TraceLayer::new_for_http())
  }

  pub(crate) async fn run(address: SocketAddr) -> Result {
    let listener = TcpListener::bind(address)
      .await
      .context(error::BindListener { address })?;

    println!(
      "listening on http://{}",
      listener.local_addr().context(error::ListenerAddress)?,
    );

    axum::serve(listener, Self::router())
      .with_graceful_shutdown(Self::shutdown())
      .await
      .context(error::Serve)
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

    tokio::select! {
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
    tower::ServiceExt,
  };

  #[tokio::test]
  async fn routes() {
    #[track_caller]
    fn check(actual: (StatusCode, String), status: StatusCode, body: &str) {
      assert_eq!(actual, (status, body.into()));
    }

    async fn get(path: &str) -> (StatusCode, String) {
      let response = Server::router()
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

    check(get("/health").await, StatusCode::OK, "ok");
    check(get("/").await, StatusCode::OK, &index);
    check(get("/foo").await, StatusCode::OK, &index);
    check(get("/assets/foo.js").await, StatusCode::NOT_FOUND, "");
  }
}
