import * as THREE from "three";
import type { BuildMeta, Collider, LayoutFile, LevelId, OpeningDef, WallDef } from "./types";
import type { Mats } from "./materials";
import { MM, planToWorld } from "./geom";

export interface DoorSwing {
  id: string;
  hinge: "start" | "end";
  into: "positive" | "negative";
  source: string;
}

export interface DoorLeaf {
  id: string;
  level: LevelId;
  group: THREE.Group;
  open: boolean;
  angle: number;
  target: number;
  closedAngle: number;
  openAngle: number;
  collider: Collider;
  label: string;
}

export function buildDoorLeaf(
  parent: THREE.Group,
  wall: WallDef,
  op: OpeningDef,
  baseMm: number,
  mats: Mats,
  layout: LayoutFile,
  level: LevelId,
): DoorLeaf | null {
  if (op.type !== "door" || op.x == null && op.y == null) return null;
  const alongX = wall.w >= wall.h;
  const a = alongX ? (op.x ?? 0) : (op.y ?? 0);
  const width = op.width;
  const height = op.id === "entrance" ? layout.defaults.entranceHeightMm : (op.height ?? 2000);
  const swing = layout.doors?.find((door) => door.id === op.id);
  const hingeStart = (swing?.hinge ?? "start") === "start";
  const intoPositive = (swing?.into ?? "positive") === "positive";
  const leafW = Math.max(0.4, (width - 40) * MM);
  const leafH = height * MM;
  const leafT = 0.04;

  const hingeAlong = hingeStart ? a + 20 : a + width - 20;
  const wallMid = alongX ? wall.y + wall.h / 2 : wall.x + wall.w / 2;
  const hinge = alongX
    ? planToWorld(hingeAlong, wallMid, baseMm)
    : planToWorld(wallMid, hingeAlong, baseMm);

  const pivot = new THREE.Group();
  pivot.position.copy(hinge);
  pivot.name = `door-${op.id}`;

  const leaf = new THREE.Group();
  const dir = hingeStart ? 1 : -1;
  if (alongX) {
    leaf.position.set((dir * leafW) / 2, leafH / 2, 0);
  } else {
    leaf.position.set(0, leafH / 2, (-dir * leafW) / 2);
  }

  const panel = new THREE.Mesh(new THREE.BoxGeometry(alongX ? leafW : leafT, leafH, alongX ? leafT : leafW), mats.door);
  panel.castShadow = true;
  panel.receiveShadow = true;
  const meta: BuildMeta = {
    kind: "opening",
    id: op.id,
    name: `Дверь «Графика X» ${op.id}`,
    source: `${op.source} Полотно открывается по плану: ${swing?.source ?? "направление оценка"}.`,
    estimated: op.estimated || !swing,
    size: `${op.width} × ${height} мм`,
    level,
  };
  panel.userData.meta = meta;
  leaf.add(panel);

  const inset = new THREE.Mesh(
    new THREE.BoxGeometry(alongX ? leafW * 0.72 : 0.006, leafH * 0.78, alongX ? 0.006 : leafW * 0.72),
    mats.door,
  );
  inset.position.z = alongX ? (intoPositive ? -0.018 : 0.018) : 0;
  inset.position.x = alongX ? 0 : intoPositive ? 0.018 : -0.018;
  leaf.add(inset);

  addHandle(leaf, alongX, dir, leafW, intoPositive, mats, meta);
  pivot.add(leaf);
  parent.add(pivot);

  const closedAngle = 0;
  const sign = (hingeStart ? 1 : -1) * (intoPositive ? 1 : -1) * (alongX ? 1 : -1);
  const openAngle = sign * (Math.PI / 2) * 0.96;
  pivot.rotation.y = closedAngle;

  const collider = doorCollider(wall, alongX, a, width, baseMm, height);
  return {
    id: op.id,
    level,
    group: pivot,
    open: false,
    angle: 0,
    target: 0,
    closedAngle,
    openAngle,
    collider,
    label: op.id === "entrance" ? "Входная дверь" : "Дверь",
  };
}

function doorCollider(wall: WallDef, alongX: boolean, a: number, width: number, baseMm: number, height: number): Collider {
  if (alongX) {
    return { x0: a, y0: wall.y, x1: a + width, y1: wall.y + wall.h, z0: baseMm, z1: baseMm + height };
  }
  return { x0: wall.x, y0: a, x1: wall.x + wall.w, y1: a + width, z0: baseMm, z1: baseMm + height };
}

function addHandle(
  leaf: THREE.Group,
  alongX: boolean,
  dir: number,
  leafW: number,
  intoPositive: boolean,
  mats: Mats,
  meta: BuildMeta,
): void {
  const handleMeta: BuildMeta = {
    ...meta,
    id: `${meta.id}-handle`,
    name: "Ручка Vantage V34SG SL",
    source: "Фото handles_vantage.jpg: Vantage V34SG SL, сатинированное золото, круглая розетка и прямой рычаг.",
    estimated: true,
  };
  const side = intoPositive ? -1 : 1;
  const hx = alongX ? dir * (leafW / 2 - 0.08) : side * 0.028;
  const hz = alongX ? side * 0.028 : -dir * (leafW / 2 - 0.08);
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.008, 20), mats.gold);
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.118, 10), mats.gold);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), mats.gold);
  if (alongX) {
    rose.rotation.x = Math.PI / 2;
    lever.rotation.z = Math.PI / 2;
    lever.position.set(hx - dir * 0.058, 0.02, hz + side * 0.012);
    tip.position.set(hx - dir * 0.116, 0.02, hz + side * 0.012);
  } else {
    rose.rotation.z = Math.PI / 2;
    lever.rotation.x = Math.PI / 2;
    lever.position.set(hx + side * 0.012, 0.02, hz + dir * 0.058);
    tip.position.set(hx + side * 0.012, 0.02, hz + dir * 0.116);
  }
  rose.position.set(hx, 0.02, hz);
  for (const mesh of [rose, lever, tip]) {
    mesh.castShadow = true;
    mesh.userData.meta = handleMeta;
    leaf.add(mesh);
  }
}

export function updateDoors(doors: DoorLeaf[], dt: number): void {
  for (const door of doors) {
    const goal = door.open ? door.openAngle : door.closedAngle;
    door.angle += (goal - door.angle) * (1 - Math.exp(-dt * 8));
    if (Math.abs(goal - door.angle) < 0.002) door.angle = goal;
    door.group.rotation.y = door.angle;
  }
}

export function doorBlocks(door: DoorLeaf): boolean {
  return Math.abs(door.angle) < Math.PI / 3;
}

export function nearestDoor(doors: DoorLeaf[], xMm: number, yMm: number, feetMm: number, maxMm = 1400): DoorLeaf | null {
  let best: DoorLeaf | null = null;
  let bestDist = maxMm;
  for (const door of doors) {
    if (feetMm + 400 < door.collider.z0 || feetMm > door.collider.z1) continue;
    const cx = (door.collider.x0 + door.collider.x1) / 2;
    const cy = (door.collider.y0 + door.collider.y1) / 2;
    const dist = Math.hypot(xMm - cx, yMm - cy);
    if (dist < bestDist) {
      best = door;
      bestDist = dist;
    }
  }
  return best;
}
