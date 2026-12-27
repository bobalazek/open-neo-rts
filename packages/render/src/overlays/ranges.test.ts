import { expect, test } from "bun:test";
import { NullEngine, Scene, VertexBuffer } from "@babylonjs/core";
import { parseTerrain } from "@open-neo-rts/content";
import { createRangeOverlay } from "./ranges";

test("one unpickable range mesh tracks movement, deployment, deselection and disposal", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const overlay = createRangeOverlay(scene, parseTerrain(32, 32, {}));
  try {
    const unit = { x: 10 * 1024, y: 9 * 1024, sight: 8 * 1024, weapons: [[0, 7 * 1024]] } as const;
    overlay.accept(unit);
    const mesh = scene.meshes[0]!;
    const east = () => {
      const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
      return (positions[0]! + positions[3]!) / 2;
    };
    expect(mesh.isPickable).toBe(false);
    expect(east()).toBeCloseTo(34);
    overlay.accept({ ...unit, x: unit.x + 1024 });
    expect(east()).toBeCloseTo(36);
    overlay.accept({ ...unit, weapons: [[0, 10 * 1024]] });
    expect(east()).toBeCloseTo(40);
    expect(scene.meshes).toHaveLength(1);
    overlay.accept();
    expect(mesh.isEnabled()).toBe(false);
    overlay.accept({ ...unit, weapons: [] });
    expect(east()).toBeCloseTo(36);
    expect(mesh.isEnabled()).toBe(true);
    overlay.dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.materials).toHaveLength(0);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
