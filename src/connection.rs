use super::*;

pub(crate) struct Connection {
  fragments: BTreeMap<(Channel, Address), Fragments>,
  memberships: BTreeMap<(Channel, Address), Membership>,
  outbox: Outbox,
  receiver: mpsc::Receiver<Message>,
  resume: Instant,
  rooms: Rooms,
  socket: WebSocket,
  throttle: Arc<Mutex<Throttle>>,
}

impl Connection {
  const IDLE_TIMEOUT: Duration = Duration::from_secs(90);

  const JOIN_COST: usize = 256 * 1024;

  const MAX_MEMBERSHIPS: usize = 4;

  const MESSAGE_COST: usize = 1024;

  const SEND_TIMEOUT: Duration = Duration::from_secs(10);

  fn ack(
    &self,
    crdt: CrdtType,
    ref_id: BatchId,
    room_id: String,
    status: UpdateStatusCode,
  ) {
    self.outbox.send(&ProtocolMessage::Ack {
      crdt,
      ref_id,
      room_id,
      status,
    });
  }

  fn charge(&mut self, cost: usize) {
    self.resume = self
      .throttle
      .lock()
      .unwrap()
      .charge(u32::try_from(cost).unwrap_or(u32::MAX), Instant::now());
  }

  async fn close(&mut self, code: u16, reason: &'static str) {
    self
      .send(Message::Close(Some(CloseFrame {
        code,
        reason: reason.into(),
      })))
      .await;
  }

  async fn handle(&mut self, message: ProtocolMessage) -> Result {
    match message {
      ProtocolMessage::Ack {
        room_id, status, ..
      } => {
        tracing::warn!("client rejected update to `{room_id}`: {status:?}");
      }
      ProtocolMessage::DocUpdate {
        batch_id,
        crdt,
        room_id,
        updates,
      } => {
        self.update(batch_id, crdt, room_id, &updates).await?;
      }
      ProtocolMessage::DocUpdateFragment {
        batch_id,
        crdt,
        fragment,
        index,
        room_id,
      } => {
        let Some(key) = Self::key(crdt, &room_id) else {
          return Ok(());
        };

        let Some(mut fragments) = self
          .fragments
          .remove(&key)
          .filter(|fragments| fragments.batch_id() == batch_id)
        else {
          return Ok(());
        };

        if let Err(status) = fragments.push(index, &fragment) {
          self.ack(crdt, batch_id, room_id, status);
        } else if fragments.is_complete() {
          self
            .update(batch_id, crdt, room_id, &[fragments.finish()])
            .await?;
        } else {
          self.fragments.insert(key, fragments);
        }
      }
      ProtocolMessage::DocUpdateFragmentHeader {
        batch_id,
        crdt,
        room_id,
        total_size_bytes,
        ..
      } => {
        let Some(key) =
          Self::key(crdt, &room_id).filter(|key| self.is_writable(key))
        else {
          self.ack(crdt, batch_id, room_id, UpdateStatusCode::PermissionDenied);
          return Ok(());
        };

        match Fragments::new(batch_id, total_size_bytes) {
          Ok(fragments) => {
            if let Some(replaced) = self.fragments.insert(key, fragments) {
              self.ack(
                crdt,
                replaced.batch_id(),
                room_id,
                UpdateStatusCode::FragmentTimeout,
              );
            }
          }
          Err(status) => self.ack(crdt, batch_id, room_id, status),
        }
      }
      ProtocolMessage::JoinError { .. }
      | ProtocolMessage::JoinResponseOk { .. }
      | ProtocolMessage::RoomError { .. } => {}
      ProtocolMessage::JoinRequest {
        crdt,
        room_id,
        version,
        ..
      } => self.join(crdt, room_id, &version).await,
      ProtocolMessage::Leave { crdt, room_id } => {
        if let Some(key) = Self::key(crdt, &room_id) {
          self.fragments.remove(&key);
          self.memberships.remove(&key);
        }
      }
    }

    Ok(())
  }

  fn is_writable(&self, key: &(Channel, Address)) -> bool {
    key.1.permission() == Permission::Write
      && self.memberships.contains_key(key)
  }

  async fn join(&mut self, crdt: CrdtType, room_id: String, version: &[u8]) {
    let Some(channel) = Channel::from_crdt(crdt) else {
      return self.reject(crdt, "unsupported document type".into(), room_id);
    };

    let address = match room_id.parse::<Address>() {
      Ok(address) => address,
      Err(error) => return self.reject(crdt, error.to_string(), room_id),
    };

    let key = (channel, address);

    if self.memberships.len() >= Self::MAX_MEMBERSHIPS
      && !self.memberships.contains_key(&key)
    {
      return self.reject(crdt, "too many open documents".into(), room_id);
    }

    self.charge(Self::JOIN_COST);

    let cell = match self.rooms.get(&key.1).await {
      Ok(Some(cell)) => cell,
      Ok(None) => {
        return self.reject(crdt, "document not found".into(), room_id);
      }
      Err(error) => {
        tracing::error!(
          "{error}: {:?}",
          ErrorCompat::iter_chain(&error).last()
        );
        return self.reject(crdt, "failed to load document".into(), room_id);
      }
    };

    self.memberships.remove(&key);

    let Some(membership) =
      Membership::new(key.1.clone(), cell, channel, &self.outbox, version)
    else {
      return self.reject(crdt, "document not found".into(), room_id);
    };

    self.memberships.insert(key, membership);
  }

  fn key(crdt: CrdtType, room_id: &str) -> Option<(Channel, Address)> {
    Some((Channel::from_crdt(crdt)?, room_id.parse().ok()?))
  }

  pub(crate) fn new(
    rooms: Rooms,
    socket: WebSocket,
    throttle: Arc<Mutex<Throttle>>,
  ) -> Self {
    let (outbox, receiver) = Outbox::new();

    Self {
      fragments: BTreeMap::new(),
      memberships: BTreeMap::new(),
      outbox,
      receiver,
      resume: Instant::now(),
      rooms,
      socket,
      throttle,
    }
  }

  fn reject(&self, crdt: CrdtType, message: String, room_id: String) {
    self.outbox.send(&ProtocolMessage::JoinError {
      app_code: None,
      code: JoinErrorCode::Unknown,
      crdt,
      message,
      receiver_version: None,
      room_id,
    });
  }

  pub(crate) async fn run(mut self) {
    let mut deadline = Instant::now() + Self::IDLE_TIMEOUT;

    loop {
      let resume = self.resume;

      let socket = &mut self.socket;

      let message = select! {
        () = self.outbox.closed() => {
          return self.close(close_code::AGAIN, "reconnect").await;
        }
        () = sleep_until(deadline) => return,
        Some(message) = self.receiver.recv() => {
          if self.send(message).await {
            continue;
          }

          return;
        }
        message = async {
          sleep_until(resume).await;
          socket.recv().await
        } => message,
      };

      if let Some(Ok(message)) = &message {
        let size = match message {
          Message::Binary(bytes) => bytes.len(),
          Message::Text(text) => text.len(),
          Message::Close(_) | Message::Ping(_) | Message::Pong(_) => 0,
        };

        self.charge(size.max(Self::MESSAGE_COST));
      }

      deadline = self.resume.max(Instant::now()) + Self::IDLE_TIMEOUT;

      match message {
        Some(Ok(Message::Binary(bytes))) => match Frame::decode(&bytes) {
          Ok(message) => {
            if let Err(error) = self.handle(message).await {
              tracing::error!("{error}");
              return self.close(close_code::RESTART, "server error").await;
            }
          }
          Err(message) => {
            tracing::warn!("failed to decode message: {message}");
            return self.close(close_code::POLICY, "invalid message").await;
          }
        },
        Some(Ok(Message::Text(text))) => {
          if text.as_str() == "ping" {
            self.outbox.send_frame(Message::Text("pong".into()));
          }
        }
        Some(Ok(Message::Close(_) | Message::Ping(_) | Message::Pong(_))) => {}
        Some(Err(_)) | None => return,
      }
    }
  }

  async fn send(&mut self, message: Message) -> bool {
    matches!(
      timeout(Self::SEND_TIMEOUT, self.socket.send(message)).await,
      Ok(Ok(())),
    )
  }

  async fn update(
    &mut self,
    batch_id: BatchId,
    crdt: CrdtType,
    room_id: String,
    updates: &[Vec<u8>],
  ) -> Result {
    let membership = Self::key(crdt, &room_id)
      .filter(|key| self.is_writable(key))
      .and_then(|key| Some((key.0, self.memberships.get(&key)?)));

    if let Some((channel, membership)) = membership {
      return membership
        .room()
        .update(batch_id, channel, &self.outbox, updates)
        .await;
    }

    self.ack(crdt, batch_id, room_id, UpdateStatusCode::PermissionDenied);

    Ok(())
  }
}
