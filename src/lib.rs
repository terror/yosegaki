use {
  self::{
    arguments::Arguments, assets::Assets, error::Error, server::Server,
    subcommand::Subcommand,
  },
  axum::{
    Router,
    http::{StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::get,
  },
  clap::Parser,
  rust_embed::{EmbeddedFile, RustEmbed},
  snafu::{ErrorCompat, ResultExt, Snafu},
  std::{
    backtrace::{Backtrace, BacktraceStatus},
    future, io,
    net::{IpAddr, SocketAddr},
    process::ExitCode,
  },
  tokio::{net::TcpListener, runtime::Runtime, signal},
  tower_http::trace::TraceLayer,
  tracing_subscriber::EnvFilter,
};

mod arguments;
mod assets;
mod error;
mod server;
mod subcommand;

type Result<T = (), E = Error> = std::result::Result<T, E>;

pub fn run() -> ExitCode {
  tracing_subscriber::fmt()
    .with_env_filter(EnvFilter::from_default_env())
    .with_writer(io::stderr)
    .init();

  if let Err(error) = Arguments::parse().run() {
    eprintln!("error: {error}");

    for cause in error.iter_chain().skip(1) {
      eprintln!("       └─ {cause}");
    }

    if let Some(backtrace) = ErrorCompat::backtrace(&error)
      && backtrace.status() == BacktraceStatus::Captured
    {
      eprintln!();
      eprintln!("backtrace:");
      eprintln!("{backtrace}");
    }

    return ExitCode::FAILURE;
  }

  ExitCode::SUCCESS
}
