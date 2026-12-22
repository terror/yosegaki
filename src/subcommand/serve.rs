use super::*;

#[derive(Parser)]
pub(crate) struct Serve {
  #[arg(
    default_value = "127.0.0.1",
    env = "YOSEGAKI_ADDRESS",
    help = "Listen on <ADDRESS>",
    long
  )]
  address: IpAddr,
  #[arg(
    env = "YOSEGAKI_CLIENT_ADDRESS_HEADER",
    help = "Read client addresses from <HEADER>, which a trusted proxy must set",
    long,
    value_name = "HEADER"
  )]
  client_address_header: Option<HeaderName>,
  #[arg(
    default_value_t = 1000,
    env = "YOSEGAKI_CONNECTION_LIMIT",
    help = "Allow at most <COUNT> connections",
    long,
    value_name = "COUNT"
  )]
  connection_limit: usize,
  #[arg(
    default_value = "yosegaki.redb",
    env = "YOSEGAKI_DATABASE",
    help = "Store documents in <DATABASE>",
    long,
    value_hint = ValueHint::FilePath
  )]
  database: Utf8PathBuf,
  #[arg(default_value_t = 8080, env = "PORT", help = "Listen on <PORT>", long)]
  port: u16,
  #[arg(
    default_value_t = 1024,
    env = "YOSEGAKI_STORAGE_LIMIT",
    help = "Stop saving changes once documents take up <MEBIBYTES>",
    long,
    value_name = "MEBIBYTES"
  )]
  storage_limit: u32,
}

impl Serve {
  pub(crate) fn run(self) -> Result {
    Runtime::new()
      .context(error::Runtime)?
      .block_on(Server::run(
        SocketAddr::new(self.address, self.port),
        Clients::new(self.client_address_header, self.connection_limit),
        &self.database,
        u64::from(self.storage_limit) * 1024 * 1024,
      ))
  }
}
