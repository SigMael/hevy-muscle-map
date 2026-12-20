/// <reference lib="webworker" />
/**
 * Builds the figure's surface off the main thread: it takes a few hundred milliseconds,
 * more on a phone, and the page should stay responsive meanwhile.
 */
import { buildBodyGeometry } from './body-3d.shape';

addEventListener('message', () => {
  const geometry = buildBodyGeometry();
  const positions = geometry.getAttribute('position').array as Float32Array;
  const normals = geometry.getAttribute('normal').array as Float32Array;
  postMessage({ positions, normals }, [positions.buffer, normals.buffer]);
});
