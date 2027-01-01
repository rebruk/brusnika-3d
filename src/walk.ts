import * as THREE from "three";
import type { Collider, FurnitureItem, GeometryFile, LayoutFile, LevelId } from "./types";
import { pointInPolygon } from "./geom";
import { stairHeight } from "./stair";
import type { StairStep } from "./types";
import { doorBlocks, nearestDoor, type DoorLeaf } from "./doors";
import { furnitureBlocksWalk } from "./furniture";

export interface WalkState {
  x: number;
  y: number;
  feet: number;
  viewFeet: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  bob: number;
  level: LevelId;
}

const MAX_STEP_MM = 420;
const MOVE_CODES = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export function isMoveCode(code: string): boolean {
  return MOVE_CODES.has(code);
}

export function pressed(codes: Set<string>, keys: Set<string>, code: string, ...letters: string[]): boolean {
  if (codes.has(code)) return true;
  return letters.some((letter) => keys.has(letter));
}

export function createWalkState(layout: LayoutFile): WalkState {
  const start = layout.walkStart;
  const feet = start.level === "level2" ? layout.levelStackMm : 0;
  return {
    x: start.x,
    y: start.y,
    feet,
    viewFeet: feet,
    yaw: Math.PI,
    pitch: 0,
    vx: 0,
    vy: 0,
    bob: 0,
    level: start.level,
  };
}

export function applyLook(state: WalkState, dx: number, dy: number): void {
  state.yaw -= dx * 0.0022;
  state.pitch -= dy * 0.0022;
  state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch));
}

export function syncCamera(camera: THREE.PerspectiveCamera, state: WalkState, eyeMm: number, moving: boolean, running: boolean): void {
  const bob = moving ? Math.sin(state.bob) * (running ? 0.018 : 0.01) : 0;
  camera.position.set(state.x * 0.001, (state.viewFeet + eyeMm) * 0.001 + bob, -state.y * 0.001);
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;
}

export function stepWalk(
  state: WalkState,
  dt: number,
  codes: Set<string>,
  keys: Set<string>,
  ctx: {
    layout: LayoutFile;
    geometry: GeometryFile;
    colliders: Collider[];
    furniture: FurnitureItem[];
    doors: DoorLeaf[];
    steps: StairStep[];
  },
): boolean {
  const forward = (pressed(codes, keys, "KeyW", "w", "ц") || codes.has("ArrowUp") ? 1 : 0)
    - (pressed(codes, keys, "KeyS", "s", "ы") || codes.has("ArrowDown") ? 1 : 0);
  const strafe = (pressed(codes, keys, "KeyD", "d", "в") || codes.has("ArrowRight") ? 1 : 0)
    - (pressed(codes, keys, "KeyA", "a", "ф") || codes.has("ArrowLeft") ? 1 : 0);
  const running = codes.has("ShiftLeft") || codes.has("ShiftRight") || keys.has("shift");
  const wish = running ? 2.7 : 1.45;
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  // yaw 0 looks toward -Z, which is +plan Y. Movement uses camera forward.
  const fx = -sin;
  const fy = cos;
  const rx = cos;
  const ry = sin;
  let wishX = fx * forward + rx * strafe;
  let wishY = fy * forward + ry * strafe;
  const wishLen = Math.hypot(wishX, wishY);
  if (wishLen > 0) {
    wishX = (wishX / wishLen) * wish;
    wishY = (wishY / wishLen) * wish;
  }
  const accel = wishLen > 0 ? 7.5 : 10;
  state.vx += (wishX - state.vx) * (1 - Math.exp(-accel * dt));
  state.vy += (wishY - state.vy) * (1 - Math.exp(-accel * dt));
  if (Math.hypot(state.vx, state.vy) < 0.02 && wishLen === 0) {
    state.vx = 0;
    state.vy = 0;
  }

  const radius = ctx.layout.defaults.walkRadiusMm ?? 160;
  const tryAxis = (nx: number, ny: number) => {
    const top = stairHeight(ctx.steps, nx, ny);
    const onStair = top != null && top <= state.feet + MAX_STEP_MM;
    const ground = onStair ? top : floorAt(nx, ny, state.feet, ctx);
    if (Math.abs(ground - state.feet) > MAX_STEP_MM) return false;
    if (blocked(nx, ny, state.feet, radius, onStair, ctx)) return false;
    state.feet = ground;
    return true;
  };
  const nextX = state.x + state.vx * dt * 1000;
  const nextY = state.y + state.vy * dt * 1000;
  if (tryAxis(nextX, state.y)) state.x = nextX;
  else state.vx = 0;
  if (tryAxis(state.x, nextY)) state.y = nextY;
  else state.vy = 0;

  // Only the camera eases between treads. Collision checks need the actual support height.
  state.viewFeet += (state.feet - state.viewFeet) * (1 - Math.exp(-12 * dt));
  if (Math.abs(state.feet - state.viewFeet) < 2) state.viewFeet = state.feet;
  state.level = state.feet > 1600 ? "level2" : "level1";

  const moving = Math.hypot(state.vx, state.vy) > 0.12;
  if (moving) state.bob += dt * (running ? 11 : 8);
  return moving;
}

function blocked(
  x: number,
  y: number,
  feet: number,
  radius: number,
  onStair: boolean,
  ctx: {
    colliders: Collider[];
    furniture: FurnitureItem[];
    doors: DoorLeaf[];
    steps: StairStep[];
    layout: LayoutFile;
  },
): boolean {
  for (const c of ctx.colliders) {
    if (feet + 280 > c.z1 || feet + 1500 < c.z0) continue;
    if (onStair && !c.exterior && overlapsStair(c, ctx.steps)) continue;
    if (circleHits(x, y, radius, c)) return true;
  }
  for (const door of ctx.doors) {
    if (!doorBlocks(door)) continue;
    if (feet + 200 > door.collider.z1 || feet + 1400 < door.collider.z0) continue;
    if (circleHits(x, y, radius * 0.72, door.collider)) return true;
  }
  for (const item of ctx.furniture) {
    if (!furnitureBlocksWalk(item)) continue;
    const base = item.level === "level2" ? ctx.layout.levelStackMm : 0;
    if (feet > base + item.h + 80 || feet + 1500 < base) continue;
    if (Math.abs(feet - base) > 900) continue;
    const box = furnitureBox(item);
    if (circleHits(x, y, radius * 0.85, box)) return true;
  }
  return false;
}

function overlapsStair(c: Collider, steps: StairStep[]): boolean {
  return steps.some((step) => c.x0 < step.x1 && c.x1 > step.x0 && c.y0 < step.y1 && c.y1 > step.y0);
}

function circleHits(x: number, y: number, r: number, c: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const nx = Math.max(c.x0, Math.min(x, c.x1));
  const ny = Math.max(c.y0, Math.min(y, c.y1));
  const dx = x - nx;
  const dy = y - ny;
  return dx * dx + dy * dy < r * r;
}

function furnitureBox(item: FurnitureItem): { x0: number; y0: number; x1: number; y1: number } {
  const rot = ((item.rot % 360) + 360) % 360;
  const turned = rot === 90 || rot === 270;
  const w = turned ? item.d : item.w;
  const d = turned ? item.w : item.d;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.d / 2;
  return { x0: cx - w / 2, y0: cy - d / 2, x1: cx + w / 2, y1: cy + d / 2 };
}

function floorAt(
  x: number,
  y: number,
  feet: number,
  ctx: { geometry: GeometryFile; layout: LayoutFile },
): number {
  if (feet <= 1400) return 0;
  // The slab also supports door thresholds, which lie between room polygons.
  const opening = ctx.geometry.stair.footprint?.openingLevel2;
  return opening && pointInPolygon(x, y, opening) ? 0 : ctx.layout.levelStackMm;
}

export function roomAt(
  geometry: GeometryFile,
  layout: LayoutFile,
  x: number,
  y: number,
  feet: number,
): { code: string; name: string; level: LevelId } | null {
  const levelId: LevelId = feet > 1600 ? "level2" : "level1";
  const level = geometry.levels.find((item) => item.id === levelId);
  if (!level) return null;
  const room = level.rooms.find((item) => pointInPolygon(x, y, item.polygon));
  if (!room) return null;
  return { code: room.code, name: layout.roomNames[room.code] ?? room.name, level: levelId };
}

export function interactDoor(doors: DoorLeaf[], state: WalkState): DoorLeaf | null {
  const door = nearestDoor(doors, state.x, state.y, state.feet);
  if (!door) return null;
  door.open = !door.open;
  return door;
}
