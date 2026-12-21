use super::*;

pub(crate) struct Server {
  address: String,
  child: Child,
  directory: TempDir,
}

impl Server {
  pub(crate) fn address(&self) -> &str {
    &self.address
  }

  pub(crate) fn new() -> Self {
    let directory = TempDir::new().unwrap();

    let (address, child) = Self::spawn(&directory);

    Self {
      address,
      child,
      directory,
    }
  }

  pub(crate) fn restart(&mut self) {
    self.child.kill().unwrap();
    self.child.wait().unwrap();

    (self.address, self.child) = Self::spawn(&self.directory);
  }

  fn spawn(directory: &TempDir) -> (String, Child) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_yosegaki"))
      .args(["serve", "--port", "0"])
      .current_dir(directory.path())
      .stdout(Stdio::piped())
      .spawn()
      .unwrap();

    let line = BufReader::new(child.stdout.take().unwrap())
      .lines()
      .next()
      .unwrap()
      .unwrap();

    let address = line.strip_prefix("listening on http://").unwrap();

    (address.into(), child)
  }

  #[cfg(unix)]
  pub(crate) fn terminate(&mut self) -> ExitStatus {
    let status = Command::new("kill")
      .arg(self.child.id().to_string())
      .status()
      .unwrap();

    assert!(status.success());

    self.child.wait().unwrap()
  }
}

impl Drop for Server {
  fn drop(&mut self) {
    self.child.kill().unwrap();
    self.child.wait().unwrap();
  }
}
