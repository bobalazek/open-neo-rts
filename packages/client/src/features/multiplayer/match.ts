import { decodeView } from "@open-neo-rts/net";
import { text } from "../../shared";
import { isRecord, isWorkerReply, type OfflineState } from "../../worker/protocol";

const resumeKey = "open-neo-rts.lan.seat";
export function savedSeat() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(resumeKey) ?? "null");
    if (isRecord(saved) && typeof saved.token === "string" && typeof saved.code === "string")
      return { code: saved.code, token: saved.token };
  } catch {
    /* Browser storage can be disabled. */
  }
}
export function forgetSeat() {
  try {
    sessionStorage.removeItem(resumeKey);
  } catch {
    /* No persistent seat. */
  }
}

export type LanMatch = ReturnType<typeof connectMatch>;
export function connectMatch(
  socket: WebSocket,
  seat: number,
  code: string,
  token: string,
  lastId: number,
) {
  try {
    sessionStorage.setItem(resumeKey, JSON.stringify({ code, token }));
  } catch {
    /* Reconnect requires storage. */
  }
  let latest: OfflineState | undefined;
  let update: ((value: OfflineState) => void) | undefined;
  let failed: ((reason: Error) => void) | undefined;
  let closed = false;
  let opponentConnected = true;
  let failure = text("ui.lan.disconnected");
  const pending = new Map<number, (outcome: string) => void>();
  function dispose() {
    if (closed) return;
    closed = true;
    for (const answer of pending.values()) answer("match_ended");
    pending.clear();
    socket.close();
  }
  function disconnect() {
    if (closed) return;
    dispose();
    if (!latest?.snapshot.victory?.result) failed?.(new Error(failure));
  }
  socket.onclose = disconnect;
  socket.onmessage = ({ data }) => {
    try {
      if (typeof data !== "string" || data.length > 2_000_000) return disconnect();
      const message = decodeView(data);
      if (!isRecord(message)) return disconnect();
      if (message.type === "closed") {
        forgetSeat();
        failure = text(message.reason === "left" ? "ui.lan.closed" : "ui.lan.stopped");
        return disconnect();
      }
      if (message.type === "opponent") {
        opponentConnected = message.connected === true;
        return;
      }
      if (
        message.type === "ack" &&
        typeof message.id === "number" &&
        typeof message.result === "string"
      ) {
        pending.get(message.id)?.(message.result);
        pending.delete(message.id);
        return;
      }
      if (message.type === "rooms" && latest?.snapshot.victory?.result) return;
      const reply = { id: 0, state: message.state };
      if (
        message.type !== "view" ||
        !isWorkerReply(reply) ||
        !reply.state ||
        reply.state.snapshot.mode !== "controlled"
      )
        return disconnect();
      latest = reply.state;
      if (latest.snapshot.victory?.result) {
        forgetSeat();
        dispose();
      }
      update?.(latest);
    } catch {
      disconnect();
    }
  };
  return {
    force: seat - 1,
    status() {
      if (latest?.snapshot.victory?.result) return "";
      if (!opponentConnected) return text("ui.lan.opponent-disconnected");
      return latest?.paused ? text("ui.lan.wait") : "";
    },
    init(onState: (view: OfflineState) => void, onError: (error: Error) => void) {
      return new Promise<void>((resolve, reject) => {
        if (closed && !latest?.snapshot.victory?.result) return reject(new Error(failure));
        failed = reject;
        update = (state) => {
          onState(state);
          update = onState;
          failed = onError;
          resolve();
        };
        if (latest) update(latest);
      });
    },
    loaded() {
      if (!closed) socket.send(JSON.stringify({ type: "loaded" }));
    },
    command(action: string, payload: unknown): Promise<string> {
      if (closed || latest?.snapshot.victory?.result) return Promise.resolve("match_ended");
      if (latest?.paused) return Promise.resolve("not_ready");
      const id = ++lastId;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        socket.send(JSON.stringify({ type: "order", id, action, payload }));
      });
    },
    leave() {
      forgetSeat();
      if (!closed) socket.send(JSON.stringify({ type: "leave" }));
    },
    dispose,
  };
}
