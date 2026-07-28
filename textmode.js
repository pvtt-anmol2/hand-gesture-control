/**
 * textMode.js
 * While in text mode, a pointing hand (index finger extended, others curled)
 * acts as a pen: the fingertip's world position is continuously appended to
 * a stroke, rendered as a Three.js Line. Lifting the point gesture ends the
 * current stroke; each stroke becomes its own selectable object (so a fist
 * can grab and move one written stroke at a time).
 */
import * as THREE from "three";
import { landmarkToWorld } from "./scene.js";

const MIN_POINT_DISTANCE = 0.015; // world units — skip points closer than this to avoid overly dense strokes
const MAX_POINTS_PER_STROKE = 2000;

function makeStrokeMaterial() {
  return new THREE.LineBasicMaterial({ color: 0xffb15f, linewidth: 2 });
}

export class TextModeController {
  /**
   * @param {THREE.Scene} scene
   * @param {Array} placedObjects — shared selectable-objects array.
   */
  constructor(scene, placedObjects) {
    this.scene = scene;
    this.placedObjects = placedObjects;

    this.currentStroke = null;   // { points: THREE.Vector3[], line: THREE.Line, geometry }
    this.wasWriting = false;
  }

  /** Called once per frame while text mode is active and a hand is tracked. */
  update({ gesture, keyLandmarks }) {
    const isWriting = gesture === "point" && !!keyLandmarks;

    if (isWriting) {
      const cursorWorld = landmarkToWorld(keyLandmarks.indexTip);

      if (!this.currentStroke) {
        this._startStroke(cursorWorld);
      } else {
        this._extendStroke(cursorWorld);
      }
    } else if (this.wasWriting) {
      // Point gesture just ended — finalize the stroke as a selectable object.
      this._finalizeStroke();
    }

    this.wasWriting = isWriting;
  }

  _startStroke(startPoint) {
    const geometry = new THREE.BufferGeometry();
    const points = [startPoint.clone()];
    geometry.setFromPoints(points);

    const line = new THREE.Line(geometry, makeStrokeMaterial());
    line.userData.kind = "text";
    line.userData.placed = false;
    this.scene.add(line);

    this.currentStroke = { points, line, geometry };
  }

  _extendStroke(nextPoint) {
    const { points, line } = this.currentStroke;
    const last = points[points.length - 1];

    if (last.distanceTo(nextPoint) < MIN_POINT_DISTANCE) return;
    if (points.length >= MAX_POINTS_PER_STROKE) return;

    points.push(nextPoint.clone());

    const newGeometry = new THREE.BufferGeometry().setFromPoints(points);
    line.geometry.dispose();
    line.geometry = newGeometry;
  }

  _finalizeStroke() {
    if (!this.currentStroke) return;
    const { line, points } = this.currentStroke;

    // Discard accidental single-point "taps" that never became a real stroke.
    if (points.length < 2) {
      this.scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    } else {
      line.userData.placed = true;
      // Record a center point so drag-select (interaction.js) has a stable
      // pivot to move the whole stroke by, since a Line has no single
      // "position" that visually represents it the way a block's does.
      const box = new THREE.Box3().setFromObject(line);
      const center = new THREE.Vector3();
      box.getCenter(center);
      line.userData.dragOrigin = center;
      this.placedObjects.push(line);
    }

    this.currentStroke = null;
  }

  /** Called when leaving text mode — finalize any in-progress stroke rather than losing it. */
  cancelActiveStroke() {
    this._finalizeStroke();
  }
}