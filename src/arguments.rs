use super::*;

#[derive(Parser)]
#[command(about, version)]
pub(crate) struct Arguments {
  #[command(subcommand)]
  subcommand: Subcommand,
}

impl Arguments {
  pub(crate) fn run(self) -> Result {
    self.subcommand.run()
  }
}
