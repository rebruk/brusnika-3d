import type { GeometryFile, LayoutFile, OpeningDef } from "./types";

export function windowSill(op: OpeningDef, layout: LayoutFile): number {
  if (op.type !== "window") return 0;
  return op.sill ?? layout.defaults.windowSillMm;
}

export function openingHeightMm(op: OpeningDef, layout: LayoutFile): number {
  if (op.type === "window") {
    const sill = windowSill(op, layout);
    if (op.sill != null && op.height != null) return op.height;
    if (layout.defaults.windowTopMm) return Math.max(200, layout.defaults.windowTopMm - sill);
    return op.height ?? layout.defaults.windowHeightMm;
  }
  if (op.height) return op.height;
  if (op.type === "recess" || op.type === "open-passage" || op.type === "passage") return layout.defaults.wallHeightLevel1Mm;
  if (op.id === "entrance") return layout.defaults.entranceHeightMm;
  return 2000;
}

export function stairFlights(geometry: GeometryFile, layout: LayoutFile): {
  bottom: number;
  winders: number;
  upper: number;
  source: string;
  estimated: boolean;
} {
  if (geometry.stair.flights) {
    return {
      bottom: geometry.stair.flights.bottom,
      winders: geometry.stair.flights.winders,
      upper: geometry.stair.flights.upper,
      source: geometry.stair.flights.source ?? "geometry.json stair.flights",
      estimated: Boolean(geometry.stair.flights.estimated),
    };
  }
  return {
    ...layout.stair.flights,
    source: layout.stair.flightsSource,
    estimated: layout.stair.flightsEstimated,
  };
}

export function roomLabel(code: string, fallback: string, layout: LayoutFile): string {
  return layout.roomNames[code] ?? fallback;
}
