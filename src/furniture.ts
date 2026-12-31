import * as THREE from "three";
import type { FurnitureItem } from "./types";
import type { Mats } from "./materials";

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

function tint(color: string, roughness = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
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

  switch (item.type) {
    case "bed": {
      box(g, w, 0.18, d, 0, 0.16, 0, tint("#efe8dc"));
      box(g, w, 0.12, d, 0, 0.3, 0, body);
      box(g, w, 0.55, 0.08, 0, 0.4, -d / 2 + 0.04, body);
      box(g, w * 0.42, 0.1, 0.32, -w * 0.22, 0.4, -d / 2 + 0.28, tint("#f7f4ee"));
      box(g, w * 0.42, 0.1, 0.32, w * 0.22, 0.4, -d / 2 + 0.28, tint("#f7f4ee"));
      break;
    }
    case "sofa": {
      box(g, w, 0.38, d, 0, 0.28, 0, body);
      box(g, w, 0.42, 0.16, 0, 0.62, -d / 2 + 0.08, body);
      box(g, 0.16, 0.28, d, -w / 2 + 0.08, 0.58, 0, body);
      box(g, 0.16, 0.28, d, w / 2 - 0.08, 0.58, 0, body);
      break;
    }
    case "wardrobe": {
      box(g, w, h, d, 0, h / 2, 0, body);
      box(g, 0.02, h * 0.7, 0.02, -0.08, h * 0.55, d / 2 + 0.01, gold);
      box(g, 0.02, h * 0.7, 0.02, 0.08, h * 0.55, d / 2 + 0.01, gold);
      break;
    }
    case "table": {
      if (item.round) {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.04, 28), oak);
        top.position.y = h - 0.02;
        top.castShadow = true;
        g.add(top);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, h - 0.04, 20), oak);
        leg.position.y = (h - 0.04) / 2;
        leg.castShadow = true;
        g.add(leg);
      } else {
        box(g, w, 0.04, d, 0, h - 0.02, 0, oak);
        const legW = 0.05;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          box(g, legW, h - 0.04, legW, sx * (w / 2 - 0.06), (h - 0.04) / 2, sz * (d / 2 - 0.06), oak);
        }
      }
      break;
    }
    case "chair": {
      box(g, w, 0.06, d, 0, 0.45, 0, body);
      box(g, w, 0.42, 0.06, 0, 0.68, -d / 2 + 0.03, body);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        box(g, 0.04, 0.45, 0.04, sx * (w / 2 - 0.05), 0.22, sz * (d / 2 - 0.05), oak);
      }
      break;
    }
    case "kitchenBase":
    case "kitchenSink":
    case "oven": {
      box(g, w, 0.15, d, 0, 0.075, 0, tint("#d9c7a4"));
      box(g, w, h - 0.15, d, 0, 0.15 + (h - 0.15) / 2, 0, oak);
      box(g, w + 0.02, 0.038, d + 0.02, 0, h + 0.019, 0, mats.marble);
      if (item.type === "kitchenSink") {
        box(g, w * 0.55, 0.02, d * 0.45, 0, h + 0.04, 0.02, tint("#cfd5d8", 0.25));
        box(g, 0.02, 0.22, 0.02, 0, h + 0.14, -0.08, mats.metal);
      }
      if (item.type === "oven") {
        box(g, w * 0.82, 0.55, 0.02, 0, 0.48, d / 2 + 0.01, tint("#2b2b2b", 0.35));
        box(g, w * 0.7, 0.02, d * 0.55, 0, h + 0.045, 0, tint("#1c1c1c", 0.3));
      }
      box(g, 0.12, 0.015, 0.015, 0, h * 0.62, d / 2 + 0.015, gold);
      break;
    }
    case "kitchenUpper": {
      box(g, w, h, d, 0, h / 2, 0, sage);
      box(g, w * 0.78, h * 0.78, 0.012, 0, h / 2, d / 2 + 0.006, tint("#6e7c6a"));
      box(g, 0.012, 0.1, 0.012, w * 0.28, h * 0.28, d / 2 + 0.02, gold);
      break;
    }
    case "penal": {
      box(g, w, h, d, 0, h / 2, 0, sage);
      box(g, w * 0.42, h * 0.42, 0.012, -w * 0.22, h * 0.68, d / 2 + 0.006, mats.glass);
      box(g, w * 0.42, h * 0.42, 0.012, w * 0.22, h * 0.68, d / 2 + 0.006, mats.glass);
      box(g, w * 0.42, h * 0.28, 0.012, -w * 0.22, h * 0.2, d / 2 + 0.006, sage);
      box(g, w * 0.42, h * 0.28, 0.012, w * 0.22, h * 0.2, d / 2 + 0.006, sage);
      box(g, 0.012, 0.12, 0.012, -0.03, h * 0.55, d / 2 + 0.02, gold);
      box(g, 0.012, 0.12, 0.012, 0.03, h * 0.55, d / 2 + 0.02, gold);
      break;
    }
    case "fridge": {
      box(g, w, h, d, 0, h / 2, 0, mats.cream);
      box(g, w * 0.92, 0.012, 0.012, 0, h * 0.62, d / 2 + 0.01, gold);
      box(g, 0.02, 0.28, 0.02, w * 0.38, h * 0.72, d / 2 + 0.02, gold);
      box(g, 0.02, 0.22, 0.02, w * 0.38, h * 0.32, d / 2 + 0.02, gold);
      break;
    }
    case "toilet": {
      box(g, w * 0.7, 0.38, d * 0.55, 0, 0.22, 0.05, body);
      box(g, w * 0.55, 0.42, 0.16, 0, 0.55, -d / 2 + 0.1, body);
      break;
    }
    case "sink": {
      box(g, w, 0.72, d, 0, 0.36, 0, body);
      box(g, w * 0.7, 0.08, d * 0.55, 0, 0.76, 0, tint("#f7f7f5", 0.3));
      box(g, 0.02, 0.16, 0.02, 0, 0.88, -0.08, mats.gold);
      break;
    }
    case "bath": {
      box(g, w, h, d, 0, h / 2, 0, body);
      box(g, w - 0.12, 0.08, d - 0.12, 0, h - 0.02, 0, tint("#e7eef1", 0.25));
      break;
    }
    case "shower": {
      box(g, w, 0.06, d, 0, 0.03, 0, tint("#e7eef1", 0.3));
      const glass = mats.glass;
      box(g, 0.02, h, d, -w / 2, h / 2, 0, glass);
      box(g, w, h, 0.02, 0, h / 2, -d / 2, glass);
      break;
    }
    case "washer": {
      box(g, w, h, d, 0, h / 2, 0, body);
      const door = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 20), tint("#d5dde2", 0.2));
      door.rotation.x = Math.PI / 2;
      door.position.set(0, h * 0.52, d / 2 + 0.01);
      g.add(door);
      break;
    }
    case "tvstand": {
      box(g, w, h, d, 0, h / 2, 0, oak);
      box(g, w * 0.7, 0.55, 0.04, 0, h + 0.32, -0.02, tint("#1b1b1b", 0.3));
      break;
    }
    case "shelf": {
      box(g, 0.03, h, d, -w / 2 + 0.015, h / 2, 0, oak);
      box(g, 0.03, h, d, w / 2 - 0.015, h / 2, 0, oak);
      for (let i = 0; i < 4; i++) box(g, w, 0.025, d, 0, 0.15 + i * (h / 4), 0, oak);
      break;
    }
    case "rug": {
      box(g, w, Math.max(h, 0.012), d, 0, 0.008, 0, body);
      break;
    }
    case "lamp": {
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.35, w * 0.48, 0.18, 20), tint(item.color, 0.6));
      shade.position.y = 2.15;
      g.add(shade);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 8), tint("#c6a15a", 0.4));
      cord.position.y = 2.45;
      g.add(cord);
      const light = new THREE.PointLight("#ffe2b8", 0.55, 4.5, 2);
      light.position.y = 2.05;
      g.add(light);
      break;
    }
    default:
      box(g, w, h, d, 0, h / 2, 0, body);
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
