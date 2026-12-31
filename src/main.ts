import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { buildLevel, geometryNotes } from "./building";
import { createFurnitureMesh, placeFurniture } from "./furniture";
import { addPlanBox, MM, planToWorld, pointInPolygon } from "./geom";
import { loadMaterials, type Mats } from "./materials";
import { buildStair, buildWardrobeSoffit, soffitHeight, stairHeight, type StairBuild } from "./stair";
import type {
  BuildMeta,
  Collider,
  FurnitureItem,
  GeometryFile,
  LayoutFile,
  LevelId,
  VariantState,
} from "./types";

type Mode = "plan" | "orbit" | "walk";
type LevelFilter = "1" | "2" | "both";

const STORE_KEY = "apt844-variants";
const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const labelsEl = document.querySelector<HTMLDivElement>("#labels")!;
const statusEl = document.querySelector<HTMLDivElement>("#status")!;
const inspectorEl = document.querySelector<HTMLDivElement>("#inspector")!;
const measureLabel = document.querySelector<HTMLDivElement>("#measure-label")!;
const walkHint = document.querySelector<HTMLDivElement>("#walk-hint")!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#d9e2ea");
scene.fog = new THREE.Fog("#d9e2ea", 18, 42);

const hemi = new THREE.HemisphereLight("#f4f7fb", "#b7aa98", 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight("#fff4e4", 1.35);
sun.position.set(5.5, 11, 9);
sun.target.position.set(3.5, 1.2, -2.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 36;
sun.shadow.camera.left = -14;
sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14;
sun.shadow.camera.bottom = -14;
scene.add(sun);
scene.add(sun.target);
scene.add(new THREE.AmbientLight("#ffffff", 0.42));

const persp = new THREE.PerspectiveCamera(55, 1, 0.05, 80);
const ortho = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 40);
const orbit = new OrbitControls(persp, canvas);
orbit.enableDamping = true;
orbit.target.set(3.4, 1.2, -2.8);
const walk = new PointerLockControls(persp, canvas);

let mats: Mats;
let geometry: GeometryFile;
let layout: LayoutFile;
let stair: StairBuild;
let furniture: FurnitureItem[] = [];
let furnitureRoot = new THREE.Group();
let colors: Record<string, string> = {};
let colliders: Collider[] = [];
let mode: Mode = "plan";
let levelFilter: LevelFilter = "both";
let cutaway = false;
let measuring = false;
let measurePts: THREE.Vector3[] = [];
let measureLine: THREE.Line | null = null;
let selected: THREE.Object3D | null = null;
let selectedFurniture: FurnitureItem | null = null;
let dragging = false;
let planLevel: LevelId = "level1";
let lilacSplash = false;
const splashMeshes: THREE.Mesh[] = [];
const keys = new Set<string>();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.6);
const levelGroups = new Map<LevelId, THREE.Group>();
const labelData: Array<{ text: string; x: number; y: number; z: number; level: LevelId }> = [];

init().catch((err) => {
  statusEl.textContent = "Ошибка загрузки: " + String(err);
  console.error(err);
});

async function init(): Promise<void> {
  const [g, l] = await Promise.all([
    fetch("./data/geometry.json").then((r) => r.json() as Promise<GeometryFile>),
    fetch("./data/layout.json").then((r) => r.json() as Promise<LayoutFile>),
  ]);
  geometry = g;
  layout = l;
  mats = loadMaterials();
  furniture = seedFurniture(layout, geometry, null);

  const stack = layout.levelStackMm;
  for (const level of geometry.levels) {
    const base = level.id === "level1" ? 0 : stack;
    const built = buildLevel(level, layout, mats, base, level.id === "level2");
    scene.add(built.group);
    levelGroups.set(level.id, built.group);
    colliders.push(...built.colliders);
    for (const lab of built.labels) labelData.push({ ...lab, level: level.id });
  }

  stair = buildStair(geometry, layout, mats);
  scene.add(stair.group);
  addKitchenBacksplash();
  const shaft = geometry.stair.footprint?.lowerAndTurn;
  if (shaft) {
    const xs = shaft.map((p) => p[0]);
    const ys = shaft.map((p) => p[1]);
    const lamp = new THREE.PointLight("#fff1dc", 2.2, 8, 1.6);
    lamp.position.set(((Math.min(...xs) + Math.max(...xs)) / 2) * MM, 2.4, -((Math.min(...ys) + Math.max(...ys)) / 2) * MM);
    scene.add(lamp);
    const upperLamp = new THREE.PointLight("#fff1dc", 1.8, 8, 1.6);
    upperLamp.position.set(5.1, 4.4, -4.9);
    scene.add(upperLamp);
  }
  const soffit = buildWardrobeSoffit(geometry, layout, stair.steps, mats);
  levelGroups.get("level1")?.add(soffit);
  furniture = seedFurniture(layout, geometry, stair.steps);

  furnitureRoot.name = "furniture";
  scene.add(furnitureRoot);
  rebuildFurniture();

  fillCatalogue();
  fillNotes();
  refreshVariantList();
  bindUi();
  setMode(mode);
  applyHash();
  window.addEventListener("hashchange", () => applyHash());
  statusEl.textContent = "Геометрия загружена из geometry.json";
  window.setTimeout(() => statusEl.classList.add("hidden"), 2200);
  resize();
  renderer.setAnimationLoop(tick);
}

function rebuildFurniture(): void {
  furnitureRoot.clear();
  for (const item of furniture) {
    const fitted = fittedItem(item);
    const turned = fitted.face === "east" || fitted.face === "west";
    const meshItem = turned ? { ...fitted, w: fitted.d, d: fitted.w } : fitted;
    const group = createFurnitureMesh(meshItem, mats, fitted.h);
    placeFurniture(
      group,
      turned ? { ...fitted, rot: fitted.face === "east" ? 90 : -90 } : fitted,
      fitted.level === "level1" ? 0 : layout.levelStackMm,
    );
    if (colors[item.id]) tintGroup(group, colors[item.id]);
    group.userData.meta = {
      kind: "furniture",
      id: item.id,
      name: item.name,
      source: item.kitchen ? "Модули кухни по PDF и layout.json" : "Расстановка по спецификации, положение оценка",
      estimated: Boolean(item.estimated) || !item.kitchen,
      size: `${fitted.w} × ${fitted.d} × ${fitted.h} мм`,
      level: item.level,
    } satisfies BuildMeta;
    group.traverse((obj) => {
      obj.userData.furnitureId = item.id;
      if (!obj.userData.meta) obj.userData.meta = group.userData.meta;
    });
    furnitureRoot.add(group);
  }
}

function tintGroup(group: THREE.Object3D, color: string): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.color) {
      mesh.material = mat.clone();
      (mesh.material as THREE.MeshStandardMaterial).color = new THREE.Color(color);
    }
  });
}

function fillCatalogue(): void {
  const root = document.querySelector("#catalogue")!;
  root.innerHTML = "";
  for (const entry of layout.catalogue) {
    const btn = document.createElement("button");
    btn.textContent = entry.name;
    btn.addEventListener("click", () => addFurniture(entry));
    root.appendChild(btn);
  }
}

function fillNotes(): void {
  const root = document.querySelector("#notes")!;
  const notes = [...layout.notes, ...stair.notes, ...geometryNotes(geometry, layout), ...(geometry.conflicts ?? []), ...geometry.reconciliation];
  root.innerHTML = notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("");
}

function addFurniture(entry: { type: string; name: string; w: number; d: number; h: number; color: string }): void {
  const level: LevelId = planLevel;
  const item: FurnitureItem = {
    id: `${entry.type}-${Date.now()}`,
    type: entry.type,
    name: entry.name,
    level,
    room: "",
    x: 2800,
    y: 1800,
    rot: 0,
    w: entry.w,
    d: entry.d,
    h: entry.h,
    color: entry.color,
  };
  furniture.push(item);
  rebuildFurniture();
  selectFurniture(item.id);
}

function bindUi(): void {
  document.querySelectorAll<HTMLButtonElement>("#mode-buttons button").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode as Mode));
  });
  document.querySelectorAll<HTMLButtonElement>("#level-buttons button[data-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      levelFilter = btn.dataset.level as LevelFilter;
      document.querySelectorAll("#level-buttons button[data-level]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (levelFilter === "1" || levelFilter === "both") planLevel = levelFilter === "both" ? planLevel : "level1";
      if (levelFilter === "1") planLevel = "level1";
      if (levelFilter === "2") planLevel = "level2";
      syncLevelButtons();
      applyLevelFilter();
      if (mode === "plan") framePlan();
    });
  });
  document.querySelector("#cutaway-btn")!.addEventListener("click", () => {
    cutaway = !cutaway;
    document.querySelector("#cutaway-btn")!.classList.toggle("active", cutaway);
    applyCutaway();
  });
  document.querySelector("#measure-btn")!.addEventListener("click", () => {
    measuring = !measuring;
    measurePts = [];
    document.querySelector("#measure-btn")!.classList.toggle("active", measuring);
    measureLabel.classList.toggle("hidden", !measuring);
    measureLabel.textContent = "Кликните две точки";
  });
  document.querySelector("#save-variant")!.addEventListener("click", saveVariant);
  document.querySelector("#load-variant")!.addEventListener("click", loadVariant);
  document.querySelector("#export-variant")!.addEventListener("click", exportVariant);
  document.querySelector("#import-variant")!.addEventListener("click", () => document.querySelector<HTMLInputElement>("#import-file")!.click());
  document.querySelector("#import-file")!.addEventListener("change", importVariant);
  document.querySelector("#reset-variant")!.addEventListener("click", resetVariant);
  document.querySelector("#splash-marble")!.addEventListener("click", () => setSplash(false));
  document.querySelector("#splash-lilac")!.addEventListener("click", () => setSplash(true));
  document.querySelector("#rot-left")!.addEventListener("click", () => rotateSelected(-15));
  document.querySelector("#rot-right")!.addEventListener("click", () => rotateSelected(15));
  document.querySelector("#dup-item")!.addEventListener("click", duplicateSelected);
  document.querySelector("#del-item")!.addEventListener("click", deleteSelected);
  document.querySelector("#color-picker")!.addEventListener("input", (e) => {
    const color = (e.target as HTMLInputElement).value;
    applyColor(color);
  });

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", () => {
    dragging = false;
    orbit.enabled = mode === "orbit";
  });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("resize", resize);
  walk.addEventListener("unlock", () => {
    if (mode === "walk") setMode("orbit");
  });
}

function setMode(next: Mode): void {
  mode = next;
  persp.fov = 55;
  persp.updateProjectionMatrix();
  document.querySelectorAll("#mode-buttons button").forEach((b) => {
    b.classList.toggle("active", (b as HTMLButtonElement).dataset.mode === next);
  });
  walkHint.classList.toggle("hidden", next !== "walk");
  labelsEl.classList.toggle("hidden", next !== "plan");
  orbit.enabled = next === "orbit";
  if (next === "walk") {
    const start = layout.walkStart ?? { x: 2500, y: 4300, level: "level1" as const };
    const startBase = start.level === "level2" ? layout.levelStackMm : 0;
    persp.position.set(start.x * MM, (startBase + layout.defaults.eyeHeightMm) * MM, -start.y * MM);
    walk.lock();
  } else if (walk.isLocked) {
    walk.unlock();
  }
  scene.fog = next === "plan" ? null : new THREE.Fog("#d9e2ea", 18, 42);
  renderer.toneMapping = next === "plan" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (next === "plan") framePlan();
  if (next === "orbit") {
    persp.position.set(8.6, 6.4, 4.8);
    orbit.target.set(3.4, 1.3, -2.8);
    orbit.update();
  }
  applyCutaway();
}

function framePlan(): void {
  const outer = geometry.levels[0].outer;
  const cx = (outer.x + outer.width / 2) * MM;
  const cy = (outer.y + outer.depth / 2) * MM;
  const base = planLevel === "level2" ? layout.levelStackMm * MM : 0;
  ortho.position.set(cx, base + 16, -cy);
  ortho.up.set(0, 0, -1);
  ortho.lookAt(cx, base, -cy);
  ortho.updateMatrixWorld();
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const halfH = Math.max(outer.depth * MM * 0.62, 3.4);
  const halfW = halfH * aspect;
  ortho.left = -halfW;
  ortho.right = halfW;
  ortho.top = halfH;
  ortho.bottom = -halfH;
  ortho.updateProjectionMatrix();
}

function syncLevelButtons(): void {
  document.querySelectorAll<HTMLButtonElement>("#level-buttons button[data-level]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === levelFilter);
  });
}

function applyLevelFilter(): void {
  const planOnly = mode === "plan";
  const show1 = planOnly ? planLevel === "level1" : levelFilter !== "2";
  const show2 = planOnly ? planLevel === "level2" : levelFilter !== "1";
  levelGroups.get("level1")!.visible = show1;
  levelGroups.get("level2")!.visible = show2;
  stair.group.visible = levelFilter === "both" || levelFilter === "1" || levelFilter === "2";
  furnitureRoot.children.forEach((child) => {
    const id = child.userData.furnitureId as string;
    const item = furniture.find((f) => f.id === id);
    if (!item) return;
    child.visible = item.level === "level1" ? show1 : show2;
  });
}

function applyCutaway(): void {
  const clipY = (planLevel === "level2" || levelFilter === "2" ? layout.levelStackMm : 0) + 1450;
  clipPlane.constant = clipY * MM;
  renderer.clippingPlanes = cutaway && mode !== "walk" ? [clipPlane] : [];
  scene.traverse((obj) => {
    if (obj.name === "ceiling") obj.visible = !cutaway && mode !== "plan";
  });
  if (mode === "plan") {
    scene.traverse((obj) => {
      if (obj.name === "ceiling") obj.visible = false;
    });
  }
}

function applyHash(): void {
  const hash = location.hash.replace("#", "");
  if (hash === "plan2") {
    planLevel = "level2";
    levelFilter = "2";
    syncLevelButtons();
    setMode("plan");
  } else if (hash === "orbit") setMode("orbit");
  else if (hash === "walk" || hash === "kitchen" || hash === "stair" || hash === "wc" || hash === "bath" || hash === "door") setMode("orbit");
  if (hash === "kitchen" || hash === "stair" || hash === "bath" || hash === "door") {
    levelFilter = "1";
    syncLevelButtons();
    applyLevelFilter();
  }
  if (hash === "kitchen") placeInKitchen();
  if (hash === "stair") placeOnStair();
  if (hash === "wc") placeInWc();
  if (hash === "bath") placeInBath();
  if (hash === "door") placeAtDoor();
  if (hash === "plan") {
    planLevel = "level1";
    levelFilter = "1";
    syncLevelButtons();
    setMode("plan");
  }
}

function roomBox(code: string): { x0: number; y0: number; x1: number; y1: number } | null {
  for (const level of geometry.levels) {
    const room = level.rooms.find((item) => item.code === code);
    if (!room) continue;
    const xs = room.polygon.map((p) => p[0]);
    const ys = room.polygon.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return null;
}

function placeInKitchen(): void {
  persp.fov = 58;
  persp.updateProjectionMatrix();
  // East of the dining table, looking across the open side of the L.
  placeEye(6.38, 2.18, 1.56, 4.10, 2.48, 1.18);
}

function placeInWc(): void {
  levelFilter = "2";
  syncLevelButtons();
  applyLevelFilter();
  persp.fov = 64;
  persp.updateProjectionMatrix();
  // North of the bath, looking at the tiled corner, basin and toilet.
  placeEye(1.62, 4.36, 4.62, 0.88, 5.02, 4.28);
}

function placeInBath(): void {
  levelFilter = "1";
  syncLevelButtons();
  applyLevelFilter();
  persp.fov = 70;
  persp.updateProjectionMatrix();
  // North of the toilet, looking southwest across the washer, shower and basin.
  placeEye(1.66, 4.50, 1.50, 0.68, 4.15, 1.00);
}

function placeAtDoor(): void {
  levelFilter = "1";
  syncLevelButtons();
  applyLevelFilter();
  persp.fov = 42;
  persp.updateProjectionMatrix();
  placeEye(2.78, 3.92, 1.36, 1.96, 4.28, 1.08);
}

function setSplash(lilac: boolean): void {
  lilacSplash = lilac;
  document.querySelector("#splash-marble")!.classList.toggle("active", !lilac);
  document.querySelector("#splash-lilac")!.classList.toggle("active", lilac);
  for (const mesh of splashMeshes) {
    mesh.material = lilac ? mats.lilac : mats.marble;
    const meta = mesh.userData.meta as BuildMeta;
    meta.name = lilac ? "Фартук: сиреневая плитка" : "Фартук «Каспий золотой»";
    meta.source = lilac
      ? "Вариант с рендера render_lilac.jpg. Основная схема — мрамор."
      : "Спецификация кухни: стеновая панель «Каспий золотой», высота 582 мм по развёртке";
  }
}

function addKitchenBacksplash(): void {
  const room = roomBox(layout.kitchen.room);
  if (!room) return;
  const bases = layout.furniture.filter((item) => item.kitchen && item.room === layout.kitchen.room && (item.type === "kitchenBase" || item.type === "kitchenSink" || item.type === "oven" || item.type === "fridge"));
  if (!bases.length) return;
  const top = 870 + 38 + layout.kitchen.backsplashMm;
  const bottom = 870 + 38;
  const west = bases.filter((item) => item.x <= room.x0 + 40);
  if (west.length) {
    const y0 = Math.min(...west.map((item) => item.y));
    const y1 = Math.max(...west.map((item) => item.y + item.d));
    addSplash(room.x0, y0, room.x0 + 12, y1, bottom, top);
  }
  const north = bases.filter((item) => item.y + item.d >= room.y1 - 40);
  if (north.length) {
    const x0 = Math.min(...north.map((item) => item.x));
    const x1 = Math.max(...north.map((item) => item.x + item.w));
    addSplash(x0, room.y1 - 12, x1, room.y1, bottom, top);
  }
}

function addSplash(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): void {
  const group = levelGroups.get("level1");
  if (!group) return;
  const mesh = addPlanBox(group, x0, y0, x1, y1, z0, z1, lilacSplash ? mats.lilac : mats.marble, {
    kind: "wall",
    id: "kitchen-backsplash",
    name: lilacSplash ? "Фартук: сиреневая плитка" : "Фартук «Каспий золотой»",
    source: lilacSplash
      ? "Вариант с рендера render_lilac.jpg. Основная схема — мрамор."
      : "Спецификация кухни и рендер render_variant.jpg: стеновая панель «Каспий золотой», высота 582 мм по развёртке",
    estimated: true,
    size: `высота ${layout.kitchen.backsplashMm} мм`,
    level: "level1",
    surfaceId: "wall:level1:kitchen-backsplash",
  });
  splashMeshes.push(mesh);
}

function placeOnStair(): void {
  const foot = geometry.stair.footprint?.lowerAndTurn;
  const upper = geometry.stair.footprint?.upper;
  if (!foot || !upper) return;
  const lower = {
    x0: Math.min(...foot.map((p) => p[0])),
    y0: Math.min(...foot.map((p) => p[1])),
    x1: Math.max(...foot.map((p) => p[0])),
    y1: Math.max(...foot.map((p) => p[1])),
  };
  const top = {
    x0: Math.min(...upper.map((p) => p[0])),
    y0: Math.min(...upper.map((p) => p[1])),
    x1: Math.max(...upper.map((p) => p[0])),
    y1: Math.max(...upper.map((p) => p[1])),
  };
  const x = ((lower.x0 + lower.x1) / 2) / 1000;
  persp.fov = 52;
  persp.updateProjectionMatrix();
  // Close to the open south side, looking at the lower flight, risers and black frame.
  placeEye(x + 0.04, 3.30, 1.12, x - 0.02, 4.42, 0.70);
}

function placeEye(x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
  mode = "orbit";
  orbit.enabled = false;
  persp.position.set(x, z, -y);
  persp.lookAt(tx, tz, -ty);
  orbit.target.set(tx, tz, -ty);
}

function onPointerDown(ev: PointerEvent): void {
  if (mode === "walk") return;
  setPointer(ev);
  const hits = raycaster.intersectObjects(scene.children, true).filter((h) => h.object.visible);
  if (measuring) {
    const hit = hits[0];
    if (!hit) return;
    measurePts.push(hit.point.clone());
    if (measurePts.length === 2) {
      const dist = measurePts[0].distanceTo(measurePts[1]) * 1000;
      measureLabel.textContent = `${Math.round(dist)} мм`;
      drawMeasure();
      measurePts = [];
    } else {
      measureLabel.textContent = "Кликните вторую точку";
    }
    return;
  }
  const hit = hits.find((h) => h.object.userData.meta || h.object.userData.furnitureId);
  if (!hit) {
    clearSelection();
    return;
  }
  const fid = hit.object.userData.furnitureId as string | undefined;
  if (fid) {
    selectFurniture(fid);
    dragging = true;
    orbit.enabled = false;
  } else {
    selectMeta(hit.object.userData.meta as BuildMeta, hit.object);
  }
}

function onPointerMove(ev: PointerEvent): void {
  if (!dragging || !selectedFurniture || mode === "walk") return;
  setPointer(ev);
  const floorY = (selectedFurniture.level === "level1" ? 0 : layout.levelStackMm) * MM;
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, point)) return;
  let x = point.x / MM - selectedFurniture.w / 2;
  let y = -point.z / MM - selectedFurniture.d / 2;
  if ((document.querySelector("#snap-grid") as HTMLInputElement).checked) {
    x = Math.round(x / 50) * 50;
    y = Math.round(y / 50) * 50;
  }
  if ((document.querySelector("#snap-wall") as HTMLInputElement).checked) {
    const snapped = snapToWall(x, y, selectedFurniture);
    x = snapped.x;
    y = snapped.y;
  }
  selectedFurniture.x = x;
  selectedFurniture.y = y;
  const group = furnitureRoot.children.find((c) => c.userData.furnitureId === selectedFurniture!.id);
  if (group) placeFurniture(group as THREE.Group, selectedFurniture, selectedFurniture.level === "level1" ? 0 : layout.levelStackMm);
  showFurnitureInspector(selectedFurniture);
}

function snapToWall(x: number, y: number, item: FurnitureItem): { x: number; y: number } {
  const walls = [
    ...(geometry.levels.find((l) => l.id === item.level)?.walls ?? []),
    ...(layout.extraWalls ?? []).filter((wall) => wall.level === item.level),
  ];
  let best = { x, y, dist: 90 };
  for (const wall of walls) {
    const left = wall.x + wall.w;
    const right = wall.x;
    const bottom = wall.y + wall.h;
    const top = wall.y;
    const candidates = [
      { x: left, y, dist: Math.abs(x - left) },
      { x: right - item.w, y, dist: Math.abs(x + item.w - right) },
      { x, y: bottom, dist: Math.abs(y - bottom) },
      { x, y: top - item.d, dist: Math.abs(y + item.d - top) },
    ];
    for (const c of candidates) if (c.dist < best.dist) best = c;
  }
  return { x: best.x, y: best.y };
}

function selectFurniture(id: string): void {
  const item = furniture.find((f) => f.id === id) ?? null;
  selectedFurniture = item;
  selected = furnitureRoot.children.find((c) => c.userData.furnitureId === id) ?? null;
  document.querySelector("#selection-actions")!.classList.toggle("hidden", !item);
  if (item) showFurnitureInspector(item);
}

function selectMeta(meta: BuildMeta, obj: THREE.Object3D): void {
  selectedFurniture = null;
  selected = obj;
  document.querySelector("#selection-actions")!.classList.add("hidden");
  inspectorEl.innerHTML = `
    <dl>
      <dt>Элемент</dt><dd>${escapeHtml(meta.name)}</dd>
      <dt>Тип</dt><dd>${escapeHtml(meta.kind)}</dd>
      <dt>Размер</dt><dd>${escapeHtml(meta.size ?? "—")}</dd>
      <dt>Источник</dt><dd>${escapeHtml(meta.source)}</dd>
      <dt>Статус</dt><dd>${meta.estimated ? '<span class="badge" title="Значение не из подписанного размера">оценка</span>' : "по данным"}</dd>
    </dl>`;
}

function showFurnitureInspector(item: FurnitureItem): void {
  inspectorEl.innerHTML = `
    <dl>
      <dt>Предмет</dt><dd>${escapeHtml(item.name)}</dd>
      <dt>Комната</dt><dd>${escapeHtml(item.room || "—")}</dd>
      <dt>Размер</dt><dd>${item.w} × ${item.d} × ${item.h} мм</dd>
      <dt>Положение</dt><dd>X ${Math.round(item.x)}, Y ${Math.round(item.y)} мм</dd>
      <dt>Поворот</dt><dd>${item.rot}°</dd>
      <dt>Статус</dt><dd>${item.estimated ? '<span class="badge">оценка</span>' : "расстановка"}</dd>
    </dl>`;
}

function clearSelection(): void {
  selected = null;
  selectedFurniture = null;
  document.querySelector("#selection-actions")!.classList.add("hidden");
  inspectorEl.innerHTML = `<p class="muted">Выберите стену, пол, проём или предмет.</p>`;
}

function rotateSelected(delta: number): void {
  if (!selectedFurniture) return;
  selectedFurniture.rot = (selectedFurniture.rot + delta) % 360;
  rebuildFurniture();
  selectFurniture(selectedFurniture.id);
}

function duplicateSelected(): void {
  if (!selectedFurniture) return;
  const copy = { ...selectedFurniture, id: `${selectedFurniture.type}-${Date.now()}`, x: selectedFurniture.x + 150, y: selectedFurniture.y + 150 };
  furniture.push(copy);
  rebuildFurniture();
  selectFurniture(copy.id);
}

function deleteSelected(): void {
  if (!selectedFurniture) return;
  furniture = furniture.filter((f) => f.id !== selectedFurniture!.id);
  rebuildFurniture();
  clearSelection();
}

function applyColor(color: string): void {
  if (selectedFurniture) {
    selectedFurniture.color = color;
    colors[selectedFurniture.id] = color;
    rebuildFurniture();
    selectFurniture(selectedFurniture.id);
    return;
  }
  const meta = selected?.userData.meta as BuildMeta | undefined;
  if (!meta?.surfaceId) return;
  colors[meta.surfaceId] = color;
  scene.traverse((obj) => {
    const m = obj.userData.meta as BuildMeta | undefined;
    const mesh = obj as THREE.Mesh;
    if (m?.surfaceId === meta.surfaceId && mesh.isMesh) {
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.color = new THREE.Color(color);
      mesh.material = mat;
    }
  });
}

function currentState(name: string): VariantState {
  return { name, furniture: structuredClone(furniture), colors: { ...colors }, savedAt: new Date().toISOString() };
}

function readStore(): VariantState[] {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "[]") as VariantState[];
  } catch {
    return [];
  }
}

function saveVariant(): void {
  const name = (document.querySelector("#variant-name") as HTMLInputElement).value.trim() || "Вариант";
  const list = readStore().filter((v) => v.name !== name);
  list.push(currentState(name));
  localStorage.setItem(STORE_KEY, JSON.stringify(list));
  refreshVariantList();
  statusEl.classList.remove("hidden");
  statusEl.textContent = `Сохранено: ${name}`;
}

function refreshVariantList(): void {
  const sel = document.querySelector("#variant-list") as HTMLSelectElement;
  sel.innerHTML = readStore().map((v) => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)}</option>`).join("");
}

function applyState(state: VariantState): void {
  furniture = structuredClone(state.furniture);
  colors = { ...state.colors };
  rebuildFurniture();
  clearSelection();
}

function loadVariant(): void {
  const name = (document.querySelector("#variant-list") as HTMLSelectElement).value;
  const found = readStore().find((v) => v.name === name);
  if (found) applyState(found);
}

function exportVariant(): void {
  const blob = new Blob([JSON.stringify(currentState("export"), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "variant-844.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

async function importVariant(ev: Event): Promise<void> {
  const file = (ev.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const state = JSON.parse(await file.text()) as VariantState;
  applyState(state);
}

function resetVariant(): void {
  furniture = seedFurniture(layout, geometry, stair.steps);
  colors = {};
  rebuildFurniture();
  clearSelection();
}

function onKey(e: KeyboardEvent): void {
  keys.add(e.key.toLowerCase());
  if (mode === "walk") return;
  if (e.key === "r" || e.key === "R" || e.key === "к" || e.key === "К") rotateSelected(15);
  if (e.key === "Delete" || e.key === "Backspace") deleteSelected();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelected();
  }
}

function setPointer(ev: PointerEvent): void {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  const cam = mode === "plan" ? ortho : persp;
  raycaster.setFromCamera(pointer, cam);
}

function drawMeasure(): void {
  if (measureLine) scene.remove(measureLine);
  if (measurePts.length < 2) return;
  const geo = new THREE.BufferGeometry().setFromPoints(measurePts);
  measureLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#8a4b12" }));
  scene.add(measureLine);
}

function tick(): void {
  if (mode === "walk" && walk.isLocked) updateWalk();
  if (mode === "orbit") orbit.update();
  if (mode === "plan") {
    ortho.up.set(0, 0, -1);
    ortho.lookAt(ortho.position.x, ortho.position.y - 16, ortho.position.z);
    ortho.updateMatrixWorld();
  }
  applyLevelFilter();
  updateLabels();
  const cam = mode === "plan" ? ortho : persp;
  renderer.render(scene, cam);
}

function updateWalk(): void {
  const speed = (keys.has("shift") ? 2.6 : 1.45) * 0.016;
  const forward = new THREE.Vector3();
  persp.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const delta = new THREE.Vector3();
  if (keys.has("w") || keys.has("ц")) delta.add(forward);
  if (keys.has("s") || keys.has("ы")) delta.sub(forward);
  if (keys.has("d") || keys.has("в")) delta.add(right);
  if (keys.has("a") || keys.has("ф")) delta.sub(right);
  if (delta.lengthSq() > 0) delta.normalize().multiplyScalar(speed);

  const pos = persp.position;
  const eye = layout.defaults.eyeHeightMm * MM;
  let x = pos.x / MM;
  let y = -pos.z / MM;
  const feet = pos.y - eye;
  const tryMove = (nx: number, ny: number) => !hitsWall(nx, ny, feet * 1000);
  if (tryMove(x + delta.x / MM, y)) x += delta.x / MM;
  const dy = -delta.z / MM;
  if (tryMove(x, y + dy)) y += dy;

  const ground = groundMm(x, y, feet * 1000);
  pos.set(x * MM, ground * MM + eye, -y * MM);
}

function hitsWall(x: number, y: number, feetMm: number): boolean {
  const r = layout.defaults.walkRadiusMm ?? 180;
  const onStair = stairHeight(stair.steps, x, y, feetMm) != null;
  for (const c of colliders) {
    if (onStair && !c.exterior) continue;
    if (feetMm + 200 > c.z1 || feetMm + 1600 < c.z0) continue;
    const nx = Math.max(c.x0, Math.min(x, c.x1));
    const ny = Math.max(c.y0, Math.min(y, c.y1));
    const dx = x - nx;
    const dy = y - ny;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

function groundMm(x: number, y: number, feetMm: number): number {
  const step = stairHeight(stair.steps, x, y, feetMm);
  if (step != null) return step;
  const l2 = geometry.levels.find((l) => l.id === "level2")!;
  const onL2 = l2.rooms.some((r) => pointInPolygon(x, y, r.polygon));
  if (onL2 && feetMm > 2500) return layout.levelStackMm;
  return 0;
}

function updateLabels(): void {
  if (mode !== "plan") return;
  labelsEl.innerHTML = "";
  const cam = ortho;
  const rect = canvas.getBoundingClientRect();
  for (const lab of labelData) {
    if (levelFilter === "1" && lab.level !== "level1") continue;
    if (levelFilter === "2" && lab.level !== "level2") continue;
    if (levelFilter === "both" && lab.level !== planLevel) continue;
    const v = planToWorld(lab.x, lab.y, lab.z).project(cam);
    const el = document.createElement("div");
    el.className = "room-label";
    el.textContent = lab.text.split(" · ")[0];
    el.style.left = `${((v.x + 1) / 2) * rect.width}px`;
    el.style.top = `${((-v.y + 1) / 2) * rect.height}px`;
    labelsEl.appendChild(el);
  }
  // Габарит наружного контура.
  const outer = geometry.levels.find((level) => level.id === planLevel)?.outer ?? geometry.levels[0].outer;
  const dim = document.createElement("div");
  dim.className = "room-label";
  dim.textContent = `${outer.width} × ${outer.depth} мм${outer.depthEstimated ? " · оценка глубины" : ""}`;
  dim.style.left = "50%";
  dim.style.top = "92%";
  labelsEl.appendChild(dim);
  addDim(String(outer.width), outer.x + outer.width / 2, outer.y - 180);
  addDim(String(outer.depth), outer.x - 280, outer.y + outer.depth / 2);
}

function addDim(text: string, x: number, y: number): void {
  const cam = ortho;
  const rect = canvas.getBoundingClientRect();
  const base = planLevel === "level2" ? layout.levelStackMm : 0;
  const v = planToWorld(x, y, base + 40).project(cam);
  const el = document.createElement("div");
  el.className = "room-label dim-label";
  el.textContent = `${text} мм`;
  el.style.left = `${((v.x + 1) / 2) * rect.width}px`;
  el.style.top = `${((-v.y + 1) / 2) * rect.height}px`;
  labelsEl.appendChild(el);
}

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  persp.aspect = w / Math.max(1, h);
  persp.updateProjectionMatrix();
  if (mode === "plan") framePlan();
}

function seedFurniture(layoutData: LayoutFile, geometryData: GeometryFile, steps: StairBuild["steps"] | null): FurnitureItem[] {
  const fromGeometry = (geometryData.furniture ?? []).map((item) => {
    const mapped: FurnitureItem = {
      id: item.id,
      type: item.type === "storage" ? (item.height >= 1500 ? "wardrobe" : "shelf") : item.type,
      name: item.name,
      level: item.level,
      room: item.room,
      x: item.x,
      y: item.y,
      rot: item.rotationDeg ?? 0,
      w: item.width,
      d: item.depth,
      h: item.height,
      color: "#efeae2",
      estimated: item.estimated ?? true,
      fitSoffit: item.room === (geometryData.wardrobeCeiling?.room ?? layoutData.stair.soffitRoom),
    };
    if (!steps || !mapped.fitSoffit) return mapped;
    const under = soffitHeight(steps, mapped.x + mapped.w / 2, mapped.y + mapped.d / 2);
    if (under == null) return mapped;
    return { ...mapped, h: Math.max(280, Math.min(mapped.h, Math.round(under - 30))) };
  });
  const ids = new Set(fromGeometry.map((item) => item.id));
  const rest = structuredClone(layoutData.furniture).filter((item) => !ids.has(item.id) && item.room !== "8.8.4.3");
  return [...fromGeometry, ...rest];
}

function fittedItem(item: FurnitureItem): FurnitureItem {
  if (!item.fitSoffit) return item;
  const under = soffitHeight(stair.steps, item.x + item.w / 2, item.y + item.d / 2);
  if (under == null) return item;
  return { ...item, h: Math.max(280, Math.min(item.h, Math.round(under - 40))) };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}
