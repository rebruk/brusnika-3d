import * as THREE from "three";

export interface Mats {
  dzhida: THREE.MeshStandardMaterial;
  garda: THREE.MeshStandardMaterial;
  tileGrey: THREE.MeshStandardMaterial;
  tenerife: THREE.MeshStandardMaterial;
  wcRed: THREE.MeshStandardMaterial;
  lilac: THREE.MeshStandardMaterial;
  tropical: THREE.MeshStandardMaterial;
  ral7047: THREE.MeshStandardMaterial;
  ral4008: THREE.MeshStandardMaterial;
  ral280: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  ceilingMatte: THREE.MeshStandardMaterial;
  ceilingGloss: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  sage: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  balcony: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
}

function normalFromImage(image: CanvasImageSource, width: number, height: number, strength: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, width, height);
  const src = ctx.getImageData(0, 0, width, height);
  const out = ctx.createImageData(width, height);
  const lum = (x: number, y: number) => {
    const ix = ((x + width) % width) * 4;
    const iy = ((y + height) % height) * width * 4;
    const i = iy + ix;
    return (src.data[i] * 0.3 + src.data[i + 1] * 0.59 + src.data[i + 2] * 0.11) / 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const i = (y * width + x) * 4;
      out.data[i] = Math.max(0, Math.min(255, (-dx * 0.5 + 0.5) * 255));
      out.data[i + 1] = Math.max(0, Math.min(255, (-dy * 0.5 + 0.5) * 255));
      out.data[i + 2] = 255;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function roughnessFromImage(image: CanvasImageSource, width: number, height: number, base: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, width, height);
  const src = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < src.data.length; i += 4) {
    const lum = (src.data[i] * 0.3 + src.data[i + 1] * 0.59 + src.data[i + 2] * 0.11) / 255;
    const value = Math.max(0, Math.min(255, (base + (0.5 - lum) * 0.25) * 255));
    src.data[i] = value;
    src.data[i + 1] = value;
    src.data[i + 2] = value;
  }
  ctx.putImageData(src, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function tex(loader: THREE.TextureLoader, url: string, repeatX: number, repeatY: number, rough: number, bump = 2.4): THREE.Texture {
  const t = loader.load(url, (loaded) => {
    const image = loaded.image as CanvasImageSource & { width: number; height: number };
    const w = Math.min(256, image.width || 256);
    const h = Math.min(256, image.height || 256);
    const normal = normalFromImage(image, w, h, bump);
    normal.repeat.copy(loaded.repeat);
    loaded.userData.normalMap = normal;
    const roughness = roughnessFromImage(image, w, h, rough);
    roughness.repeat.copy(loaded.repeat);
    loaded.userData.roughnessMap = roughness;
    const mat = loaded.userData.material as THREE.MeshStandardMaterial | undefined;
    if (mat) {
      mat.normalMap = normal;
      mat.roughnessMap = roughness;
      mat.needsUpdate = true;
    }
  });
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

function std(map: THREE.Texture | null, color: string, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: map ? "#ffffff" : color,
    roughness,
    metalness,
  });
  if (map) material.map = map;
  if (map) map.userData.material = material;
  return material;
}

export function loadMaterials(): Mats {
  const loader = new THREE.TextureLoader();
  const base = "./textures/";
  return {
    dzhida: std(tex(loader, base + "floor_dzhida.png", 1 / 1.38, 1 / 0.764, 0.62, 3.2), "#c4ab94", 0.62),
    garda: std(tex(loader, base + "floor_garda.jpg", 1 / 1.15, 1 / 0.62, 0.58, 2.8), "#d8d6d2", 0.58),
    tileGrey: std(tex(loader, base + "tile_floor_grey.jpg", 1 / 0.84, 1 / 0.84, 0.22, 1.6), "#b7b7b4", 0.22),
    tenerife: std(tex(loader, base + "tile_tenerife.jpg", 2.2, 3.4, 0.4, 2.2), "#f4f4f2", 0.4),
    wcRed: std(tex(loader, base + "tile_wc_grout.jpg", 1 / 0.6, 1 / 0.6, 0.34, 2.6), "#f4f2ee", 0.34),
    lilac: std(tex(loader, base + "tile_lilac.jpg", 1 / 0.48, 1 / 0.48, 0.38, 1.8), "#baa4c4", 0.38),
    tropical: std(tex(loader, base + "wallpaper_tropical.jpg", 1.4, 1.4, 0.82, 1.2), "#dfe6df", 0.82),
    ral7047: std(null, "#c8c6c1", 0.9),
    ral4008: std(null, "#8d3d78", 0.88),
    ral280: std(null, "#c5cdd6", 0.9),
    white: std(null, "#f4f2ee", 0.9),
    ceilingMatte: std(null, "#f7f6f3", 0.95),
    ceilingGloss: std(null, "#fbfbfa", 0.18),
    oak: std(tex(loader, base + "oak_nebraska.jpg", 1.5, 1.5, 0.55, 2.4), "#c4a574", 0.55),
    sage: std(tex(loader, base + "sage_green.jpg", 1.2, 1.2, 0.62, 1.4), "#7d8b78", 0.62),
    marble: std(tex(loader, base + "marble_caspian.jpg", 1.4, 1.4, 0.28, 1.5), "#eceae4", 0.28),
    door: std(tex(loader, base + "door_grafika.jpg", 1, 1, 0.48, 1.6), "#f7f7f5", 0.48),
    gold: std(null, "#ac9666", 0.32, 0.86),
    glass: new THREE.MeshStandardMaterial({
      color: "#d7e4ea",
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.22,
    }),
    metal: std(null, "#1a1a1a", 0.38, 0.72),
    balcony: std(null, "#cfd5c8", 0.85),
    cream: std(null, "#f3ead2", 0.38),
    frame: std(null, "#f2f0ea", 0.46),
  };
}

export function materialByFinish(mats: Mats, key: string): THREE.MeshStandardMaterial {
  const table: Record<string, THREE.MeshStandardMaterial> = {
    dzhida: mats.dzhida,
    garda: mats.garda,
    tileGrey: mats.tileGrey,
    tenerife: mats.tenerife,
    wcRed: mats.wcRed,
    lilac: mats.lilac,
    tropical: mats.tropical,
    ral7047: mats.ral7047,
    ral4008: mats.ral4008,
    ral280: mats.ral280,
    white: mats.white,
    matte: mats.ceilingMatte,
    gloss: mats.ceilingGloss,
    balcony: mats.balcony,
  };
  return table[key] ?? mats.ral7047;
}

export function cloneTint(base: THREE.MeshStandardMaterial, color: string): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.color = new THREE.Color(color);
  return m;
}
