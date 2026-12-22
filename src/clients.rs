use super::*;

#[derive(Clone)]
pub(crate) struct Clients {
  address_header: Option<HeaderName>,
  limit: usize,
  throttles: Arc<Mutex<BTreeMap<IpAddr, Arc<Mutex<Throttle>>>>>,
}

impl Clients {
  const ADDRESS_LIMIT: usize = 100;

  fn address(&self, headers: &HeaderMap, peer: IpAddr) -> IpAddr {
    let address = self
      .address_header
      .as_ref()
      .and_then(|name| headers.get(name))
      .and_then(|value| value.to_str().ok())
      .and_then(|value| value.trim().parse::<IpAddr>().ok())
      .unwrap_or(peer)
      .to_canonical();

    match address {
      IpAddr::V4(_) => address,
      IpAddr::V6(address) => {
        Ipv6Addr::from_bits(address.to_bits() & !u128::from(u64::MAX)).into()
      }
    }
  }

  pub(crate) fn connect(
    &self,
    headers: &HeaderMap,
    peer: IpAddr,
  ) -> Option<Arc<Mutex<Throttle>>> {
    let address = self.address(headers, peer);

    let now = Instant::now();

    let mut throttles = self.throttles.lock().unwrap();

    throttles.retain(|_address, throttle| {
      Arc::strong_count(throttle) > 1 || !throttle.lock().unwrap().is_idle(now)
    });

    let total = throttles
      .values()
      .map(|throttle| Arc::strong_count(throttle) - 1)
      .sum::<usize>();

    let throttle = throttles
      .entry(address)
      .or_insert_with(|| Arc::new(Mutex::new(Throttle::new(now))));

    if total >= self.limit || Arc::strong_count(throttle) > Self::ADDRESS_LIMIT
    {
      return None;
    }

    Some(throttle.clone())
  }

  pub(crate) fn new(address_header: Option<HeaderName>, limit: usize) -> Self {
    Self {
      address_header,
      limit,
      throttles: Arc::new(Mutex::new(BTreeMap::new())),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn address() {
    #[track_caller]
    fn case(header: Option<&'static str>, peer: &str, expected: &str) {
      let name = HeaderName::from_static("foo");

      let headers = header
        .into_iter()
        .map(|value| (name.clone(), HeaderValue::from_static(value)))
        .collect::<HeaderMap>();

      assert_eq!(
        Clients::new(Some(name), 0).address(&headers, peer.parse().unwrap()),
        expected.parse::<IpAddr>().unwrap(),
      );
    }

    case(None, "1.2.3.4", "1.2.3.4");
    case(Some("5.6.7.8"), "1.2.3.4", "5.6.7.8");
    case(Some("bar"), "1.2.3.4", "1.2.3.4");
    case(None, "::ffff:1.2.3.4", "1.2.3.4");
    case(None, "1:2:3:4:5:6:7:8", "1:2:3:4::");
  }

  #[test]
  fn address_header_is_ignored_by_default() {
    let headers = [(
      HeaderName::from_static("foo"),
      HeaderValue::from_static("5.6.7.8"),
    )]
    .into_iter()
    .collect::<HeaderMap>();

    let peer = IpAddr::from([1, 2, 3, 4]);

    assert_eq!(Clients::new(None, 0).address(&headers, peer), peer);
  }

  #[test]
  fn connections_are_limited() {
    #[track_caller]
    fn case(limit: usize, expected: usize) {
      let clients = Clients::new(None, limit);

      let connect =
        |last| clients.connect(&HeaderMap::new(), [127, 0, 0, last].into());

      let mut connections =
        iter::from_fn(|| connect(1)).take(1000).collect::<Vec<_>>();

      assert_eq!(connections.len(), expected);
      assert_eq!(connect(2).is_some(), limit > expected);

      connections.pop();

      assert!(connect(1).is_some());
    }

    case(2, 2);
    case(1000, Clients::ADDRESS_LIMIT);
  }
}
