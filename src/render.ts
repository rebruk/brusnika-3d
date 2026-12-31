import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type Quality = "low" | "high";

export interface RenderRig {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer | null;
  quality: Quality;
  setQuality: (quality: Quality, width: number, height: number) => void;
  resize: (width: number, height: number) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera, useComposer: boolean) => void;
}

export function createRenderRig(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): RenderRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.28;
  pmrem.dispose();

  let quality: Quality = "high";
  let composer: EffectComposer | null = null;
  let ssao: SSAOPass | null = null;

  const build = (width: number, height: number) => {
    composer?.dispose();
    composer = null;
    ssao = null;
    if (quality !== "high") return;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    ssao = new SSAOPass(scene, camera, width, height);
    ssao.kernelRadius = 4;
    ssao.minDistance = 0.001;
    ssao.maxDistance = 0.08;
    ssao.output = SSAOPass.OUTPUT.Default;
    composer.addPass(ssao);
    composer.addPass(new OutputPass());
    composer.addPass(new SMAAPass(width, height));
  };

  const rig: RenderRig = {
    renderer,
    get composer() {
      return composer;
    },
    get quality() {
      return quality;
    },
    setQuality(next, width, height) {
      quality = next;
      renderer.setPixelRatio(next === "high" ? Math.min(window.devicePixelRatio, 1.5) : 1);
      renderer.shadowMap.enabled = true;
      build(width, height);
    },
    resize(width, height) {
      composer?.setSize(width, height);
      ssao?.setSize(width, height);
    },
    render(sceneRef, cameraRef, useComposer) {
      if (useComposer && composer && quality === "high") {
        const renderPass = composer.passes[0] as RenderPass;
        renderPass.camera = cameraRef;
        if (ssao) ssao.camera = cameraRef;
        composer.render();
      } else {
        renderer.render(sceneRef, cameraRef);
      }
    },
  };
  return rig;
}

export function applyDaylight(
  evening: boolean,
  sun: THREE.DirectionalLight,
  hemi: THREE.HemisphereLight,
  ambient: THREE.AmbientLight,
  scene: THREE.Scene,
  sky: THREE.Object3D | null,
): void {
  if (evening) {
    sun.intensity = 0.12;
    sun.color.set("#9eb0c8");
    hemi.intensity = 0.22;
    ambient.intensity = 0.08;
    scene.background = new THREE.Color("#1c2430");
    scene.fog = new THREE.Fog("#1c2430", 16, 40);
    if (sky) (sky as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: "#1a2433", side: THREE.BackSide, fog: false });
  } else {
    sun.intensity = 0.95;
    sun.color.set("#fff1dc");
    hemi.intensity = 0.55;
    ambient.intensity = 0.16;
    scene.background = new THREE.Color("#c9d7e4");
    scene.fog = new THREE.Fog("#c9d7e4", 22, 55);
    if (sky) (sky as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: "#c9d7e4", side: THREE.BackSide, fog: false });
  }
}
