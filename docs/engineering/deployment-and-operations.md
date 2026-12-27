# Deployment and operations

## Player-hosted LAN games

Follow [Play with a friend](../../README.md#play-with-a-friend) on the host.
`bun run host` builds the web client and serves it with the room directory and
match workers on loopback. `--lan` listens on all IPv4 interfaces. The default
port is 4321. If it is occupied, run `PORT=4323 bun run host --lan`. Restart
after a code or content change so both browsers load the host's current build.

- Each game runs on one host. Use its address for private invites and codes.
  If several network addresses appear, open the address reachable from the
  other machine before creating the room. A VPN or guest Wi-Fi can isolate peers.
- When a guest cannot open the link, check the host's local firewall for
  inbound TCP on the selected port and confirm the two devices can communicate.
  No router port forwarding, account, database or external relay is required.
- Room codes hide a game from the listing. Anyone with the code and access
  to the host can join an empty seat. HTTP and WebSocket traffic are unencrypted.
  Stop the host with Ctrl+C after playing. There is no host migration.
- Use `bun run test:browsers --project=chromium --workers=1 multiplayer.e2e.ts`
  with Chrome installed to test the release build on an ephemeral loopback port.
  For a two-device check, join via the LAN invite and have both players ready up.
  Start the countdown, cancel it from the guest browser, then ready up and start
  again. Train on each side, reload one tab, rejoin and surrender. Verify both results.

Before loading, the room host can leave and the remaining player can invite
a replacement using the same link. This transfers control of the lobby only.
The original machine must keep running the host process. Stopping it closes
all rooms on that machine.

### Shared LAN room browser

Any host can also show listed rooms from up to 16 other trusted hosts.
Add one `--peer IPv4:port` per host to the directory command. With `--lan`,
use private addresses on the local network. Without it, use `127.0.0.1`
and different ports. For a local test, start each line in a separate terminal.

```sh
PORT=4323 bun run host
bun run host --peer 127.0.0.1:4323
```

Create a listed room on port 4323. Open `http://127.0.0.1:4321/multiplayer`
in another browser and follow the room link. The destination host checks
the code and available seat when you join. Both players need a route to
that host. Stopping the directory leaves games running on the other hosts.

The directory requests `/rooms/list` only from configured hosts. It refreshes
every few seconds while players browse. Offline and incompatible hosts show a
status instead of links. Each response includes the protocol version, simulation
version, gameplay hash and local open room codes and host names. Full, private
and running games are excluded. Peer addresses and reconnect tokens are never
part of this response. The directory uses the address you supplied for links.

## Single-player web alpha

The browser runs the simulation and bot. After [local setup](../../README.md#run-locally),
run `bun run build` and `bun run preview`. Open the [local game](http://127.0.0.1:8787/)
and choose **Quick start local match**. The preview uses the same Bun host
as LAN matches, bound to loopback. Browser storage belongs to this origin.
Stop the preview with Ctrl+C before running automated tests.

`bun run test:alpha` starts the preview on port 8787 and tests the built menu,
match loading, unit production, results, replay export and rematch in Chrome.
The [CI workflow](../../.github/workflows/ci.yml) archives the tested contents
of `apps/web/dist` for 14 days. It does not publish them. The archive requires
an HTTP server with root-relative assets and a fallback to `index.html`
for browser navigation. Multiplayer also requires the Bun host.

## Planned environments

The remaining sections describe the later multiplayer and release targets.

| Environment | What                                                                                       | Where                                              |
| ----------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Local       | `bun run dev` for client development or `bun run host` for multiplayer                     | Developer machine                                  |
| PR preview  | Web build per PR with debug mode links ([CONTRIBUTING.md](../../CONTRIBUTING.md#previews)) | Static host with per-PR URLs                       |
| Staging     | `main` deployed automatically: web, match server, TURN                                     | Same setup as production, smaller                  |
| Production  | Tagged releases                                                                            | Static CDN for web; match servers in a few regions |

## What runs where

- **Web client** (`apps/web`): static files on a CDN. Each release is kept under a versioned path, so old replays can open the build that recorded them.
- **Match server** (`apps/server`): Bun + Colyseus in containers, one region per broad geography to start (e.g. EU, US). Rooms are independent; scaling is horizontal. Multiple server processes share room listings and presence through Colyseus's driver (Redis).
- **TURN server** for relayed voice chat.
- **Storage** for replays and match results (object storage) and, once accounts exist, a small database for accounts, ratings and moderation.
- **Desktop app** (`apps/desktop`, later): Tauri builds for Windows, macOS and Linux from CI, signed, with Tauri's auto-updater pointing at the release feed.

## Versions

- **Game version:** semver for releases (`0.4.2`).
- **Sim version:** an integer bumped whenever match outcomes can change ([architecture.md §5](architecture.md#5-determinism-contract)).
- **Protocol version:** bumped on wire-format changes.
- Clients and servers handshake on all three plus content hashes; mismatches get a clear "update required" message.
- **Channels:** stable and beta. The beta channel gets release candidates for a week before stable.

## CI/CD

- Every PR: check, typecheck, test, build, determinism suite, content and asset validation, preview deploy.
- `main`: the same, plus deploy to staging.
- Tags: build release artefacts (web bundle, server image, desktop installers), deploy to production after a manual approval.
- **Rollback:** redeploy the previous tag. Web builds are immutable, so rollback is a pointer switch; servers drain running matches before shutting down.

## Telemetry and crash reports

- **Opt-in**, asked once on first launch, changeable in settings.
- **Crash and error reports:** stack trace, game and sim version, renderer (WebGPU or WebGL), GPU string, and the last few hundred commands of the match for reproduction. No chat, no names.
- **Gameplay telemetry** (aggregate, anonymous): faction pick and win rates, match length, disconnects, performance (FPS buckets, tick time). Feeds balance and performance work.
- Server-side metrics (room count, tick time per room, bandwidth per seat, error rates) are always on; they contain no personal data.

## Monitoring

- Dashboards for match servers (rooms, tick time, CPU, bandwidth), TURN usage, and error rates.
- Alerts: server tick time above budget, error spikes, a region down.
- Health checks per server process; unhealthy processes stop accepting new rooms.

## Costs

Static hosting is cheap; match servers, TURN bandwidth and replay storage are the main costs. Keep regions few, compress replays, and expire unwatched replays after a set period (players can download their own first).
