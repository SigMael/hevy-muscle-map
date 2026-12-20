import { decodeBody } from './body-3d.mesh';

describe('decodeBody', () => {
  it('reads positions back from their 16-bit quantisation and keeps the triangles', () => {
    const buffer = new ArrayBuffer(40 + 2 * 3 * 2 + 3 * 2);
    const view = new DataView(buffer);
    [...'BODY'].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
    view.setUint32(4, 1, true);
    view.setUint32(8, 2, true);
    view.setUint32(12, 3, true);
    [0, 0, -1, 2, 1, 1].forEach((v, i) => view.setFloat32(16 + i * 4, v, true));
    new Uint16Array(buffer, 40, 6).set([0, 0, 0, 65535, 65535, 65535]);
    new Uint16Array(buffer, 52, 3).set([0, 1, 0]);

    const body = decodeBody(buffer);

    expect([...body.positions]).toEqual([0, 0, -1, 2, 1, 1]);
    expect([...body.indices]).toEqual([0, 1, 0]);
  });

  it('refuses anything else', () => {
    expect(() => decodeBody(new ArrayBuffer(40))).toThrow();
  });
});
