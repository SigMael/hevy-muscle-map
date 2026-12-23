import { Figure } from '../../core/figure-choice';

/**
 * Reads a figure's surface from `models/body-*.bin`, written by web/scripts/build-body.py
 * from MakeHuman's CC0 base mesh: "BODY", version, vertex and index counts, the bounding
 * box, positions quantised to 16 bits within it, then 16-bit triangle indices.
 */
export interface BodySurface {
  positions: Float32Array;
  indices: Uint16Array;
}

export async function loadBody(figure: Figure): Promise<BodySurface> {
  const response = await fetch(`models/body-${figure}.bin`);
  if (!response.ok) throw new Error(`body: ${response.status}`);
  return decodeBody(await response.arrayBuffer());
}

export function decodeBody(buffer: ArrayBuffer): BodySurface {
  const header = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== 'BODY' || header.getUint32(4, true) !== 1) {
    throw new Error('not a body file');
  }
  const vertexCount = header.getUint32(8, true);
  const indexCount = header.getUint32(12, true);
  const low = [0, 1, 2].map((i) => header.getFloat32(16 + i * 4, true));
  const high = [0, 1, 2].map((i) => header.getFloat32(28 + i * 4, true));
  const quantised = new Uint16Array(buffer, 40, vertexCount * 3);
  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < quantised.length; i++) {
    const axis = i % 3;
    positions[i] = low[axis] + (quantised[i] / 65535) * (high[axis] - low[axis]);
  }
  const indices = new Uint16Array(buffer, 40 + vertexCount * 6, indexCount).slice();
  return { positions, indices };
}
