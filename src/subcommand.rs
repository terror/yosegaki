use super::*;

mod serve;

#[derive(clap::Subcommand)]
pub(crate) enum Subcommand {
  #[command(about = "Run the web server")]
  Serve(serve::Serve),
}

impl Subcommand {
  pub(crate) fn run(self) -> Result {
    match self {
      Self::Serve(serve) => serve.run(),
    }
  }
}
