import * as THREE from "three";
import type { BuildMeta } from "./types";

export const MM = 0.001;

export function planToWorld(xMm: number, yMm: number, zMm: number): THREE.Vector3 {
  return new THREE.Vector3(xMm * MM, zMm * MM, -yMm * MM);
}

export function boundsOf(polygon: [number, number][]): { x0: number; y0: number; x1: number; y1: number } {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export function addPlanBox(
  parent: THREE.Object3D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  material: THREE.Material,
  meta: BuildMeta,
): THREE.Mesh {
  const sx = Math.max(0.001, (x1 - x0) * MM);
  const sy = Math.max(0.001, (z1 - z0) * MM);
  const sz = Math.max(0.001, (y1 - y0) * MM);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(((x0 + x1) / 2) * MM, ((z0 + z1) / 2) * MM, -((y0 + y1) / 2) * MM);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.meta = meta;
  parent.add(mesh);
  return mesh;
}

export function polygonShape(polygon: [number, number][]): THREE.Shape {
  const shape = new THREE.Shape();
  polygon.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x * MM, y * MM);
    else shape.lineTo(x * MM, y * MM);
  });
  shape.closePath();
  return shape;
}

export function polygonMesh(
  polygon: [number, number][],
  material: THREE.Material,
  yMeters: number,
  meta: BuildMeta,
  faceDown = false,
): THREE.Mesh {
  const geo = new THREE.ShapeGeometry(polygonShape(polygon));
  geo.rotateX(-Math.PI / 2);
  if (faceDown) geo.rotateX(Math.PI);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i), -pos.getZ(i));
  }
  uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = yMeters;
  mesh.receiveShadow = true;
  mesh.userData.meta = meta;
  return mesh;
}

export function addPlanPrism(
  parent: THREE.Object3D,
  polygon: [number, number][],
  z0: number,
  z1: number,
  material: THREE.Material,
  meta: BuildMeta,
): THREE.Mesh {
  const shape = polygonShape(polygon);
  const depth = Math.max(0.001, (z1 - z0) * MM);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = z0 * MM;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.meta = meta;
  parent.add(mesh);
  return mesh;
}

export function pointInPolygon(x: number, y: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 0.00001) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(polygon: [number, number][]): [number, number] {
  let x = 0;
  let y = 0;
  for (const p of polygon) {
    x += p[0];
    y += p[1];
  }
  return [x / polygon.length, y / polygon.length];
}
