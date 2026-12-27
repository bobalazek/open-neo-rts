import { isIPv4 } from "node:net";
import { LAN_VERSION, type ListedHost, type OpenRoom, ROOM_CODE } from "@open-neo-rts/net";
import { SIM_VERSION } from "@open-neo-rts/sim";

export const MAX_ROOMS = 8;

export function validName(name: unknown): name is string {
  return typeof name === "string" && name.length <= 24 && !!name.trim() && !/\p{Cc}/u.test(name);
}

/** Only the operator can supply destinations. Never follow addresses from a room or browser. */
export function peerAddresses(peers: string[], lan: boolean) {
  const addresses = [...new Set(peers)];
  if (addresses.length > 16) throw new Error("Specify up to 16 game hosts");
  for (const address of addresses) {
    const [ip, port] = address.split(":");
    const local =
      ip &&
      (lan ? /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip) : ip === "127.0.0.1");
    if (!local || !isIPv4(ip) || !/^[\d.]+:[1-9]\d{0,4}$/.test(address) || Number(port) > 65535)
      throw new Error(
        lan
          ? "Use --peer with a private IPv4 address and port"
          : "Use --peer 127.0.0.1:PORT or enable --lan for private addresses",
      );
  }
  return addresses;
}

/** A host advertises only its own joinable rooms, even when two hosts list each other. */
export async function readHost(address: string, hash: string): Promise<ListedHost> {
  const offline: ListedHost = { address, status: "offline", rooms: [] };
  try {
    const response = await fetch(`http://${address}/rooms/list`, {
      redirect: "error",
      signal: AbortSignal.timeout(2000),
      headers: { "Accept-Encoding": "identity" },
    });
    const length = Number(response.headers.get("content-length"));
    if (
      !response.ok ||
      !(length > 0 && length <= 4096) ||
      response.headers.has("content-encoding")
    ) {
      await response.body?.cancel();
      return offline;
    }
    const data = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      !("version" in data && "sim" in data && "hash" in data && "rooms" in data)
    )
      return offline;
    if (data.version !== LAN_VERSION || data.sim !== SIM_VERSION || data.hash !== hash)
      return { address, status: "incompatible", rooms: [] };
    if (!Array.isArray(data.rooms) || data.rooms.length > MAX_ROOMS) return offline;
    const rooms: OpenRoom[] = [];
    for (const row of data.rooms) {
      if (typeof row?.code !== "string" || !ROOM_CODE.test(row.code) || !validName(row.host))
        return offline;
      rooms.push({ code: row.code, host: row.host });
    }
    return { address, status: "online", rooms };
  } catch {
    return offline;
  }
}
