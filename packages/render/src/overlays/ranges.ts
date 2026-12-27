import { Color3, Mesh, type Scene, StandardMaterial, VertexBuffer } from "@babylonjs/core";
import type { TerrainGrid } from "@open-neo-rts/content";
import { CELL_SIZE, terrainHeight, waterHeight } from "../terrain";

/** Projected unit position and nominal radii, all in subcells. */
export interface UnitRanges {
  x: number;
  y: number;
  sight: number;
  weapons: readonly (readonly [number, number])[];
}

/** A single terrain-following mesh. A range guide never queries targets or changes fog. */
export function createRangeOverlay(scene: Scene, terrain: TerrainGrid) {
  const mesh = new Mesh("selected unit ranges", scene);
  const material = new StandardMaterial("unit ranges", scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.backFaceCulling = false;
  material.alpha = 0.88;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  let shape = "";
  let x = -1,
    y = -1;
  const offsets: number[] = [];
  const positions: number[] = [];
  function accept(unit?: UnitRanges) {
    if (!unit) {
      mesh.setEnabled(false);
      return;
    }
    const key = JSON.stringify([unit.sight, unit.weapons]);
    const rebuild = shape !== key;
    if (rebuild) {
      shape = key;
      offsets.length = positions.length = 0;
      const indices: number[] = [],
        colors: number[] = [];
      const ring = (radius: number, color: Color3, dashed: boolean) => {
        if (radius <= 0) return;
        const segments = 4 * Math.max(24, Math.ceil(radius / 256));
        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * 2 * Math.PI;
          const start = offsets.length / 2;
          if (i && (!dashed || i % 4 < 2)) {
            indices.push(start - 2, start - 1, start, start, start - 1, start + 1);
          }
          for (const side of [-1, 1]) {
            const r = radius / 1024 + side * (dashed ? 0.022 : 0.032);
            offsets.push(Math.cos(angle) * r, Math.sin(angle) * r);
            colors.push(color.r, color.g, color.b, 1);
          }
        }
      };
      for (const max of new Set(unit.weapons.map(([, max]) => max)))
        ring(max, Color3.FromHexString("#ffe083"), false);
      for (const min of new Set(unit.weapons.map(([min]) => min)))
        ring(min, Color3.FromHexString("#ff8066"), true);
      ring(unit.sight, Color3.FromHexString("#96ecff"), true);
      mesh.setVerticesData(VertexBuffer.ColorKind, colors);
      mesh.setIndices(indices);
    }
    mesh.setEnabled(offsets.length > 0);
    if (!offsets.length || (!rebuild && unit.x === x && unit.y === y)) return;
    x = unit.x;
    y = unit.y;
    for (let i = 0, j = 0; i < offsets.length; i += 2) {
      const cx = x / 1024 + offsets[i]!,
        cy = y / 1024 + offsets[i + 1]!;
      positions[j++] = cx * CELL_SIZE;
      positions[j++] =
        Math.max(terrainHeight(terrain, cx, cy), waterHeight(terrain, cx, cy)) + 0.14;
      positions[j++] = cy * CELL_SIZE;
    }
    if (rebuild) mesh.setVerticesData(VertexBuffer.PositionKind, positions, true);
    else mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
  }
  return { accept, dispose: () => mesh.dispose(false, true) };
}
