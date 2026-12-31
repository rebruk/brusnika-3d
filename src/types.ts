export type LevelId = "level1" | "level2";
export type Face = "north" | "south" | "east" | "west";

export interface WallDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  thickness: number;
  estimated: boolean;
  source: string;
}

export interface RoomDef {
  code: string;
  name: string;
  polygon: [number, number][];
  width?: number;
  depth?: number;
  height?: number | null;
  estimated: boolean;
  source: string;
}

export interface OpeningDef {
  id: string;
  type: "door" | "window" | "passage" | "open-passage" | "recess";
  wall?: string;
  x?: number;
  y?: number;
  width: number;
  height?: number | null;
  sill?: number | null;
  source: string;
  estimated: boolean;
  level?: LevelId;
}

export interface LevelDef {
  id: LevelId;
  name: string;
  floorMark: string;
  floorMarkSource: string;
  outer: {
    x: number;
    y: number;
    width: number;
    depth: number;
    depthEstimated: boolean;
    source: string;
  };
  walls: WallDef[];
  rooms: RoomDef[];
  openings: OpeningDef[];
}

export interface StairDim {
  value: number;
  source: string;
  estimated: boolean;
}

export interface GeometryStairStep {
  number: number;
  section: "bottom" | "winder" | "upper" | string;
  polygon: [number, number][];
  z: number;
  riser: number;
  tread?: number;
  width?: number;
  underside?: number;
  estimated: boolean;
  source: string;
}

export interface GeometryFurniture {
  id: string;
  type: string;
  name: string;
  level: LevelId;
  room: string;
  x: number;
  y: number;
  z?: number;
  width: number;
  depth: number;
  height: number;
  rotationDeg?: number;
  estimated?: boolean;
  source?: string;
}

export interface GeometryFile {
  units: string;
  coordinateSystem: { origin: string; levelsAligned: boolean; note: string };
  levels: LevelDef[];
  stair: {
    model: string;
    description: string;
    temporaryWoodenStair: string;
    dimensions: Record<string, StairDim>;
    floorToFloorMarks: { value: number; source: string; note: string };
    stepCount: { value: number | null; bottom?: number; winder?: number; upper?: number; estimated: boolean; note?: string; source?: string };
    flights?: { bottom: number; winders: number; upper: number; source?: string; estimated?: boolean };
    steps?: GeometryStairStep[];
    footprint?: {
      lowerAndTurn: [number, number][];
      upper: [number, number][];
      openingLevel2?: [number, number][];
    };
    derived?: {
      upperTread?: StairDim;
      riser?: StairDim;
      undersideThickness?: StairDim;
    };
  };
  reconciliation: string[];
  furniture?: GeometryFurniture[];
  conflicts?: string[];
  wardrobeCeiling?: {
    room: string;
    estimated: boolean;
    source: string;
    underStairBand: [number, number][];
    undersideThickness: number;
    profile: Array<{ x0: number; x1: number; underStair: number }>;
  };
  finishes?: Record<string, { rooms?: string[]; value?: string }>;
}

export interface FurnitureItem {
  id: string;
  type: string;
  name: string;
  level: LevelId;
  room: string;
  x: number;
  y: number;
  rot: number;
  w: number;
  d: number;
  h: number;
  color: string;
  z?: number;
  round?: boolean;
  kitchen?: boolean;
  estimated?: boolean;
  source?: string;
  face?: Face;
  fitSoffit?: boolean;
}

export interface FinishDef {
  floor: string;
  wall: string;
  ceiling: string;
  accentWall?: string;
  accentEdge?: Face;
  accentNote?: string;
  wallHeightMm?: number;
  wallAbove?: string;
  label?: string;
}

export interface LayoutFile {
  levelStackMm: number;
  levelStackSource: string;
  defaults: {
    windowSillMm: number;
    windowSillEstimated: boolean;
    windowSillNote: string;
    windowTopMm: number;
    windowTopEstimated: boolean;
    windowTopNote: string;
    windowHeightMm: number;
    level2WindowHeightMm: number;
    entranceHeightMm: number;
    entranceHeightEstimated: boolean;
    wallHeightLevel1Mm: number;
    wallHeightLevel2Mm: number;
    eyeHeightMm: number;
    walkRadiusMm: number;
  };
  walkStart: { x: number; y: number; level: LevelId };
  openingFixes: Array<Partial<OpeningDef> & { id: string; estimated: boolean; source: string }>;
  extraOpenings: OpeningDef[];
  finishes: Record<string, FinishDef>;
  roomNames: Record<string, string>;
  furniture: FurnitureItem[];
  walkways?: Array<{
    id: string;
    level: LevelId;
    note: string;
    widthAxis: "x" | "y";
    box: { x0: number; y0: number; x1: number; y1: number };
  }>;
  catalogue: Array<{ type: string; name: string; w: number; d: number; h: number; color: string }>;
  notes: string[];
  extraWalls: Array<WallDef & { level: LevelId }>;
  doors?: Array<{
    id: string;
    hinge: "start" | "end";
    into: "positive" | "negative";
    source: string;
  }>;
  tour?: Array<{
    key: string;
    name: string;
    level: LevelId;
    x: number;
    y: number;
    yawDeg: number;
  }>;
  stair: {
    flights: { bottom: number; winders: number; upper: number };
    flightsSource: string;
    flightsEstimated: boolean;
    landingDepthMm: number;
    winderDepthMm: number;
    underStairLengthMm: number;
    underStairSource: string;
    underStairEstimated: boolean;
    soffitRoom: string;
    treadThicknessMm: number;
  };
  kitchen: {
    room: string;
    fridgeWallMm: number;
    ovenWallMm: number;
    baseDepthMm: number;
    backsplashMm: number;
    penal: { heightMm: number; heightEstimated: boolean; source: string };
  };
}

export interface Collider {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
  exterior?: boolean;
}

export interface StairStep {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  top: number;
  riser: number;
  underside: number;
  polygon: [number, number][];
  section: string;
  estimated: boolean;
  source: string;
}

export interface VariantState {
  name: string;
  furniture: FurnitureItem[];
  colors: Record<string, string>;
  savedAt: string;
}

export interface BuildMeta {
  kind: "wall" | "floor" | "ceiling" | "opening" | "stair" | "furniture" | "room" | "walkway";
  id: string;
  name: string;
  source: string;
  estimated: boolean;
  size?: string;
  level?: LevelId;
  surfaceId?: string;
}
