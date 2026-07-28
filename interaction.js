/**
 * interaction.js
 * Shared selection/drag behavior: a fist ("punch") near a placed object
 * selects it; keeping the fist closed and moving the hand drags it; opening
 * the fist releases it. Works uniformly on placed blocks (Mesh) and placed
 * text strokes (Line) via each object's position/userData.
 *
 * Also owns the block-mode / text-mode toggle state.
 */
import { landmarkToWorld } from "./scene.js";

const SELECT_RADIUS = 0.6; // world units — how close the fist must be to "grab" an object

export const MODES = { BLOCK: "block", TEXT: "text" };

export class InteractionController {
  constructor(placedObjects) {
    this.placedObjects = placedObjects;
    this.mode = MODES.BLOCK;

    this.selectedObject = null;
    this.dragOffset = null;
    this.wasFist = false;
  }

  setMode(mode) {
    this.mode = mode;
    // Releasing whatever was selected avoids a stale drag carrying across modes.
    this._release();
  }

  toggleMode() {
    this.setMode(this.mode === MODES.BLOCK ? MODES.TEXT : MODES.BLOCK);
    return this.mode;
  }

  /** Called once per frame with the current gesture + landmarks. */
  update({ gesture, keyLandmarks, delta }) {
    if (!keyLandmarks) {
      this._release();
      this.wasFist = false;
      return;
    }

    const isFistNow = gesture === "fist";
    const cursorWorld = landmarkToWorld(keyLandmarks.wrist);

    if (isFistNow) {
      if (!this.selectedObject) {
        this._trySelect(cursorWorld);
      }
      if (this.selectedObject) {
        this._drag(cursorWorld, delta);
      }
    } else if (this.wasFist) {
      this._release();
    }

    this.wasFist = isFistNow;
  }

  _objectAnchor(obj) {
    // Meshes (blocks) use .position directly. Lines (text strokes) use the
    // recorded dragOrigin center since a Line's "position" is (0,0,0) by
    // default — the actual geometry lives in its vertex buffer.
    return obj.userData.kind === "text" ? obj.userData.dragOrigin : obj.position;
  }

  _trySelect(cursorWorld) {
    let closest = null;
    let closestDist = Infinity;

    for (const obj of this.placedObjects) {
      const anchor = this._objectAnchor(obj);
      if (!anchor) continue;
      const dist = anchor.distanceTo(cursorWorld);
      if (dist < SELECT_RADIUS && dist < closestDist) {
        closest = obj;
        closestDist = dist;
      }
    }

    if (closest) {
      this.selectedObject = closest;
      const anchor = this._objectAnchor(closest);
      this.dragOffset = anchor.clone().sub(cursorWorld);
      this._setHighlight(closest, true);
    }
  }

  _drag(cursorWorld, delta) {
    const obj = this.selectedObject;
    const targetAnchor = cursorWorld.clone().add(this.dragOffset);

    if (obj.userData.kind === "text") {
      // Move every point in the stroke by the same delta so the drawn shape
      // is preserved, not just a bounding-box marker.
      const prevAnchor = obj.userData.dragOrigin;
      const shift = targetAnchor.clone().sub(prevAnchor);
      const posAttr = obj.geometry.getAttribute("position");
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + shift.x,
          posAttr.getY(i) + shift.y,
          posAttr.getZ(i) + shift.z
        );
      }
      posAttr.needsUpdate = true;
      obj.userData.dragOrigin = targetAnchor;
    } else {
      obj.position.lerp(targetAnchor, Math.min(delta * 16, 1));
    }
  }

  _release() {
    if (this.selectedObject) {
      this._setHighlight(this.selectedObject, false);
    }
    this.selectedObject = null;
    this.dragOffset = null;
  }

  _setHighlight(obj, on) {
    if (obj.userData.kind === "block") {
      obj.material.emissiveIntensity = on ? 0.9 : 0.25;
    } else if (obj.userData.kind === "text") {
      obj.material.color.set(on ? 0xffffff : 0xffb15f);
    }
  }
}