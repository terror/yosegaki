use super::*;

#[derive(Clone)]
pub(crate) struct Outbox {
  closed: Arc<Notify>,
  id: u64,
  sender: mpsc::Sender<Message>,
}

impl Outbox {
  const CAPACITY: usize = 1024;

  pub(crate) fn close(&self) {
    self.closed.notify_one();
  }

  pub(crate) async fn closed(&self) {
    self.closed.notified().await;
  }

  pub(crate) fn id(&self) -> u64 {
    self.id
  }

  pub(crate) fn new() -> (Self, mpsc::Receiver<Message>) {
    static NEXT_ID: AtomicU64 = AtomicU64::new(0);

    let (sender, receiver) = mpsc::channel(Self::CAPACITY);

    (
      Self {
        closed: Arc::new(Notify::new()),
        id: NEXT_ID.fetch_add(1, atomic::Ordering::Relaxed),
        sender,
      },
      receiver,
    )
  }

  pub(crate) fn send(&self, message: &ProtocolMessage) {
    self.send_frames(Frame::encode(message).map(|frame| vec![frame]));
  }

  pub(crate) fn send_frame(&self, frame: Message) {
    if self.sender.try_send(frame).is_err() {
      self.close();
    }
  }

  pub(crate) fn send_frames(&self, frames: Result<Vec<Message>, String>) {
    match frames {
      Ok(frames) => {
        for frame in frames {
          self.send_frame(frame);
        }
      }
      Err(message) => {
        tracing::error!("failed to encode message: {message}");
        self.close();
      }
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[tokio::test]
  async fn closes_when_full() {
    let (outbox, _receiver) = Outbox::new();

    for _ in 0..Outbox::CAPACITY {
      outbox.send_frame(Message::Text("foo".into()));
    }

    assert!(timeout(Duration::ZERO, outbox.closed()).await.is_err());

    outbox.send_frame(Message::Text("foo".into()));

    assert!(timeout(Duration::ZERO, outbox.closed()).await.is_ok());
  }
}
