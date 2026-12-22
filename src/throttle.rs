use super::*;

pub(crate) struct Throttle {
  next: Instant,
}

impl Throttle {
  const BURST: Duration = Duration::from_secs(16);

  const BYTES_PER_SECOND: u32 = 4 * 1024 * 1024;

  pub(crate) fn charge(&mut self, cost: u32, now: Instant) -> Instant {
    self.next = self.next.max(now)
      + Duration::from_secs(1) * cost / Self::BYTES_PER_SECOND;

    self.next.checked_sub(Self::BURST).unwrap_or(now).max(now)
  }

  pub(crate) fn is_idle(&self, now: Instant) -> bool {
    self.next <= now
  }

  pub(crate) fn new(now: Instant) -> Self {
    Self { next: now }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn charge() {
    let start = Instant::now();

    let mut throttle = Throttle::new(start);

    assert!(throttle.is_idle(start));

    for _ in 0..16 {
      assert_eq!(throttle.charge(Throttle::BYTES_PER_SECOND, start), start);
    }

    assert!(!throttle.is_idle(start));

    assert_eq!(
      throttle.charge(Throttle::BYTES_PER_SECOND, start),
      start + Duration::from_secs(1),
    );

    assert!(throttle.is_idle(start + Duration::from_secs(17)));
  }
}
