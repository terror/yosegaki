use super::*;

pub(crate) struct Server {
  address: String,
  arguments: &'static [&'static str],
  child: Child,
  directory: TempDir,
}

impl Server {
  pub(crate) fn address(&self) -> &str {
    &self.address
  }

  pub(crate) fn delete(&self, path: &str) -> u16 {
    ureq::delete(self.url(path))
      .call()
      .map_or_else(Self::error_status, |response| response.status().as_u16())
  }

  fn error_status(error: ureq::Error) -> u16 {
    let ureq::Error::StatusCode(status) = error else {
      panic!("{error}");
    };

    status
  }

  pub(crate) fn get(&self, path: &str) -> u16 {
    ureq::get(self.url(path))
      .call()
      .map_or_else(Self::error_status, |response| response.status().as_u16())
  }

  pub(crate) fn new() -> Self {
    Self::with_arguments(&[])
  }

  pub(crate) fn restart(&mut self) {
    self.child.kill().unwrap();
    self.child.wait().unwrap();

    (self.address, self.child) = Self::spawn(self.arguments, &self.directory);
  }

  fn spawn(
    arguments: &'static [&'static str],
    directory: &TempDir,
  ) -> (String, Child) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_yosegaki"))
      .args(["serve", "--port", "0"])
      .args(arguments)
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

  pub(crate) fn upload(
    &self,
    room: &str,
    image: &[u8],
  ) -> Result<String, ureq::Error> {
    ureq::post(format!("http://{}/api/images/{room}", self.address))
      .send(image)?
      .body_mut()
      .read_to_string()
  }

  fn url(&self, path: &str) -> String {
    format!("http://{}{path}", self.address)
  }

  pub(crate) fn view(&self, room: &str) -> Result<String, ureq::Error> {
    ureq::post(format!("http://{}/api/view/{room}", self.address))
      .send_empty()?
      .body_mut()
      .read_to_string()
  }

  pub(crate) fn with_arguments(arguments: &'static [&'static str]) -> Self {
    let directory = TempDir::new().unwrap();

    let (address, child) = Self::spawn(arguments, &directory);

    Self {
      address,
      arguments,
      child,
      directory,
    }
  }
}

impl Drop for Server {
  fn drop(&mut self) {
    self.child.kill().unwrap();
    self.child.wait().unwrap();
  }
}
