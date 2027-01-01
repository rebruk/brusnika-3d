import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildLevel, geometryNotes } from "./building";
import { buildExterior, buildLevelDetails, setEveningLights } from "./details";
import { nearestDoor, updateDoors, type DoorLeaf } from "./doors";
import { createFurnitureMesh, placeFurniture } from "./furniture";
import { addPlanBox, MM, planToWorld } from "./geom";
import { loadMaterials, type Mats } from "./materials";
import { drawMinimap } from "./minimap";
import { applyDaylight, createRenderRig, type Quality, type RenderRig } from "./render";
import { buildStair, buildWardrobeSoffit, soffitHeight, type StairBuild } from "./stair";
import {
  applyLook,
  createWalkState,
  interactDoor,
  isMoveCode,
  roomAt,
  stepWalk,
  syncCamera,
  type WalkState,
} from "./walk";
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
const appEl = document.querySelector<HTMLDivElement>("#app")!;
const startScreen = document.querySelector<HTMLDivElement>("#start-screen")!;
const pauseScreen = document.querySelector<HTMLDivElement>("#pause-screen")!;
const roomToast = document.querySelector<HTMLDivElement>("#room-toast")!;
const doorHint = document.querySelector<HTMLDivElement>("#door-hint")!;
const minimap = document.querySelector<HTMLCanvasElement>("#minimap")!;
const tourList = document.querySelector<HTMLDivElement>("#tour-list")!;
const crosshair = document.querySelector<HTMLDivElement>("#crosshair")!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.78;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#c9d7e4");
scene.fog = new THREE.Fog("#c9d7e4", 22, 55);

const hemi = new THREE.HemisphereLight("#f4f7fb", "#b7aa98", 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight("#fff1dc", 0.95);
sun.position.set(3.2, 9.5, 8.5);
sun.target.position.set(3.4, 1.4, -2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.035;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 32;
sun.shadow.camera.left = -10;
sun.shadow.camera.right = 10;
sun.shadow.camera.top = 10;
sun.shadow.camera.bottom = -10;
scene.add(sun);
scene.add(sun.target);
const ambient = new THREE.AmbientLight("#ffffff", 0.16);
scene.add(ambient);

const persp = new THREE.PerspectiveCamera(68, 1, 0.05, 90);
const ortho = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 40);
const orbit = new OrbitControls(persp, canvas);
orbit.enableDamping = true;
orbit.target.set(3.4, 1.2, -2.8);

let mats: Mats;
let geometry: GeometryFile;
let layout: LayoutFile;
let stair: StairBuild;
let furniture: FurnitureItem[] = [];
let furnitureRoot = new THREE.Group();
let colors: Record<string, string> = {};
let colliders: Collider[] = [];
let doors: DoorLeaf[] = [];
let mode: Mode = "walk";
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
let evening = false;
let quality: Quality = "high";
let showMap = false;
let started = false;
let lockedOnce = false;
const captureMode = new URLSearchParams(location.search).has("capture");
let lastRoom = "";
let toastUntil = 0;
let rig: RenderRig;
let walkState: WalkState;
let exterior: THREE.Group;
const walkwayRoot = new THREE.Group();
const practicals: THREE.PointLight[] = [];
const spots: THREE.Mesh[] = [];
const splashMeshes: THREE.Mesh[] = [];
const keys = new Set<string>();
const codes = new Set<string>();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.6);
const levelGroups = new Map<LevelId, THREE.Group>();
const labelData: Array<{ text: string; x: number; y: number; z: number; level: LevelId }> = [];
let lastTime = performance.now();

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
  walkState = createWalkState(layout);

  const stack = layout.levelStackMm;
  stair = buildStair(geometry, layout, mats);
  const upperStart = stair.steps.find((step) => step.section === "upper");
  for (const level of geometry.levels) {
    const base = level.id === "level1" ? 0 : stack;
    const built = buildLevel(level, layout, mats, base, level.id === "level2", upperStart);
    scene.add(built.group);
    levelGroups.set(level.id, built.group);
    colliders.push(...built.colliders);
    doors.push(...built.doors);
    for (const lab of built.labels) labelData.push({ ...lab, level: level.id });
    const details = buildLevelDetails(level, layout, mats, base, upperStart?.y0);
    built.group.add(details.group);
    practicals.push(...details.practicals);
    spots.push(...details.spots);
  }

  scene.add(stair.group);
  addKitchenBacksplash();
  const soffit = buildWardrobeSoffit(geometry, layout, stair.steps, mats);
  levelGroups.get("level1")?.add(soffit);
  furniture = seedFurniture(layout, geometry, stair.steps);

  furnitureRoot.name = "furniture";
  scene.add(furnitureRoot);
  rebuildFurniture();
  walkwayRoot.name = "walkways";
  scene.add(walkwayRoot);
  rebuildWalkways();

  exterior = buildExterior(mats);
  scene.add(exterior);

  rig = createRenderRig(renderer, scene, persp);
  fillCatalogue();
  fillNotes();
  fillTour();
  refreshVariantList();
  bindUi();
  setMode("walk", false);
  applyHash();
  window.addEventListener("hashchange", () => applyHash());
  statusEl.textContent = "Геометрия загружена из geometry.json";
  window.setTimeout(() => statusEl.classList.add("hidden"), 2200);
  resize();
  exposeTourApi();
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
      source: item.source ?? (item.kitchen ? "Модули кухни по PDF и layout.json" : "Расстановка по спецификации, положение оценка"),
      estimated: Boolean(item.estimated) || !item.kitchen,
      size: `${fitted.w} × ${fitted.d} × ${fitted.h} мм`,
      level: item.level,
    } satisfies BuildMeta;
    group.traverse((obj) => {
      obj.userData.furnitureId = item.id;
      if (!obj.userData.meta) obj.userData.meta = group.userData.meta;
      if (obj.name === "practical" && (obj as THREE.PointLight).isLight) {
        (obj as THREE.PointLight).intensity = evening ? 0.9 : 0.08;
      }
    });
    furnitureRoot.add(group);
  }
  setEveningLights(practicals, spots, evening);
  furnitureRoot.traverse((obj) => {
    if (obj.name !== "underlight") return;
    const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = evening ? 1.6 : 0.2;
  });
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

function fillTour(): void {
  tourList.innerHTML = "";
  for (const spot of layout.tour ?? []) {
    const btn = document.createElement("button");
    btn.textContent = `${spot.key} · ${spot.name}`;
    btn.addEventListener("click", () => teleport(spot.key));
    tourList.appendChild(btn);
  }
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
    btn.addEventListener("click", () => {
      const next = btn.dataset.mode as Mode;
      if (next === "walk") beginWalk();
      else openEditor(next);
    });
  });
  document.querySelector("#start-walk")!.addEventListener("click", () => beginWalk());
  document.querySelector("#resume-walk")!.addEventListener("click", () => beginWalk());
  document.querySelector("#open-plan")!.addEventListener("click", () => openEditor("plan"));
  document.querySelector("#open-orbit")!.addEventListener("click", () => openEditor("orbit"));
  document.querySelector("#pause-plan")!.addEventListener("click", () => openEditor("plan"));
  document.querySelector("#pause-orbit")!.addEventListener("click", () => openEditor("orbit"));
  document.querySelector("#toggle-evening")!.addEventListener("click", () => setEvening(!evening));
  document.querySelector("#toggle-quality")!.addEventListener("click", () => setQuality(quality === "high" ? "low" : "high"));
  document.querySelectorAll<HTMLButtonElement>("#level-buttons button[data-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      levelFilter = btn.dataset.level as LevelFilter;
      document.querySelectorAll("#level-buttons button[data-level]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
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
    applyColor((e.target as HTMLInputElement).value);
  });

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", () => {
    dragging = false;
    orbit.enabled = mode === "orbit";
  });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
    codes.delete(e.code);
  });
  window.addEventListener("resize", resize);
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement === canvas) lockedOnce = true;
    if (mode === "walk" && started && lockedOnce && document.pointerLockElement !== canvas && !captureMode) {
      pauseScreen.classList.remove("hidden");
    }
  });
}

function beginWalk(): void {
  started = true;
  startScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  setMode("walk", true);
  if (!captureMode) canvas.requestPointerLock();
}

function openEditor(next: Mode): void {
  startScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  if (document.pointerLockElement) document.exitPointerLock();
  setMode(next, false);
}

function setMode(next: Mode, lock: boolean): void {
  mode = next;
  persp.fov = next === "walk" ? 68 : 55;
  persp.updateProjectionMatrix();
  document.querySelectorAll("#mode-buttons button").forEach((b) => {
    b.classList.toggle("active", (b as HTMLButtonElement).dataset.mode === next);
  });
  const walking = next === "walk";
  appEl.classList.toggle("walk-ui", walking);
  walkHint.classList.toggle("hidden", !walking);
  labelsEl.classList.toggle("hidden", next !== "plan");
  crosshair.classList.toggle("hidden", !walking);
  tourList.classList.toggle("hidden", !walking);
  minimap.classList.toggle("hidden", !walking || !showMap);
  orbit.enabled = next === "orbit";
  if (walking) {
    levelFilter = "both";
    syncLevelButtons();
    syncCamera(persp, walkState, layout.defaults.eyeHeightMm, false, false);
    if (lock && !captureMode) canvas.requestPointerLock();
  } else if (document.pointerLockElement) {
    document.exitPointerLock();
  }
  scene.fog = next === "plan" ? null : new THREE.Fog(evening ? "#1c2430" : "#c9d7e4", 22, 55);
  renderer.toneMapping = next === "plan" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (next === "plan") framePlan();
  if (next === "orbit") {
    persp.position.set(8.6, 6.4, 4.8);
    orbit.target.set(3.4, 1.3, -2.8);
    orbit.update();
  }
  applyCutaway();
  applyLevelFilter();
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
  stair.group.visible = true;
  furnitureRoot.children.forEach((child) => {
    const id = child.userData.furnitureId as string;
    const item = furniture.find((f) => f.id === id);
    if (!item) return;
    child.visible = item.level === "level1" ? show1 : show2;
  });
  walkwayRoot.visible = mode === "plan" && planLevel === "level1";
}

function applyCutaway(): void {
  const clipY = (planLevel === "level2" || levelFilter === "2" ? layout.levelStackMm : 0) + 1450;
  clipPlane.constant = clipY * MM;
  renderer.clippingPlanes = cutaway && mode !== "walk" ? [clipPlane] : [];
  scene.traverse((obj) => {
    if (obj.name === "ceiling") obj.visible = mode !== "plan" && !cutaway;
  });
}

function applyHash(): void {
  const hash = location.hash.replace("#", "");
  if (!hash) return;
  if (hash === "plan2") {
    planLevel = "level2";
    levelFilter = "2";
    syncLevelButtons();
    openEditor("plan");
  } else if (hash === "orbit") openEditor("orbit");
  else if (hash === "plan") {
    planLevel = "level1";
    levelFilter = "1";
    syncLevelButtons();
    openEditor("plan");
  } else if (hash === "walk") beginWalk();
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

function setSplash(lilac: boolean): void {
  lilacSplash = lilac;
  document.querySelector("#splash-marble")!.classList.toggle("active", !lilac);
  document.querySelector("#splash-lilac")!.classList.toggle("active", lilac);
  for (const mesh of splashMeshes) {
    mesh.material = lilac ? mats.lilac : mats.marble;
    const meta = mesh.userData.meta as BuildMeta;
    meta.name = lilac ? "Фартук: сиреневая плитка" : "Фартук «Каспий золотой»";
  }
}

function addKitchenBacksplash(): void {
  const room = roomBox(layout.kitchen.room);
  if (!room) return;
  const bases = layout.furniture.filter((item) => item.kitchen && item.room === layout.kitchen.room && (item.type === "kitchenBase" || item.type === "kitchenSink" || item.type === "oven" || item.type === "dishwasher" || item.type === "fridge"));
  if (!bases.length) return;
  const top = 870 + 38 + layout.kitchen.backsplashMm;
  const bottom = 870 + 38;
  const west = bases.filter((item) => item.x <= room.x0 + 40 && item.type !== "fridge" && item.id !== "k-drawers");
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
    source: "Спецификация кухни: стеновая панель «Каспий золотой», высота 582 мм по развёртке",
    estimated: true,
    size: `высота ${layout.kitchen.backsplashMm} мм`,
    level: "level1",
    surfaceId: "wall:level1:kitchen-backsplash",
  });
  splashMeshes.push(mesh);
}

function onPointerDown(ev: PointerEvent): void {
  if (mode === "walk") {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
    return;
  }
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
  if (mode === "walk" && document.pointerLockElement === canvas) {
    applyLook(walkState, ev.movementX, ev.movementY);
    return;
  }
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
    const candidates = [
      { x: wall.x + wall.w, y, dist: Math.abs(x - (wall.x + wall.w)) },
      { x: wall.x - item.w, y, dist: Math.abs(x + item.w - wall.x) },
      { x, y: wall.y + wall.h, dist: Math.abs(y - (wall.y + wall.h)) },
      { x, y: wall.y - item.d, dist: Math.abs(y + item.d - wall.y) },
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
  codes.add(e.code);
  if (mode === "walk") {
    if (isMoveCode(e.code) || e.code === "Space") e.preventDefault();
    if (e.code === "KeyE" || e.key === "e" || e.key === "у" || e.key === "У") {
      const door = interactDoor(doors, walkState);
      if (door) showToast(door.open ? "Дверь открыта" : "Дверь закрыта");
    }
    if (e.code === "KeyM" || e.key === "m" || e.key === "ь" || e.key === "Ь") {
      showMap = !showMap;
      minimap.classList.toggle("hidden", !showMap);
    }
    const digit = e.code.startsWith("Digit") ? e.code.slice(5) : e.key;
    if (/^[0-9]$/.test(digit)) teleport(digit);
    return;
  }
  if (e.key === "r" || e.key === "R" || e.key === "к" || e.key === "К") rotateSelected(15);
  if (e.key === "Delete" || e.key === "Backspace") deleteSelected();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelected();
  }
}

function teleport(key: string): void {
  const spot = layout.tour?.find((item) => item.key === key);
  if (!spot) return;
  walkState.x = spot.x;
  walkState.y = spot.y;
  walkState.feet = spot.level === "level2" ? layout.levelStackMm : 0;
  walkState.viewFeet = walkState.feet;
  walkState.yaw = THREE.MathUtils.degToRad(spot.yawDeg);
  walkState.pitch = 0;
  walkState.vx = 0;
  walkState.vy = 0;
  walkState.level = spot.level;
  if (mode !== "walk") beginWalk();
  showToast(spot.name);
}

function showToast(text: string): void {
  roomToast.textContent = text;
  roomToast.classList.remove("hidden");
  toastUntil = performance.now() + 2200;
}

function setEvening(next: boolean): void {
  evening = next;
  document.querySelector("#toggle-evening")!.textContent = evening ? "День" : "Вечер";
  applyDaylight(evening, sun, hemi, ambient, scene, exterior.getObjectByName("sky") ?? null);
  setEveningLights(practicals, spots, evening);
  furnitureRoot.traverse((obj) => {
    if (obj.name !== "underlight" && obj.name !== "practical") return;
    if ((obj as THREE.PointLight).isLight) (obj as THREE.PointLight).intensity = evening ? 0.9 : 0.08;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = evening ? 1.6 : 0.2;
  });
}

function setQuality(next: Quality): void {
  quality = next;
  document.querySelector("#toggle-quality")!.textContent = next === "high" ? "Качество: высокое" : "Качество: низкое";
  sun.shadow.mapSize.set(next === "high" ? 2048 : 1024, next === "high" ? 2048 : 1024);
  rig.setQuality(next, canvas.clientWidth, canvas.clientHeight);
  resize();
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
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  updateDoors(doors, dt);
  if (mode === "walk" && started) {
    const moving = stepWalk(walkState, dt, codes, keys, {
      layout,
      geometry,
      colliders,
      furniture,
      doors,
      steps: stair.steps,
    });
    const running = codes.has("ShiftLeft") || codes.has("ShiftRight");
    syncCamera(persp, walkState, layout.defaults.eyeHeightMm, moving, running);
    const room = roomAt(geometry, layout, walkState.x, walkState.y, walkState.feet);
    if (room && room.code !== lastRoom) {
      lastRoom = room.code;
      showToast(room.name);
    }
    const near = nearestDoor(doors, walkState.x, walkState.y, walkState.feet);
    doorHint.classList.toggle("hidden", !near);
    if (near) doorHint.textContent = near.open ? "E — закрыть дверь" : "E — открыть дверь";
    if (showMap) drawMinimap(minimap, geometry, layout, walkState);
  }
  if (toastUntil && now > toastUntil) {
    roomToast.classList.add("hidden");
    toastUntil = 0;
  }
  if (mode === "orbit") orbit.update();
  if (mode === "plan") {
    ortho.up.set(0, 0, -1);
    ortho.lookAt(ortho.position.x, ortho.position.y - 16, ortho.position.z);
    ortho.updateMatrixWorld();
  }
  applyLevelFilter();
  updateLabels();
  const cam = mode === "plan" ? ortho : persp;
  rig.render(scene, cam, mode !== "plan");
}

function updateLabels(): void {
  if (mode !== "plan") return;
  labelsEl.innerHTML = "";
  const cam = ortho;
  const rect = canvas.getBoundingClientRect();
  for (const lab of labelData) {
    if (planLevel !== lab.level) continue;
    const v = planToWorld(lab.x, lab.y, lab.z).project(cam);
    const el = document.createElement("div");
    el.className = "room-label";
    el.textContent = lab.text;
    el.style.left = `${((v.x + 1) / 2) * rect.width}px`;
    el.style.top = `${((-v.y + 1) / 2) * rect.height}px`;
    labelsEl.appendChild(el);
  }
  const outer = geometry.levels.find((level) => level.id === planLevel)?.outer ?? geometry.levels[0].outer;
  const dim = document.createElement("div");
  dim.className = "room-label";
  dim.textContent = `${outer.width} × ${outer.depth} мм${outer.depthEstimated ? " · оценка глубины" : ""}`;
  dim.style.left = "50%";
  dim.style.top = "92%";
  labelsEl.appendChild(dim);
  if (planLevel === "level1") {
    const marks = [
      { text: "Полки на кухне", x: 420, y: 560 },
      { text: "Холодильник", x: 700, y: 1190 },
      { text: "Пенал", x: 3030, y: 750 },
      { text: "Окно", x: 5380, y: 120 },
      { text: "Низ лестницы", x: 6240, y: 3840 },
      { text: "Проход 900 мм", x: 5000, y: 2940 },
    ];
    for (const mark of marks) {
      const v = planToWorld(mark.x, mark.y, 40).project(cam);
      const el = document.createElement("div");
      el.className = "room-label";
      el.textContent = mark.text;
      el.style.left = `${((v.x + 1) / 2) * rect.width}px`;
      el.style.top = `${((-v.y + 1) / 2) * rect.height}px`;
      labelsEl.appendChild(el);
    }
  }
}

function rebuildWalkways(): void {
  walkwayRoot.clear();
  const mat = new THREE.MeshBasicMaterial({
    color: "#3d8f62",
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  for (const path of layout.walkways ?? []) {
    if (path.level !== "level1") continue;
    const mesh = addPlanBox(walkwayRoot, path.box.x0, path.box.y0, path.box.x1, path.box.y1, 12, 28, mat, {
      kind: "walkway",
      id: path.id,
      name: path.note,
      source: "Проход от входа к нижней ступени лестницы, ширина не меньше 900 мм",
      estimated: true,
      size: `${Math.round(path.box.x1 - path.box.x0)} × ${Math.round(path.box.y1 - path.box.y0)} мм`,
      level: path.level,
    });
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }
}

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  persp.aspect = w / Math.max(1, h);
  persp.updateProjectionMatrix();
  rig?.resize(w, h);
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

function exposeTourApi(): void {
  const api = {
    start: () => beginWalk(),
    teleport,
    place: (x: number, y: number, level: "level1" | "level2" = "level1") => {
      if (mode !== "walk") beginWalk();
      walkState.x = x;
      walkState.y = y;
      walkState.level = level;
      walkState.feet = level === "level2" ? layout.levelStackMm : 0;
      walkState.viewFeet = walkState.feet;
      walkState.vx = 0;
      walkState.vy = 0;
    },
    look: (yawDeg: number, pitchDeg = 0) => {
      walkState.yaw = THREE.MathUtils.degToRad(yawDeg);
      walkState.pitch = THREE.MathUtils.degToRad(pitchDeg);
    },
    face: (x: number, y: number) => {
      walkState.yaw = Math.atan2(-(x - walkState.x), y - walkState.y);
    },
    hold: (code: string, down: boolean) => {
      if (down) codes.add(code);
      else codes.delete(code);
    },
    openNearby: () => interactDoor(doors, walkState),
    state: () => ({ ...walkState, room: roomAt(geometry, layout, walkState.x, walkState.y, walkState.feet) }),
    setEvening,
    setQuality,
  };
  (window as unknown as { __apartment: typeof api }).__apartment = api;
}
