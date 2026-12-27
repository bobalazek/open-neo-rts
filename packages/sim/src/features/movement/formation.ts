import { atan2, divFloor, isqrt } from "@open-neo-rts/deterministic";
import type { UnitMove } from "../../commands";
import type { Kernel } from "../../kernel";
import { type Definition, OwnerForce, Template, Transform } from "../entities";
import type { NavigationGrid } from "./navigation";
import { clearSegment, type Point } from "./segment";

/** Read the same start-of-tick positions for both sides of a crossing. */
export function formationSteering({ world }: Kernel, definitions: readonly Definition[]) {
  type Neighbour = Point & { id: number; radius: number };
  const cells = new Map<number, Neighbour[]>();
  const size = definitions.reduce((max, d) => Math.max(max, 4 * (d.radiusSubcells ?? 0)), 2048);
  const key = (id: number, p: Point) =>
    world.get(id, OwnerForce, "force") * 258 * 258 +
    Math.floor(p.y / size) * 258 +
    Math.floor(p.x / size);
  for (const id of world.query(Transform, Template, OwnerForce)) {
    const def = definitions[world.get(id, Template, "definition")];
    if (!def?.speed || def.domain === "air") continue;
    const unit = {
      id,
      x: world.get(id, Transform, "x"),
      y: world.get(id, Transform, "y"),
      radius: def.radiusSubcells ?? 0,
    };
    const cell = key(id, unit);
    const list = cells.get(cell);
    if (list) list.push(unit);
    else cells.set(cell, [unit]);
  }
  return (
    id: number,
    p: Point,
    goal: Point,
    grid: NavigationGrid,
    speed: number,
  ): Point | undefined => {
    const dx = goal.x - p.x,
      dy = goal.y - p.y;
    const distance = isqrt(dx * dx + dy * dy);
    if (distance <= speed || speed < 2) return;
    const cell = key(id, p);
    let nearest = size * size,
      side = 0,
      first = 0;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const list = cells.get(cell + y * 258 + x);
        if (!list) continue;
        for (const other of list) {
          if (other.id === id) continue;
          const a = other.x - p.x,
            b = other.y - p.y,
            d = a * a + b * b;
          if (d > nearest || (d === nearest && other.id >= first)) continue;
          const dot = a * dx + b * dy;
          if (dot < 0 || (dot === 0 && (d || id < other.id))) continue;
          const clearance = Math.max(896, grid.radiusSubcells + other.radius);
          const cross = dx * b - dy * a;
          if (d >= (clearance * 2) ** 2 || Math.abs(cross) >= clearance * distance) continue;
          nearest = d;
          first = other.id;
          // Head-on traffic passes on its own right. Stacked followers yield first.
          side = d === 0 ? 0 : cross > 0 ? -1 : 1;
        }
      }
    if (!first) return;
    const advance = (delta: number) => divFloor(delta * speed + distance, 2 * distance);
    if (side && distance > 2 * speed) {
      const next = { x: p.x + advance(dx - side * dy), y: p.y + advance(dy + side * dx) };
      if (clearSegment(grid, p, next) && clearSegment(grid, next, goal)) return next;
    }
    return { x: p.x + advance(dx), y: p.y + advance(dy) };
  };
}

/** Requested slots only. Terrain and occupancy are resolved privately by each path. */
export function formationLine(count: number, start: Point, end: Point) {
  if (count < 2) throw new RangeError("A formation needs at least two movers");
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const slots = Array.from({ length: count }, (_, i) => ({
    x: start.x + divFloor(dx * i, count - 1),
    y: start.y + divFloor(dy * i, count - 1),
  }));
  return { slots, facing: atan2(-dx, dy) };
}

/** Sorted movers get the nearest free slot relative to their current centre.
 * Only the path follower may resolve obstacles, including hidden ones. */
export function formationSlots(
  { world, map }: Kernel,
  definitions: readonly Definition[],
  movers: readonly number[],
  target: Pick<UnitMove, "x" | "y" | "endX" | "endY">,
) {
  const count = movers.length;
  if (!map || count < 2) return;
  let sumX = 0,
    sumY = 0,
    radius = 0,
    pace = 0x7fffffff;
  for (const id of movers) {
    sumX += world.get(id, Transform, "x");
    sumY += world.get(id, Transform, "y");
    const definition = definitions[world.get(id, Template, "definition")];
    if (!definition) throw new Error("Missing formation member definition");
    radius = Math.max(radius, definition.radiusSubcells ?? 0);
    pace = Math.min(pace, definition.speed);
  }
  const line =
    target.endX !== undefined && target.endY !== undefined
      ? formationLine(count, target, { x: target.endX, y: target.endY })
      : undefined;
  const dx = Math.floor((target.x + (target.endX ?? target.x)) / 2) - Math.floor(sumX / count);
  const dy = Math.floor((target.y + (target.endY ?? target.y)) / 2) - Math.floor(sumY / count);
  const free = line?.slots ?? compactSlots(count, radius, target, dx, dy, map.terrain);
  if (!free) return;
  const slots = new Map<number, Point>();
  for (const id of movers) {
    const px = world.get(id, Transform, "x") + dx;
    const py = world.get(id, Transform, "y") + dy;
    const distance = (slot: Point) => (slot.x - px) ** 2 + (slot.y - py) ** 2;
    const nearest = free.reduce((best, slot) => (distance(slot) < distance(best) ? slot : best));
    slots.set(id, nearest);
    free.splice(free.indexOf(nearest), 1);
  }
  return { slots, pace, arrival: line ? line.facing + 1 : 0 };
}

function compactSlots(
  count: number,
  radius: number,
  target: Point,
  dx: number,
  dy: number,
  terrain: { width: number; height: number },
) {
  const acrossX = Math.abs(dy) >= Math.abs(dx);
  const columns = isqrt(2 * count + 3);
  const rows = Math.floor((count + columns - 1) / columns);
  const inset = Math.max(radius, 512);
  const gap = Math.min(
    Math.max(1, Math.floor((2 * radius + 1023) / 1024)) * 1024,
    Math.floor(((acrossX ? terrain.width : terrain.height) * 1024 - 2 * inset) / (columns - 1)),
    Math.floor(
      ((acrossX ? terrain.height : terrain.width) * 1024 - 2 * inset) / Math.max(1, rows - 1),
    ),
  );
  if (gap <= 0) return;
  const start = (value: number, cells: number, length: number) => {
    const span = (length - 1) * gap;
    return Math.max(inset, Math.min(cells * 1024 - inset - span, value - Math.floor(span / 2)));
  };
  const x = start(target.x, terrain.width, acrossX ? columns : rows);
  const y = start(target.y, terrain.height, acrossX ? rows : columns);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const width = Math.min(columns, count - row * columns);
    const side = (i % columns) * gap + Math.floor(((columns - width) * gap) / 2);
    const forward = ((acrossX ? dy : dx) < 0 ? row : rows - row - 1) * gap;
    return { x: x + (acrossX ? side : forward), y: y + (acrossX ? forward : side) };
  });
}
