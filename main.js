/**
 * main.js
 * Bootstraps the app: Three.js scene, MediaPipe hand tracking, mode
 * controllers, and the render loop. This is the only file that touches the
 * DOM for UI state (HUD, mode button, loading/error overlays).
 */
import { SceneManager } from "./scene.js";
import { HandTracker } from "./hands.js";
import { BlockModeController } from "./blockMode.js";
import { TextModeController } from "./textMode.js";
import { InteractionController, MODES } from "./interaction.js";
 
const dom = {
  sceneContainer: document.getElementById("scene-container"),
  video: document.getElementById("input-video"),
  overlay: document.getElementById("overlay-canvas"),
  loadingOverlay: document.getElementById("loading-overlay"),
  loadingText: document.getElementById("loading-text"),
  errorBanner: document.getElementById("error-banner"),
  camDot: document.getElementById("cam-dot"),
  camStatus: document.getElementById("cam-status"),
  handDot: document.getElementById("hand-dot"),
  handStatus: document.getElementById("hand-status"),
  gestureBadge: document.getElementById("gesture-badge"),
  modeToggleBtn: document.getElementById("mode-toggle-btn"),
  modeToggleIcon: document.getElementById("mode-toggle-icon"),
  modeToggleLabel: document.getElementById("mode-toggle-label"),
  instructionsBlock: document.getElementById("instructions-block"),
  instructionsText: document.getElementById("instructions-text"),
};
 
function showError(message) {
  dom.errorBanner.textContent = message;
  dom.errorBanner.classList.add("show");
  console.error("[Gesture3D]", message);
}
 
function setLoadingText(text) {
  dom.loadingText.textContent = text;
}
 
function hideLoadingOverlay() {
  dom.loadingOverlay.classList.add("hidden");
}
 
function updateCameraHud(ok, text) {
  dom.camStatus.textContent = text;
  dom.camDot.classList.toggle("ok", ok);
  dom.camDot.classList.toggle("warn", !ok);
}
 
function updateHandHud(detected) {
  dom.handStatus.textContent = detected ? "Detected" : "Not detected";
  dom.handDot.classList.toggle("ok", detected);
  dom.handDot.classList.toggle("warn", !detected);
}
 
const GESTURE_LABELS = {
  none: "—",
  pinch: "Pinch",
  openPalm: "Open Palm",
  fist: "Fist",
  point: "Pointing",
};
 
function updateGestureHud(gesture) {
  dom.gestureBadge.textContent = GESTURE_LABELS[gesture] ?? "—";
  dom.gestureBadge.classList.toggle("active", gesture !== "none");
}
 
/* ------------------------------------------------------------------------ */
 
const sceneManager = new SceneManager(dom.sceneContainer);
const handTracker = new HandTracker({ videoEl: dom.video, overlayCanvasEl: dom.overlay });
 
// Objects placed into the world by either mode, shared so interaction.js can
// select/drag across both without knowing which mode created them.
const placedObjects = [];
 
const blockMode = new BlockModeController(sceneManager.scene, placedObjects);
const textMode = new TextModeController(sceneManager.scene, placedObjects);
const interaction = new InteractionController(placedObjects);
 
/* ------------------------------- Mode toggle ----------------------------- */
 
function applyModeToUI(mode) {
  const isText = mode === MODES.TEXT;
  dom.modeToggleBtn.setAttribute("aria-pressed", String(isText));
  dom.modeToggleIcon.textContent = isText ? "✎" : "▦";
  dom.modeToggleLabel.textContent = isText ? "Text Mode" : "Block Mode";
  dom.instructionsBlock.style.display = isText ? "none" : "block";
  dom.instructionsText.style.display = isText ? "block" : "none";
}
 
dom.modeToggleBtn.addEventListener("click", () => {
  // Finish whatever the previous mode had in progress so nothing is lost
  // mid-gesture when the user switches.
  if (interaction.mode === MODES.BLOCK) {
    blockMode.cancelActiveBlock();
  } else {
    textMode.cancelActiveStroke();
  }
 
  const newMode = interaction.toggleMode();
  applyModeToUI(newMode);
});
 
applyModeToUI(interaction.mode);
 
/* ------------------------------ Hand updates ------------------------------ */
 
let latestHandFrame = { detected: false, keyLandmarks: null, gesture: "none" };
 
handTracker.onUpdate((frame) => {
  latestHandFrame = frame;
  updateHandHud(frame.detected);
  updateGestureHud(frame.gesture);
});
 
/* -------------------------------- Render loop ------------------------------ */
 
function animate() {
  requestAnimationFrame(animate);
 
  const delta = sceneManager.getDelta();
  const { gesture, keyLandmarks } = latestHandFrame;
 
  // Fist-to-select-and-drag runs regardless of mode, so a placed block or
  // written stroke can always be picked up and moved.
  interaction.update({ gesture, keyLandmarks, delta });
 
  // Only the active mode's spawn/write logic runs — and only when nothing
  // is currently selected, so a fist-drag can't be fought by a simultaneous
  // pinch/point read from mid-transition landmarks.
  if (!interaction.selectedObject) {
    if (interaction.mode === MODES.BLOCK) {
      blockMode.update({ gesture, keyLandmarks, delta });
    } else {
      textMode.update({ gesture, keyLandmarks });
    }
  }
 
  sceneManager.render();
}
 
/* -------------------------------- Bootstrap -------------------------------- */
 
async function bootstrap() {
  try {
    setLoadingText("Loading hand-tracking model…");
    await handTracker.init();
 
    setLoadingText("Requesting camera access…");
    updateCameraHud(false, "Starting…");
    await handTracker.startCamera();
    updateCameraHud(true, "Live");
 
    hideLoadingOverlay();
    animate();
  } catch (err) {
    updateCameraHud(false, "Failed");
    if (err && err.name === "NotAllowedError") {
      showError("Camera access was denied. Allow camera permissions and reload the page.");
    } else if (err && err.name === "NotFoundError") {
      showError("No camera was found on this device.");
    } else {
      showError(`Initialization failed: ${err?.message ?? err}`);
    }
    hideLoadingOverlay();
    // Keep the scene rendering even without hand tracking, so the page
    // isn't a dead black rectangle if the camera fails.
    animate();
  }
}
 
bootstrap();
 