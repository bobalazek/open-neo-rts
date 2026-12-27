import { expect, test } from "bun:test";
import { decodeView, encodeView } from ".";

test("LAN views preserve all visibility levels and refuse invalid or unbounded grids", () => {
  const cells = new Uint8Array(128 * 128);
  cells.fill(1, 2, 1024);
  cells.fill(2, 1024);
  const grid = { width: 128, height: 128, cells };
  const snapshot = {
    mode: "controlled" as const,
    tick: 2,
    entities: [],
    fog: [{ ...grid, group: 0 }],
    groundFire: grid,
  };
  const message = encodeView(snapshot, false);
  expect(message.length).toBeLessThan(500);
  expect(decodeView(message)).toEqual({
    type: "view",
    state: { snapshot, paused: false, speed: 1 },
  });
  for (const runs of [[0], [1.5], [7], [4], [65540], [65536, 4]]) {
    expect(() => decodeView(JSON.stringify({ cells: runs }))).toThrow();
  }
  expect(() => decodeView(JSON.stringify(Array(3).fill({ cells: [65536] })))).toThrow();
});
