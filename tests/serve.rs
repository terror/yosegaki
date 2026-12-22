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
fn connections_are_limited() {
  let server = Server::with_arguments(&["--connection-limit", "1"]);

  let connect =
    || tungstenite::connect(format!("ws://{}/api/sync", server.address()));

  let _connection = connect().unwrap();

  let tungstenite::Error::Http(response) = connect().unwrap_err() else {
    panic!("expected HTTP error");
  };

  assert_eq!(response.status(), 429);
}

#[test]
fn health() {
  let server = Server::new();

  let body = ureq::get(format!("http://{}/health", server.address()))
    .call()
    .unwrap()
    .body_mut()
    .read_to_string()
    .unwrap();

  assert_eq!(body, "ok");
}

#[test]
fn people() {
  let server = Server::new();

  let mut client = Client::new();

  client.connect(&server);

  client.set_person("bar", "baz");

  Client::settle(slice::from_mut(&mut client));

  let body = ureq::get(format!(
    "http://{}/api/people?id=foo&id=bar",
    server.address(),
  ))
  .call()
  .unwrap()
  .body_mut()
  .read_to_string()
  .unwrap();

  assert_eq!(body, r#"{"foo":[{"color":"bar","name":"baz"}]}"#);
}

#[cfg(unix)]
#[test]
fn terminates_with_open_connections() {
  let mut server = Server::new();

  let mut client = Client::new();

  client.connect(&server);

  assert!(server.terminate().success());
}
