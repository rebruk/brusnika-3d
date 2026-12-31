import type { GeometryFile, LayoutFile } from "./types";
import type { WalkState } from "./walk";

export function drawMinimap(
  canvas: HTMLCanvasElement,
  geometry: GeometryFile,
  layout: LayoutFile,
  state: WalkState,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const level = geometry.levels.find((item) => item.id === state.level) ?? geometry.levels[0];
  const outer = level.outer;
  const pad = 10;
  const sx = (canvas.width - pad * 2) / outer.width;
  const sy = (canvas.height - pad * 2) / outer.depth;
  const s = Math.min(sx, sy);
  const ox = (canvas.width - outer.width * s) / 2;
  const oy = (canvas.height - outer.depth * s) / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "rgba(28, 26, 23, 0.72)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const room of level.rooms) {
    ctx.beginPath();
    room.polygon.forEach(([x, y], i) => {
      const px = ox + (x - outer.x) * s;
      const py = canvas.height - (oy + (y - outer.y) * s);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(232, 224, 210, 0.88)";
    ctx.fill();
    ctx.strokeStyle = "rgba(70, 64, 56, 0.8)";
    ctx.stroke();
  }
  const px = ox + (state.x - outer.x) * s;
  const py = canvas.height - (oy + (state.y - outer.y) * s);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-state.yaw);
  ctx.fillStyle = "#b4532a";
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#f4efe6";
  ctx.font = "11px sans-serif";
  ctx.fillText(state.level === "level1" ? "1 уровень" : "2 уровень", 8, 14);
  void layout;
}
