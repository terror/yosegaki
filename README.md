## yosegaki

**yosegaki** is a collaborative document editor in the browser.

## Development

You'll need [bun](https://bun.sh/), [cargo](https://doc.rust-lang.org/cargo/),
[cargo-nextest](https://nexte.st/), [cargo-watch](https://github.com/watchexec/cargo-watch),
[just](https://github.com/casey/just) and
[ripgrep](https://github.com/BurntSushi/ripgrep) installed on your machine.

Install dependencies and git hooks:

```bash
$ just install
```

Spawn the server and the frontend:

```bash
$ just dev
```

Run everything CI runs:

```bash
$ just ci
```
