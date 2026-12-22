use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum Error {
  #[snafu(display("failed to bind listener to `{address}`"))]
  BindListener {
    address: SocketAddr,
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("failed to export room `{room}`"))]
  ExportRoom {
    backtrace: Option<Backtrace>,
    room: RoomId,
    source: LoroEncodeError,
  },
  #[snafu(display("failed to get listener address"))]
  ListenerAddress {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("failed to load room `{room}`"))]
  LoadRoom {
    backtrace: Option<Backtrace>,
    room: RoomId,
    source: LoroError,
  },
  #[snafu(display("failed to open database at `{path}`"))]
  OpenDatabase {
    backtrace: Option<Backtrace>,
    path: Utf8PathBuf,
    source: redb::DatabaseError,
  },
  #[snafu(display("failed to read database"))]
  ReadDatabase {
    backtrace: Option<Backtrace>,
    source: redb::Error,
  },
  #[snafu(display("failed to start async runtime"))]
  Runtime {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("failed to serve requests"))]
  Serve {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("storage closed"))]
  StorageClosed { backtrace: Option<Backtrace> },
  #[snafu(display("storage task failed"))]
  StorageTask {
    backtrace: Option<Backtrace>,
    source: JoinError,
  },
  #[snafu(display("failed to write to database"))]
  WriteDatabase {
    backtrace: Option<Backtrace>,
    source: redb::Error,
  },
}
