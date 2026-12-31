import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const geometry = JSON.parse(fs.readFileSync(path.join(root, "public/data/geometry.json"), "utf8"));
const layout = JSON.parse(fs.readFileSync(path.join(root, "public/data/layout.json"), "utf8"));

const CLEAR_MM = 900;
const SKIP = new Set(["rug", "curtain", "lamp", "pendant", "mirror", "towel", "hood", "plant"]);

function wallsOf(levelId) {
  const level = geometry.levels.find((item) => item.id === levelId);
  return new Map((level?.walls ?? []).map((wall) => [wall.id, wall]));
}

function openingsOf(levelId) {
  const level = geometry.levels.find((item) => item.id === levelId);
  const extra = (layout.extraOpenings ?? []).filter((item) => item.level === levelId);
  return [...(level?.openings ?? []), ...extra].filter(
    (item) => item.type === "door" || item.type === "open-passage" || item.type === "passage",
  );
}

function openingBox(op, walls) {
  if (op.cut) {
    const xs = op.cut.map((p) => p[0]);
    const ys = op.cut.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  if (op.from && op.to) {
    return {
      x0: Math.min(op.from[0], op.to[0]) - 60,
      y0: Math.min(op.from[1], op.to[1]),
      x1: Math.max(op.from[0], op.to[0]) + 60,
      y1: Math.max(op.from[1], op.to[1]),
    };
  }
  const wall = op.wall ? walls.get(op.wall) : null;
  if (!wall) return null;
  const alongX = wall.w >= wall.h;
  if (alongX) return { x0: op.x, y0: wall.y, x1: op.x + op.width, y1: wall.y + wall.h };
  return { x0: wall.x, y0: op.y, x1: wall.x + wall.w, y1: op.y + op.width };
}

function clearanceBox(box, wall) {
  if (!wall) {
    const alongX = box.x1 - box.x0 >= box.y1 - box.y0;
    if (alongX) return { x0: box.x0, y0: box.y0 - CLEAR_MM, x1: box.x1, y1: box.y1 + CLEAR_MM };
    return { x0: box.x0 - CLEAR_MM, y0: box.y0, x1: box.x1 + CLEAR_MM, y1: box.y1 };
  }
  const alongX = wall.w >= wall.h;
  if (alongX) return { x0: box.x0, y0: box.y0 - CLEAR_MM, x1: box.x1, y1: box.y1 + CLEAR_MM };
  return { x0: box.x0 - CLEAR_MM, y0: box.y0, x1: box.x1 + CLEAR_MM, y1: box.y1 };
}

function swingBox(op, box, wall) {
  if (op.type !== "door") return null;
  const swing = (layout.doors ?? []).find((door) => door.id === op.id);
  const intoPositive = (swing?.into ?? "positive") === "positive";
  const depth = Math.max(op.width ?? 800, CLEAR_MM);
  if (!wall) {
    const alongX = box.x1 - box.x0 >= box.y1 - box.y0;
    if (alongX) {
      return intoPositive
        ? { x0: box.x0, y0: box.y1, x1: box.x1, y1: box.y1 + depth }
        : { x0: box.x0, y0: box.y0 - depth, x1: box.x1, y1: box.y0 };
    }
    return intoPositive
      ? { x0: box.x1, y0: box.y0, x1: box.x1 + depth, y1: box.y1 }
      : { x0: box.x0 - depth, y0: box.y0, x1: box.x0, y1: box.y1 };
  }
  const alongX = wall.w >= wall.h;
  if (alongX) {
    return intoPositive
      ? { x0: box.x0, y0: box.y1, x1: box.x1, y1: box.y1 + depth }
      : { x0: box.x0, y0: box.y0 - depth, x1: box.x1, y1: box.y0 };
  }
  return intoPositive
    ? { x0: box.x1, y0: box.y0, x1: box.x1 + depth, y1: box.y1 }
    : { x0: box.x0 - depth, y0: box.y0, x1: box.x0, y1: box.y1 };
}

function furnitureBox(item) {
  const faceTurn = item.face === "east" || item.face === "west";
  const rot = faceTurn ? 0 : ((item.rot ?? 0) % 360 + 360) % 360;
  const turned = rot === 90 || rot === 270;
  const w = turned ? item.d : item.w;
  const d = turned ? item.w : item.d;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.d / 2;
  return { x0: cx - w / 2, y0: cy - d / 2, x1: cx + w / 2, y1: cy + d / 2 };
}

function overlaps(a, b) {
  return a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;
}

const walkPaths = [
  {
    id: "path-l2-stair-hall",
    level: "level2",
    box: { x0: 2460, y0: 4460, x1: 3380, y1: 5280 },
    note: "сход с лестницы в прихожую 8.8.4.6",
  },
  {
    id: "path-l2-hall-bath",
    level: "level2",
    box: { x0: 2140, y0: 3920, x1: 2920, y1: 4580 },
    note: "проход к двери 8.8.4.7",
  },
  {
    id: "path-l2-hall-small",
    level: "level2",
    box: { x0: 2420, y0: 3320, x1: 3140, y1: 4040 },
    note: "проход к двери 8.8.4.8",
  },
  {
    id: "path-l2-hall-big",
    level: "level2",
    box: { x0: 2920, y0: 3380, x1: 3720, y1: 4260 },
    note: "проход к двери/проёму 8.8.4.9",
  },
  ...(layout.walkways ?? []),
];

for (const path of layout.walkways ?? []) {
  const width = path.widthAxis === "x" ? path.box.x1 - path.box.x0 : path.box.y1 - path.box.y0;
  if (width < CLEAR_MM - 1) {
    console.error(`Проход ${path.id} уже 900 мм: ${Math.round(width)} мм`);
    process.exit(1);
  }
}

const furniture = [
  ...(geometry.furniture ?? []).map((item) => ({
    id: item.id,
    type: item.type,
    name: item.name,
    level: item.level,
    room: item.room,
    x: item.x,
    y: item.y,
    w: item.width,
    d: item.depth,
    rot: item.rotationDeg ?? 0,
    z: item.z ?? 0,
  })),
  ...layout.furniture,
];

const hits = [];
for (const level of geometry.levels) {
  const walls = wallsOf(level.id);
  for (const op of openingsOf(level.id)) {
    const box = openingBox(op, walls);
    if (!box) continue;
    const wall = op.wall ? walls.get(op.wall) : null;
    const zones = [
      { kind: "проём", box },
      { kind: "зона 900 мм", box: clearanceBox(box, wall) },
    ];
    const swing = swingBox(op, box, wall);
    if (swing) zones.push({ kind: "зона открывания", box: swing });
    for (const item of furniture) {
      if (item.level !== level.id || SKIP.has(item.type)) continue;
      if ((item.z ?? 0) >= 400) continue;
      const fb = furnitureBox(item);
      for (const zone of zones) {
        if (overlaps(fb, zone.box)) {
          hits.push({
            level: level.id,
            opening: op.id,
            kind: zone.kind,
            furniture: item.id,
            name: item.name,
            room: item.room,
          });
        }
      }
    }
  }
  for (const path of walkPaths.filter((item) => item.level === level.id)) {
    for (const item of furniture) {
      if (item.level !== level.id || SKIP.has(item.type)) continue;
      if ((item.z ?? 0) >= 400) continue;
      if (overlaps(furnitureBox(item), path.box)) {
        hits.push({
          level: level.id,
          opening: path.id,
          kind: path.note,
          furniture: item.id,
          name: item.name,
          room: item.room,
        });
      }
    }
  }
}

const wardrobes = furniture.filter((item) => item.type === "wardrobe" || item.type === "shelf" || item.type === "storage" || item.id?.startsWith("wardrobe-"));
if (process.argv.includes("--wardrobes")) {
  for (const item of wardrobes) {
    const box = furnitureBox(item);
    console.log(
      `${item.level} ${item.id} ${item.name} room=${item.room} box=${Math.round(box.x0)},${Math.round(box.y0)}–${Math.round(box.x1)},${Math.round(box.y1)} estimated=${item.estimated ?? true} source=${item.source ?? "geometry/layout"}`,
    );
  }
}

if (hits.length) {
  console.error(`Нарушения зоны проёмов: ${hits.length}`);
  for (const hit of hits) {
    console.error(`${hit.level} ${hit.opening} [${hit.kind}] ← ${hit.furniture} (${hit.name}, ${hit.room})`);
  }
  process.exit(1);
}
console.log("Проёмы обоих уровней свободны: мебель не пересекает проём, зону 900 мм, зону открывания и проходы.");
