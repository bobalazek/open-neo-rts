# Open Neo RTS

A real-time strategy game for the browser, with original factions, brick-style
models and a deterministic TypeScript simulation.

**Early playable · work in progress.** Play a local skirmish against a basic
bot or [host a 1v1](#play-with-a-friend) for a friend on your network.

[Get started](#run-locally) · [Roadmap](docs/project/roadmap.md) · [Contribute](CONTRIBUTING.md)

![The native Home menu with the original Dragon Tank display](docs/screenshots/home.png)

## What works today

- Quick start and skirmish setup for a local Eastern Collective mirror match on
  Training Grounds.
- Builders, paid construction, power, resources, harvesting, unit production,
  terrain navigation and fog of war.
- Combat, queued orders, deployed vehicle modes, transports, repairs, wrecks and
  salvage, with win/lose results and rematches.
- Versioned browser saves, import/export and a local replay library/viewer. Final
  results include per-type totals, controller order APM and economy/army histories.
- Native Babylon menus and match HUD, contextual commands, a circular minimap,
  keyboard bindings, Field Manual and optional guidance.
- Combat, movement, construction and hauling sounds, original music and core
  announcer speech/captions, with an audio mixer.
- Debug maps, spawning and model inspection, with first-pass original animated
  models for the Alliance of Free Nations, Eastern Collective and Phoenix
  Initiative. Normal skirmishes currently use the Eastern Collective tier-one
  roster.

Internet matchmaking and Shared Command, the full three-faction game, training/campaigns,
remaining audio coverage and desktop releases are still roadmap work. Balance,
visual polish and performance remain unfinished. The SIM59 headless bot run
[completed all 20 seeds twice](docs/project/learnings/2026-11-04-sim59-complete-matches.md)
without a crash, cap or divergence; this does not establish human match quality,
balance or browser performance. See the [current tasks](docs/project/tasks.md)
and [roadmap](docs/project/roadmap.md).
Save/replay compatibility follows the simulation version; older files may need
their matching build.

## Run locally

Install Git LFS and the Bun version pinned in [package.json](package.json), then:

```sh
git lfs install
git clone https://github.com/bobalazek/open-neo-rts.git
cd open-neo-rts
git lfs pull
bun install --frozen-lockfile
bun run dev
```

Open the client URL printed in the terminal (normally `http://localhost:4320`).
Choose **Quick start local match**, or **Single player → Skirmish** for setup.
The original core assets are required; a checkout containing only LFS pointers
will explain which assets are missing instead of starting a match.

Asset validation and CLI tests also need FFmpeg on `PATH`: `brew install ffmpeg`
on macOS or `sudo apt install ffmpeg` on Ubuntu. The game client does not need it.

Click or drag to select, right-click to issue context orders, and hold Shift to
queue. With two or more movers selected, right-drag to draw a line. Reverse the
drag to flip the facing, or press A before dragging to attack-move. Escape
cancels the preview. Arrow keys pan and the mouse wheel zooms.
Use the idle-builder/producer buttons to start building and training units.

## Play with a friend

Only the host needs the checkout, assets and dependencies from [Run locally](#run-locally).
On a trusted local network, run this from the project root and keep it running.

```sh
bun run host --lan
```

1. Open the printed network address for your Wi-Fi or Ethernet connection.
   The `127.0.0.1` address only works on the host computer.
2. Enter your name, choose **Create private room** and share the invite link.
   Your friend opens it in a browser and chooses **Join room**. Alternatively,
   **Create listed room** lets anyone on that host find the room under **Multiplayer**.
3. Both players choose **Ready**, then the room host chooses **Start match**.
   Either player can choose **Cancel ready** during the five-second countdown.
   Play begins once both maps load. You each command the Eastern Collective on
   Training Grounds.

If someone leaves before loading, the remaining player keeps the invite and
becomes the room host. The next pair must both choose **Ready**. The computer
running the game still needs to keep the host command running.

To try both sides on one computer, run `bun run host` and use two browser windows.
If a tab reloads during play, choose **Rejoin match** in that tab within 30 seconds.
The match keeps running while disconnected or in a menu. Leaving explicitly surrenders.
Saves and replay export are single-player features. Stopping the host ends its games.

### Show games from multiple hosts

One player can run the shared room browser alongside their own games. For example,
if a friend is already hosting at `192.168.1.25:4321`, start your host with

```sh
bun run host --lan --peer 192.168.1.25:4321
```

Share your **Multiplayer** address. **LAN games** shows both hosts and their
open listed rooms. **Open host** lets you create a game there or enter a code.
Choose a listed room to fill in its code, then choose **Join room**.
Private games still use direct invites.
Repeat `--peer` for each additional trusted host.

This prototype uses unencrypted local connections. Keep it off the public internet.
See the [LAN hosting guide](docs/engineering/deployment-and-operations.md#player-hosted-lan-games)
for troubleshooting and tests.

## Preview the single-player alpha

After installing the dependencies and pulling the original assets, run
`bun run build` and then `bun run preview`. Open [the local preview](http://127.0.0.1:8787/)
and choose **Quick start local match**. Saves and replays stay in
the current browser and are separate from those on the development URL.

CI archives the tested game as `web-alpha`. See the [preview guide](docs/engineering/deployment-and-operations.md#single-player-web-alpha)
for local testing. The **Feedback** button opens GitHub Issues.

## Screenshots

Actual captures from the development build, using the original project assets.
The image above shows the native Home menu. Below are the start of a normal
local match and the independent model inspection tool, using first-pass art.

![A local Eastern Collective skirmish on Training Grounds](docs/screenshots/skirmish.png)

_Starting base on Training Grounds, with a Field Technician selected and its build commands visible._

![The original Eastern Collective Dragon Tank in the model inspector](docs/screenshots/model-preview.png)

_Dragon Tank model inspector: team colour and authored animation clips._

## Help build it

Play a local match and [report bugs or feedback](https://github.com/bobalazek/open-neo-rts/issues).
For a reproducible bug, include the browser, map/seed, steps and any console error
or compatible save/replay. Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md);
the [task list](docs/project/tasks.md) distinguishes delivered work from remaining scope.

## Development

```sh
bun run check       # lint and formatting; bun run fix applies fixes
bun run typecheck
bun run test
bun run build
bun neo validate    # schemas, gameplay definitions and original assets
bun neo             # available CLI commands
```

Developer tools are at `/debug`, terrain inspection at `/debug?terrain=1`, and
model inspection at `/tools/content` (also available from Home). The legacy
standalone GLB view remains at `/debug?models=1`. See [CONTRIBUTING.md](CONTRIBUTING.md) for
workflow and checks, and [docs/](docs/README.md) for the design and engineering docs.

## Stack

TypeScript, Bun, Turborepo and Biome; Babylon.js rendering; our own deterministic
ECS, gameplay, pathfinding and bot systems. Online services and the Tauri desktop
app are planned in later phases. Code and original assets are
[MIT licensed](LICENSE).

## Repository layout

Logic lives in packages; apps are thin shells that wire packages to a runtime.

```text
open-neo-rts/
├── apps/
│   ├── web/                  browser page: mounts packages/client
│   ├── server/               server process: starts packages/server
│   └── cli/                  validation, models, scenarios, scenario replays,
│                             benchmarks and seeded AI-vs-AI runs
├── packages/
│   ├── deterministic/        integer math, trig tables, seeded PRNG, hashing
│   ├── content/              content types, pack loader, locales, maps, validators
│   ├── sim/                  deterministic simulation (ECS, physics, fog projection inside)
│   ├── ai/                   bot players
│   ├── net/                  LAN protocol, order handling and view encoding
│   ├── render/               Babylon.js renderer (reads sim state, never writes it)
│   ├── client/               game client: screens, HUD, input, debug tools
│   └── server/               player-hosted games, lobbies and LAN directory
├── content/                  game data, no code (see docs/contributing/content-format.md)
│   ├── schemas/              JSON schemas generated from packages/content
│   └── core/                 the base game: factions, units, structures, maps, assets
├── tools/biome/              lint plugin enforcing the determinism rules
├── docs/                     design, engineering and contributing docs
├── .github/                  PR template, CI workflow
├── AGENTS.md                 rules for coding agents
└── CONTRIBUTING.md           how to contribute
```

Architecture and dependency rules: [docs/engineering/architecture.md](docs/engineering/architecture.md).
