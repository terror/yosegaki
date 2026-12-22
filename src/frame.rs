use super::*;

pub(crate) struct Frame;

impl Frame {
  const FRAGMENT_SIZE: usize = 240 * 1024;

  pub(crate) fn decode(bytes: &[u8]) -> Result<ProtocolMessage, String> {
    let mut reader = BytesReader::new(bytes);

    reader.read_bytes(4)?;
    reader.read_var_bytes()?;

    if reader.read_byte()? == MessageType::DocUpdate as u8
      && reader.read_uleb128()? > reader.remaining() as u64
    {
      return Err("update count exceeds message size".into());
    }

    loro_protocol::decode(bytes)
  }

  pub(crate) fn encode(message: &ProtocolMessage) -> Result<Message, String> {
    Ok(Message::Binary(loro_protocol::encode(message)?.into()))
  }

  pub(crate) fn update(
    address: &Address,
    batch_id: BatchId,
    channel: Channel,
    update: Vec<u8>,
  ) -> Result<Vec<Message>, String> {
    let crdt = channel.crdt();

    if update.len() <= Self::FRAGMENT_SIZE {
      return Ok(vec![Self::encode(&ProtocolMessage::DocUpdate {
        batch_id,
        crdt,
        room_id: address.to_string(),
        updates: vec![update],
      })?]);
    }

    let fragments = update.chunks(Self::FRAGMENT_SIZE);

    iter::once(ProtocolMessage::DocUpdateFragmentHeader {
      batch_id,
      crdt,
      fragment_count: fragments.len() as u64,
      room_id: address.to_string(),
      total_size_bytes: update.len() as u64,
    })
    .chain((0..).zip(fragments).map(|(index, fragment)| {
      ProtocolMessage::DocUpdateFragment {
        batch_id,
        crdt,
        fragment: fragment.into(),
        index,
        room_id: address.to_string(),
      }
    }))
    .map(|message| Self::encode(&message))
    .collect()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn decode_rejects_excessive_update_count() {
    let mut writer = BytesWriter::new();

    writer.push_bytes(&CrdtType::Loro.magic_bytes());
    writer.push_var_string("foo");
    writer.push_byte(MessageType::DocUpdate as u8);
    writer.push_uleb128(u64::MAX);

    assert_eq!(
      Frame::decode(&writer.finalize()),
      Err("update count exceeds message size".into()),
    );
  }
}
