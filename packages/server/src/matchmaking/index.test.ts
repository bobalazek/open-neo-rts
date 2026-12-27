import { expect, test } from "bun:test";
import { LAN_VERSION } from "@open-neo-rts/net";
import { SIM_VERSION } from "@open-neo-rts/sim";
import { MAX_ROOMS, peerAddresses, readHost } from ".";

test("host links are explicit, bounded and scoped to the selected network", () => {
  const local = "127.0.0.1:4360";
  const lan = ["192.168.1.2:4321", "10.0.0.1:4321", "172.31.0.1:1234"];
  expect(peerAddresses([local, local], false)).toEqual([local]);
  expect(peerAddresses(lan, true)).toEqual(lan);
  expect(() => peerAddresses(lan, false)).toThrow();
  for (const address of [
    local,
    "192.168.1.1",
    "192.168.1.1:0",
    "192.168.1.1:65536",
    "10.0.0.300:1234",
    "172.32.0.1:4321",
    "192.168.0.1:80/rooms",
    "game.example:80",
    "10.0.0.1:80@game.example",
  ])
    expect(() => peerAddresses([address], true)).toThrow();
  expect(() =>
    peerAddresses(
      Array.from({ length: 17 }, (_, i) => `10.0.0.${i + 1}:4321`),
      true,
    ),
  ).toThrow();
});

test("a peer supplies room names and codes only, and cannot redirect the directory", async () => {
  const room = { code: "ABC234", host: "Red" };
  const listing = {
    version: LAN_VERSION,
    sim: SIM_VERSION,
    hash: "core",
    rooms: [{ ...room, origin: "http://other.example", token: "ignored" }],
  };
  let reply = () => Response.json(listing);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      return new URL(req.url).pathname === "/rooms/list" ? reply() : Response.json(listing);
    },
  });
  try {
    const address = `127.0.0.1:${server.port}`;
    const poll = () => readHost(address, "core");
    expect(await poll()).toEqual({ address, status: "online", rooms: [room] });
    for (const mismatch of [{ hash: "wrong" }, { sim: -1 }, { version: -1 }]) {
      reply = () => Response.json({ ...listing, ...mismatch });
      expect(await poll()).toEqual({ address, status: "incompatible", rooms: [] });
    }
    for (const rooms of [
      [{ ...room, code: "/lobby" }],
      [{ ...room, host: "bad\nname" }],
      Array(MAX_ROOMS + 1).fill(room),
      [null],
    ]) {
      reply = () => Response.json({ ...listing, rooms });
      expect(await poll()).toEqual({ address, status: "offline", rooms: [] });
    }
    reply = () => Response.json({ ...listing, junk: "a".repeat(4096) });
    expect((await poll()).status).toBe("offline");
    reply = () => Response.redirect(`http://${address}/elsewhere`);
    expect((await poll()).status).toBe("offline");
  } finally {
    server.stop(true);
  }
});
