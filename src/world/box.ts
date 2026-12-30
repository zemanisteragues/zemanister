import { BoxGeometry } from 'three';

// Both mesh builders copy each part synchronously. Keep the six faces, normals,
// UVs and index of a single box and write only its corner positions. Storing
// them as float32 before transforming matches a fresh BoxGeometry(w, h, d).
// This scratch object must never be kept by a mesh or sent to the renderer.
const box = new BoxGeometry();
const coordinates = box.getAttribute('position').array;
const corners = coordinates.slice();

export function boxForMerge(width: number, height: number, depth: number): BoxGeometry {
  // A zero or reversed dimension also changes the face normals.
  if (width <= 0 || height <= 0 || depth <= 0) return new BoxGeometry(width, height, depth);
  for (let i = 0; i < coordinates.length; i += 3) {
    coordinates[i] = corners[i] * width;
    coordinates[i + 1] = corners[i + 1] * height;
    coordinates[i + 2] = corners[i + 2] * depth;
  }
  return box;
}
