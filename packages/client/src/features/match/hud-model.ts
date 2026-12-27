import {
  checkPlacement,
  type GameplayDefinition,
  type PresentedEntity,
  providesBuildRadius,
  type SeatSnapshot,
  type SpawnCell,
  structureFootprint,
  withinBuildRadius,
} from "@open-neo-rts/sim";
import { type MatchMap, resourceNodeOrigin, resourceOccupies } from "@open-neo-rts/sim/maps";

export interface HudDefinition {
  gameplay: GameplayDefinition;
  name: string;
  description: string;
  icon?: string;
}

export function selectedEntities(snapshot: SeatSnapshot, handles: readonly string[]) {
  const selected = new Set(handles);
  return snapshot.entities.filter((entity) => selected.has(entity.handle));
}

/** Match the simulation's deployment modifier for both the details panel and world guide. */
export function weaponRanges(definition: GameplayDefinition, entity: PresentedEntity) {
  const mode = entity.deploy?.active ? definition.deployMode : undefined;
  return definition.weapons.map(
    ({ rangeSubcells: [min, max] }) =>
      [
        min,
        mode ? Math.floor((max * mode.rangePerMille) / 1000) + mode.rangeBonusSubcells : max,
      ] as const,
  );
}

export function completedDefinitions(snapshot: SeatSnapshot, force: number) {
  return new Set(
    snapshot.entities
      .filter((entity) => entity.force === force && entity.health > 0 && !entity.constructionSite)
      .map((entity) => entity.definition),
  );
}

/** Advice uses only copied owned state. The worker repeats every rule at command execution. */
export function recipeLock(definition: GameplayDefinition, snapshot: SeatSnapshot, force: number) {
  if (!definition.construction) return "unpriced";
  const completed = completedDefinitions(snapshot, force);
  if (definition.requires.some((required) => !completed.has(required))) return "requirements";
  return undefined;
}

export function affordable(definition: GameplayDefinition, snapshot: SeatSnapshot, force: number) {
  const bank = snapshot.banks?.find((bank) => bank.force === force)?.resources;
  return (
    !!bank &&
    !!definition.construction &&
    Object.entries(definition.construction.cost).every(
      ([id, value]) => (bank[id as keyof typeof bank] ?? 0) >= value,
    )
  );
}

export function idleBuilder(entity: PresentedEntity, definition: GameplayDefinition | undefined) {
  return (
    definition?.role === "builder" &&
    entity.health > 0 &&
    !entity.order &&
    !entity.queuedOrders?.length &&
    !entity.constructionOrder &&
    !entity.repairOrder &&
    !entity.holdPosition &&
    !entity.salvageOrder
  );
}

/** Rotated footprint preview is advisory; hidden occupancy and normal placement stay worker-owned. */
export function footprintCells(
  definition: GameplayDefinition,
  x: number,
  y: number,
  rotation: number,
) {
  const [width = 1, depth = 1] = definition.footprint ?? [];
  const w = rotation % 2 ? depth : width,
    d = rotation % 2 ? width : depth;
  return Array.from({ length: w * d }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }));
}

export function placementOrigin(
  definition: GameplayDefinition,
  cell: { x: number; y: number },
  map: MatchMap,
  snapshot: SeatSnapshot,
) {
  if (!definition.nodeKinds?.length) return cell;
  for (const resource of map.resources ?? []) {
    if (
      resource.kind === "ore" ||
      !definition.nodeKinds.includes(resource.kind) ||
      !resourceOccupies(resource, cell.x, cell.y)
    )
      continue;
    const origin = resourceNodeOrigin(resource);
    if (
      snapshot.resourceNodes?.some(
        (node) =>
          node.kind === resource.kind && node.x === origin.x * 1024 && node.y === origin.y * 1024,
      )
    )
      return origin;
  }
  return cell;
}

export interface PlacementAdvice {
  cells: SpawnCell[];
  reason: "clear" | "unseen" | "radius" | "occupied" | "terrain" | "node";
}

/** Never probe the worker for occupancy. Even one unseen cell keeps the whole preview neutral. */
export function placementAdvice(
  target: GameplayDefinition,
  origin: { x: number; y: number },
  rotation: number,
  map: MatchMap,
  snapshot: SeatSnapshot,
  force: number,
  definitions: ReadonlyMap<string, HudDefinition>,
): PlacementAdvice {
  const { width, height } = map.terrain;
  const cells = footprintCells(target, origin.x, origin.y, rotation);
  if (
    snapshot.mode !== "controlled" ||
    cells.some(
      ({ x, y }) =>
        x >= 0 &&
        y >= 0 &&
        x < width &&
        y < height &&
        !snapshot.fog?.some(
          (grid) =>
            grid.width === width && grid.height === height && grid.cells[y * width + x] === 2,
        ),
    )
  )
    return { cells, reason: "unseen" };

  const providers: ReturnType<typeof structureFootprint>[] = [];
  const occupied: ReturnType<typeof structureFootprint>[] = [];
  for (const entity of [...snapshot.entities, ...(snapshot.remains ?? [])]) {
    const spec = definitions.get(entity.definition)?.gameplay;
    if (!spec || ("kind" in entity && entity.kind !== "rubble")) continue;
    if (spec.kind === "unit" && entity.force === force) continue;
    if (spec.kind === "prop" && spec.blocks === "nothing") continue;
    const area = structureFootprint(spec, entity.x, entity.y, entity.facing);
    occupied.push(area);
    if (
      "health" in entity &&
      entity.force === force &&
      !entity.constructionSite &&
      providesBuildRadius(spec)
    )
      providers.push(area);
  }
  const node =
    target.nodeKinds &&
    map.resources?.find((resource) => {
      const anchor = resourceNodeOrigin(resource);
      return (
        resource.kind !== "ore" &&
        target.nodeKinds?.includes(resource.kind) &&
        anchor.x === origin.x &&
        anchor.y === origin.y
      );
    });
  const result = checkPlacement(
    map.terrain,
    { footprint: target.footprint ?? [], ...(target.cells && { cells: target.cells }) },
    origin.x,
    origin.y,
    rotation,
    {
      isBlocked: (x, y) =>
        occupied.some(
          (area) =>
            x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.depth,
        ) ||
        !!map.resources?.some((resource) => resource !== node && resourceOccupies(resource, x, y)),
    },
  );
  let reason: PlacementAdvice["reason"] = "clear";
  for (const cell of result.cells) {
    if (target.nodeKinds?.length && !node) {
      cell.failure = "not_node";
      reason = "node";
    } else if (cell.failure) {
      reason = cell.failure === "blocked" ? "occupied" : "terrain";
    } else if (!withinBuildRadius(target, cell, providers)) {
      cell.failure = "blocked";
      if (reason === "clear") reason = "radius";
    }
  }
  return { cells: result.cells, reason };
}
