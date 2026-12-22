use super::*;

pub(crate) struct Client {
  batch: u64,
  document: LoroDoc,
  pending: BTreeMap<[u8; 8], UpdateStatusCode>,
  presence: EphemeralStore,
  room: String,
  socket: Option<WebSocket<MaybeTlsStream<TcpStream>>>,
}

impl Client {
  const FRAGMENT_SIZE: usize = 240 * 1024;

  pub(crate) fn connect(&mut self, server: &Server) {
    self.open(server);

    self.join(CrdtType::Loro, self.document.oplog_vv().encode());

    let version = self.receive_join();

    self.send_document(&VersionVector::decode(&version).unwrap());

    self.join(CrdtType::LoroEphemeralStore, Vec::new());

    self.receive_join();
  }

  pub(crate) fn delete(&mut self, index: usize, length: usize) {
    let text = self.document.get_text("text");

    let index = index % (text.len_unicode() + 1);

    self.edit(|| {
      text
        .delete(index, length.min(text.len_unicode() - index))
        .unwrap();
    });
  }

  pub(crate) fn disconnect(&mut self) {
    self.socket = None;
  }

  fn edit(&mut self, edit: impl FnOnce()) {
    let before = self.document.oplog_vv();

    edit();

    self.document.commit();

    if self.is_connected() {
      self.send_document(&before);
    }
  }

  pub(crate) fn expect_close(&mut self) {
    let mut socket = self.socket.take().unwrap();

    loop {
      if let Message::Close(frame) = socket.read().unwrap() {
        assert_eq!(u16::from(frame.unwrap().code), 1013);
        break;
      }
    }
  }

  pub(crate) fn expect_rejection(&mut self, server: &Server) {
    self.open(server);

    self.join(CrdtType::Loro, self.document.oplog_vv().encode());

    assert_matches!(
      self.receive(),
      Some(ProtocolMessage::JoinError { message, .. })
        if message == "document not found",
    );

    self.disconnect();
  }

  pub(crate) fn insert(&mut self, index: usize, s: &str) {
    let text = self.document.get_text("text");

    self.edit(|| text.insert(index % (text.len_unicode() + 1), s).unwrap());
  }

  pub(crate) fn is_connected(&self) -> bool {
    self.socket.is_some()
  }

  fn join(&mut self, crdt: CrdtType, version: Vec<u8>) {
    self.send(&ProtocolMessage::JoinRequest {
      auth: Vec::new(),
      crdt,
      room_id: self.room.clone(),
      version,
    });
  }

  pub(crate) fn new() -> Self {
    Self::with_room("foo")
  }

  fn open(&mut self, server: &Server) {
    let (socket, _response) =
      tungstenite::connect(format!("ws://{}/api/sync", server.address()))
        .unwrap();

    if let MaybeTlsStream::Plain(stream) = socket.get_ref() {
      stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .unwrap();
    }

    self.pending.clear();

    self.socket = Some(socket);
  }

  pub(crate) fn presence(&self) -> Vec<String> {
    let mut keys = self.presence.keys();
    keys.sort();
    keys
  }

  pub(crate) fn receive(&mut self) -> Option<ProtocolMessage> {
    loop {
      match self.socket.as_mut().unwrap().read().unwrap() {
        Message::Binary(bytes) => {
          let message = loro_protocol::decode(&bytes).unwrap();

          let (ProtocolMessage::Ack { room_id, .. }
          | ProtocolMessage::DocUpdate { room_id, .. }
          | ProtocolMessage::DocUpdateFragment { room_id, .. }
          | ProtocolMessage::DocUpdateFragmentHeader { room_id, .. }
          | ProtocolMessage::JoinError { room_id, .. }
          | ProtocolMessage::JoinRequest { room_id, .. }
          | ProtocolMessage::JoinResponseOk { room_id, .. }
          | ProtocolMessage::Leave { room_id, .. }
          | ProtocolMessage::RoomError { room_id, .. }) = &message;

          assert_eq!(room_id, &self.room);

          match &message {
            ProtocolMessage::Ack { ref_id, status, .. } => {
              assert_eq!(self.pending.remove(&ref_id.0), Some(*status));
            }
            ProtocolMessage::DocUpdate { crdt, updates, .. } => {
              for update in updates {
                self.receive_update(*crdt, update);
              }
            }
            ProtocolMessage::DocUpdateFragmentHeader {
              crdt,
              fragment_count,
              ..
            } => {
              let update = (0..*fragment_count)
                .flat_map(|_| {
                  let Some(ProtocolMessage::DocUpdateFragment {
                    fragment, ..
                  }) = self.receive()
                  else {
                    panic!("expected fragment");
                  };

                  fragment
                })
                .collect::<Vec<u8>>();

              self.receive_update(*crdt, &update);
            }
            _ => {}
          }

          return Some(message);
        }
        Message::Text(text) => {
          assert_eq!(text.as_str(), "pong");
          return None;
        }
        _ => {}
      }
    }
  }

  fn receive_join(&mut self) -> Vec<u8> {
    loop {
      if let Some(ProtocolMessage::JoinResponseOk { version, .. }) =
        self.receive()
      {
        return version;
      }
    }
  }

  fn receive_update(&self, crdt: CrdtType, update: &[u8]) {
    if crdt == CrdtType::Loro {
      self.document.import(update).unwrap();
    } else {
      self.presence.apply(update).unwrap();
    }
  }

  fn send(&mut self, message: &ProtocolMessage) {
    let bytes = loro_protocol::encode(message).unwrap();

    self
      .socket
      .as_mut()
      .unwrap()
      .send(Message::Binary(bytes.into()))
      .unwrap();
  }

  fn send_document(&mut self, since: &VersionVector) {
    if since.includes_vv(&self.document.oplog_vv()) {
      return;
    }

    let update = self.document.export(ExportMode::updates(since)).unwrap();

    self.send_update(CrdtType::Loro, update, UpdateStatusCode::Ok);
  }

  pub(crate) fn send_update(
    &mut self,
    crdt: CrdtType,
    update: Vec<u8>,
    expected: UpdateStatusCode,
  ) {
    self.batch += 1;

    let batch_id = BatchId(self.batch.to_be_bytes());

    let room_id = self.room.clone();

    self.pending.insert(batch_id.0, expected);

    if update.len() <= Self::FRAGMENT_SIZE {
      self.send(&ProtocolMessage::DocUpdate {
        batch_id,
        crdt,
        room_id,
        updates: vec![update],
      });

      return;
    }

    let fragments = update.chunks(Self::FRAGMENT_SIZE);

    self.send(&ProtocolMessage::DocUpdateFragmentHeader {
      batch_id,
      crdt,
      fragment_count: fragments.len() as u64,
      room_id: room_id.clone(),
      total_size_bytes: update.len() as u64,
    });

    for (index, fragment) in (0..).zip(fragments) {
      self.send(&ProtocolMessage::DocUpdateFragment {
        batch_id,
        crdt,
        fragment: fragment.into(),
        index,
        room_id: room_id.clone(),
      });
    }
  }

  pub(crate) fn set_person(&mut self, color: &str, name: &str) {
    self.set_state(
      "foo",
      HashMap::<String, LoroValue>::from([
        ("color".into(), color.into()),
        ("name".into(), name.into()),
      ]),
    );
  }

  pub(crate) fn set_presence(&mut self, key: &str) {
    self.set_state(key, 0);
  }

  fn set_state(&mut self, key: &str, value: impl Into<LoroValue>) {
    self.presence.set(key, value);

    self.send_update(
      CrdtType::LoroEphemeralStore,
      self.presence.encode(key),
      UpdateStatusCode::Ok,
    );
  }

  pub(crate) fn settle(clients: &mut [Self]) {
    for client in &mut *clients {
      while !client.pending.is_empty() {
        client.receive();
      }
    }

    for client in clients {
      client
        .socket
        .as_mut()
        .unwrap()
        .send(Message::Text("ping".into()))
        .unwrap();

      while client.receive().is_some() {}
    }
  }

  pub(crate) fn text(&self) -> String {
    self.document.get_text("text").to_string()
  }

  pub(crate) fn with_room(room: &str) -> Self {
    Self {
      batch: 0,
      document: LoroDoc::new(),
      pending: BTreeMap::new(),
      presence: EphemeralStore::new(60_000),
      room: room.into(),
      socket: None,
    }
  }
}
