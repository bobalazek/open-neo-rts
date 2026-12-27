import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTerrain, resolvePacks, type TerrainLayers } from "@open-neo-rts/content";
import {
  compileGameplayCatalog,
  createNormalMatchSetup,
  toMatchResources,
} from "@open-neo-rts/sim";
import map from "../../../../content/core/maps/training-grounds/map.json";

/** Build once from the host's installed pack. A player can never supply a scenario. */
export function trainingDuel() {
  const root = resolve(import.meta.dir, "../../../../content/core");
  const files = Array.from(new Bun.Glob("**/*").scanSync({ cwd: root, onlyFiles: true })).sort();
  const json = new Map<string, unknown>(),
    bytes = new Map<string, Uint8Array>();
  for (const file of files) {
    const source = resolve(root, file);
    if (file.endsWith(".json")) json.set(file, JSON.parse(readFileSync(source, "utf8")));
    else if (!file.includes("/source/") && !file.endsWith(".gitkeep"))
      bytes.set(`core/${file}`, readFileSync(source));
  }
  const catalog = compileGameplayCatalog(
    resolvePacks([{ id: "core", files, json }], "0.1.0", { bytes }),
  );
  const layers: TerrainLayers = {};
  for (const [key, file] of Object.entries(map.layers)) {
    const layer = bytes.get(`core/maps/training-grounds/${file}`);
    if (!layer) throw new Error(`Missing Training Grounds layer: ${file}`);
    layers[key as keyof TerrainLayers] = layer;
  }
  const terrain = parseTerrain(map.size.width, map.size.height, layers, map.biome);
  if (map.objects.length) throw new Error("Training Grounds cannot contain placed objects yet");
  return createNormalMatchSetup({
    catalog,
    seed: 1,
    settings: { fog: "standard", veterancy: true },
    mapSupport: { start: "faction", players: map.players },
    map: {
      id: `core.${map.id}`,
      terrain: {
        width: terrain.width,
        height: terrain.height,
        level: [...terrain.level],
        ramp: [...terrain.ramp],
        surface: [...terrain.surface],
        water: [...terrain.water],
        biome: [...terrain.biome],
      },
      spawns: map.spawns.map((spawn) => ({
        id: spawn.id,
        position: [
          Math.round((spawn.position[0] as number) * 1024),
          Math.round((spawn.position[1] as number) * 1024),
        ] as const,
        facing: Math.round((spawn.facing * 65536) / 360) & 0xffff,
      })),
      resources: toMatchResources(map.resources),
      objects: [],
    },
    forces: ["north-west", "south-east"].map((spawn, index) => ({
      index,
      team: index,
      spawn,
      faction: "core.faction:eastern-collective",
    })),
    seats: [1, 2],
    grants: [0, 1].map((force) => ({
      force,
      seat: force + 1,
      grantedAtTick: 0,
      scopes: [
        "unit.orders",
        "unit.abilities",
        "economy.build",
        "production.queue",
        "commander.abilities",
        "surrender",
      ],
    })),
  });
}
