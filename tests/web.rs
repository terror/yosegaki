use super::*;

#[test]
fn people_write_together() {
  let server = Server::new();

  let output = Command::new("bun")
    .args(["test", "./src/lib/session.integration.ts"])
    .current_dir("www")
    .env(
      "YOSEGAKI_URL",
      format!("ws://{}/api/sync", server.address()),
    )
    .output()
    .unwrap();

  assert!(
    output.status.success(),
    "{}{}",
    str::from_utf8(&output.stdout).unwrap(),
    str::from_utf8(&output.stderr).unwrap(),
  );
}
