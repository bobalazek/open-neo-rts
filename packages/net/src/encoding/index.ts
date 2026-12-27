import type { SeatSnapshot } from "@open-neo-rts/sim";

/** Fog and ground fire occupy most of an early match. Pack runs of equal two-bit cells. */
export function encodeView(snapshot: SeatSnapshot, paused: boolean) {
  return JSON.stringify({ type: "view", state: { snapshot, paused, speed: 1 } }, (key, value) => {
    if (key !== "cells" || !(value instanceof Uint8Array)) return value;
    const runs: number[] = [];
    for (let start = 0; start < value.length; ) {
      const cell = value[start]!;
      let end = start + 1;
      while (value[end] === cell) end++;
      runs.push((end - start) * 4 + cell);
      start = end;
    }
    return runs;
  });
}

export function decodeView(message: string): unknown {
  let remaining = 2 * 128 * 128;
  return JSON.parse(message, (key, value) => {
    if (key !== "cells" || !Array.isArray(value)) return value;
    // shortcut: the LAN duel uses Training Grounds, generalize with the map selector.
    const size = 128 * 128;
    if (remaining < size || value.length > size) throw new Error("Invalid grid");
    remaining -= size;
    const cells = new Uint8Array(size);
    let index = 0;
    for (const run of value) {
      if (!Number.isSafeInteger(run) || run < 4 || run % 4 > 2) throw new Error("Invalid run");
      const end = index + Math.floor(run / 4);
      if (end > size) throw new Error("Grid overflow");
      cells.fill(run % 4, index, end);
      index = end;
    }
    if (index !== size) throw new Error("Incomplete grid");
    return cells;
  });
}
