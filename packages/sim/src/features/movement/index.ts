// Granted move, attack-move and stop orders; map movement uses the terrain path follower.

import { atan2, divFloor, isqrt } from "@open-neo-rts/deterministic";
import { type Grant, hasGrant, type Rejection, type UnitMove } from "../../commands";
import { defineComponent, type World } from "../../ecs";
import type { Feature, Kernel } from "../../kernel";
import type { MatchMap } from "../../match-map";
import { AttackMoveOrder, clearAttackOrder, HoldPosition } from "../combat";
import { BuilderConstruction, clearConstructionOrder } from "../construction";
import { suspendRepair } from "../construction/repair";
import type { NormalMatchSetup } from "../control";
import { suspendHarvesting } from "../economy/harvesting";
import { type Definition, OwnerForce, Template, Transform } from "../entities";
import { suspendSalvage } from "../salvage";
import { formationSlots } from "./formation";

export { formationLine } from "./formation";
export * from "./navigation";
export * from "./path-scheduler";
export * from "./path-search";
export * from "./reachability";

/** Where a unit is moving, in subcells. Present only while it has a move order. */
export const MoveIntent = defineComponent("MoveIntent", {
  x: "i32",
  y: "i32",
  attackMove: "u8",
  pace: "u32",
  /** Final heading plus one. Zero leaves the heading free. */
  arrival: "u32",
});
/** Terminal map movement failure: 1 = no clear start/destination, 2 = bounded stuck retries exhausted. */
export const MovementFailure = defineComponent("MovementFailure", { reason: "u8" });

/** Zero means individual speed. A paused attack-move keeps its cap until it resumes. */
export function setFormationMovement(kernel: Kernel, id: number, pace: number, arrival: number) {
  const { world } = kernel;
  if (arrival && !world.has(id, MoveIntent) && !world.has(id, MovementFailure)) {
    kernel.movement?.order(
      id,
      { x: world.get(id, Transform, "x"), y: world.get(id, Transform, "y") },
      true,
    );
    if (world.has(id, MoveIntent) && world.has(id, AttackMoveOrder))
      world.set(id, MoveIntent, "attackMove", 1);
  }
  if (world.has(id, MoveIntent)) {
    world.set(id, MoveIntent, "pace", pace);
    world.set(id, MoveIntent, "arrival", arrival);
  }
  if (world.has(id, AttackMoveOrder)) {
    world.set(id, AttackMoveOrder, "pace", pace);
    world.set(id, AttackMoveOrder, "arrival", arrival);
  }
}

/**
 * `unit.move` and `unit.stop` for a match created with `definitions` and `grants`, and the movement system:
 * each tick a unit turns toward its target at its turn rate, in place, then advances at its speed once it
 * faces the target, and snaps onto it on arrival.
 */
// ponytail: grants are fixed for the match; they move into kernel state when control (phase 2) changes them.
export function movementFeature(match: {
  definitions: readonly Definition[];
  grants: readonly Grant[];
  map?: MatchMap;
  normal?: NormalMatchSetup;
}): Feature {
  const { definitions, grants } = match;
  const speedOf = (world: World, id: number) =>
    definitions[world.get(id, Template, "definition")]?.speed ?? 0;

  /** Replaces each unit's orders with a move to `target`, or drops them. All or nothing on grants. */
  function order(
    kernel: Kernel,
    seat: number,
    entities: readonly number[],
    target?: UnitMove,
    attackMove = 0,
    hold = false,
  ): Rejection | undefined {
    const { world, tick } = kernel;
    if (target?.endX !== undefined && !match.normal) return "bad_payload";
    // Units may have died since the order was issued; IDs are never reused, so skip them.
    const actors = match.normal ? [...new Set(entities)].sort((a, b) => a - b) : entities;
    const ids = actors.filter(
      (id) =>
        world.isAlive(id) &&
        world.has(id, Template) &&
        world.has(id, Transform) &&
        (!hold || !!definitions[world.get(id, Template, "definition")]?.domain),
    );
    const force = (id: number) => world.get(id, OwnerForce, "force");
    if (!ids.every((id) => hasGrant(grants, seat, force(id), "unit.orders", tick)))
      return "no_grant";
    if (target && ids.length && ids.every((id) => kernel.unitModes?.active(id))) return "immobile";
    if (target) kernel.movement?.refreshOccupancy();
    const formation =
      target && match.normal && ids.length > 1
        ? formationSlots(
            kernel,
            definitions,
            ids.filter((id) => speedOf(world, id) > 0 && !kernel.unitModes?.active(id)),
            target,
          )
        : undefined;
    for (const id of ids) {
      if (target && kernel.unitModes?.active(id)) continue;
      kernel.transport?.cancel(id);
      if (match.normal) suspendHarvesting(kernel, id);
      if (match.normal) clearAttackOrder(kernel, id);
      if (match.normal) suspendRepair(kernel, id);
      if (match.normal) suspendSalvage(kernel, id);
      if (match.normal && world.has(id, BuilderConstruction)) clearConstructionOrder(kernel, id);
      if (kernel.movement && world.has(id, MovementFailure)) world.remove(id, MovementFailure);
      if (world.has(id, MoveIntent)) world.remove(id, MoveIntent);
      kernel.movement?.cancel(id);
      if (target && speedOf(world, id) > 0) {
        const destination = formation?.slots.get(id) ?? { x: target.x, y: target.y };
        if (kernel.movement) kernel.movement.order(id, destination);
        else world.add(id, MoveIntent, destination);
        if (world.has(id, MoveIntent)) world.set(id, MoveIntent, "attackMove", attackMove);
        if (match.normal && attackMove) world.add(id, AttackMoveOrder, destination);
        if (formation) setFormationMovement(kernel, id, formation.pace, formation.arrival);
      }
      if (match.normal && hold && definitions[world.get(id, Template, "definition")]?.domain)
        world.add(id, HoldPosition);
    }
  }

  return {
    components: [
      Template,
      OwnerForce,
      Transform,
      MoveIntent,
      ...(match.map ? [MovementFailure] : []),
    ],
    systems: {
      movement: [
        (kernel) =>
          kernel.movement ? kernel.movement.tick() : movementSystem(kernel, definitions),
      ],
    },
    handlers: {
      "unit.move": (kernel, { seat, payload }) =>
        payload.append === 1 && !match.normal
          ? "bad_payload"
          : order(kernel, seat, payload.entities, payload),
      "unit.attackMove": (kernel, { seat, payload }) =>
        payload.append === 1 && !match.normal
          ? "bad_payload"
          : order(kernel, seat, payload.entities, payload, 1),
      "unit.stop": (kernel, { seat, payload: { entities, append } }) =>
        append === 1 && !match.normal ? "bad_payload" : order(kernel, seat, entities),
      "unit.hold": (kernel, { seat, payload: { entities } }) =>
        match.normal ? order(kernel, seat, entities, undefined, 0, true) : "bad_payload",
    },
  };
}

function movementSystem(kernel: Kernel, definitions: readonly Definition[]): void {
  const world = kernel.world;
  for (const id of world.query(MoveIntent, Transform, Template)) {
    if (kernel.disabled?.(id)) continue;
    if (kernel.unitModes?.active(id)) {
      world.remove(id, MoveIntent);
      continue;
    }
    const definition = definitions[world.get(id, Template, "definition")] as Definition;
    const { turnRate } = definition;
    const speed = Math.floor((definition.speed * (1000 - (kernel.slowPerMille?.(id) ?? 0))) / 1000);
    const x = world.get(id, Transform, "x");
    const y = world.get(id, Transform, "y");
    const dx = world.get(id, MoveIntent, "x") - x;
    const dy = world.get(id, MoveIntent, "y") - y;
    if (dx === 0 && dy === 0) {
      world.remove(id, MoveIntent);
      continue;
    }
    // The signed shorter way round, in [-half turn, half turn); exactly opposite turns clockwise.
    const facing = world.get(id, Transform, "facing");
    const turn = ((atan2(dy, dx) - facing + 0x8000) & 0xffff) - 0x8000;
    const step = Math.max(0 - turnRate, Math.min(turnRate, turn));
    world.set(id, Transform, "facing", (facing + step) & 0xffff);
    if (step !== turn) continue;
    const distance = isqrt(dx * dx + dy * dy);
    if (distance <= speed) {
      world.set(id, Transform, "x", x + dx);
      world.set(id, Transform, "y", y + dy);
      world.remove(id, MoveIntent);
      continue;
    }
    // Straight at the target, each axis rounded to nearest: the larger one always advances, neither overshoots.
    world.set(id, Transform, "x", x + divFloor(2 * dx * speed + distance, 2 * distance));
    world.set(id, Transform, "y", y + divFloor(2 * dy * speed + distance, 2 * distance));
  }
}
