use super::*;

#[test]
fn images_are_stored() {
  let mut server = Server::with_arguments(&["--storage-limit", "1"]);

  let mut client = Client::new();

  client.connect(&server);

  let image = [b"GIF89a".as_slice(), &vec![0; 1024 * 1024]].concat();

  let path = server.upload("foo", &image).unwrap();

  server.restart();

  client.connect(&server);

  assert_matches!(
    server.upload("foo", b"GIF89a"),
    Err(ureq::Error::StatusCode(507)),
  );

  let mut response = ureq::get(format!("http://{}{path}", server.address()))
    .call()
    .unwrap();

  assert_eq!(response.headers()["content-type"], "image/gif");
  assert_eq!(response.body_mut().read_to_vec().unwrap(), image);

  assert_matches!(
    ureq::get(format!("http://{}/images/foo", server.address())).call(),
    Err(ureq::Error::StatusCode(404)),
  );
}
