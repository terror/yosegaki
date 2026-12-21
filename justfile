set dotenv-load

export EDITOR := 'nvim'

alias d := dev
alias f := fmt
alias t := test

default:
  just --list

[group: 'build']
build: build-web
  cargo build --release

[group: 'build']
build-container:
  docker build --tag yosegaki:latest .

[group: 'build']
[working-directory: 'www']
build-web:
  bun run build

[group: 'check']
ci: forbid fmt-check lint test
  cargo update --locked --package yosegaki

[group: 'check']
clippy:
  cargo clippy --workspace --all-targets -- --deny warnings

[group: 'dev']
[parallel]
dev: dev-server dev-web

[group: 'dev']
dev-server:
  cargo watch --clear --ignore www --exec 'run serve'

[group: 'dev']
[working-directory: 'www']
dev-web:
  bun run dev

[group: 'format']
fmt: fmt-web
  cargo fmt --all

[group: 'check']
fmt-check: fmt-check-web
  cargo fmt --all -- --check

[group: 'check']
[working-directory: 'www']
fmt-check-web:
  bun run fmt-check

[group: 'format']
[working-directory: 'www']
fmt-web:
  bun run fmt

[group: 'check']
forbid:
  ./bin/forbid

[group: 'dev']
[working-directory: 'www']
install:
  bun install
  bun lefthook install

[group: 'check']
lint: clippy lint-web

[group: 'check']
[working-directory: 'www']
lint-web:
  bun run lint

[group: 'dev']
run *args:
  cargo run {{ args }}

[group: 'test']
test: test-server test-web

[group: 'test']
test-server: build-web
  cargo nextest run --workspace

[group: 'test']
[working-directory: 'www']
test-web:
  bun run test

[group: 'dev']
watch +COMMAND='nextest run':
  cargo watch --clear --exec '{{ COMMAND }}'
