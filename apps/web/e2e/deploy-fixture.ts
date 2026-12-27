/// <reference path="../../../packages/client/src/assets.d.ts" />
import { content } from "virtual:normal-catalog";
import { createMatchHud } from "../../../packages/client/src/features/match/hud";
import { createOfflineMatch, type OfflineState } from "../../../packages/client/src/worker";
import type { UnitRanges } from "../../../packages/render/src";
import type { formationLine, MatchSetup } from "../../../packages/sim/src";

/** Real catalog/terrain and worker; journeys choose their test-only kit, spawns and fog rule. */
export async function start(setup: MatchSetup) {
  if (!content.catalog) throw new Error(content.error ?? "Missing actual catalog");
  const canvas = document.querySelector<HTMLCanvasElement>("canvas");
  if (!canvas) throw new Error("Missing canvas");
  const abort = new AbortController();
  let ranges: UnitRanges | undefined;
  let formation: ReturnType<typeof formationLine> | undefined;
  let state: OfflineState | undefined,
    selection: string[] = [],
    targetHandle: string | null = null,
    targetCell: { x: number; y: number } | null = null;
  const errors: string[] = [];
  const match = createOfflineMatch(
    (next) => {
      state = next;
      hud.update(next);
    },
    (error) => errors.push(error.message),
  );
  const command = async (type: string, payload: unknown) => {
    const result = match.command(type, payload);
    await match.step();
    return result;
  };
  const hud = createMatchHud(
    canvas,
    document.body,
    {
      catalog: content.catalog.definitions.map((gameplay) => ({
        gameplay,
        name: gameplay.id.endsWith("/dragon-tank")
          ? "Dragon Tank"
          : gameplay.id.endsWith("/metamorphic-apc")
            ? "Metamorphic APC"
            : gameplay.id,
        description: "",
      })),
      roster: new Set(content.catalog.definitions.map((definition) => definition.id)),
      map: setup.map,
      force: 0,
      populationCap: 200,
      selection: () => selection,
      select: (handles) => {
        selection = [...handles];
        hud.update();
      },
      pick: () => targetHandle,
      pickCell: () => targetCell ?? (targetHandle ? { x: 0, y: 0 } : null),
      command,
      preview: () => {},
      formation: (value) => {
        formation = value;
      },
      ranges: (value) => {
        ranges = value;
      },
      paused: () => false,
      fail: (error) => errors.push(String(error)),
    },
    abort.signal,
  );
  await match.init({ setup, seat: 1, mode: "controlled" });
  return {
    state: () => state,
    ranges: () => ranges,
    formation: () => formation,
    errors: () => errors,
    command,
    target(id: string, force = 0) {
      targetCell = null;
      targetHandle =
        state?.snapshot.entities.find(
          (entity) => entity.force === force && entity.definition === id,
        )?.handle ?? null;
    },
    targetRemains(id: string) {
      targetCell = null;
      targetHandle = state?.snapshot.remains?.find((row) => row.definition === id)?.handle ?? null;
    },
    ground(x: number, y: number) {
      targetHandle = null;
      targetCell = { x, y };
    },
    select(ids: string[]) {
      selection =
        state?.snapshot.entities
          .filter((entity) => entity.force === 0 && ids.includes(entity.definition))
          .map((entity) => entity.handle) ?? [];
      hud.update();
    },
    async step(ticks: number) {
      for (let i = 0; i < ticks; i++) await match.step();
    },
    record: () => match.exportMatchRecord(),
    dispose() {
      abort.abort();
      match.dispose();
    },
  };
}
