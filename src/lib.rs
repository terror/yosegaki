use {
  self::{
    arguments::Arguments, assets::Assets, channel::Channel,
    completion::Completion, connection::Connection, error::Error,
    fragments::Fragments, frame::Frame, membership::Membership, outbox::Outbox,
    person::Person, presence::Presence, request::Request, room::Room,
    room_id::RoomId, room_id_error::RoomIdError, rooms::Rooms, server::Server,
    storage::Storage, subcommand::Subcommand,
  },
  axum::{
    Json, Router,
    extract::{
      Query, State,
      ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade, close_code},
    },
    http::{StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::get,
  },
  camino::{Utf8Path, Utf8PathBuf},
  clap::{Parser, ValueHint},
  loro::{
    ExportMode, LoroDoc, LoroEncodeError, LoroError, LoroValue, Subscription,
    VersionVector,
    awareness::{EphemeralEventTrigger, EphemeralStore},
  },
  loro_protocol::{
    BatchId, BytesReader, CrdtType, JoinErrorCode, MAX_MESSAGE_SIZE,
    MessageType, Permission, ProtocolMessage, UpdateStatusCode,
  },
  redb::{Database, ReadableTable, TableDefinition},
  rust_embed::{EmbeddedFile, RustEmbed},
  serde::Serialize,
  snafu::{ErrorCompat, OptionExt, ResultExt, Snafu, ensure},
  std::{
    backtrace::{Backtrace, BacktraceStatus},
    collections::{BTreeMap, BTreeSet},
    fmt::{self, Display, Formatter},
    future, io, iter,
    net::{IpAddr, SocketAddr},
    process::ExitCode,
    str::FromStr,
    sync::{
      Arc, Mutex, Weak,
      atomic::{self, AtomicU64},
    },
    time::Duration,
  },
  tokio::{
    net::TcpListener,
    runtime::Runtime,
    select, signal,
    sync::{
      Notify, OnceCell,
      mpsc::{self, Permit},
      oneshot,
    },
    task::{self, JoinError, JoinHandle},
    time::{Instant, sleep_until, timeout},
  },
  tower_http::{compression::CompressionLayer, trace::TraceLayer},
  tracing_subscriber::EnvFilter,
};

#[cfg(test)]
use {loro_protocol::BytesWriter, std::collections::HashMap};

mod arguments;
mod assets;
mod channel;
mod completion;
mod connection;
mod error;
mod fragments;
mod frame;
mod membership;
mod outbox;
mod person;
mod presence;
mod request;
mod room;
mod room_id;
mod room_id_error;
mod rooms;
mod server;
mod storage;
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
