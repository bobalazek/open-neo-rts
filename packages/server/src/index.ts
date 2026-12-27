import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { trainingDuel } from "./match-host/training";
import { peerAddresses } from "./matchmaking";
import { rooms } from "./rooms";

export async function hostGames(dist: string, port: number, lan = false, peers: string[] = []) {
  const index = Bun.file(join(dist, "index.html"));
  if (!(await index.exists())) throw new Error("Run bun run build before starting the game host");
  const addresses = lan
    ? Object.values(networkInterfaces()).flatMap(
        (items) =>
          items
            ?.filter((iface) => iface.family === "IPv4" && !iface.internal)
            .map((iface) => iface.address) ?? [],
      )
    : [];
  const allowed = new Set(["localhost", "127.0.0.1", ...addresses]);
  const html = (await index.text()).replace("</head>", '<meta name="neo-lan" content="1"></head>');
  const hosts = peerAddresses(peers, lan).filter(
    (address) => ![...allowed].some((ip) => address === `${ip}:${port}`),
  );
  const { websocket, listing } = rooms(trainingDuel(), hosts);
  const server = Bun.serve({
    hostname: lan ? "0.0.0.0" : "127.0.0.1",
    port,
    development: false,
    websocket,
    async fetch(req, server) {
      const url = new URL(req.url);
      if (!allowed.has(url.hostname) || req.method !== "GET")
        return new Response(null, { status: 403 });
      if (url.pathname === "/rooms/list")
        return Response.json(listing(), { headers: { "Cache-Control": "no-store" } });
      if (url.pathname === "/rooms") {
        const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
        const lanUrl = local && addresses[0] ? `http://${addresses[0]}:${server.port}` : undefined;
        if (
          req.headers.get("origin") === url.origin &&
          server.upgrade(req, { data: { since: Date.now(), count: 0, lanUrl } })
        )
          return;
        return new Response(null, { status: 403 });
      }
      if (url.pathname === "/index.html" || !url.pathname.includes("."))
        return new Response(html, {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      if (!/^\/[\w-]+(?:\.[\w-]+)+$/.test(url.pathname)) return new Response(null, { status: 404 });
      const file = Bun.file(join(dist, url.pathname));
      return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
    },
  });
  return { server, addresses };
}
