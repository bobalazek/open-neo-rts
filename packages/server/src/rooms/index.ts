import { LAN_VERSION, type OpenRoom, ROOM_CODE, type RoomInfo } from "@open-neo-rts/net";
import { type MatchSetup, SIM_VERSION } from "@open-neo-rts/sim";
import type { ServerWebSocket, WebSocketHandler } from "bun";
import { MAX_ROOMS, readHost, validName } from "../matchmaking";

type Peer = ServerWebSocket<{ player?: Player; since: number; count: number; lanUrl?: string }>;
interface Player {
  name: string;
  socket?: Peer;
  token: string;
  ready: boolean;
  loaded: boolean;
  lastId: number;
  timeout?: ReturnType<typeof setTimeout>;
}
interface Room {
  code: string;
  listed: boolean;
  players: Player[];
  worker?: Worker;
  countdown?: ReturnType<typeof setTimeout>;
  loading?: ReturnType<typeof setTimeout>;
  running: boolean;
}

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => alphabet[byte % 32]).join(
    "",
  );
}
function send(ws: Peer | undefined, value: object) {
  ws?.send(JSON.stringify(value));
}

export function rooms(setup: MatchSetup, peers: string[]) {
  const clients = new Set<Peer>();
  const games = new Map<string, Room>();
  const hash = setup.normal?.gameplayHash ?? "";
  if (!hash) throw new Error("A normal game catalog is required");
  function localRooms(): OpenRoom[] {
    return [...games.values()].flatMap(({ players, listed, worker, code }) =>
      listed && !worker && players.length === 1 && players[0]
        ? [{ code, host: players[0].name }]
        : [],
    );
  }

  // Share one poll across browsers and stop when nobody is looking for a game.
  let watching = false;
  let report = "";
  async function watchHosts() {
    if (![...clients].some((ws) => !ws.data.player)) {
      watching = false;
      report = "";
      return;
    }
    watching = true;
    const hosts = await Promise.all(peers.map((address) => readHost(address, hash)));
    const next = JSON.stringify({ type: "hosts", hosts });
    if (report !== next) {
      report = next;
      for (const ws of clients) if (!ws.data.player) ws.send(report);
    }
    setTimeout(watchHosts, 3000).unref();
  }
  function roomFor(ws: Peer) {
    const player = ws.data.player;
    if (player) return Array.from(games.values()).find((room) => room.players.includes(player));
  }
  function list(ws: Peer) {
    send(ws, { type: "rooms", rooms: localRooms() });
  }
  function refreshBrowser() {
    for (const ws of clients) if (!ws.data.player) list(ws);
  }
  function update(room: Room, startingIn?: number) {
    const info: RoomInfo = {
      code: room.code,
      listed: room.listed,
      host: room.players[0]?.name ?? "",
      guest: room.players[1]?.name,
      ready: room.players.map((p) => p.ready),
      startingIn,
    };
    room.players.forEach((p, index) => {
      send(p.socket, { type: "room", room: info, seat: index + 1, lanUrl: p.socket?.data.lanUrl });
    });
  }
  function cancelStart(room: Room) {
    clearTimeout(room.countdown);
    room.countdown = undefined;
  }
  function countdown(room: Room, seconds: number) {
    if (seconds === 0) {
      room.countdown = undefined;
      start(room);
      return;
    }
    room.countdown = setTimeout(() => countdown(room, seconds - 1), 1000);
    update(room, seconds);
  }
  function dispose(room: Room, reason?: string) {
    if (games.get(room.code) !== room) return;
    games.delete(room.code);
    cancelStart(room);
    clearTimeout(room.loading);
    room.worker?.terminate();
    for (const p of room.players) {
      clearTimeout(p.timeout);
      if (!p.socket) continue;
      p.socket.data.player = undefined;
      if (reason) send(p.socket, { type: "closed", reason });
    }
    refreshBrowser();
  }
  function surrender(room: Room, seat: number) {
    room.worker?.postMessage({
      seat,
      id: 0,
      action: "match.surrender",
      payload: { force: seat - 1 },
    });
  }
  function start(room: Room) {
    const worker = new Worker(new URL("../match-host/worker.ts", import.meta.url));
    room.worker = worker;
    room.loading = setTimeout(() => dispose(room, "timeout"), 75000);
    worker.onerror = () => dispose(room, "failed");
    worker.onmessage = ({ data }) => {
      if (data === "ended") {
        dispose(room);
        return;
      }
      room.players[data.seat - 1]?.socket?.send(data.message);
    };
    room.players.forEach((player, index) => {
      send(player.socket, { type: "start", seat: index + 1, token: player.token, code: room.code });
    });
    worker.postMessage(setup);
  }
  const websocket: WebSocketHandler<Peer["data"]> = {
    maxPayloadLength: 16384,
    backpressureLimit: 1024 * 1024,
    closeOnBackpressureLimit: true,
    idleTimeout: 60,
    message(ws, raw) {
      const now = Date.now();
      if (now - ws.data.since >= 1000) {
        ws.data.since = now;
        ws.data.count = 0;
      }
      if (++ws.data.count > 60 || typeof raw !== "string") {
        ws.close(1008);
        return;
      }
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw);
      } catch {
        ws.close(1007);
        return;
      }
      if (!msg || typeof msg !== "object") {
        ws.close(1007);
        return;
      }
      const reject = (reason: string) => send(ws, { type: "error", reason });
      if (!clients.has(ws)) {
        if (
          msg.type !== "hello" ||
          msg.version !== LAN_VERSION ||
          msg.sim !== SIM_VERSION ||
          msg.hash !== hash
        ) {
          ws.close(1008, "version");
          return;
        }
        clients.add(ws);
        list(ws);
        if (report) ws.send(report);
        if (peers.length && !watching) void watchHosts();
        return;
      }
      const player = ws.data.player;
      if (!player) {
        if (msg.type === "resume" && typeof msg.code === "string") {
          const room = games.get(msg.code);
          const old = room?.players.find((p) => p.token === msg.token);
          if (!room?.running || !old || old.socket) return reject("expired");
          clearTimeout(old.timeout);
          old.socket = ws;
          ws.data.player = old;
          send(room.players.find((p) => p !== old)?.socket, { type: "opponent", connected: true });
          send(ws, {
            type: "start",
            seat: room.players.indexOf(old) + 1,
            token: old.token,
            code: room.code,
            lastId: old.lastId,
          });
          return;
        }
        if (msg.type !== "create" && msg.type !== "join") return reject("unavailable");
        if (!validName(msg.name)) return reject("name");
        let room: Room;
        if (msg.type === "create") {
          if (games.size >= MAX_ROOMS) return reject("full");
          let code = randomCode();
          while (games.has(code)) code = randomCode();
          room = { code, listed: msg.listed === true, players: [], running: false };
          games.set(code, room);
        } else {
          const target =
            typeof msg.code === "string" && ROOM_CODE.test(msg.code) && games.get(msg.code);
          if (!target || target.worker || target.players.length !== 1) return reject("unavailable");
          room = target;
        }
        const member = {
          socket: ws,
          name: msg.name.trim(),
          token: crypto.randomUUID(),
          ready: false,
          loaded: false,
          lastId: 0,
        };
        ws.data.player = member;
        room.players.push(member);
        update(room);
        if (room.listed) refreshBrowser();
        return;
      }
      const room = roomFor(ws);
      if (!room) return;
      const seat = room.players.indexOf(player) + 1;
      if (msg.type === "leave") {
        if (room.running) surrender(room, seat);
        else ws.close(1000);
        return;
      }
      if (!room.worker) {
        if (room.players.length !== 2) return;
        if (msg.type === "ready" && typeof msg.ready === "boolean" && player.ready !== msg.ready) {
          cancelStart(room);
          player.ready = msg.ready;
          update(room);
        } else if (
          msg.type === "start" &&
          seat === 1 &&
          !room.countdown &&
          room.players.every((p) => p.ready)
        ) {
          countdown(room, 5);
        }
        return;
      }
      if (msg.type === "loaded") {
        player.loaded = true;
        if (!room.running && room.players.every((p) => p.loaded)) {
          clearTimeout(room.loading);
          room.running = true;
          room.worker.postMessage("start");
        }
        return;
      }
      if (
        !room.running ||
        msg.type !== "order" ||
        typeof msg.action !== "string" ||
        !Number.isSafeInteger(msg.id) ||
        Number(msg.id) <= player.lastId
      )
        return reject("invalid");
      player.lastId = Number(msg.id);
      if (ws.data.count > 30) {
        send(ws, { type: "ack", id: msg.id, result: "rate_limited" });
        return;
      }
      room.worker.postMessage({ seat, id: msg.id, action: msg.action, payload: msg.payload });
    },
    close(ws) {
      clients.delete(ws);
      const room = roomFor(ws),
        player = ws.data.player;
      if (!room || !player) return;
      if (!room.worker && room.players.length === 2) {
        // Seat one owns the lobby. The remaining player keeps the invite and takes that seat.
        cancelStart(room);
        room.players = room.players.filter((member) => member !== player);
        for (const member of room.players) member.ready = false;
        update(room);
        if (room.listed) refreshBrowser();
        return;
      }
      if (!room.running) {
        dispose(room, "left");
        return;
      }
      player.socket = undefined;
      const opponent = room.players.find((p) => p.socket)?.socket;
      if (!opponent) {
        dispose(room);
        return;
      }
      send(opponent, { type: "opponent", connected: false });
      const seat = room.players.indexOf(player) + 1;
      player.timeout = setTimeout(() => surrender(room, seat), 30000);
    },
  };
  return {
    websocket,
    listing: () => ({ version: LAN_VERSION, sim: SIM_VERSION, hash, rooms: localRooms() }),
  };
}
