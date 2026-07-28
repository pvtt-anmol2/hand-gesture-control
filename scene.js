/**
 * scene.js
 * Three.js scene, camera, renderer, and resize handling. Deliberately starts
 * empty — no cube, no sphere, no grid. Content only appears once the user
 * spawns it via gestures (blockMode.js / textMode.js).
 */
import * as THREE from "three";

export class SceneManager {
  constructor(containerEl) {
    this.containerEl = containerEl;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    this.camera.position.set(0, 1.2, 5);
    this.camera.lookAt(0, 0.5, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.containerEl.appendChild(this.renderer.domElement);

    // Minimal lighting — enough to shade spawned blocks without lighting up
    // an otherwise-empty black scene.
    const ambient = new THREE.AmbientLight(0x445566, 0.5);
    this.scene.add(ambient);

    const directional = new THREE.DirectionalLight(0xffffff, 1.0);
    directional.position.set(3, 6, 4);
    this.scene.add(directional);

    this.clock = new THREE.Clock();

    window.addEventListener("resize", () => this.onResize());
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  getDelta() {
    return Math.min(this.clock.getDelta(), 0.1);
  }
}

/**
 * Maps a normalized MediaPipe landmark {x,y,z in [0,1]} into a bounded
 * Three.js world position in front of the camera. x is mirrored so the
 * user's right-hand movement maps to right-on-screen movement, matching
 * the mirrored webcam preview.
 */
const WORLD_BOUNDS = {
  x: 2.6,
  yMin: -0.3,
  yMax: 2.8,
  zMin: -1.5,
  zMax: 1.5,
};

export function landmarkToWorld(landmark) {
  const mirroredX = 1 - landmark.x;
  const worldX = (mirroredX - 0.5) * 2 * WORLD_BOUNDS.x;
  const worldY = WORLD_BOUNDS.yMax + (WORLD_BOUNDS.yMin - WORLD_BOUNDS.yMax) * landmark.y;
  const worldZ = Math.max(
    WORLD_BOUNDS.zMin,
    Math.min(WORLD_BOUNDS.zMax, (landmark.z ?? 0) * -8)
  );
  return new THREE.Vector3(worldX, worldY, worldZ);
}

export { WORLD_BOUNDS };