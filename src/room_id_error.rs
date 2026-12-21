use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum RoomIdError {
  #[snafu(display("room ID contains invalid character `{character}`"))]
  Character { character: char },
  #[snafu(display("room ID is empty"))]
  Empty,
  #[snafu(display(
    "room ID is {length} bytes long, but the maximum is {maximum}"
  ))]
  Length { length: usize, maximum: usize },
}
