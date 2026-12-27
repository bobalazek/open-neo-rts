import { expect, test } from "bun:test";
import type { GameplayDefinition, PresentedEntity, SeatSnapshot } from "@open-neo-rts/sim";
import { flatMap } from "@open-neo-rts/sim/testing";
import { createControlGroups } from "./groups";
import {
  affordable,
  footprintCells,
  idleBuilder,
  placementAdvice,
  placementOrigin,
  recipeLock,
  selectedEntities,
} from "./hud-model";

const definition: GameplayDefinition = {
  id: "core.structure:fixture/producer",
  kind: "structure",
  health: 100,
  speed: 0,
  turnRate: 0,
  tags: [],
  construction: { cost: { credits: 100, materials: 20 }, buildTicks: 40 },
  requires: ["core.structure:fixture/hq"],
  producedBy: [],
  produces: [],
  builds: [],
  spawnsWith: [],
  weapons: [],
  abilities: [],
  research: [],
  adjacency: [],
  footprint: [3, 2],
};
const entity: PresentedEntity = {
  handle: "e1",
  definition: "core.structure:fixture/hq",
  force: 0,
  x: 1024,
  y: 1024,
  facing: 0,
  health: 100,
  maxHealth: 100,
  order: null,
};
const snapshot = (entities: PresentedEntity[] = [entity]): SeatSnapshot => ({
  tick: 0,
  mode: "controlled",
  entities,
  banks: [
    {
      force: 0,
      resources: { credits: 100, materials: 20, "industrial-capacity": 0, "salvage-points": 0 },
    },
  ],
});

test("HUD recipe advice requires completed owned structures and every stock; missing prices stay unavailable", () => {
  expect(recipeLock(definition, snapshot(), 0)).toBeUndefined();
  expect(affordable(definition, snapshot(), 0)).toBe(true);
  for (const changed of [{ constructionSite: true as const }, { force: 1 }, { health: 0 }])
    expect(recipeLock(definition, snapshot([{ ...entity, ...changed }]), 0)).toBe("requirements");
  expect(recipeLock({ ...definition, construction: null }, snapshot(), 0)).toBe("unpriced");
  expect(affordable(definition, { ...snapshot(), banks: [] }, 0)).toBe(false);
  const missingMaterials = snapshot();
  missingMaterials.banks = [
    {
      force: 0,
      resources: { credits: 100, materials: 19, "industrial-capacity": 0, "salvage-points": 0 },
    },
  ];
  expect(affordable(definition, missingMaterials, 0)).toBe(false);
  expect(
    affordable(
      { ...definition, construction: { cost: { credits: 0 }, buildTicks: 0 } },
      snapshot(),
      0,
    ),
  ).toBe(true);
});

test("HUD selection never recovers absent handles and assigned builders are not idle", () => {
  expect(selectedEntities(snapshot(), ["e1", "hidden-enemy", "e1"])).toEqual([entity]);
  const builder = { ...definition, kind: "unit" as const, role: "builder" };
  expect(idleBuilder(entity, builder)).toBe(true);
  expect(
    idleBuilder({ ...entity, constructionOrder: { site: "e2", state: "blocked" } }, builder),
  ).toBe(false);
  expect(
    idleBuilder(
      { ...entity, repairOrder: { target: "e2", state: "funds", workRemainder: 0 } },
      builder,
    ),
  ).toBe(false);
  expect(idleBuilder({ ...entity, health: 0 }, builder)).toBe(false);
});

test("advisory non-square footprints rotate at the same selected origin", () => {
  expect(footprintCells(definition, 10, 20, 0)).toEqual([
    { x: 10, y: 20 },
    { x: 11, y: 20 },
    { x: 12, y: 20 },
    { x: 10, y: 21 },
    { x: 11, y: 21 },
    { x: 12, y: 21 },
  ]);
  expect(footprintCells(definition, 10, 20, 1)).toEqual([
    { x: 10, y: 20 },
    { x: 11, y: 20 },
    { x: 10, y: 21 },
    { x: 11, y: 21 },
    { x: 10, y: 22 },
    { x: 11, y: 22 },
  ]);
});

test("construction advice uses rotated completed providers, public blockers and current sight", () => {
  const map = flatMap(40);
  const hq = { ...entity, x: 10 * 1024, y: 10 * 1024, facing: 0 };
  const view = snapshot([hq]);
  const cells = new Uint8Array(1600).fill(2);
  view.fog = [{ group: 0, width: 40, height: 40, cells }];
  const catalog = new Map([[hq.definition, { gameplay: definition, name: "HQ", description: "" }]]);
  const at = (x: number, target = definition) =>
    placementAdvice(target, { x, y: 10 }, 0, map, view, 0, catalog);
  expect(at(11).reason).toBe("occupied");
  expect(at(15).reason).toBe("clear");
  expect(
    at(16)
      .cells.filter((cell) => cell.failure)
      .map((cell) => cell.x),
  ).toEqual([18, 18]);
  expect(at(15, { ...definition, role: "defense" }).reason).toBe("radius");
  expect(at(3).reason).toBe("terrain");
  view.entities = [{ ...hq, constructionSite: true }];
  expect(at(15).reason).toBe("radius");
  view.entities = [{ ...hq, force: 1 }];
  expect(at(15).reason).toBe("radius");
  cells[10 * 40 + 11] = 1;
  expect(at(11).reason).toBe("unseen");
  expect(at(11).cells.some((cell) => cell.failure)).toBe(false);
  delete view.fog;
  expect(at(11).reason).toBe("unseen");
});

test("extractors only snap to discovered nodes and do not need a nearby structure", () => {
  const map = {
    ...flatMap(40),
    resources: [{ kind: "materials" as const, position: [20480, 20480] as const }],
  };
  const target = {
    ...definition,
    role: "extractor",
    nodeKinds: ["materials"] as const,
    footprint: [2, 2] as const,
  };
  const view = snapshot([]);
  const pointer = { x: 20, y: 20 };
  expect(placementOrigin(target, pointer, map, view)).toEqual(pointer);
  view.resourceNodes = [{ kind: "materials", x: 19 * 1024, y: 19 * 1024 }];
  view.fog = [{ group: 0, width: 40, height: 40, cells: new Uint8Array(1600).fill(2) }];
  const origin = placementOrigin(target, pointer, map, view);
  expect(origin).toEqual({ x: 19, y: 19 });
  expect(placementAdvice(target, origin, 0, map, view, 0, new Map()).reason).toBe("clear");
  expect(placementAdvice(target, pointer, 0, map, view, 0, new Map()).reason).toBe("node");
});

test("control groups copy, add, replace and drop dead or no-longer-owned handles", () => {
  const groups = createControlGroups();
  const selected = ["e1", "e2"];
  groups.set(1, selected);
  selected.push("e3");
  groups.set(1, ["e2", "e4"], true);
  expect(groups.get(1)).toEqual(["e1", "e2", "e4"]);
  const copied = groups.get(1);
  copied.length = 0;
  expect(groups.get(1)).toHaveLength(3);
  groups.prune(new Set(["e2"]));
  expect(groups.get(1)).toEqual(["e2"]);
  groups.set(1, ["e5"]);
  expect(groups.get(1)).toEqual(["e5"]);
  groups.set(-1, ["invalid"]);
  expect(groups.get(-1)).toEqual([]);
});
