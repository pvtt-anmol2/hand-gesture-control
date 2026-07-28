/**
 * hands.js
 * MediaPipe Hands lifecycle: model config, camera feed, landmark extraction,
 * and gesture classification. Exposes a single HandTracker class that other
 * modules subscribe to via onUpdate(callback).
 */

// MediaPipe Hands landmark indices used by this app.
const LANDMARK = {
  WRIST: 0,
  THUMB_MCP: 2,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_TIP: 8,
  MIDDLE_PIP: 10,
  MIDDLE_TIP: 12,
  RING_PIP: 14,
  RING_TIP: 16,
  PINKY_PIP: 18,
  PINKY_TIP: 20,
};

function landmarkDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Pulls the named subset of landmarks this app actually uses. */
export function extractKeyLandmarks(rawLandmarks) {
  return {
    wrist: rawLandmarks[LANDMARK.WRIST],
    thumbTip: rawLandmarks[LANDMARK.THUMB_TIP],
    thumbMcp: rawLandmarks[LANDMARK.THUMB_MCP],
    indexTip: rawLandmarks[LANDMARK.INDEX_TIP],
    indexPip: rawLandmarks[LANDMARK.INDEX_PIP],
    indexMcp: rawLandmarks[LANDMARK.INDEX_MCP],
    middleTip: rawLandmarks[LANDMARK.MIDDLE_TIP],
    middlePip: rawLandmarks[LANDMARK.MIDDLE_PIP],
    ringTip: rawLandmarks[LANDMARK.RING_TIP],
    ringPip: rawLandmarks[LANDMARK.RING_PIP],
    pinkyTip: rawLandmarks[LANDMARK.PINKY_TIP],
    pinkyPip: rawLandmarks[LANDMARK.PINKY_PIP],
  };
}

const THRESHOLDS = {
  pinchDistance: 0.055,
  fingerCurlMargin: 0.02,
};

function isFingerExtended(tip, pip, wrist, margin = THRESHOLDS.fingerCurlMargin) {
  return landmarkDistance(tip, wrist) > landmarkDistance(pip, wrist) + margin;
}

function isThumbExtended(landmarks, margin = THRESHOLDS.fingerCurlMargin) {
  return landmarkDistance(landmarks.thumbTip, landmarks.wrist) >
    landmarkDistance(landmarks.thumbMcp, landmarks.wrist) + margin;
}

/** Thumb tip and index tip close together. */
export function isPinching(landmarks) {
  return landmarkDistance(landmarks.thumbTip, landmarks.indexTip) < THRESHOLDS.pinchDistance;
}

/** All five digits extended. */
export function isOpenPalm(landmarks) {
  return (
    isThumbExtended(landmarks) &&
    isFingerExtended(landmarks.indexTip, landmarks.indexPip, landmarks.wrist) &&
    isFingerExtended(landmarks.middleTip, landmarks.middlePip, landmarks.wrist) &&
    isFingerExtended(landmarks.ringTip, landmarks.ringPip, landmarks.wrist) &&
    isFingerExtended(landmarks.pinkyTip, landmarks.pinkyPip, landmarks.wrist)
  );
}

/** No fingers extended — closed fist ("punch"). */
export function isFist(landmarks) {
  return (
    !isFingerExtended(landmarks.indexTip, landmarks.indexPip, landmarks.wrist) &&
    !isFingerExtended(landmarks.middleTip, landmarks.middlePip, landmarks.wrist) &&
    !isFingerExtended(landmarks.ringTip, landmarks.ringPip, landmarks.wrist) &&
    !isFingerExtended(landmarks.pinkyTip, landmarks.pinkyPip, landmarks.wrist)
  );
}

/** Only the index finger extended — used as the "pen" in text mode. */
export function isPointing(landmarks) {
  const indexOut = isFingerExtended(landmarks.indexTip, landmarks.indexPip, landmarks.wrist, 0.04);
  const middleOut = isFingerExtended(landmarks.middleTip, landmarks.middlePip, landmarks.wrist, 0.04);
  const ringOut = isFingerExtended(landmarks.ringTip, landmarks.ringPip, landmarks.wrist, 0.04);
  const pinkyOut = isFingerExtended(landmarks.pinkyTip, landmarks.pinkyPip, landmarks.wrist, 0.04);
  return indexOut && !middleOut && !ringOut && !pinkyOut;
}

/** Resolves one gesture label per hand, most-specific first. */
export function classifyGesture(landmarks) {
  if (isPinching(landmarks)) return "pinch";
  if (isFist(landmarks)) return "fist";
  if (isPointing(landmarks)) return "point";
  if (isOpenPalm(landmarks)) return "openPalm";
  return "none";
}

/**
 * HandTracker owns the MediaPipe Hands instance and the Camera Utils feed.
 * Consumers subscribe via onUpdate(fn) and receive a frame payload:
 *   { detected, landmarks, keyLandmarks, gesture, raw }
 * on every MediaPipe inference result.
 */
export class HandTracker {
  constructor({ videoEl, overlayCanvasEl }) {
    this.videoEl = videoEl;
    this.overlayCanvasEl = overlayCanvasEl;
    this.overlayCtx = overlayCanvasEl.getContext("2d");
    this._listeners = [];
    this._hands = null;
    this._camera = null;
    this.latest = { detected: false, landmarks: null, keyLandmarks: null, gesture: "none", raw: null };
  }

  onUpdate(callback) {
    this._listeners.push(callback);
  }

  _emit(payload) {
    this.latest = payload;
    for (const cb of this._listeners) cb(payload);
  }

  async init() {
    if (typeof Hands === "undefined") {
      throw new Error("MediaPipe Hands failed to load from CDN.");
    }
    if (typeof Camera === "undefined") {
      throw new Error("MediaPipe Camera Utils failed to load from CDN.");
    }

    this._hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    this._hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7,
    });

    this._hands.onResults((results) => this._onResults(results));
  }

  async startCamera() {
    this._camera = new Camera(this.videoEl, {
      onFrame: async () => {
        if (this._hands) {
          await this._hands.send({ image: this.videoEl });
        }
      },
      width: 640,
      height: 480,
    });
    await this._camera.start();
  }

  _onResults(results) {
    const multiHandLandmarks = results.multiHandLandmarks ?? [];
    this._drawOverlay(multiHandLandmarks);

    if (multiHandLandmarks.length === 0) {
      this._emit({ detected: false, landmarks: null, keyLandmarks: null, gesture: "none", raw: results });
      return;
    }

    // Primary hand = first detected (MediaPipe orders by detection confidence).
    const raw = multiHandLandmarks[0];
    const keyLandmarks = extractKeyLandmarks(raw);
    const gesture = classifyGesture(keyLandmarks);

    this._emit({ detected: true, landmarks: raw, keyLandmarks, gesture, raw: results });
  }

  static HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  _drawOverlay(multiHandLandmarks) {
    const canvas = this.overlayCanvasEl;
    const ctx = this.overlayCtx;
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = rect.width * (window.devicePixelRatio || 1);
      canvas.height = rect.height * (window.devicePixelRatio || 1);
    }
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!multiHandLandmarks || multiHandLandmarks.length === 0) return;

    for (const landmarks of multiHandLandmarks) {
      // Glow highlight — this is the "hand detected → highlight" feedback.
      ctx.strokeStyle = "rgba(111, 227, 255, 0.9)";
      ctx.lineWidth = Math.max(2, w * 0.004);
      ctx.shadowColor = "rgba(111, 227, 255, 0.8)";
      ctx.shadowBlur = 8;
      for (const [aIdx, bIdx] of HandTracker.HAND_CONNECTIONS) {
        const a = landmarks[aIdx];
        const b = landmarks[bIdx];
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255, 177, 95, 0.95)";
      for (const point of landmarks) {
        ctx.beginPath();
        ctx.arc(point.x * w, point.y * h, Math.max(2.5, w * 0.006), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}