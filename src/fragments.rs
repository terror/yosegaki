use super::*;

#[derive(Debug, PartialEq)]
pub(crate) struct Fragments {
  batch_id: BatchId,
  buffer: Vec<u8>,
  next: u64,
  size: usize,
}

impl Fragments {
  pub(crate) const MAX_SIZE: usize = 16 * 1024 * 1024;

  pub(crate) fn batch_id(&self) -> BatchId {
    self.batch_id
  }

  pub(crate) fn finish(self) -> Vec<u8> {
    self.buffer
  }

  pub(crate) fn is_complete(&self) -> bool {
    self.buffer.len() == self.size
  }

  pub(crate) fn new(
    batch_id: BatchId,
    size: u64,
  ) -> Result<Self, UpdateStatusCode> {
    let size = usize::try_from(size)
      .ok()
      .filter(|size| *size <= Self::MAX_SIZE)
      .ok_or(UpdateStatusCode::PayloadTooLarge)?;

    if size == 0 {
      return Err(UpdateStatusCode::InvalidUpdate);
    }

    Ok(Self {
      batch_id,
      buffer: Vec::new(),
      next: 0,
      size,
    })
  }

  pub(crate) fn push(
    &mut self,
    index: u64,
    fragment: &[u8],
  ) -> Result<(), UpdateStatusCode> {
    if index != self.next || self.buffer.len() + fragment.len() > self.size {
      return Err(UpdateStatusCode::InvalidUpdate);
    }

    self.buffer.extend_from_slice(fragment);

    self.next += 1;

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const BATCH_ID: BatchId = BatchId([0; 8]);

  #[test]
  fn assembles() {
    let mut fragments = Fragments::new(BATCH_ID, 6).unwrap();

    fragments.push(0, b"foo").unwrap();

    assert!(!fragments.is_complete());

    fragments.push(1, b"bar").unwrap();

    assert!(fragments.is_complete());

    assert_eq!(fragments.finish(), b"foobar");
  }

  #[test]
  fn new_errors() {
    #[track_caller]
    fn case(size: u64, expected: UpdateStatusCode) {
      assert_eq!(Fragments::new(BATCH_ID, size), Err(expected));
    }

    case(0, UpdateStatusCode::InvalidUpdate);
    case(
      Fragments::MAX_SIZE as u64 + 1,
      UpdateStatusCode::PayloadTooLarge,
    );
    case(u64::MAX, UpdateStatusCode::PayloadTooLarge);
  }

  #[test]
  fn push_errors() {
    #[track_caller]
    fn case(index: u64, fragment: &[u8]) {
      assert_eq!(
        Fragments::new(BATCH_ID, 3).unwrap().push(index, fragment),
        Err(UpdateStatusCode::InvalidUpdate),
      );
    }

    case(1, b"foo");
    case(0, b"foobar");
  }
}
