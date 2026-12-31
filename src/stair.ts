import * as THREE from "three";
import type { GeometryFile, GeometryStairStep, LayoutFile, StairStep } from "./types";
import type { Mats } from "./materials";
import { addPlanBox, addPlanPrism, boundsOf, pointInPolygon } from "./geom";

export interface StairBuild {
  group: THREE.Group;
  steps: StairStep[];
  notes: string[];
  riserMm: number;
  landingMm: number;
  estimated: boolean;
}

const MIN_BUILDABLE_TREAD = 200;
const TARGET_TREAD = 240;

export function buildStair(geometry: GeometryFile, layout: LayoutFile, mats: Mats): StairBuild {
  const group = new THREE.Group();
  group.name = "stair";
  const notes: string[] = [];
  const sourceSteps = geometry.stair.steps ?? [];
  const upperTreads = sourceSteps.filter((step) => step.section === "upper" && step.tread).map((step) => step.tread as number);
  const shallow = upperTreads.length > 0 && Math.min(...upperTreads) < MIN_BUILDABLE_TREAD;
  const chosen = shallow || sourceSteps.length === 0 ? buildableSteps(geometry, layout, notes) : sourceSteps;
  const estimated = shallow || chosen.some((step) => step.estimated);
  const thickness = geometry.stair.derived?.undersideThickness?.value ?? 200;
  const steps: StairStep[] = [];

  if (shallow) {
    notes.push(
      `В geometry.json верхняя проступь ${Math.min(...upperTreads).toFixed(1)} мм при 17 ступенях и длине ${geometry.stair.dimensions.underStairLengthLevel2?.value ?? "—"} мм. Такая проступь нерабочая. Модель сохраняет 3 нижние ступени и 3 забежные, а верхний марш собирает с проступью около ${TARGET_TREAD} мм, чтобы он поместился в лестничный проём. Число верхних ступеней и подступенок поэтому оценка.`,
    );
  } else if (sourceSteps.length) {
    notes.push("Ступени построены по координатам geometry.json, stair.steps.");
  }

  const stack = geometry.stair.dimensions.modelHeight?.value ?? layout.levelStackMm;
  for (const step of chosen) {
    const top = step.z;
    const underside = step.underside ?? Math.max(0, top - thickness);
    const box = boundsOf(step.polygon);
    addPlanPrism(group, step.polygon, Math.max(0, top - 40), top, mats.dzhida, {
      kind: "stair",
      id: `stair-step-${step.number}`,
      name: `Ступень ${step.number}`,
      source: step.source,
      estimated: step.estimated || shallow,
      size: `верх ${Math.round(top)} мм, проступь ${step.tread ? Math.round(step.tread) : "забежная"}`,
    });
    addPlanPrism(group, step.polygon, underside, Math.max(underside + 8, top - 40), mats.white, {
      kind: "stair",
      id: `stair-riser-${step.number}`,
      name: `Подступенок ${step.number}`,
      source: "Белые глухие подступенники, слова Павла",
      estimated: step.estimated || shallow,
    });
    steps.push({
      x0: box.x0,
      y0: box.y0,
      x1: box.x1,
      y1: box.y1,
      top,
      riser: step.riser,
      underside,
      polygon: step.polygon,
      section: step.section,
      estimated: step.estimated || shallow,
      source: step.source,
    });
  }

  const last = steps[steps.length - 1];
  if (last && last.top < stack - 1) {
    notes.push(`Последняя ступень на отметке ${Math.round(last.top)} мм, пол 2 уровня на ${stack} мм.`);
  }

  addStringers(group, steps, mats.metal);

  const riser = chosen[0]?.riser ?? 0;
  notes.push(
    `Перепад уровней ${stack} мм. Подступенок модели ${riser.toFixed(1)} мм. Эскиз даёт 205 мм, расчёт по 23 ступеням даёт около 125 мм. 3025 мм на эскизе приняты как допуск.`,
  );
  return { group, steps, notes, riserMm: riser, landingMm: chosen.find((step) => step.section === "bottom" && step.number === 3)?.z ?? 0, estimated };
}

function addStringers(group: THREE.Group, steps: StairStep[], metal: THREE.Material): void {
  const meta = {
    kind: "stair" as const,
    id: "stair-stringer",
    name: "Чёрный металлический каркас",
    source: "Фото metal_frame_2.jpg и каркаса приёмки: чёрная труба, стойки, горизонтальные связи и косоуры под ступенями. Сечение трубы — оценка.",
    estimated: true,
  };
  const flights = groupFlights(steps);
  for (const flight of flights) {
    if (flight.length === 0 || flight[0].section === "winder") continue;
    const ordered = [...flight].sort((a, b) => a.top - b.top);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const wideX = first.section !== "upper";
    const zStart = railZ(first);
    const zEnd = Math.max(zStart + 40, railZ(last));
    if (wideX) {
      const yStart = first.y0 + 8;
      const yEnd = last.y1 - 36;
      const xWest = first.x0 + 10;
      const xEast = first.x1 - 10;
      addBeam(group, xWest, yStart, zStart, xWest, yEnd, zEnd, metal, meta);
      addBeam(group, xEast, yStart, zStart, xEast, yEnd, zEnd, metal, meta);
      addPost(group, xWest, yStart, 0, zStart + 20, metal, meta);
      addPost(group, xEast, yStart, 0, zStart + 20, metal, meta);
      addPost(group, xWest, yEnd, 0, zEnd + 20, metal, meta);
      addPost(group, xEast, yEnd, 0, zEnd + 20, metal, meta);
    } else {
      const xEast = Math.max(first.x0, first.x1) - 36;
      const xWest = Math.min(last.x0, last.x1) + 36;
      const ySouth = first.y0 + 34;
      const yNorth = first.y1 - 34;
      addBeam(group, xEast, ySouth, zStart, xWest, ySouth, zEnd, metal, meta);
      addBeam(group, xEast, yNorth, zStart, xWest, yNorth, zEnd, metal, meta);
      addPost(group, xEast, ySouth, Math.max(0, zStart - 280), zStart + 20, metal, meta);
      addPost(group, xEast, yNorth, Math.max(0, zStart - 280), zStart + 20, metal, meta);
      addPost(group, xWest, ySouth, Math.max(0, zEnd - 520), zEnd + 20, metal, meta);
      addPost(group, xWest, yNorth, Math.max(0, zEnd - 520), zEnd + 20, metal, meta);
    }
    for (const step of ordered) {
      const z = railZ(step);
      if (wideX) {
        addBeam(group, step.x0 + 34, (step.y0 + step.y1) / 2, z, step.x1 - 34, (step.y0 + step.y1) / 2, z, metal, meta);
      } else {
        addBeam(group, (step.x0 + step.x1) / 2, step.y0 + 34, z, (step.x0 + step.x1) / 2, step.y1 - 34, z, metal, meta);
      }
    }
  }
  const turn = steps.filter((step) => step.section === "winder").sort((a, b) => a.top - b.top);
  if (turn.length) {
    const box = boundsOf(turn.flatMap((step) => step.polygon));
    const zLow = railZ(turn[0]);
    const zHigh = railZ(turn[turn.length - 1]);
    const x0 = box.x0 + 40;
    const x1 = box.x1 - 40;
    const y0 = box.y0 + 40;
    const y1 = box.y1 - 40;
    addPost(group, x0, y0, 0, zLow + 16, metal, meta);
    addPost(group, x1, y0, 0, zLow + 16, metal, meta);
    addPost(group, x1, y1, 0, zHigh + 16, metal, meta);
    addPost(group, x0, y1, 0, zHigh + 16, metal, meta);
    addBeam(group, x0, y0, zLow, x1, y0, zLow, metal, meta);
    addBeam(group, x1, y0, zLow, x1, y1, zHigh, metal, meta);
    addBeam(group, x1, y1, zHigh, x0, y1, zHigh, metal, meta);
    addBeam(group, x0, y1, zHigh, x0, y0, zLow, metal, meta);
    for (const step of turn) {
      const z = railZ(step);
      const mid = boundsOf(step.polygon);
      addBeam(group, mid.x0 + 40, (mid.y0 + mid.y1) / 2, z, mid.x1 - 40, (mid.y0 + mid.y1) / 2, z, metal, meta);
    }
  }
}

function railZ(step: StairStep): number {
  return Math.max(28, step.underside - 26);
}

function groupFlights(steps: StairStep[]): StairStep[][] {
  const flights: StairStep[][] = [];
  let current: StairStep[] = [];
  let kind = "";
  for (const step of steps) {
    const next = step.section === "winder" ? "winder" : step.section === "upper" ? "along" : "across";
    if (current.length && next !== kind) {
      flights.push(current);
      current = [];
    }
    kind = next;
    current.push(step);
  }
  if (current.length) flights.push(current);
  return flights;
}

function addPost(
  group: THREE.Group,
  x: number,
  y: number,
  z0: number,
  z1: number,
  metal: THREE.Material,
  meta: { kind: "stair"; id: string; name: string; source: string; estimated: boolean },
): void {
  if (z1 - z0 < 30) return;
  addPlanBox(group, x - 20, y - 20, x + 20, y + 20, z0, z1, metal, meta);
}

function addBeam(
  group: THREE.Group,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  metal: THREE.Material,
  meta: { kind: "stair"; id: string; name: string; source: string; estimated: boolean },
): void {
  const start = new THREE.Vector3(x0 * 0.001, z0 * 0.001, -y0 * 0.001);
  const end = new THREE.Vector3(x1 * 0.001, z1 * 0.001, -y1 * 0.001);
  const dir = end.clone().sub(start);
  const len = dir.length();
  if (len < 0.03) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, len), metal);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.meta = meta;
  group.add(mesh);
}

function buildableSteps(geometry: GeometryFile, layout: LayoutFile, notes: string[]): GeometryStairStep[] {
  const source = geometry.stair.steps ?? [];
  const kept = source.filter((step) => step.section === "bottom" || step.section === "winder");
  const upperSource = source.filter((step) => step.section === "upper");
  const footprint = geometry.stair.footprint?.upper;
  const turn = geometry.stair.footprint?.lowerAndTurn;
  if (!footprint || !turn || upperSource.length === 0) {
    notes.push("Не удалось перестроить верхний марш: в geometry.json нет контура лестницы.");
    return source;
  }
  const upperBox = boundsOf(footprint);
  const turnBox = boundsOf(turn);
  const run0 = upperBox.x0;
  const run1 = Math.min(upperBox.x1, turnBox.x0);
  const run = Math.max(400, run1 - run0);
  const count = Math.max(4, Math.round(run / TARGET_TREAD));
  const tread = run / count;
  const totalSteps = kept.length + count;
  const stack = geometry.stair.dimensions.modelHeight?.value ?? layout.levelStackMm;
  const riser = stack / (totalSteps + 1);
  const thickness = geometry.stair.derived?.undersideThickness?.value ?? 200;
  const y0 = upperBox.y0;
  const y1 = upperBox.y1;
  const rebuilt: GeometryStairStep[] = [];
  let number = 1;
  for (const step of kept) {
    const top = riser * number;
    rebuilt.push({
      ...step,
      number,
      z: top,
      riser,
      underside: Math.max(0, top - thickness),
      estimated: true,
      source: `${step.source} Высота пересчитана: верхний марш собран с рабочей проступью, оценка.`,
    });
    number += 1;
  }
  for (let i = 0; i < count; i++) {
    const x1 = run1 - i * tread;
    const x0 = run1 - (i + 1) * tread;
    const top = riser * number;
    rebuilt.push({
      number,
      section: "upper",
      polygon: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      z: top,
      riser,
      tread,
      width: y1 - y0,
      underside: Math.max(0, top - thickness),
      estimated: true,
      source: `Оценка: верхний марш в проёме ${Math.round(run)} мм, ${count} ступеней, проступь ${tread.toFixed(1)} мм. Исходные 17 ступеней дали бы около 141 мм.`,
    });
    number += 1;
  }
  notes.push(
    `Рабочая схема: ${kept.filter((s) => s.section === "bottom").length} нижних, ${kept.filter((s) => s.section === "winder").length} забежных и ${count} верхних ступеней. Проступь верхнего марша ${tread.toFixed(1)} мм, подступенок ${riser.toFixed(1)} мм.`,
  );
  return rebuilt;
}

export function stairHeight(steps: StairStep[], x: number, y: number, feet: number): number | null {
  let best: number | null = null;
  for (const step of steps) {
    if (!pointInPolygon(x, y, step.polygon) && (x < step.x0 - 30 || x > step.x1 + 30 || y < step.y0 - 30 || y > step.y1 + 30)) continue;
    if (!nearPolygon(step, x, y)) continue;
    if (step.top > feet + 420) continue;
    if (best === null || step.top > best) best = step.top;
  }
  return best;
}

function nearPolygon(step: StairStep, x: number, y: number): boolean {
  if (pointInPolygon(x, y, step.polygon)) return true;
  return x >= step.x0 - 30 && x <= step.x1 + 30 && y >= step.y0 - 30 && y <= step.y1 + 30 && step.polygon.length <= 4;
}

export function soffitHeight(steps: StairStep[], x: number, y: number): number | null {
  let best: number | null = null;
  for (const step of steps) {
    if (!pointInPolygon(x, y, step.polygon)) continue;
    if (step.underside < 80) continue;
    if (best === null || step.underside < best) best = step.underside;
  }
  return best;
}

export function buildWardrobeSoffit(
  geometry: GeometryFile,
  layout: LayoutFile,
  steps: StairStep[],
  mats: Mats,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "wardrobe-soffit";
  const roomCode = geometry.wardrobeCeiling?.room ?? layout.stair.soffitRoom;
  const room = geometry.levels.find((level) => level.id === "level1")?.rooms.find((item) => item.code === roomCode);
  if (!room) return group;
  const box = boundsOf(room.polygon);
  const roomH = room.height ?? layout.defaults.wallHeightLevel1Mm;
  const band = geometry.wardrobeCeiling?.underStairBand ? boundsOf(geometry.wardrobeCeiling.underStairBand) : box;
  let coverY0 = box.y1;
  for (const step of steps) {
    const x0 = Math.max(band.x0, step.x0);
    const x1 = Math.min(band.x1, step.x1);
    const y0 = Math.max(band.y0, step.y0);
    const y1 = Math.min(band.y1, step.y1);
    if (x1 - x0 < 20 || y1 - y0 < 20) continue;
    if (step.underside >= roomH - 10 || step.underside < 200) continue;
    coverY0 = Math.min(coverY0, y0);
    const panel = addPlanBox(group, x0, y0, x1, y1, step.underside - 16, step.underside, mats.ceilingMatte, {
      kind: "ceiling",
      id: `soffit-${step.top}`,
      name: "Потолок гардеробной: низ лестницы",
      source: "Потолок гардеробной повторяет низ построенной лестницы. Оценка.",
      estimated: true,
      size: `низ ${Math.round(step.underside)} мм`,
      level: "level1",
      surfaceId: "ceil:level1:8.8.4.3",
    });
    panel.name = "ceiling";
  }
  if (coverY0 - box.y0 > 40) {
    const flat = addPlanBox(group, box.x0, box.y0, box.x1, coverY0, roomH - 16, roomH, mats.ceilingMatte, {
      kind: "ceiling",
      id: "ceil-wardrobe-flat",
      name: "Потолок гардеробной",
      source: room.source,
      estimated: room.estimated,
      size: `h=${roomH} мм`,
      level: "level1",
      surfaceId: "ceil:level1:8.8.4.3",
    });
    flat.name = "ceiling";
  }
  return group;
}
