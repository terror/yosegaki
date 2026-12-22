use super::*;

#[derive(Clone)]
pub(crate) struct Context {
  pub(crate) clients: Clients,
  pub(crate) rooms: Rooms,
}
