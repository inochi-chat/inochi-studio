
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js";
import { renderCanvas } from "./canvas/canvas-renderer.js?v=2500";

import { initializePhysicsManager } from "./physics/physics-manager.js";
import { initializePhysicsUI } from "./physics/physics-ui.js";
import { initializePartGroups } from "./parts/part-groups.js";

import { initializeDeformerManager } from "./deformers/deformer-manager.js";
import { initializeDeformerUI } from "./deformers/deformer-ui.js";

import { initializeHistory } from "./core/history-manager.js";
import { initializeHistoryControls } from "./core/history-controls.js";

import {
  initializePanelResizer,
  initializeTimelineToggle,
  initializePanelReset
} from "./core/panel-controls.js";

import { initializeProjectControls } from "./core/project-controls.js";

import { initializeParameterControls } from "./parameters/parameter-controls.js";
import { renderParameterUI } from "./parameters/parameter-ui.js";

import { initializeAutoBlink } from "./animation/auto-blink.js";
import { initializeSimpleBlinkSetup } from "./animation/simple-blink-setup.js";
import { initializeAnimationControls } from "./animation/animation-controls.js";
import { initializeKeyframeEditor } from "./animation/keyframe-editor.js";
import { initializeTimelineUI } from "./animation/timeline-ui.js";

import { initializeMeshManager } from "./mesh/mesh-manager.js";
import { initializeMeshEditor } from "./mesh/mesh-editor.js";
import { initializeMeshControls } from "./mesh/mesh-controls.js";

import { initializeEditorMenu } from "./ui/editor-menu.js";
import { initializeChatLink } from "./core/chat-link.js?v=2500";

import { initializeMobileUsability } from "./ui/mobile-usability.js?v=2601";
import { initializeTopBar } from "./ui/topbar.js?v=2601";

import { initializeFeaturePack } from "./ui/feature-pack.js?v=2500";
import { initializeFeaturesAll } from "./ui/features-all.js?v=2500";

import { initializeAiCutout } from "./ai/ai-cutout.js?v=2500";
import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=2500";
import { initializeSheetPartsImport } from "./ui/sheet-parts-import.js";
import { initializeInpaint } from "./ui/inpaint.js?v=2500";

import { initializeSelectTools } from "./ui/select-tools.js?v=2500";
import { initializePartExport } from "./ui/part-export.js?v=2500";
import { initializeScaleTool } from "./ui/scale-tool.js?v=2500";

import { initializeMeshPoints } from "./ui/mesh-points.js?v=2500";
import { initializePartSelect } from "./ui/part-select.js?v=2500";
import { initializeSoloLock } from "./ui/solo-lock.js?v=2500";

import { initializeLightExport } from "./ui/light-export.js?v=2500";

import { initializeSettingsOrganizer } from "./ui/settings-organizer.js";
import { initializeSettingsPanelLayout } from "./ui/settings-panel-layout.js";

const state = createEditorState();

window.inochiLive2D = state;

function startEditor() {
  initializeEditor(state);
  initializePartGroups(state);

  initializeHistory(state);
  initializeHistoryControls(state);

  initializeDeformerManager(state);
  initializeDeformerUI(state);

  initializeMeshManager(state);
  initializeMeshEditor(state);
  initializeMeshControls(state);

  initializePanelResizer();
  initializeTimelineToggle();
  initializePanelReset();

  const syncCanvasEmpty = () => {
    const empty = document.getElementById("canvasEmpty");
    if (!empty) return;

    const hasParts = (state.parts || []).length > 0;
    empty.style.display = hasParts ? "none" : "";
    empty.style.pointerEvents = hasParts ? "none" : "";
  };

  state.syncCanvasEmpty = syncCanvasEmpty;

  state.requestRender = () => {
    syncCanvasEmpty();
    renderCanvas(state);
    state.requestTimelineRender?.();
  };

  renderCanvas(state);
  syncCanvasEmpty();

  setInterval(syncCanvasEmpty, 500);

  initializePhysicsManager(state);
  initializePhysicsUI(state);

  initializeParameterControls(state);

  initializeAutoBlink(state);
  initializeSimpleBlinkSetup(state);

  initializeKeyframeEditor(state);
  initializeAnimationControls(state);

  initializeTimelineUI(state);

  initializeProjectControls(
    state,
    renderParameterUI,
    initializeHistory
  );

  initializeEditorMenu();

  initializeMobileUsability(state);
  initializeTopBar(state);

  initializeChatLink(state);

  initializeFeaturePack(state);
  initializeFeaturesAll(state);

  initializeAiCutout(state);
  initializeSheetSlicer(state);
  initializeSheetPartsImport(state);
  initializeInpaint(state);

  initializeSelectTools(state);
  initializePartSelect(state);
  initializeScaleTool(state);
  initializeMeshPoints(state);
  initializeSoloLock(state);

  initializePartExport(state);
  initializeLightExport(state);

  initializeSettingsOrganizer();
  initializeSettingsPanelLayout();

  console.log("Inochi Studio 起動処理完了");
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    startEditor,
    { once: true }
  );
} else {
  startEditor();
}
