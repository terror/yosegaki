use super::*;

#[test]
fn address_in_use() {
  let listener = TcpListener::bind("127.0.0.1:0").unwrap();

  let address = listener.local_addr().unwrap();

  let output = Command::new(env!("CARGO_BIN_EXE_yosegaki"))
    .args(["serve", "--port", &address.port().to_string()])
    .env_remove("RUST_BACKTRACE")
    .output()
    .unwrap();

  assert!(!output.status.success());

  assert_eq!(
    String::from_utf8(output.stderr).unwrap(),
    format!(
      "error: failed to bind listener to `{address}`\n       └─ {}\n",
      TcpListener::bind(address).unwrap_err(),
    ),
  );
}

#[test]
fn health() {
  let mut child = Command::new(env!("CARGO_BIN_EXE_yosegaki"))
    .args(["serve", "--port", "0"])
    .stdout(Stdio::piped())
    .spawn()
    .unwrap();

  let line = BufReader::new(child.stdout.take().unwrap())
    .lines()
    .next()
    .unwrap()
    .unwrap();

  let body = line.strip_prefix("listening on ").map(|url| {
    ureq::get(format!("{url}/health"))
      .call()
      .unwrap()
      .body_mut()
      .read_to_string()
      .unwrap()
  });

  child.kill().unwrap();

  child.wait().unwrap();

  assert_eq!(body.as_deref(), Some("ok"));
}
