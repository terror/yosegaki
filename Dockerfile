FROM oven/bun:1 AS web

WORKDIR /app
COPY www/package.json www/bun.lock ./
COPY www/patches patches
RUN bun install --frozen-lockfile
COPY www .
RUN bun run build

FROM rust:1-slim-trixie AS server

WORKDIR /app
COPY . .
COPY --from=web /app/dist www/dist
RUN cargo build --release --locked

FROM debian:trixie-slim

WORKDIR /data

COPY --from=server /app/target/release/yosegaki /usr/local/bin/yosegaki

ENV YOSEGAKI_ADDRESS=0.0.0.0

EXPOSE 8080

CMD ["yosegaki", "serve"]
