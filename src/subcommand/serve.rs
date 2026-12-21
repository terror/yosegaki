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
  #[arg(default_value_t = 8080, env = "PORT", help = "Listen on <PORT>", long)]
  port: u16,
}

impl Serve {
  pub(crate) fn run(self) -> Result {
    Runtime::new()
      .context(error::Runtime)?
      .block_on(Server::run(SocketAddr::new(self.address, self.port)))
  }
}
