import { expect, test } from "bun:test";
import { decodeView } from "@open-neo-rts/net";
import type { SeatSnapshot } from "@open-neo-rts/sim";
import { hostDuel } from ".";
import { trainingDuel } from "./training";

test("the host projects each side, rejects foreign orders and ends both views on the same tick", () => {
  const setup = trainingDuel();
  expect(setup.normal?.bots ?? []).toHaveLength(0);
  const views = new Map<number, SeatSnapshot>();
  const replies: [number, number, string][] = [];
  const duel = hostDuel(setup, (seat, message) => {
    const msg = decodeView(message) as
      | { type: "view"; state: { snapshot: SeatSnapshot } }
      | { type: "ack"; id: number; result: string };
    if (msg.type === "view") views.set(seat, msg.state.snapshot);
    else replies.push([seat, msg.id, msg.result]);
  });
  for (const seat of [1, 2]) {
    const view = views.get(seat)!;
    expect(view.mode).toBe("controlled");
    expect(view.banks?.map((bank) => bank.force)).toEqual([seat - 1]);
    expect(view.entities.length).toBeGreaterThan(0);
    expect(view.entities.every((entity) => entity.force === seat - 1)).toBe(true);
    expect(view.fog?.[0]?.cells).toBeInstanceOf(Uint8Array);
  }
  expect(views.get(1)?.fog?.[0]?.cells).not.toEqual(views.get(2)?.fog?.[0]?.cells);
  duel.order({ seat: 1, id: 1, action: "debug.spawn", payload: {} });
  duel.order({ seat: 1, id: 2, action: "unit.move", payload: { entities: [1], x: 0, y: 0 } });
  duel.order({ seat: 1, id: 3, action: "match.surrender", payload: { force: 1 } });
  expect(duel.tick()).toBe(false);
  expect(replies).toEqual([
    [1, 1, "debug_only"],
    [1, 2, "bad_payload"],
    [1, 3, "no_grant"],
  ]);
  duel.order({ seat: 2, id: 1, action: "match.surrender", payload: { force: 1 } });
  expect(duel.tick()).toBe(true);
  for (const seat of [1, 2])
    expect(views.get(seat)?.victory?.result).toMatchObject({ winner: 0, tick: 2 });
}, 30000);
