import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { FurnitureItem } from "./types";
import type { Mats } from "./materials";

const rounded = new Map<string, THREE.BufferGeometry>();

function geo(w: number, h: number, d: number, r = 0.012): THREE.BufferGeometry {
  const radius = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const key = `${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${radius.toFixed(3)}`;
  const hit = rounded.get(key);
  if (hit) return hit;
  const created = new RoundedBoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d), 2, radius);
  rounded.set(key, created);
  return created;
}

function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  shadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  r = 0.01,
): THREE.Mesh {
  return add(parent, geo(w, h, d, r), mat, x, y, z);
}

function cyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  seg = 18,
): THREE.Mesh {
  return add(parent, new THREE.CylinderGeometry(rTop, rBot, h, seg), mat, x, y, z);
}

function tint(color: string, roughness = 0.7, metalness = 0.02): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function legs(parent: THREE.Object3D, w: number, d: number, h: number, mat: THREE.Material, inset = 0.06): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(parent, 0.018, 0.022, h, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), mat, 10);
    }
  }
}

function handle(parent: THREE.Object3D, x: number, y: number, z: number, gold: THREE.Material, vertical = false): void {
  const bar = cyl(parent, 0.006, 0.006, vertical ? 0.12 : 0.11, x, y, z, gold, 8);
  if (!vertical) bar.rotation.z = Math.PI / 2;
}

export function createFurnitureMesh(item: FurnitureItem, mats: Mats, heightMm = item.h): THREE.Group {
  const g = new THREE.Group();
  const w = item.w / 1000;
  const d = item.d / 1000;
  const h = heightMm / 1000;
  const body = tint(item.color);
  const oak = mats.oak;
  const sage = mats.sage;
  const gold = mats.gold;
  const linen = tint("#e7e1d6", 0.92);
  const velvet = tint(item.color || "#7d8b78", 0.86);

  switch (item.type) {
    case "bed": {
      box(g, w, 0.16, d, 0, 0.14, 0, oak, 0.02);
      box(g, w - 0.04, 0.16, d - 0.06, 0, 0.3, 0.01, linen, 0.03);
      box(g, w - 0.02, 0.08, d * 0.62, 0, 0.4, d * 0.12, tint("#d9cfc0", 0.9), 0.03);
      box(g, w, 0.62, 0.08, 0, 0.46, -d / 2 + 0.04, body, 0.02);
      box(g, w * 0.38, 0.12, 0.34, -w * 0.22, 0.44, -d / 2 + 0.28, tint("#f7f4ee", 0.9), 0.04);
      box(g, w * 0.38, 0.12, 0.34, w * 0.22, 0.44, -d / 2 + 0.28, tint("#f4efe6", 0.9), 0.04);
      box(g, w * 0.22, 0.08, 0.22, 0, 0.46, -d / 2 + 0.42, tint("#c5b39a", 0.88), 0.03);
      legs(g, w, d, 0.12, oak, 0.08);
      break;
    }
    case "sofa": {
      box(g, w, 0.22, d, 0, 0.2, 0, velvet, 0.03);
      box(g, w - 0.08, 0.16, d - 0.18, 0, 0.38, 0.04, velvet, 0.04);
      box(g, w, 0.46, 0.16, 0, 0.58, -d / 2 + 0.08, velvet, 0.03);
      box(g, 0.16, 0.32, d - 0.04, -w / 2 + 0.08, 0.5, 0, velvet, 0.03);
      box(g, 0.16, 0.32, d - 0.04, w / 2 - 0.08, 0.5, 0, velvet, 0.03);
      box(g, 0.36, 0.16, 0.16, -w * 0.22, 0.52, -d / 2 + 0.22, tint("#efe6d6", 0.9), 0.04);
      box(g, 0.36, 0.16, 0.16, w * 0.18, 0.52, -d / 2 + 0.22, tint("#cfc3b0", 0.9), 0.04);
      legs(g, w, d, 0.12, oak, 0.1);
      break;
    }
    case "armchair": {
      box(g, w, 0.16, d, 0, 0.28, 0, velvet, 0.04);
      box(g, w, 0.42, 0.1, 0, 0.58, -d / 2 + 0.06, velvet, 0.03);
      box(g, 0.08, 0.22, d - 0.08, -w / 2 + 0.04, 0.46, 0, velvet, 0.02);
      box(g, 0.08, 0.22, d - 0.08, w / 2 - 0.04, 0.46, 0, velvet, 0.02);
      legs(g, w, d, 0.22, oak, 0.07);
      break;
    }
    case "wardrobe": {
      box(g, w, h, d, 0, h / 2, 0, body, 0.012);
      const doors = w > 0.9 ? 2 : 1;
      for (let i = 0; i < doors; i++) {
        const dx = doors === 1 ? 0 : (i === 0 ? -w * 0.24 : w * 0.24);
        box(g, w / doors - 0.03, h - 0.08, 0.018, dx, h / 2, d / 2 + 0.008, tint("#f3f1ec", 0.55), 0.006);
        handle(g, dx + (i === 0 ? 0.08 : -0.08), h * 0.52, d / 2 + 0.024, gold, true);
      }
      box(g, w + 0.02, 0.04, d + 0.02, 0, 0.02, 0, oak, 0.006);
      break;
    }
    case "nightstand": {
      box(g, w, h - 0.08, d, 0, (h - 0.08) / 2 + 0.06, 0, oak, 0.012);
      box(g, w - 0.04, 0.02, d - 0.04, 0, h - 0.1, 0, tint("#f7f4ee", 0.4), 0.004);
      handle(g, 0, h * 0.55, d / 2 + 0.012, gold);
      legs(g, w, d, 0.08, oak, 0.05);
      cyl(g, 0.07, 0.09, 0.04, 0.08, h + 0.02, 0, tint("#f3efe6", 0.5), 12);
      cyl(g, 0.012, 0.012, 0.16, 0.08, h + 0.12, 0, gold, 8);
      break;
    }
    case "table": {
      if (item.round) {
        const top = cyl(g, w / 2, w / 2, 0.036, 0, h - 0.018, 0, oak, 40);
        top.castShadow = true;
        const fluteCount = 28;
        for (let i = 0; i < fluteCount; i++) {
          const a = (i / fluteCount) * Math.PI * 2;
          const flute = box(g, 0.028, h - 0.05, 0.018, Math.cos(a) * 0.16, (h - 0.05) / 2, Math.sin(a) * 0.16, oak, 0.004);
          flute.rotation.y = -a;
        }
        cyl(g, 0.2, 0.22, 0.03, 0, 0.02, 0, oak, 24);
      } else {
        box(g, w, 0.036, d, 0, h - 0.018, 0, oak, 0.008);
        legs(g, w, d, h - 0.036, oak, 0.07);
      }
      break;
    }
    case "chair": {
      box(g, w * 0.92, 0.07, d * 0.86, 0, 0.46, 0.02, velvet, 0.03);
      box(g, w * 0.9, 0.38, 0.07, 0, 0.7, -d / 2 + 0.05, velvet, 0.03);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = cyl(g, 0.016, 0.02, 0.44, sx * (w / 2 - 0.06), 0.22, sz * (d / 2 - 0.07), oak, 8);
          leg.rotation.z = sx * 0.04;
        }
      }
      break;
    }
    case "kitchenBase":
    case "kitchenSink":
    case "oven":
    case "dishwasher": {
      const plinth = item.kitchen ? 0.15 : 0.12;
      box(g, w, plinth, d - 0.02, 0, plinth / 2, 0, oak, 0.006);
      box(g, w, h - plinth, d, 0, (h + plinth) / 2, 0, oak, 0.008);
      box(g, w, 0.038, d, 0, h + 0.019, 0, mats.marble, 0.003);
      if (item.id === "k-drawers") {
        const drawer = (h - plinth) / 3;
        for (let i = 0; i < 3; i++) {
          const y = plinth + (i + 0.5) * drawer;
          box(g, w - 0.01, drawer - 0.006, 0.016, 0, y, d / 2 + 0.006, oak, 0.004);
          handle(g, 0, y, d / 2 + 0.02, gold);
        }
      } else if (item.type !== "oven" && item.id !== "k-corner") {
        box(g, w - 0.01, h - plinth - 0.01, 0.016, 0, (h + plinth) / 2, d / 2 + 0.006, oak, 0.004);
        handle(g, 0, h * 0.62, d / 2 + 0.02, gold);
      }
      if (item.type === "kitchenSink") {
        box(g, w * 0.62, 0.02, d * 0.48, 0, h + 0.03, 0.02, tint("#d5dde1", 0.18, 0.4), 0.01);
        cyl(g, 0.012, 0.012, 0.28, 0, h + 0.18, -d * 0.18, mats.metal, 10);
        const spout = cyl(g, 0.01, 0.01, 0.16, 0, h + 0.3, -d * 0.08, mats.metal, 10);
        spout.rotation.x = Math.PI / 2;
      }
      if (item.type === "oven") {
        box(g, w * 0.86, 0.58, 0.02, 0, 0.46, d / 2 + 0.012, tint("#1c1c1c", 0.28, 0.35), 0.004);
        box(g, w * 0.7, 0.36, 0.01, 0, 0.46, d / 2 + 0.024, tint("#2a3034", 0.12, 0.2), 0.003);
        box(g, w * 0.72, 0.012, d * 0.62, 0, h + 0.044, 0, tint("#141414", 0.25, 0.4), 0.002);
        for (const sx of [-0.16, 0.16]) {
          for (const sz of [-0.1, 0.12]) cyl(g, 0.035, 0.035, 0.008, sx, h + 0.05, sz, tint("#3a3a3a", 0.3, 0.5), 12);
        }
      }
      if (item.type === "dishwasher") {
        box(g, w - 0.06, 0.08, 0.012, 0, h - 0.08, d / 2 + 0.012, tint("#eceae4", 0.35, 0.2), 0.003);
      }
      break;
    }
    case "kitchenUpper": {
      box(g, w, h, d, 0, h / 2, 0, sage, 0.01);
      const doors = w > 0.7 ? 2 : 1;
      for (let i = 0; i < doors; i++) {
        const dx = doors === 1 ? 0 : (i === 0 ? -w * 0.24 : w * 0.24);
        box(g, w / doors - 0.028, h - 0.06, 0.016, dx, h / 2, d / 2 + 0.006, sage, 0.006);
        handle(g, dx, h * 0.18, d / 2 + 0.02, gold, true);
      }
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.92, 0.012, 0.02),
        new THREE.MeshStandardMaterial({ color: "#fff1d2", emissive: "#ffd7a1", emissiveIntensity: 0.15, roughness: 0.4 }),
      );
      led.position.set(0, 0.01, d / 2 - 0.02);
      led.name = "underlight";
      g.add(led);
      break;
    }
    case "hood": {
      if (item.kitchen) {
        box(g, w, h, d, 0, h / 2, 0, tint("#d9dde0", 0.28, 0.55), 0.004);
        break;
      }
      box(g, w, 0.08, d, 0, 0.04, 0, tint("#d9dde0", 0.28, 0.55), 0.008);
      box(g, w * 0.42, h - 0.08, d * 0.42, 0, 0.08 + (h - 0.08) / 2, -d * 0.08, tint("#cfd4d8", 0.3, 0.5), 0.008);
      break;
    }
    case "wallShelf": {
      box(g, w, h, d, 0, h / 2, 0, oak, 0.003);
      break;
    }
    case "penal":
    case "vitrine": {
      const glassDoor = item.type === "vitrine";
      if (glassDoor && item.kitchen) {
        const panel = d / 2 - 0.01;
        const frosted = tint("#dce6e5", 0.68);
        box(g, w - 0.042, 0.146, d - 0.024, 0, 0.073, 0, sage, 0.003);
        box(g, w, h - 0.146, d - 0.02, 0, (h + 0.146) / 2, -0.01, mats.frame, 0.004);
        for (const x of [-w / 4, w / 4]) {
          box(g, w / 2 - 0.003, 0.714, 0.02, x, 0.5045, panel, sage, 0.003);
          box(g, w / 2 - 0.003, 1.724, 0.02, x, 1.7265, panel, sage, 0.003);
          box(g, w / 2 - 0.085, 1.63, 0.01, x, 1.7265, panel + 0.006, frosted, 0.003);
        }
        break;
      }
      box(g, w, h, d, 0, h / 2, 0, sage, 0.01);
      box(g, w - 0.05, h * 0.46, 0.012, 0, h * 0.68, d / 2 + 0.006, glassDoor ? mats.glass : sage, 0.004);
      box(g, w - 0.05, h * 0.4, 0.016, 0, h * 0.24, d / 2 + 0.006, sage, 0.006);
      if (glassDoor) {
        for (let i = 0; i < 3; i++) box(g, w - 0.1, 0.016, d - 0.08, 0, h * 0.52 + i * 0.28, 0, oak, 0.003);
      }
      handle(g, -0.04, h * 0.55, d / 2 + 0.02, gold, true);
      handle(g, 0.04, h * 0.55, d / 2 + 0.02, gold, true);
      break;
    }
    case "fridge": {
      box(g, w, h, d, 0, h / 2, 0, mats.cream, 0.02);
      box(g, w - 0.04, h * 0.62, 0.012, 0, h * 0.66, d / 2 + 0.006, mats.cream, 0.008);
      box(g, w - 0.04, h * 0.3, 0.012, 0, h * 0.18, d / 2 + 0.006, mats.cream, 0.008);
      handle(g, w * 0.36, h * 0.7, d / 2 + 0.02, gold, true);
      handle(g, w * 0.36, h * 0.2, d / 2 + 0.02, gold, true);
      box(g, 0.08, 0.05, 0.01, -w * 0.28, h * 0.78, d / 2 + 0.012, tint("#1d1d1d", 0.3), 0.002);
      break;
    }
    case "toilet": {
      const bowl = cyl(g, w * 0.32, w * 0.28, 0.28, 0, 0.28, 0.06, tint("#f7f7f5", 0.22), 20);
      bowl.scale.z = 1.15;
      box(g, w * 0.42, 0.06, d * 0.42, 0, 0.44, 0.04, tint("#f4f4f2", 0.2), 0.02);
      box(g, w * 0.5, 0.38, 0.16, 0, 0.62, -d / 2 + 0.1, tint("#f7f7f5", 0.22), 0.02);
      cyl(g, 0.018, 0.018, 0.04, 0.08, 0.82, -d / 2 + 0.1, mats.metal, 10);
      break;
    }
    case "sink": {
      box(g, w, 0.62, d, 0, 0.4, 0, oak, 0.012);
      box(g, w - 0.04, 0.02, d - 0.02, 0, 0.72, 0, tint("#f7f7f5", 0.28), 0.006);
      const basin = cyl(g, w * 0.28, w * 0.22, 0.1, 0, 0.7, 0.02, tint("#eef2f4", 0.16, 0.05), 22);
      basin.scale.z = 0.72;
      cyl(g, 0.012, 0.012, 0.18, 0, 0.84, -d * 0.22, gold, 10);
      const spout = cyl(g, 0.01, 0.01, 0.12, 0, 0.92, -d * 0.12, gold, 10);
      spout.rotation.x = Math.PI / 2.4;
      handle(g, 0, 0.42, d / 2 + 0.012, gold);
      break;
    }
    case "mirror": {
      box(g, w, h, 0.03, 0, h / 2, 0, tint("#d7c7a4", 0.4, 0.2), 0.008);
      box(g, w - 0.04, h - 0.04, 0.01, 0, h / 2, 0.016, tint("#d5e2e8", 0.05, 0.85), 0.004);
      break;
    }
    case "bath": {
      box(g, w, h, d, 0, h / 2, 0, tint("#f7f7f5", 0.28), 0.04);
      box(g, w - 0.14, 0.08, d - 0.14, 0, h - 0.06, 0, tint("#e7eef1", 0.12), 0.03);
      cyl(g, 0.012, 0.012, 0.16, w / 2 - 0.12, h + 0.08, 0, gold, 10);
      break;
    }
    case "shower": {
      box(g, w, 0.05, d, 0, 0.025, 0, tint("#e7eef1", 0.2), 0.01);
      box(g, 0.016, h, d, -w / 2 + 0.01, h / 2, 0, mats.glass, 0.002);
      box(g, w, h, 0.016, 0, h / 2, -d / 2 + 0.01, mats.glass, 0.002);
      cyl(g, 0.012, 0.012, 0.9, w / 2 - 0.08, 1.35, -d / 2 + 0.08, gold, 10);
      cyl(g, 0.05, 0.05, 0.02, w / 2 - 0.08, 1.82, -d / 2 + 0.16, gold, 14);
      break;
    }
    case "washer":
    case "dryer": {
      box(g, w, h, d, 0, h / 2, 0, tint(item.type === "dryer" ? "#f4f1ea" : "#f2f2f0", 0.35), 0.02);
      const door = cyl(g, 0.16, 0.16, 0.03, 0, h * 0.48, d / 2 + 0.012, tint("#c5d0d6", 0.12, 0.3), 24);
      door.rotation.x = Math.PI / 2;
      box(g, w * 0.7, 0.06, 0.012, 0, h - 0.08, d / 2 + 0.01, tint("#eceae4", 0.3), 0.003);
      break;
    }
    case "towel": {
      box(g, w, 0.02, 0.02, 0, h, 0, gold, 0.004);
      box(g, 0.02, h, 0.02, -w / 2, h / 2, 0, gold, 0.004);
      box(g, 0.02, h, 0.02, w / 2, h / 2, 0, gold, 0.004);
      box(g, w * 0.7, h * 0.45, 0.03, 0, h * 0.62, 0.03, tint("#f4f1ea", 0.9), 0.01);
      break;
    }
    case "tvstand": {
      box(g, w, h, d, 0, h / 2, 0, oak, 0.012);
      box(g, w - 0.08, 0.02, d - 0.04, 0, h + 0.01, 0, oak, 0.004);
      handle(g, -w * 0.2, h * 0.55, d / 2 + 0.012, gold);
      handle(g, w * 0.2, h * 0.55, d / 2 + 0.012, gold);
      box(g, Math.min(1.25, w * 0.86), 0.7, 0.04, 0, h + 0.4, -d * 0.15, tint("#111111", 0.25, 0.2), 0.006);
      box(g, Math.min(1.18, w * 0.8), 0.62, 0.01, 0, h + 0.4, -d * 0.15 + 0.022, tint("#1a242c", 0.15, 0.1), 0.002);
      break;
    }
    case "tv": {
      box(g, w, h, Math.max(d, 0.04), 0, h / 2, 0, tint("#111111", 0.25, 0.2), 0.006);
      box(g, w - 0.04, h - 0.04, 0.012, 0, h / 2, d / 2 + 0.004, tint("#1a242c", 0.15, 0.1), 0.002);
      box(g, 0.18, 0.04, 0.03, 0, 0.04, -d / 2, tint("#2a2a2a", 0.4), 0.004);
      break;
    }
    case "shelf": {
      box(g, 0.03, h, d, -w / 2 + 0.015, h / 2, 0, oak, 0.004);
      box(g, 0.03, h, d, w / 2 - 0.015, h / 2, 0, oak, 0.004);
      const shelves = Math.max(3, Math.round(h / 0.4));
      for (let i = 0; i < shelves; i++) {
        const y = 0.12 + i * ((h - 0.16) / Math.max(1, shelves - 1));
        box(g, w, 0.022, d, 0, y, 0, oak, 0.003);
        if (i % 2 === 0) box(g, 0.16, 0.18, d * 0.55, -w * 0.18, y + 0.1, 0, tint("#d7c4a4", 0.8), 0.006);
      }
      break;
    }
    case "rug": {
      box(g, w, Math.max(h, 0.012), d, 0, 0.008, 0, body, 0.02);
      box(g, w - 0.08, 0.004, d - 0.08, 0, 0.016, 0, tint("#efe6d8", 0.95), 0.01);
      break;
    }
    case "lamp":
    case "pendant": {
      const drop = item.type === "pendant" ? 0.85 : 0.15;
      const shade = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.16, w * 0.42), 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
        tint(item.color || "#f3efe6", 0.55),
      );
      shade.position.y = item.type === "pendant" ? 2.05 : 1.45;
      shade.castShadow = true;
      g.add(shade);
      cyl(g, 0.008, 0.008, drop, 0, shade.position.y + drop / 2 + 0.08, 0, gold, 8);
      if (item.type === "lamp") {
        cyl(g, 0.015, 0.015, 1.35, 0, 0.7, 0, gold, 8);
        cyl(g, 0.12, 0.14, 0.03, 0, 0.02, 0, gold, 14);
      }
      const light = new THREE.PointLight("#ffe2b8", 0.15, 4.2, 2);
      light.position.y = shade.position.y - 0.05;
      light.name = "practical";
      g.add(light);
      break;
    }
    case "curtain": {
      const cloth = tint(item.color || "#e6d3c4", 0.92);
      const left = box(g, w * 0.22, h, 0.04, -w * 0.38, h / 2, 0, cloth, 0.02);
      const right = box(g, w * 0.22, h, 0.04, w * 0.38, h / 2, 0, cloth, 0.02);
      left.castShadow = false;
      right.castShadow = false;
      const sheer = new THREE.MeshStandardMaterial({
        color: "#f7f4ee",
        roughness: 0.85,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
      });
      box(g, w * 0.62, h * 0.96, 0.012, 0, h / 2, 0.03, sheer, 0.004);
      cyl(g, 0.012, 0.012, w + 0.08, 0, h + 0.02, 0, gold, 10).rotation.z = Math.PI / 2;
      for (let i = 0; i < 8; i++) {
        const y = 0.18 + i * ((h - 0.3) / 7);
        cyl(g, 0.012, 0.012, 0.012, -w * 0.28, y, 0.03, tint("#7d8b78", 0.7), 8);
        cyl(g, 0.012, 0.012, 0.012, w * 0.28, y, 0.03, tint("#7d8b78", 0.7), 8);
      }
      break;
    }
    case "plant": {
      cyl(g, 0.09, 0.07, 0.16, 0, 0.08, 0, tint("#d9cfc0", 0.7), 12);
      cyl(g, 0.012, 0.016, h * 0.45, 0, 0.16 + h * 0.22, 0, tint("#6d7a55", 0.8), 8);
      for (let i = 0; i < 7; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), tint(i % 2 ? "#6f8a62" : "#58724c", 0.8));
        const a = (i / 7) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.1, h * 0.55 + (i % 3) * 0.05, Math.sin(a) * 0.1);
        leaf.scale.set(1.3, 0.45, 0.7);
        leaf.castShadow = true;
        g.add(leaf);
      }
      break;
    }
    case "bench": {
      box(g, w, 0.08, d, 0, h - 0.04, 0, oak, 0.02);
      box(g, w - 0.06, 0.06, d - 0.04, 0, h + 0.02, 0, velvet, 0.02);
      legs(g, w, d, h - 0.08, oak, 0.06);
      break;
    }
    case "radiator": {
      box(g, w, h, 0.06, 0, h / 2, 0, tint("#f4f4f2", 0.4, 0.15), 0.008);
      const fins = Math.max(6, Math.round(w / 0.06));
      for (let i = 0; i < fins; i++) {
        const x = -w / 2 + 0.03 + i * ((w - 0.06) / Math.max(1, fins - 1));
        box(g, 0.012, h - 0.04, 0.05, x, h / 2, 0.02, tint("#f7f7f5", 0.35, 0.2), 0.002);
      }
      break;
    }
    case "balconySet": {
      box(g, 0.46, 0.04, 0.46, 0, 0.72, 0, oak, 0.01);
      cyl(g, 0.03, 0.04, 0.7, 0, 0.35, 0, oak, 10);
      box(g, 0.38, 0.05, 0.38, -0.42, 0.44, 0.05, velvet, 0.02);
      box(g, 0.38, 0.05, 0.38, 0.42, 0.44, -0.04, velvet, 0.02);
      break;
    }
    default:
      box(g, w, h, d, 0, h / 2, 0, body, 0.012);
  }

  g.userData.furnitureId = item.id;
  return g;
}

export function placeFurniture(group: THREE.Group, item: FurnitureItem, levelBaseMm: number): void {
  const base = levelBaseMm / 1000;
  const lift = (item.z ?? 0) / 1000;
  group.position.set(item.x / 1000 + item.w / 2000, base + lift, -(item.y / 1000 + item.d / 2000));
  group.rotation.y = THREE.MathUtils.degToRad(item.rot);
}

export function furnitureBlocksWalk(item: FurnitureItem): boolean {
  return !["rug", "lamp", "pendant", "curtain", "mirror", "towel", "hood", "plant"].includes(item.type) && (item.z ?? 0) < 400;
}
