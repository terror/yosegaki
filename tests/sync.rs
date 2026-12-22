use super::*;

#[derive(Clone, Debug)]
enum Action {
  Connect,
  Delete { index: usize, length: usize },
  Disconnect,
  Insert { index: usize, s: &'static str },
  Restart,
}

impl Action {
  fn strategy() -> impl Strategy<Value = Self> {
    prop_oneof![
      2 => Just(Self::Connect),
      4 => (any::<usize>(), 0..10usize)
        .prop_map(|(index, length)| Self::Delete { index, length }),
      1 => Just(Self::Disconnect),
      8 => (any::<usize>(), prop::sample::select(vec!["foo", "\n", "🦀é"]))
        .prop_map(|(index, s)| Self::Insert { index, s }),
      1 => Just(Self::Restart),
    ]
  }
}

proptest! {
  #![proptest_config(ProptestConfig {
    cases: 32,
    failure_persistence: None,
    ..ProptestConfig::default()
  })]

  #[test]
  fn clients_converge(
    actions in prop::collection::vec((0..3usize, Action::strategy()), 0..60),
  ) {
    let mut server = Server::new();

    let mut clients = [Client::new(), Client::new(), Client::new()];

    for (i, action) in actions {
      match action {
        Action::Connect => {
          if !clients[i].is_connected() {
            clients[i].connect(&server);
          }
        }
        Action::Delete { index, length } => clients[i].delete(index, length),
        Action::Disconnect => clients[i].disconnect(),
        Action::Insert { index, s } => clients[i].insert(index, s),
        Action::Restart => {
          server.restart();

          for client in &mut clients {
            client.disconnect();
          }
        }
      }
    }

    for client in &mut clients {
      if !client.is_connected() {
        client.connect(&server);
      }
    }

    Client::settle(&mut clients);

    server.restart();

    let mut fresh = Client::new();

    fresh.connect(&server);

    Client::settle(std::slice::from_mut(&mut fresh));

    for client in &clients {
      prop_assert_eq!(client.text(), fresh.text());
    }
  }
}

#[test]
fn compaction_preserves_document() {
  let mut server = Server::new();

  let mut clients = [Client::new()];

  clients[0].connect(&server);

  for _ in 0..200 {
    clients[0].insert(0, "foo");
  }

  Client::settle(&mut clients);

  for _ in 0..2 {
    server.restart();

    clients[0] = Client::new();

    clients[0].connect(&server);

    Client::settle(&mut clients);

    assert_eq!(clients[0].text(), "foo".repeat(200));
  }
}

#[test]
fn invalid_update_is_rejected() {
  let server = Server::new();

  let mut clients = [Client::new()];

  clients[0].connect(&server);

  clients[0].send_update(
    CrdtType::Loro,
    b"foo".into(),
    UpdateStatusCode::InvalidUpdate,
  );

  Client::settle(&mut clients);
}

#[test]
fn large_updates_are_fragmented() {
  let server = Server::new();

  let mut clients = [Client::new(), Client::new()];

  let text = (0..100_000u32)
    .map(|i| i.wrapping_mul(2_654_435_761).to_string())
    .collect::<String>();

  for client in &mut clients {
    client.connect(&server);
  }

  clients[0].insert(0, &text);

  Client::settle(&mut clients);

  assert_eq!(clients[1].text(), text);

  let mut fresh = Client::new();

  fresh.connect(&server);

  Client::settle(std::slice::from_mut(&mut fresh));

  assert_eq!(fresh.text(), text);
}

#[test]
fn malformed_message_closes_connection() {
  let server = Server::new();

  let (mut socket, _response) =
    tungstenite::connect(format!("ws://{}/api/sync", server.address()))
      .unwrap();

  socket
    .send(Message::Binary(b"foo".to_vec().into()))
    .unwrap();

  let Message::Close(Some(frame)) = socket.read().unwrap() else {
    panic!("expected close");
  };

  assert_eq!(u16::from(frame.code), 1008);
  assert_eq!(frame.reason.as_str(), "invalid message");
}

#[test]
fn presence_is_removed_on_disconnect() {
  let server = Server::new();

  let mut clients = [Client::new(), Client::new()];

  for client in &mut clients {
    client.connect(&server);
  }

  clients[0].set_presence("foo");

  Client::settle(&mut clients);

  assert_eq!(clients[1].presence(), ["foo"]);

  clients[0].disconnect();

  while !clients[1].presence().is_empty() {
    clients[1].receive();
  }
}

#[test]
fn unknown_view_is_rejected() {
  let server = Server::new();

  let mut client = Client::with_room("v/foo");

  client.open(&server);

  client.join(CrdtType::Loro, Vec::new());

  assert_matches!(
    client.receive(),
    Some(ProtocolMessage::JoinError { message, .. })
      if message == "document not found",
  );
}

#[test]
fn viewers_cannot_write() {
  let mut server = Server::new();

  assert_matches!(server.view("foo"), Err(ureq::Error::StatusCode(404)));

  let mut editor = Client::new();

  editor.connect(&server);

  let view = server.view("foo").unwrap();

  assert_eq!(server.view("foo").unwrap(), view);

  server.restart();

  let mut clients = [editor, Client::with_room(&view)];

  for client in &mut clients {
    client.connect(&server);
  }

  clients[0].insert(0, "foo");
  clients[0].set_presence("foo");

  let document = LoroDoc::new();

  document
    .get_text("text")
    .insert(0, &"bar".repeat(100_000))
    .unwrap();

  let updates = [
    (CrdtType::Loro, b"foo".to_vec()),
    (
      CrdtType::Loro,
      document.export(ExportMode::all_updates()).unwrap(),
    ),
    (CrdtType::Loro, vec![0; 300 * 1024]),
    (CrdtType::LoroEphemeralStore, b"foo".to_vec()),
  ];

  for (crdt, update) in updates {
    clients[1].send_update(crdt, update, UpdateStatusCode::PermissionDenied);
  }

  Client::settle(&mut clients);

  clients[1].disconnect();

  clients[0].insert(0, "bar");

  Client::settle(&mut clients[..1]);

  clients[1].connect(&server);

  Client::settle(&mut clients);

  for client in clients {
    assert_eq!(client.text(), "barfoo");
    assert_eq!(client.presence(), ["foo"]);
  }
}
