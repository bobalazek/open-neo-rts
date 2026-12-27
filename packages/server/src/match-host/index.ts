import { encodeView, resolveOrderPayload } from "@open-neo-rts/net";
import {
  type Command,
  createMatch,
  createProjection,
  type MatchSetup,
  step,
  validateCommands,
} from "@open-neo-rts/sim";

export type Order = { seat: number; id: number; action: string; payload: unknown };

export function hostDuel(setup: MatchSetup, send: (seat: number, message: string) => void) {
  const kernel = createMatch(setup);
  const views = setup.seats.map((seat) => createProjection(setup, seat, "controlled"));
  const pending: { id: number; command: Command }[] = [];
  let sequence = 0;
  function publish(paused: boolean) {
    for (const [index, view] of views.entries())
      send(index + 1, encodeView(view.snapshot(kernel), paused));
  }
  function ack(seat: number, id: number, result: string) {
    send(seat, JSON.stringify({ type: "ack", id, result }));
  }
  publish(true);
  return {
    order({ seat, id, action, payload }: Order) {
      const view = views[seat - 1];
      if (!view || kernel.victory?.ended) return;
      const input = {
        seat,
        tick: kernel.tick,
        sequence: sequence++,
        type: action,
        payload: resolveOrderPayload(action, payload, view),
      };
      const check = validateCommands([input], kernel)[0];
      if (!check?.accepted) return ack(seat, id, check?.code ?? "malformed");
      pending.push({ id, command: check.command });
    },
    tick() {
      const entries = step(
        kernel,
        pending.map((p) => p.command),
      );
      for (const [i, p] of pending.entries())
        ack(p.command.seat, p.id, entries[i]?.result ?? "malformed");
      pending.length = 0;
      const ended = !!kernel.victory?.ended;
      // Combat and production events can last just one tick.
      publish(ended);
      return ended;
    },
  };
}
