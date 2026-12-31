import * as THREE from "three";
import type {
  BuildMeta,
  Collider,
  GeometryFile,
  LayoutFile,
  LevelDef,
  LevelId,
  OpeningDef,
  RoomDef,
  WallDef,
  FinishDef,
} from "./types";
import type { Mats } from "./materials";
import { materialByFinish } from "./materials";
import { addPlanBox, boundsOf, MM, planToWorld, polygonCentroid, polygonMesh } from "./geom";
import { openingHeightMm, roomLabel, windowSill } from "./data";

export interface BuiltLevel {
  id: LevelId;
  group: THREE.Group;
  colliders: Collider[];
  baseMm: number;
  labels: Array<{ text: string; x: number; y: number; z: number }>;
}

export function resolveOpenings(level: LevelDef, layout: LayoutFile): OpeningDef[] {
  const fixes = new Map(layout.openingFixes.map((f) => [f.id, f]));
  const known = new Set(level.openings.map((op) => op.id));
  const merged = level.openings.map((op) => {
    const fix = fixes.get(op.id);
    if (!fix) return { ...op };
    return {
      ...op,
      wall: op.wall ?? fix.wall,
      x: op.x ?? fix.x,
      y: op.y ?? fix.y,
      height: op.height ?? fix.height,
      sill: op.sill ?? fix.sill,
      estimated: op.estimated || ((!op.wall || (op.x == null && op.y == null)) && fix.estimated),
      source: op.wall ? op.source : fix.source ? `${op.source} ${fix.source}` : op.source,
    };
  });
  for (const extra of layout.extraOpenings) {
    if (extra.level === level.id && !known.has(extra.id)) merged.push(extra);
  }
  return merged;
}

export function buildLevel(
  level: LevelDef,
  layout: LayoutFile,
  mats: Mats,
  baseMm: number,
  isTop: boolean,
): BuiltLevel {
  const group = new THREE.Group();
  group.name = level.id;
  const colliders: Collider[] = [];
  const labels: BuiltLevel["labels"] = [];
  const openings = resolveOpenings(level, layout);
  const wallH = level.id === "level1" ? layout.defaults.wallHeightLevel1Mm : layout.defaults.wallHeightLevel2Mm;
  const finishWall = mats.ral7047;
  const soffitRoom = layout.stair?.soffitRoom;

  for (const room of level.rooms) {
    const finish = layout.finishes[room.code];
    const floorKey = finish?.floor ?? (level.id === "level1" ? "dzhida" : "garda");
    const floorMat = materialByFinish(mats, floorKey).clone();
    const isBalcony = room.code.includes("balcony") || room.code === "8.8.4.10";
    const floorZ = isBalcony ? baseMm - 20 : baseMm;
    const displayName = roomLabel(room.code, finish?.label ?? room.name, layout);
    if (!(level.id === "level2" && room.code === "stair-l2")) {
      const floor = polygonMesh(room.polygon, floorMat, floorZ * MM + 0.002, {
        kind: "floor",
        id: `floor-${room.code}`,
        name: `Пол: ${displayName}`,
        source: room.source,
        estimated: room.estimated,
        size: roomSize(room),
        level: level.id,
        surfaceId: `floor:${level.id}:${room.code}`,
      });
      group.add(floor);
    }

    const skipCeiling =
      isBalcony ||
      room.code === "stair-l1" ||
      room.code === "stair-l2" ||
      finish?.ceiling === "none" ||
      room.code === soffitRoom;
    if (!skipCeiling) {
      const ceilH = room.height ?? wallH;
      const ceilMat = finish?.ceiling === "gloss" ? mats.ceilingGloss : mats.ceilingMatte;
      const ceiling = polygonMesh(
        room.polygon,
        ceilMat,
        (baseMm + ceilH) * MM,
        {
          kind: "ceiling",
          id: `ceil-${room.code}`,
          name: `Потолок: ${displayName}`,
          source: room.source,
          estimated: room.estimated || room.height == null,
          size: `h=${ceilH} мм`,
          level: level.id,
          surfaceId: `ceil:${level.id}:${room.code}`,
        },
        true,
      );
      ceiling.name = "ceiling";
      group.add(ceiling);
    }

    const [cx, cy] = polygonCentroid(room.polygon);
    labels.push({
      text: `${room.code} · ${displayName}`,
      x: cx,
      y: cy,
      z: baseMm + 40,
    });

    addRoomLinings(group, room, finish, baseMm, room.height ?? wallH, mats, level.id, openings, level);
  }

  if (level.id === "level2") {
    const outer = level.outer;
    const stair = level.rooms.find((room) => room.code === "stair-l2");
    const stairBox = stair ? boundsOf(stair.polygon) : null;
    const slabTop = baseMm;
    const slabBot = baseMm - 180;
    if (stairBox) {
      addPlanBox(group, outer.x, outer.y, outer.x + outer.width, stairBox.y0, slabBot, slabTop, mats.white, slabMeta(level.id));
      addPlanBox(group, outer.x, stairBox.y0, stairBox.x0, outer.y + outer.depth, slabBot, slabTop, mats.white, slabMeta(level.id));
    } else {
      addPlanBox(group, outer.x, outer.y, outer.x + outer.width, outer.y + outer.depth, slabBot, slabTop, mats.white, slabMeta(level.id));
    }
  }

  const wallIds = new Set(level.walls.map((wall) => wall.id));
  for (const wall of level.walls) {
    const wallOpenings = openings.filter((o) => o.wall === wall.id);
    buildWall(group, wall, wallOpenings, baseMm, wallH, finishWall, mats, layout, level.id, colliders);
  }
  for (const extra of layout.extraWalls ?? []) {
    if (extra.level !== level.id || wallIds.has(extra.id)) continue;
    const wallOpenings = openings.filter((o) => o.wall === extra.id);
    buildWall(group, extra, wallOpenings, baseMm, wallH, finishWall, mats, layout, level.id, colliders);
  }

  if (isTop) {
    for (const room of level.rooms.filter((r) => r.code === "8.8.4.10" || r.code === "balcony-right")) {
      const box = boundsOf(room.polygon);
      addPlanBox(group, box.x0, box.y0, box.x1, box.y0 + 40, baseMm, baseMm + 1100, mats.glass, {
        kind: "wall",
        id: `rail-${room.code}`,
        name: `Ограждение: ${roomLabel(room.code, room.name, layout)}`,
        source: room.source,
        estimated: true,
        level: level.id,
      });
    }
  }

  return { id: level.id, group, colliders, baseMm, labels };
}

function slabMeta(level: LevelId): BuildMeta {
  return {
    kind: "floor",
    id: "slab-l2",
    name: "Перекрытие",
    source: "Перепад отметок 3000 мм. Проём вырезан по полигону stair-l2 из geometry.json.",
    estimated: true,
    level,
  };
}

function roomSize(room: { width?: number; depth?: number; height?: number | null }): string {
  const parts = [];
  if (room.width) parts.push(`ширина ${room.width}`);
  if (room.depth) parts.push(`глубина ${room.depth}`);
  if (room.height) parts.push(`h=${room.height}`);
  return parts.join(", ") + (parts.length ? " мм" : "");
}

function addRoomLinings(
  group: THREE.Group,
  room: RoomDef,
  finish: FinishDef | undefined,
  baseMm: number,
  height: number,
  mats: Mats,
  level: LevelId,
  openings: OpeningDef[],
  levelDef: LevelDef,
): void {
  const wallKey = finish?.wall;
  const accentKey = finish?.accentWall;
  const accentEdge = finish?.accentEdge;
  const accentNote = finish?.accentNote;
  const special = wallKey && wallKey !== "ral7047";
  if (!special && !accentKey) return;
  const box = boundsOf(room.polygon);
  const edges: Array<{ edge: "south" | "north" | "west" | "east"; x0: number; y0: number; x1: number; y1: number }> = [
    { edge: "south", x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y0 + 12 },
    { edge: "north", x0: box.x0, y0: box.y1 - 12, x1: box.x1, y1: box.y1 },
    { edge: "west", x0: box.x0, y0: box.y0, x1: box.x0 + 12, y1: box.y1 },
    { edge: "east", x0: box.x1 - 12, y0: box.y0, x1: box.x1, y1: box.y1 },
  ];
  const tileTop = finish?.wallHeightMm && finish.wallHeightMm < height ? finish.wallHeightMm : height;
  for (const edge of edges) {
    const useAccent = accentKey && accentEdge === edge.edge;
    if (!special && !useAccent) continue;
    const key = useAccent ? accentKey : wallKey!;
    const mat = materialByFinish(mats, key);
    const gaps = openingGaps(edge, openings, levelDef);
    const alongX = edge.edge === "south" || edge.edge === "north";
    const start = alongX ? edge.x0 : edge.y0;
    const end = alongX ? edge.x1 : edge.y1;
    let cursor = start;
    const pieces = [...gaps, { a: end, b: end }].sort((p, q) => p.a - q.a);
    for (const gap of pieces) {
      const a = cursor;
      const b = Math.min(end, gap.a);
      if (b - a > 20) {
        const x0 = alongX ? a : edge.x0;
        const x1 = alongX ? b : edge.x1;
        const y0 = alongX ? edge.y0 : a;
        const y1 = alongX ? edge.y1 : b;
        const meta = {
          kind: "wall" as const,
          id: `lining-${room.code}-${edge.edge}`,
          name: useAccent ? `Обои: ${room.code}` : `Отделка стен: ${room.code}`,
          source: useAccent ? (accentNote ?? room.source) : `Отделка из layout.json для ${room.code}`,
          estimated: Boolean(finish?.wallHeightMm),
          size: `${Math.round(alongX ? box.x1 - box.x0 : box.y1 - box.y0)} мм`,
          level,
          surfaceId: `wall:${level}:${room.code}:${edge.edge}`,
        };
        addPlanBox(group, x0, y0, x1, y1, baseMm, baseMm + tileTop, mat, meta);
        if (tileTop < height && finish?.wallAbove && !useAccent) {
          addPlanBox(group, x0, y0, x1, y1, baseMm + tileTop, baseMm + height, materialByFinish(mats, finish.wallAbove), {
            ...meta,
            id: `lining-above-${room.code}-${edge.edge}`,
            name: `Стена выше плитки: ${room.code}`,
            source: `Выше ${tileTop} мм — ${finish.wallAbove}`,
          });
        }
      }
      cursor = Math.max(cursor, gap.b);
    }
  }
}

function openingGaps(
  edge: { edge: string; x0: number; y0: number; x1: number; y1: number },
  openings: OpeningDef[],
  level: LevelDef,
): Array<{ a: number; b: number }> {
  const gaps: Array<{ a: number; b: number }> = [];
  const walls = new Map(level.walls.map((wall) => [wall.id, wall]));
  for (const op of openings) {
    if (!op.wall || (op.x == null && op.y == null)) continue;
    const wall = walls.get(op.wall);
    if (!wall) continue;
    const alongX = wall.w >= wall.h;
    const horizontalEdge = edge.edge === "south" || edge.edge === "north";
    if (alongX !== horizontalEdge) continue;
    const wallMid = alongX ? wall.y + wall.h / 2 : wall.x + wall.w / 2;
    const edgeMid = alongX ? (edge.y0 + edge.y1) / 2 : (edge.x0 + edge.x1) / 2;
    if (Math.abs(wallMid - edgeMid) > 220) continue;
    const a = alongX ? (op.x ?? 0) : (op.y ?? 0);
    gaps.push({ a, b: a + op.width });
  }
  return gaps;
}

function buildWall(
  group: THREE.Group,
  wall: WallDef,
  openings: OpeningDef[],
  baseMm: number,
  wallH: number,
  wallMat: THREE.Material,
  mats: Mats,
  layout: LayoutFile,
  level: LevelId,
  colliders: Collider[],
): void {
  const alongX = wall.w >= wall.h;
  const start = alongX ? wall.x : wall.y;
  const end = alongX ? wall.x + wall.w : wall.y + wall.h;
  const metaBase: BuildMeta = {
    kind: "wall",
    id: wall.id,
    name: `Стена ${wall.id}`,
    source: wall.source,
    estimated: wall.estimated,
    size: `${wall.w} × ${wall.h} мм, толщина ${wall.thickness}`,
    level,
    surfaceId: `wall:${wall.id}`,
  };

  const cuts = openings
    .filter((o) => (alongX ? o.x != null : o.y != null))
    .map((o) => {
      const a = alongX ? (o.x as number) : (o.y as number);
      return { op: o, a, b: a + o.width };
    })
    .sort((p, q) => p.a - q.a);

  let cursor = start;
  const emitSolid = (a: number, b: number, z0: number, z1: number, collide: boolean) => {
    if (b - a < 2 || z1 - z0 < 2) return;
    const box = alongX
      ? { x0: a, y0: wall.y, x1: b, y1: wall.y + wall.h }
      : { x0: wall.x, y0: a, x1: wall.x + wall.w, y1: b };
    addPlanBox(group, box.x0, box.y0, box.x1, box.y1, baseMm + z0, baseMm + z1, wallMat, metaBase);
    if (collide) {
      colliders.push({
        x0: box.x0,
        y0: box.y0,
        x1: box.x1,
        y1: box.y1,
        z0: baseMm + z0,
        z1: baseMm + z1,
        exterior: wall.id.includes("-ext-"),
      });
    }
  };

  for (const cut of cuts) {
    const a = Math.max(start, cut.a);
    const b = Math.min(end, cut.b);
    if (b <= a) continue;
    emitSolid(cursor, a, 0, wallH, true);
    const op = cut.op;
    const height = op.type === "recess" || op.type === "open-passage" ? wallH : openingHeightMm(op, layout);
    const sill = windowSill(op, layout);
    if (sill > 0) emitSolid(a, b, 0, sill, true);
    const head = Math.min(wallH, sill + height);
    if (head < wallH) emitSolid(a, b, head, wallH, false);
    addOpeningFill(group, wall, alongX, a, b, baseMm, sill, head, op, mats, layout, level);
    cursor = Math.max(cursor, b);
  }
  emitSolid(cursor, end, 0, wallH, true);
}

function addOpeningFill(
  group: THREE.Group,
  wall: WallDef,
  alongX: boolean,
  a: number,
  b: number,
  baseMm: number,
  sill: number,
  head: number,
  op: OpeningDef,
  mats: Mats,
  layout: LayoutFile,
  level: LevelId,
): void {
  const estimated =
    op.estimated ||
    (op.type === "window" && (op.sill == null || layout.defaults.windowSillEstimated)) ||
    (op.type === "door" && op.height == null);
  const ownerWindow = op.type === "window";
  const meta: BuildMeta = {
    kind: "opening",
    id: op.id,
    name: `${op.type === "window" ? "Окно" : op.type === "door" ? "Дверь" : "Проём"} ${op.id}`,
    source: ownerWindow
      ? `${op.source} ${layout.defaults.windowSillNote} ${layout.defaults.windowTopNote}`
      : op.source,
    estimated,
    size: `${op.width} × ${Math.round(head - sill)} мм, низ ${Math.round(sill)} мм`,
    level,
  };

  const inset = 20;
  if (op.type === "window") {
    if (alongX) {
      addPlanBox(group, a + inset, wall.y + 40, b - inset, wall.y + wall.h - 40, baseMm + sill, baseMm + head, mats.glass, meta);
      addPlanBox(group, a, wall.y, b, wall.y + wall.h, baseMm + sill - 40, baseMm + sill, mats.frame, meta);
      addPlanBox(group, a, wall.y, a + 40, wall.y + wall.h, baseMm + sill, baseMm + head, mats.frame, meta);
      addPlanBox(group, b - 40, wall.y, b, wall.y + wall.h, baseMm + sill, baseMm + head, mats.frame, meta);
      addPlanBox(group, a, wall.y, b, wall.y + wall.h, baseMm + head, baseMm + head + 40, mats.frame, meta);
    } else {
      addPlanBox(group, wall.x + 40, a + inset, wall.x + wall.w - 40, b - inset, baseMm + sill, baseMm + head, mats.glass, meta);
      addPlanBox(group, wall.x, a, wall.x + wall.w, b, baseMm + sill - 40, baseMm + sill, mats.frame, meta);
    }
    return;
  }

  if (op.type === "passage" || op.type === "open-passage" || op.type === "recess") return;

  const leafT = 40;
  if (alongX) {
    addPlanBox(group, a + 30, wall.y + 10, b - 30, wall.y + 10 + leafT, baseMm, baseMm + head, mats.door, meta);
    addDoorHandle(group, b - 110, wall.y + leafT + 18, baseMm + 1050, true, mats, meta);
  } else {
    addPlanBox(group, wall.x + 10, a + 30, wall.x + 10 + leafT, b - 30, baseMm, baseMm + head, mats.door, meta);
    addDoorHandle(group, wall.x + leafT + 18, b - 110, baseMm + 1050, false, mats, meta);
  }
}

function addDoorHandle(
  group: THREE.Group,
  xMm: number,
  yMm: number,
  zMm: number,
  alongX: boolean,
  mats: Mats,
  meta: BuildMeta,
): void {
  const handleMeta: BuildMeta = {
    ...meta,
    id: `${meta.id}-handle`,
    name: "Ручка Vantage V34SG SL",
    source: "Фото handles_vantage.jpg: Vantage V34SG SL, сатинированное золото, круглая розетка и прямой рычаг.",
    estimated: true,
    size: "розетка ≈ 54 мм, рычаг ≈ 120 мм",
  };
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.008, 24), mats.gold);
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.118, 12), mats.gold);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 10), mats.gold);
  if (alongX) lever.rotation.z = Math.PI / 2;
  else lever.rotation.x = Math.PI / 2;
  if (alongX) {
    rose.rotation.x = Math.PI / 2;
    lever.position.copy(planToWorld(xMm - 58, yMm + 16, zMm));
    tip.position.copy(planToWorld(xMm - 116, yMm + 16, zMm));
  } else {
    rose.rotation.z = Math.PI / 2;
    lever.position.copy(planToWorld(xMm + 16, yMm - 58, zMm));
    tip.position.copy(planToWorld(xMm + 16, yMm - 116, zMm));
  }
  rose.position.copy(planToWorld(xMm, yMm, zMm));
  for (const mesh of [rose, lever, tip]) {
    mesh.castShadow = true;
    mesh.userData.meta = handleMeta;
    group.add(mesh);
  }
}

export function geometryNotes(geometry: GeometryFile, layout: LayoutFile): string[] {
  const notes: string[] = [];
  const opening = geometry.levels.find((level) => level.id === "level2")?.rooms.find((room) => room.code === "stair-l2");
  if (opening && layout.stair?.underStairLengthMm) {
    const box = boundsOf(opening.polygon);
    const length = Math.round(box.x1 - box.x0);
    if (length !== layout.stair.underStairLengthMm) {
      notes.push(
        `Длина под лестницей: владелец указал ${layout.stair.underStairLengthMm} мм, полигон stair-l2 в geometry.json даёт ${length} мм. Модель держит полигон из geometry.json.`,
      );
    }
  }
  for (const level of geometry.levels) {
    for (const op of level.openings) {
      if (op.type === "window" && op.height && layout.defaults.windowTopMm && op.sill == null) {
        const ownerH = layout.defaults.windowTopMm - layout.defaults.windowSillMm;
        if (op.height !== ownerH) {
          notes.push(
            `Окно ${op.id}: в geometry.json высота ${op.height} мм, по ответу владельца верх ${layout.defaults.windowTopMm} и подоконник ${layout.defaults.windowSillMm} дают ${ownerH} мм. Пока подоконник в geometry не задан, модель использует ответ владельца.`,
          );
        }
      }
    }
  }
  return notes;
}
