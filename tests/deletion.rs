use super::*;

#[test]
fn documents_can_be_deleted() {
  let mut server = Server::new();

  let mut clients = [Client::new(), Client::with_room("bar")];

  for client in &mut clients {
    client.connect(&server);
  }

  let [shared, copied, unused] =
    [(); 3].map(|()| server.upload("foo", b"GIF89a").unwrap());

  let view = server.view("foo").unwrap();

  clients[0].insert(0, &format!("![foo]({shared})"));
  clients[1].insert(0, &format!("![foo]({shared})"));

  Client::settle(&mut clients);

  clients[1].insert(0, &format!("![foo]({copied})"));

  Client::settle(&mut clients);

  clients[1].delete(0, usize::MAX);

  Client::settle(&mut clients);

  assert_eq!(server.get("/api/documents/foo"), 204);
  assert_eq!(server.delete("/api/documents/baz"), 404);
  assert_eq!(server.delete("/api/documents/foo"), 204);

  let [mut foo, mut bar] = clients;

  foo.expect_close();

  for _ in 0..2 {
    foo.expect_rejection(&server);

    Client::with_room(&view).expect_rejection(&server);

    assert_eq!(server.get("/api/documents/foo"), 410);
    assert_eq!(server.get(&format!("/api/documents/{view}")), 410);
    assert_eq!(server.get(&shared), 200);
    assert_eq!(server.get(&copied), 200);
    assert_eq!(server.get(&unused), 404);

    server.restart();
  }

  bar.connect(&server);

  assert_eq!(server.delete("/api/documents/bar"), 204);
  assert_eq!(server.get(&shared), 404);
  assert_eq!(server.get(&copied), 404);
}

#[test]
fn view_links_can_be_turned_off() {
  let server = Server::new();

  let mut editor = Client::new();

  editor.connect(&server);

  let view = server.view("foo").unwrap();

  let mut viewer = Client::with_room(&view);

  viewer.connect(&server);

  assert_eq!(server.delete("/api/view/foo"), 204);

  viewer.expect_close();
  viewer.expect_rejection(&server);

  assert_eq!(server.get(&format!("/api/documents/{view}")), 410);

  editor.insert(0, "foo");

  let mut clients = [editor, Client::with_room(&server.view("foo").unwrap())];

  clients[1].connect(&server);

  Client::settle(&mut clients);

  assert_eq!(clients[1].text(), "foo");
}
