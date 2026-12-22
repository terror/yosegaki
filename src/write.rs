pub(crate) enum Write {
  Append(Vec<u8>),
  Compact(Vec<u8>),
}
