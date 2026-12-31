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

function tex(loader: THREE.TextureLoader, url: string, repeatX: number, repeatY: number): THREE.Texture {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}

function std(map: THREE.Texture | null, color: string, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: map ?? undefined,
    color: map ? "#ffffff" : color,
    roughness,
    metalness,
  });
}

export function loadMaterials(): Mats {
  const loader = new THREE.TextureLoader();
  const base = "./textures/";
  return {
    // UV полов в метрах. Образец «дуб джида» из проектного PDF, планка 1380×191 мм.
    dzhida: std(tex(loader, base + "floor_dzhida.png", 1 / 1.38, 1 / 0.764), "#c4ab94", 0.72),
    // Фото 2 уровня: светлый серо-белый дуб. Масштаб планки на фото не подписан, повтор — оценка.
    garda: std(tex(loader, base + "floor_garda.jpg", 1 / 1.15, 1 / 0.62), "#d8d6d2", 0.68),
    tileGrey: std(tex(loader, base + "tile_floor_grey.jpg", 1 / 0.84, 1 / 0.84), "#b7b7b4", 0.28),
    tenerife: std(tex(loader, base + "tile_tenerife.jpg", 2.2, 3.4), "#f4f4f2", 0.45),
    // Фото санузла: белая квадратная плитка и синяя цветная затирка. Размер плитки — оценка.
    wcRed: std(tex(loader, base + "tile_wc_grout.jpg", 1 / 0.6, 1 / 0.6), "#f4f2ee", 0.38),
    lilac: std(tex(loader, base + "tile_lilac.jpg", 1 / 0.48, 1 / 0.48), "#baa4c4", 0.42),
    tropical: std(tex(loader, base + "wallpaper_tropical.jpg", 1.4, 1.4), "#dfe6df", 0.85),
    ral7047: std(null, "#c8c6c1", 0.9),
    ral4008: std(null, "#8d3d78", 0.88),
    ral280: std(null, "#c5cdd6", 0.9),
    white: std(null, "#f4f2ee", 0.9),
    ceilingMatte: std(null, "#f7f6f3", 0.95),
    ceilingGloss: std(null, "#fbfbfa", 0.18),
    oak: std(tex(loader, base + "oak_nebraska.jpg", 1.5, 1.5), "#c4a574", 0.62),
    sage: std(tex(loader, base + "sage_green.jpg", 1.2, 1.2), "#7d8b78", 0.7),
    marble: std(tex(loader, base + "marble_caspian.jpg", 1.4, 1.4), "#eceae4", 0.35),
    door: std(tex(loader, base + "door_grafika.jpg", 1, 1), "#f7f7f5", 0.55),
    gold: std(null, "#ac9666", 0.42, 0.82),
    glass: new THREE.MeshStandardMaterial({
      color: "#d7e4ea",
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
    }),
    metal: std(null, "#1a1a1a", 0.45, 0.65),
    balcony: std(null, "#cfd5c8", 0.85),
    cream: std(null, "#f3ead2", 0.4),
    frame: std(null, "#f2f0ea", 0.5),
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
