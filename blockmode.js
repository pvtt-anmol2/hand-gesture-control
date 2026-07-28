/**
 * blockMode.js
 * Pinch → spawn a block that follows the fingertip while pinched.
 * Open palm, while the hand is moving upward → drop/place the block at its
 * current position. Placed blocks stay in the scene and become selectable
 * via fist (handled in interaction.js).
 */
import * as THREE from "three";
import { landmarkToWorld } from "./scene.js";

const BLOCK_SIZE = 0.35;
const UPWARD_VELOCITY_THRESHOLD = 0.35; // world units/sec, y-axis, to count as "hovering upward"

function makeBlockMesh() {
  const geo = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x6fe3ff,
    roughness: 0.35,
    metalness: 0.2,
    emissive: 0x113344,
    emissiveIntensity: 0.5,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.userData.kind = "block";
  mesh.userData.placed = false;
  return mesh;
}

export class BlockModeController {
  /**
   * @param {THREE.Scene} scene
   * @param {Array} placedObjects — shared array (from interaction.js) that
   *        holds every placed, selectable object across modes.
   */
  constructor(scene, placedObjects) {
    this.scene = scene;
    this.placedObjects = placedObjects;

    this.activeBlock = null;     // block currently following a pinch, not yet placed
    this.wasPinching = false;
    this._prevCursorY = null;
    this._prevTimestamp = null;
  }

  /** Called once per frame while block mode is active and a hand is tracked. */
  update({ gesture, keyLandmarks, delta }) {
    if (!keyLandmarks) {
      this._prevCursorY = null;
      return;
    }

    const cursorWorld = landmarkToWorld(keyLandmarks.indexTip);

    // --- Pinch: spawn (on entry) and drag the active block ---
    if (gesture === "pinch") {
      if (!this.activeBlock) {
        this.activeBlock = makeBlockMesh();
        this.activeBlock.position.copy(cursorWorld);
        this.scene.add(this.activeBlock);
      }
      this.activeBlock.position.lerp(cursorWorld, Math.min(delta * 14, 1));
      this.activeBlock.rotation.y += delta * 1.2;
      this.wasPinching = true;
    } else {
      this.wasPinching = false;
    }

    // --- Open palm + upward motion: place the active block ---
    if (gesture === "openPalm" && this.activeBlock) {
      const velocityY = this._prevCursorY !== null && delta > 0
        ? (cursorWorld.y - this._prevCursorY) / delta
        : 0;

      if (velocityY > UPWARD_VELOCITY_THRESHOLD) {
        this._placeBlock(this.activeBlock, cursorWorld);
        this.activeBlock = null;
      } else {
        // Palm shown but not moving upward yet — let the block hover near
        // the palm so the user gets feedback that it's "ready to place".
        this.activeBlock.position.lerp(cursorWorld, Math.min(delta * 8, 1));
      }
    }

    this._prevCursorY = cursorWorld.y;
  }

  _placeBlock(block, worldPos) {
    block.position.copy(worldPos);
    block.material.emissiveIntensity = 0.25;
    block.userData.placed = true;
    this.placedObjects.push(block);
  }

  /** Called when leaving block mode — drops any in-progress block rather than losing it. */
  cancelActiveBlock() {
    if (this.activeBlock) {
      this._placeBlock(this.activeBlock, this.activeBlock.position.clone());
      this.activeBlock = null;
    }
  }
}