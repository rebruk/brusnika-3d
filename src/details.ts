import * as THREE from "three";
import type { BuildMeta, LayoutFile, LevelDef, LevelId, OpeningDef, RoomDef } from "./types";
import type { Mats } from "./materials";
import { addPlanBox, boundsOf, MM, planToWorld } from "./geom";
import { resolveOpenings } from "./building";
import { windowSill } from "./data";

export interface DetailBuild {
  group: THREE.Group;
  spots: THREE.Mesh[];
  practicals: THREE.PointLight[];
}

export function buildLevelDetails(
  level: LevelDef,
  layout: LayoutFile,
  mats: Mats,
  baseMm: number,
  upperStartY?: number,
): DetailBuild {
  const group = new THREE.Group();
  group.name = `details-${level.id}`;
  const spots: THREE.Mesh[] = [];
  const practicals: THREE.PointLight[] = [];
  const openings = resolveOpenings(level, layout);
  const skipSkirt = new Set(["8.8.4.2", "8.8.4.7", "8.8.4.10", "balcony-right", "stair-l1", "stair-l2"]);

  for (const room of level.rooms) {
    if (!skipSkirt.has(room.code)) addSkirting(group, room, openings, level, baseMm, mats, level.id);
    if (!room.code.includes("balcony") && room.code !== "8.8.4.10" && room.code !== "stair-l1" && room.code !== "stair-l2") {
      const ceilingEnd = room.code === layout.stair.soffitRoom ? upperStartY : undefined;
      addSpots(group, room, baseMm, room.height ?? (level.id === "level1" ? layout.defaults.wallHeightLevel1Mm : layout.defaults.wallHeightLevel2Mm), spots, practicals, level.id, ceilingEnd);
    }
  }

  for (const op of openings) {
    if (op.type !== "window" || op.x == null) continue;
    const wall = level.walls.find((item) => item.id === op.wall);
    if (!wall) continue;
    addWindowDressing(group, wall.y, op, baseMm, mats, level.id, layout);
  }

  return { group, spots, practicals };
}

function addSkirting(
  group: THREE.Group,
  room: RoomDef,
  openings: OpeningDef[],
  level: LevelDef,
  baseMm: number,
  mats: Mats,
  levelId: LevelId,
): void {
  const box = boundsOf(room.polygon);
  const h = 80;
  const t = 12;
  const meta: BuildMeta = {
    kind: "wall",
    id: `skirt-${room.code}`,
    name: `Плинтус: ${room.code}`,
    source: "Спецификация: белый плинтус не менее 80 мм, кроме санузлов 8 и 9.",
    estimated: false,
    size: "80 мм",
    level: levelId,
  };
  const edges: Array<{ x0: number; y0: number; x1: number; y1: number; alongX: boolean }> = [
    { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y0 + t, alongX: true },
    { x0: box.x0, y0: box.y1 - t, x1: box.x1, y1: box.y1, alongX: true },
    { x0: box.x0, y0: box.y0, x1: box.x0 + t, y1: box.y1, alongX: false },
    { x0: box.x1 - t, y0: box.y0, x1: box.x1, y1: box.y1, alongX: false },
  ];
  for (const edge of edges) {
    const gaps = openingGaps(edge, openings, level);
    const start = edge.alongX ? edge.x0 : edge.y0;
    const end = edge.alongX ? edge.x1 : edge.y1;
    let cursor = start;
    for (const gap of [...gaps, { a: end, b: end }].sort((p, q) => p.a - q.a)) {
      const a = cursor;
      const b = Math.min(end, gap.a);
      if (b - a > 40) {
        if (edge.alongX) addPlanBox(group, a, edge.y0, b, edge.y1, baseMm, baseMm + h, mats.white, meta);
        else addPlanBox(group, edge.x0, a, edge.x1, b, baseMm, baseMm + h, mats.white, meta);
      }
      cursor = Math.max(cursor, gap.b);
    }
  }
}

function openingGaps(
  edge: { x0: number; y0: number; x1: number; y1: number; alongX: boolean },
  openings: OpeningDef[],
  level: LevelDef,
): Array<{ a: number; b: number }> {
  const gaps: Array<{ a: number; b: number }> = [];
  const stairFoot = level.rooms.find((room) => room.code === "stair-l1");
  if (stairFoot && edge.alongX) {
    const opening = boundsOf(stairFoot.polygon);
    if (edge.y1 === opening.y0 && edge.x1 > opening.x0 && edge.x0 < opening.x1) {
      gaps.push({ a: opening.x0, b: opening.x1 });
    }
  }
  const stair = level.rooms.find((room) => room.code === "stair-l2");
  if (stair && !edge.alongX) {
    const opening = boundsOf(stair.polygon);
    if (edge.x0 >= opening.x0 && edge.x1 <= opening.x1) {
      gaps.push({ a: opening.y0, b: opening.y1 });
    }
  }
  const walls = new Map(level.walls.map((wall) => [wall.id, wall]));
  const divider = walls.get("l1-part-living");
  if (divider && !edge.alongX && (edge.x1 === divider.x || edge.x0 === divider.x + divider.w)) {
    gaps.push({ a: divider.y + divider.h, b: edge.y1 });
  }
  for (const op of openings) {
    if (op.type === "window" || !op.wall) continue;
    const wall = walls.get(op.wall);
    if (!wall) continue;
    const alongX = wall.w >= wall.h;
    if (alongX !== edge.alongX) continue;
    const wallMid = alongX ? wall.y + wall.h / 2 : wall.x + wall.w / 2;
    const edgeMid = alongX ? (edge.y0 + edge.y1) / 2 : (edge.x0 + edge.x1) / 2;
    if (Math.abs(wallMid - edgeMid) > 240) continue;
    const a = alongX ? (op.x ?? 0) : (op.y ?? 0);
    if (op.x == null && op.y == null) continue;
    gaps.push({ a: a - 20, b: a + op.width + 20 });
  }
  return gaps;
}

function addSpots(
  group: THREE.Group,
  room: RoomDef,
  baseMm: number,
  height: number,
  spots: THREE.Mesh[],
  practicals: THREE.PointLight[],
  levelId: LevelId,
  ceilingEnd?: number,
): void {
  const box = boundsOf(room.polygon);
  if (ceilingEnd != null) box.y1 = Math.min(box.y1, ceilingEnd);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const positions = [
    [cx, cy],
    [box.x0 + (box.x1 - box.x0) * 0.28, box.y0 + (box.y1 - box.y0) * 0.32],
    [box.x0 + (box.x1 - box.x0) * 0.72, box.y0 + (box.y1 - box.y0) * 0.68],
  ];
  const mat = new THREE.MeshStandardMaterial({ color: "#f7f4ee", emissive: "#000000", roughness: 0.4 });
  for (const [x, y] of positions) {
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 12), mat);
    spot.position.copy(planToWorld(x, y, baseMm + height - 12));
    spot.userData.meta = {
      kind: "ceiling",
      id: `spot-${room.code}`,
      name: `Светильник: ${room.code}`,
      source: "Потолочные споты, положение оценка",
      estimated: true,
      level: levelId,
    } satisfies BuildMeta;
    group.add(spot);
    spots.push(spot);
  }
  const lamp = new THREE.PointLight("#ffe6c4", 0, 5.5, 1.8);
  lamp.position.copy(planToWorld(cx, cy, baseMm + height - 180));
  lamp.name = "practical";
  group.add(lamp);
  practicals.push(lamp);
}

function addWindowDressing(
  group: THREE.Group,
  wallY: number,
  op: OpeningDef,
  baseMm: number,
  mats: Mats,
  levelId: LevelId,
  layout: LayoutFile,
): void {
  const sill = windowSill(op, layout);
  const x0 = op.x ?? 0;
  const x1 = x0 + op.width;
  const meta: BuildMeta = {
    kind: "opening",
    id: `${op.id}-sill`,
    name: `Подоконник ${op.id}`,
    source: layout.defaults.windowSillNote,
    estimated: true,
    level: levelId,
  };
  addPlanBox(group, x0 - 20, wallY + 180, x1 + 20, wallY + 280, baseMm + sill - 30, baseMm + sill, mats.frame, meta);
  const mid = (x0 + x1) / 2;
  addPlanBox(group, mid - 18, wallY + 70, mid + 18, wallY + 200, baseMm + sill, baseMm + sill + (op.height ?? 1612), mats.frame, {
    ...meta,
    id: `${op.id}-mullion`,
    name: `Импост ${op.id}`,
  });
}

export function buildExterior(mats: Mats): THREE.Group {
  const group = new THREE.Group();
  group.name = "exterior";
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(70, 24, 16),
    new THREE.MeshBasicMaterial({ color: "#c9d7e4", side: THREE.BackSide, fog: false }),
  );
  sky.name = "sky";
  group.add(sky);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshStandardMaterial({ color: "#c5c2b6", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  group.add(ground);

  const facade = new THREE.MeshStandardMaterial({ color: "#d5dbe0", roughness: 0.82 });
  const dark = new THREE.MeshStandardMaterial({ color: "#8d969e", roughness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: "#9eb4c4", roughness: 0.2, metalness: 0.1 });
  const blocks = [
    { x: 3.4, z: 16, w: 14, h: 16, d: 6 },
    { x: -8, z: 14, w: 8, h: 12, d: 5 },
    { x: 14, z: 15, w: 7, h: 18, d: 5 },
    { x: 4, z: -12, w: 16, h: 14, d: 6 },
  ];
  for (const block of blocks) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(block.w, block.h, block.d), facade);
    mesh.position.set(block.x, block.h / 2 - 0.2, block.z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.06), glass);
        win.position.set(block.x - block.w / 2 + 1.4 + col * 1.6, 2.2 + row * 2.6, block.z - block.d / 2 - 0.02);
        group.add(win);
      }
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(block.w + 0.1, 0.3, block.d + 0.1), dark);
    band.position.set(block.x, block.h - 0.2, block.z);
    group.add(band);
  }
  void mats;
  return group;
}

export function setEveningLights(practicals: THREE.PointLight[], spots: THREE.Mesh[], evening: boolean): void {
  for (const lamp of practicals) lamp.intensity = evening ? 1.35 : 0.04;
  for (const spot of spots) {
    const mat = spot.material as THREE.MeshStandardMaterial;
    mat.emissive = new THREE.Color(evening ? "#ffe2b0" : "#000000");
    mat.emissiveIntensity = evening ? 1.4 : 0;
  }
}
