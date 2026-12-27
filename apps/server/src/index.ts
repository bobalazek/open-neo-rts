import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { hostGames } from "@open-neo-rts/server";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: { lan: { type: "boolean" }, peer: { type: "string", multiple: true } },
});
const { server, addresses } = await hostGames(
  resolve(import.meta.dir, "../../web/dist"),
  Number(process.env.PORT ?? 4321),
  values.lan,
  values.peer,
);
for (const host of ["127.0.0.1", ...addresses])
  console.log(`Multiplayer: http://${host}:${server.port}/multiplayer`);
