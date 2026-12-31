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
    source: "Фото металлического каркаса: косоуры идут вдоль марша под ступенями",
    estimated: true,
  };
  for (const step of steps) {
    const box = boundsOf(step.polygon);
    const z0 = Math.max(0, step.underside - 40);
    const z1 = Math.max(z0 + 30, step.top - 8);
    const wideX = box.x1 - box.x0 >= box.y1 - box.y0;
    if (wideX) {
      addPlanBox(group, box.x0, box.y0, box.x1, box.y0 + 36, z0, z1, metal, meta);
      addPlanBox(group, box.x0, box.y1 - 36, box.x1, box.y1, z0, z1, metal, meta);
    } else {
      addPlanBox(group, box.x0, box.y0, box.x0 + 36, box.y1, z0, z1, metal, meta);
      addPlanBox(group, box.x1 - 36, box.y0, box.x1, box.y1, z0, z1, metal, meta);
    }
  }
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
