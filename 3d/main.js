
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createGeometry } from "./objects/object-factory.js?v=1400";
import { initializeEditor } from "./core/editor-init.js?v=100";

import { createObjectManager } from "./objects/object-manager.js?v=1200";
import { createProjectSerializer } from "./project/project-serializer.js?v=300";
import { createObjectList } from "./objects/object-list.js?v=100";
import { createHierarchyUI } from "./objects/hierarchy-ui.js?v=100";
import { createObjectHierarchy } from "./objects/object-hierarchy.js?v=100";
import { createHierarchyOrder } from "./objects/hierarchy-order.js?v=100";
import { createObjectVisibility } from "./objects/object-visibility.js?v=100";
import { createObjectLock } from "./objects/object-lock.js?v=100";
import { createObjectGroup } from "./objects/object-group.js?v=100";

import { createPropertyPanel } from "./app/property-panel.js?v=800";
import { createEditorUI } from "./app/editor-ui.js?v=100";
import { createSelectionSystem } from "./app/selection-controller.js?v=100";
import { createSelectionActions } from "./app/selection-actions.js?v=100";
import { createHistoryActions } from "./app/history-actions.js?v=100";
import { createGroupActions } from "./app/group-actions.js?v=100";
import { createMultiSelectionUI } from "./app/multi-selection-ui.js?v=100";

import { createTransformTool } from "./tools/transform-tool.js?v=100";
import { createHistoryManager } from "./history/history-manager.js?v=100";
import { createMaterialCommand } from "./history/material-command.js?v=100";
import { createRenameGroupCommand } from "./history/group-commands.js?v=100";

import { createMeshEditor } from "./tools/mesh-editor.js?v=100";
import { createMeshOperations } from "./tools/mesh-operations.js?v=100";
import { createMeshToolbar } from "./tools/mesh-toolbar.js?v=400";

import { createMeshSculptController } from "./app/mesh-sculpt.js?v=100";
import { createMeshEditing } from "./app/mesh-editing.js?v=100";
import { createMeshActions } from "./app/mesh-actions.js?v=100";
import { createObjectActions } from "./app/object-actions.js?v=1400";
import { createHierarchyActions } from "./app/hierarchy-actions.js?v=100";

// =====================================================
// 1. HTML要素
// =====================================================

const canvas = document.querySelector("#threeCanvas");
const propertyPanel = document.querySelector("#propertyPanel");
const objectListContainer = document.querySelector("#objectList");
const hierarchyListContainer = document.querySelector("#hierarchyList");
const hierarchyControlsContainer = document.querySelector("#hierarchyControls");
const multiSelectionButton = document.querySelector("#multiSelectionButton");
const meshToolbarContainer = document.querySelector("#meshToolbarContainer");

if (
  !canvas ||
  !propertyPanel ||
  !objectListContainer ||
  !hierarchyListContainer ||
  !hierarchyControlsContainer ||
  !meshToolbarContainer
) {
  throw new Error("3DエディターのHTML要素が見つかりません");
}

// =====================================================
// 2. エディター初期化
// =====================================================

const { scene, camera, renderer } = initializeEditor(canvas);

// =====================================================
// 3. 管理システム
// =====================================================

const objectManager = createObjectManager(scene);
const projectSerializer = createProjectSerializer();

// ========================================
// GLB書き出し
// ========================================

// 書き出し専用の一時シーンを作る。
// グリッド・軸・ライト・ギズモ等の表示物を含めず、
// 管理オブジェクト／グループと、その祖先（読み込んだGLBの
// ルート、複数選択の一時グループ）だけを複製する。
// 元のシーンには一切触らない。
function createExportScene() {
  const managedObjects = new Set(objectManager.getAll());
  const managedGroups = new Set(objectGroup.getAllGroups());

  const containsManagedCache = new Map();

  function containsManaged(node) {
    if (containsManagedCache.has(node)) {
      return containsManagedCache.get(node);
    }

    const result =
      managedObjects.has(node) ||
      managedGroups.has(node) ||
      node.children.some(child => containsManaged(child));

    containsManagedCache.set(node, result);
    return result;
  }

  // エディター表示専用の子（選択枠・メッシュ編集表示）は落とす
  function isEditorVisual(node) {
    return (
      node.name === "MeshEditVisuals" ||
      node.type === "BoxHelper"
    );
  }

  // 元ノードと並行に走査しながら複製するので、
  // 複製後の対応付けは不要で、剪定判定は元ノードで行える。
  // insideImportedRoot: 読み込んだGLBルート等の配下では、
  // 非管理メッシュやボーンもモデル本体として残す。
  function cloneForExport(node, insideImportedRoot) {
    if (isEditorVisual(node)) return null;

    const isManaged =
      managedObjects.has(node) || managedGroups.has(node);

    if (
      !insideImportedRoot &&
      !isManaged &&
      !containsManaged(node)
    ) {
      return null;
    }

    const copy = node.clone(false);

    const childInsideImportedRoot =
      insideImportedRoot ||
      (!isManaged && node.parent === scene);

    for (const child of node.children) {
      const childCopy = cloneForExport(
        child,
        childInsideImportedRoot
      );

      if (childCopy) {
        copy.add(childCopy);
      }
    }

    return copy;
  }

  const exportScene = scene.clone(false);

  for (const child of scene.children) {
    const childCopy = cloneForExport(child, false);

    if (childCopy) {
      exportScene.add(childCopy);
    }
  }

  return exportScene;
}

function exportGLB() {
  const exporter = new GLTFExporter();

  let exportScene;

  try {
    exportScene = createExportScene();
  } catch (error) {
    console.error("GLB書き出し失敗:", error);
    alert("GLBを書き出せませんでした。");
    return;
  }

  exporter.parse(
    exportScene,
    result => {
      const blob = new Blob(
        [result],
        { type: "model/gltf-binary" }
      );

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "character.glb";
      link.click();

      URL.revokeObjectURL(url);
    },
    error => {
      console.error("GLB書き出し失敗:", error);
      alert("GLBを書き出せませんでした。");
    },
    {
      binary: true
    }
  );
}

// ========================================
// GLB読み込み
// ========================================

function importGLB(file) {
  if (!file) return;

  const loader = new GLTFLoader();
  const url = URL.createObjectURL(file);

  loader.load(
    url,
    gltf => {
      const model = gltf.scene;

      scene.add(model);

      model.traverse(object => {
        if (object.isMesh) {
          objectManager.register(object);
        }
      });

      refreshEditorUI();
      refreshProperties();

      URL.revokeObjectURL(url);

      alert("GLBモデルを読み込みました。");
    },
    undefined,
    error => {
      console.error("GLB読み込み失敗:", error);

      URL.revokeObjectURL(url);

      alert("GLBを読み込めませんでした。");
    }
  );
}

function saveProject() {
  try {
const data = projectSerializer.serialize(
  scene,
  objectManager,
  objectGroup,
  objectLock
);

    const blob = new Blob(
      [JSON.stringify(data, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "character.inochi";
    link.click();

    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("保存に失敗しました:", error);
    alert("プロジェクトを保存できませんでした。");
  }
}

async function loadProject(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);

    // 読み込み前に、前のプロジェクトの選択・ギズモを解除する。
    // deserializeが現在の作業を消した後では、一時グループ解除時に
    // 旧オブジェクトがsceneへ戻ってしまうため、必ず先に行う。
    // JSONとして読めないファイルではここまで来ないので、
    // 選択も含めて現在の作業はそのまま残る。
    // 形式違い等でdeserializeが失敗した場合は、選択だけ解除され、
    // オブジェクトと履歴は残る。
    exitMeshEditMode();

    multiSelectionMode.disable();
    multiSelectionUI.update();

    // onChange経由で単体選択解除・ギズモ解除・UI再描画も走る
    multiSelectionController.clear();

    transform.detach();
    activeGroup = null;

    projectSerializer.deserialize(
      data,
      scene,
      objectManager,
      objectGroup,
      objectLock
    );

    // 読み込み成功後に履歴を消す。失敗時は履歴を残す。
    // 旧コマンドは旧オブジェクト参照を持つため、
    // 残すとUndo/Redoで前のプロジェクトが混入する。
    history.clear();

    refreshEditorUI();
    refreshProperties();

    console.log("プロジェクトを読み込みました。");
  } catch (error) {
    console.error("読み込みに失敗しました:", error);
    alert("プロジェクトを読み込めませんでした。");
  }
}

const hierarchy = createObjectHierarchy(scene, objectManager);
const objectGroup = createObjectGroup(scene, objectManager);

let activeGroup = null;

const hierarchyOrder = createHierarchyOrder(objectManager, scene);
const visibility = createObjectVisibility();
const objectLock = createObjectLock();
const history = createHistoryManager(100);

let meshEditing = false;

function getSelectedObject() {
  return objectManager.getSelected();
}

// =====================================================
// 4. ロック確認
// =====================================================

function isObjectEffectivelyLocked(object) {
  if (!object) return false;

  let current = object;

  while (current && current !== scene) {
    if (objectLock.isLocked(current)) return true;

    if (
      objectGroup.isGroup(current) &&
      objectGroup.isGroupLocked(current)
    ) {
      return true;
    }

    current = current.parent;
  }

  return false;
}

// =====================================================
// 5. UI更新
// =====================================================

let objectListView;
let hierarchyUI;
let editorUI;

function updateObjectList() {
  editorUI.updateObjectList();
}

function updateHierarchy() {
  editorUI.updateHierarchy();
}

function refreshEditorUI() {
  editorUI.refreshEditorUI();
}

// =====================================================
// 6. カメラ操作
// =====================================================

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.enableZoom = true;
orbit.minDistance = 0.5;
orbit.maxDistance = 60;
orbit.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_PAN
};

// 2本指ピンチで拡大縮小する。
// ギズモやメッシュ編集のドラッグが先に指を掴んでいても、
// 2本目が触れた時点でドラッグを終わらせてピンチに切り替える。
{
  const canvas = renderer.domElement;
  const touchPointers = new Map();
  let pinchDistance = null;

  function currentPinchDistance() {
    const points = [...touchPointers.values()];
    if (points.length < 2) return null;
    return Math.hypot(
      points[0].x - points[1].x,
      points[0].y - points[1].y
    );
  }

  window.addEventListener("pointerdown", event => {
    if (
      !event.isTrusted ||
      event.pointerType !== "touch" ||
      event.target !== canvas
    ) {
      return;
    }

    touchPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (touchPointers.size === 2) {
      pinchDistance = currentPinchDistance();
      orbit.enabled = false;

      // 1本目で始まっていたドラッグ（ギズモ・選択・スカルプト）を終わらせる
      const firstId = [...touchPointers.keys()]
        .find(id => id !== event.pointerId);
      const first = touchPointers.get(firstId);
      canvas.dispatchEvent(new PointerEvent("pointerup", {
        pointerId: firstId,
        pointerType: "touch",
        clientX: first.x,
        clientY: first.y,
        bubbles: true
      }));

      event.preventDefault();
      event.stopPropagation();
    } else if (touchPointers.size > 2) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true });

  window.addEventListener("pointermove", event => {
    if (
      !event.isTrusted ||
      event.pointerType !== "touch" ||
      !touchPointers.has(event.pointerId)
    ) {
      return;
    }

    touchPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (pinchDistance === null) return;

    const distance = currentPinchDistance();
    if (distance && pinchDistance > 0) {
      const offset = camera.position.clone().sub(orbit.target);
      const length = THREE.MathUtils.clamp(
        offset.length() * (pinchDistance / distance),
        orbit.minDistance,
        orbit.maxDistance
      );
      offset.setLength(length);
      camera.position.copy(orbit.target).add(offset);
      pinchDistance = distance;
    }

    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });

  function endTouchPointer(event) {
    if (
      !event.isTrusted ||
      event.pointerType !== "touch" ||
      !touchPointers.has(event.pointerId)
    ) {
      return;
    }

    touchPointers.delete(event.pointerId);

    if (pinchDistance !== null) {
      event.preventDefault();
      event.stopPropagation();

      if (touchPointers.size < 2) {
        pinchDistance = null;
        orbit.enabled = true;
      } else {
        pinchDistance = currentPinchDistance();
      }
    }
  }

  window.addEventListener("pointerup", endTouchPointer, { capture: true });
  window.addEventListener("pointercancel", endTouchPointer, { capture: true });
}

// =====================================================
// 7. 変形ツール
// =====================================================

const transform = createTransformTool(
  camera,
  renderer,
  scene,
  orbit,
  objectLock,
  objectGroup
);

transform.addEventListener("mouseUp", () => {
  refreshProperties();
});

// =====================================================
// 8. 選択システム
// =====================================================

const selectionSystem = createSelectionSystem({
  objectManager,
  objectLock,

  onChange(selectedObjects) {
    selectPrimaryObject(
      selectedObjects[0] ?? null,
      selectedObjects
    );
  }
});

const multiSelection = selectionSystem.multiSelection;
const multiSelectionVisual = selectionSystem.visual;
const multiSelectionMode = selectionSystem.mode;
const multiSelectionController = selectionSystem.controller;

// =====================================================
// 9. メッシュ編集システム
// =====================================================

const meshEditor = createMeshEditor({
  scene,
  camera,
  renderer,
  orbitControls: orbit
});

const meshOperations = createMeshOperations(meshEditor);

let meshSelectionMode = "vertex";
let meshMultiSelect = false;

let meshGizmoVisible = true;

let meshSculptEnabled = false;
let meshSculptMode = "pushpull";
let meshSculptRadius = 0.5;
let meshSculptStrength = 0.1;

let meshEditingController = null;

function getMeshState() {
  return meshEditingController?.getState() ?? {};
}

function rebuildMeshTools() {
  meshEditingController?.rebuild();
}

// =====================================================
// 10. スカルプト処理
// =====================================================

const meshSculptController = createMeshSculptController({
  getOperations: () => meshOperations,

  getHistory: () => getMeshState().history,

  isEditing: () => meshEditing,

  isEnabled: () => meshSculptEnabled,

  getRadius: () => meshSculptRadius,

  getStrength: () => meshSculptStrength,

  getMode: () => meshSculptMode,

  onStrokeEnd(changed) {
    if (!changed) return;

    requestAnimationFrame(() => {
      if (
        meshEditing &&
        meshEditingController?.getActiveMesh()
      ) {
        rebuildMeshTools();
      }
    });
  }
});

// =====================================================
// 11. メッシュ編集管理モジュール
// =====================================================

meshEditingController = createMeshEditing({
  scene,
  camera,
  renderer,
  orbit,

  meshEditor,
  meshOperations,

  sculptController: meshSculptController,

  getSelectedObject,

  getActiveGroup: () => activeGroup,

  isObjectEffectivelyLocked,

  getSelectedObjects: () => multiSelection.getAll(),

  transform,

  selectPrimaryObject,

  refreshProperties,

  propertyPanel,

  container: meshToolbarContainer,

  getSculptSettings: () => ({
    enabled: meshSculptEnabled,
    mode: meshSculptMode
  }),

  getSelectionSettings: () => ({
    mode: meshSelectionMode,
    multiSelect: meshMultiSelect
  }),

  getGizmoVisible: () => meshGizmoVisible
});

function exitMeshEditMode() {
  if (!meshEditing) return;

  meshEditing = false;

  meshEditingController.exit();
}

// 左パネル操作時はメッシュ編集を自動終了
const leftSidebar = document.querySelector("#leftSidebar");

leftSidebar?.addEventListener(
  "click",
  () => {
    if (meshEditing) {
      exitMeshEditMode();
    }
  },
  true
);

function enterMeshEditMode() {
  if (meshEditing) return;

  meshSelectionMode = "vertex";
  meshMultiSelect = false;

  const success = meshEditingController.enter();

  meshEditing = success;
}

// =====================================================
// 12. メッシュツールバー
// =====================================================

const meshToolbar = createMeshToolbar({
  container: meshToolbarContainer,

  onModeChange(mode) {
    meshSelectionMode = mode;
    meshEditingController.setSelectionMode(mode);
  },

  onMultiSelectChange(enabled) {
    meshMultiSelect = enabled;
    meshEditingController.setMultiSelect(enabled);
  },

  onAction(action) {
    meshActions.run(action);
  },

  onGizmoVisibilityChange(visible) {
    meshGizmoVisible = visible;
    meshEditingController.setGizmoVisible(visible);
  },

  onMirrorChange(enabled) {
    meshOperations.setMirrorX(enabled);
  },

  onSculptModeChange(enabled, mode, radius, strength) {
    meshSculptEnabled = enabled;
    meshSculptMode = mode;

    if (Number.isFinite(radius) && radius > 0) {
      meshSculptRadius = radius;
    }

    if (Number.isFinite(strength)) {
      meshSculptStrength = strength;
    }

    meshEditingController.setSculptMode(
      meshSculptEnabled,
      meshSculptMode
    );
  },

  onCameraModeChange(enabled) {
    meshEditingController.setCameraMode(enabled);
  }
});

meshEditingController.setToolbar(meshToolbar);

meshToolbar.setEditing(false);
meshToolbarContainer.hidden = true;

// =====================================================
// 13. プロパティ表示モジュール
// =====================================================

const propertyPanelController = createPropertyPanel({
  propertyPanel,

  getSelectedObject,

  isMeshEditing: () => meshEditing,

  isObjectEffectivelyLocked,

  onRefreshEditorUI: refreshEditorUI,

  onEnterMeshEditMode: enterMeshEditMode,

  onMaterialChange(object, before, after) {
    const command = createMaterialCommand(
      object,
      before,
      after,
      () => {
        refreshEditorUI();
        refreshProperties();
      }
    );

    history.execute(command);
  }
});

function refreshProperties() {
  propertyPanelController.refresh();
}

// =====================================================
// 14. 選択操作モジュール
// =====================================================

const selectionActions = createSelectionActions({
  objectManager,
  objectGroup,
  multiSelectionController,
  transform,

  isMeshEditing: () => meshEditing,

  isObjectEffectivelyLocked,

  refreshEditorUI,
  refreshProperties,

  setActiveGroup(group) {
    activeGroup = group;
  }
});

// =====================================================
// 15. 選択処理
// =====================================================

function selectPrimaryObject(object, selectedObjects = null) {
  selectionActions.selectPrimaryObject(
    object,
    selectedObjects
  );
}

function selectObject(object) {
  selectionActions.selectObject(object);
}

function selectGroup(group) {
  selectionActions.selectGroup(group);
}

// =====================================================
// 16. 履歴操作モジュール
// =====================================================

const historyActions = createHistoryActions({
  history,

  isMeshEditing: () => meshEditing,

  getMeshHistory: () => getMeshState().history,

  setActiveGroup(group) {
    activeGroup = group;
  },

  selectObject
});

// =====================================================
// 17. オブジェクト一覧
// =====================================================

objectListView = createObjectList(
  objectListContainer,
  selectObject
);

// =====================================================
// 18. グループ操作モジュール
// =====================================================

const groupActions = createGroupActions({
  objectGroup,
  history,
  refreshEditorUI,
  isEditing: () => meshEditing
});

function renameGroup(group, newName) {
  groupActions.renameGroup(group, newName);
}

// =====================================================
// 19. 階層操作モジュール
// =====================================================

const hierarchyActions = createHierarchyActions({
  hierarchy,
  hierarchyOrder,
  visibility,
  objectLock,
  multiSelection,
  multiSelectionController,
  getSelectedObject,
  isObjectEffectivelyLocked,
  isEditing: () => meshEditing,
  history,
  refreshEditorUI,
  refreshProperties
});

// =====================================================
// 20. 階層UI
// =====================================================

hierarchyUI = createHierarchyUI({
  listContainer: hierarchyListContainer,
  controlsContainer: hierarchyControlsContainer,
  scene,
  hierarchy,

  onSelect: selectObject,
  onSetParent: hierarchyActions.setObjectParent,
  onRemoveParent: hierarchyActions.removeObjectParent,
  onMove: hierarchyActions.moveHierarchyObject,

  visibility,
  onVisibilityChange: hierarchyActions.handleVisibilityChange,

  objectLock,
  onLockChange: hierarchyActions.handleLockChange,

  objectGroup,
  onSelectGroup: selectGroup,
  onRenameGroup: renameGroup
});

editorUI = createEditorUI({
  objectManager,
  getSelectedObject,
  objectListView,
  hierarchyUI
});

// =====================================================
// 21. 履歴変更時
// =====================================================

function onHistoryChange(object) {
  historyActions.onHistoryChange(object);
}

// =====================================================
// 22. オブジェクト操作モジュール
// =====================================================

const objectActions = createObjectActions({
  objectManager,
  objectGroup,
  multiSelection,
  multiSelectionController,
  transform,
  history,
  hierarchy,
  isObjectEffectivelyLocked,
  isEditing: () => meshEditing,
  getSelectedObject,
  getActiveGroup: () => activeGroup,

  setActiveGroup(group) {
    activeGroup = group;
  },

  onHistoryChange,
  refreshEditorUI,
  refreshProperties
});

// =====================================================
// 23. メッシュ操作モジュール
// =====================================================

const meshActions = createMeshActions({
  meshEditor,
  meshOperations,

  getMeshState,

  isEditing: () => meshEditing,

  rebuildMeshTools,

  exitMeshEditMode
});

// =====================================================
// 24. グループ操作ボタン
// =====================================================

document
  .querySelector("#groupObjects")
  ?.addEventListener(
    "click",
    objectActions.groupSelectedObjects
  );

document
  .querySelector("#ungroupObjects")
  ?.addEventListener(
    "click",
    objectActions.ungroupSelectedObject
  );

// =====================================================
// 25. 複数選択UIモジュール
// =====================================================

const multiSelectionUI = createMultiSelectionUI({
  button: multiSelectionButton,
  mode: multiSelectionMode,
  multiSelection,
  multiSelectionController,
  isEditing: () => meshEditing
});

// =====================================================
// 26. Undo・Redo
// =====================================================

function undo() {
  historyActions.undo();
}

function redo() {
  historyActions.redo();
}

// =====================================================
// 27. 3D画面からの通常選択
// =====================================================

const objectSelection = selectionSystem.createObjectPicker({
  camera,
  renderer,
  transform,
  onSelect: selectObject,

  isEnabled() {
    return !meshEditing;
  }
});

// =====================================================
// 28. ボタン接続
// =====================================================

document.querySelector("#addCube")
  ?.addEventListener("click", objectActions.addCube);

document.querySelector("#addSphere")
  ?.addEventListener("click", objectActions.addSphere);

document.querySelector("#addCylinder")
  ?.addEventListener("click", objectActions.addCylinder);

document.querySelector("#addPlane")
  ?.addEventListener("click", objectActions.addPlane);

document.querySelector("#addCone")
  ?.addEventListener("click", objectActions.addCone);

document.querySelector("#addCapsule")
  ?.addEventListener("click", objectActions.addCapsule);

document.querySelector("#addTorus")
  ?.addEventListener("click", objectActions.addTorus);

document
  .querySelectorAll("[data-base-body]")
  .forEach(button => {
    button.addEventListener("click", () => {
      objectActions.addBaseBody(button.dataset.baseBody);
    });
  });

// 素体の等身・体型スライダー
const baseBodySliders = {
  height: document.querySelector("#baseBodyHeight"),
  head: document.querySelector("#baseBodyHead"),
  width: document.querySelector("#baseBodyWidth")
};

function updateBaseBodySliderLabels() {
  for (const [key, slider] of Object.entries(baseBodySliders)) {
    const label = document.querySelector(
      `#baseBody${key[0].toUpperCase()}${key.slice(1)}Value`
    );

    if (slider && label) {
      label.textContent = `${slider.value}%`;
    }
  }
}

for (const slider of Object.values(baseBodySliders)) {
  slider?.addEventListener("input", updateBaseBodySliderLabels);
}

updateBaseBodySliderLabels();

document
  .querySelectorAll("[data-hair-clothes]")
  .forEach(button => {
    button.addEventListener("click", () => {
      objectActions.addHairClothesPart(button.dataset.hairClothes);
    });
  });

document.querySelector("#addBaseBodyCustom")
  ?.addEventListener("click", () => {
    objectActions.addBaseBody({
      height: Number(baseBodySliders.height?.value ?? 100) / 100,
      head: Number(baseBodySliders.head?.value ?? 100) / 100,
      width: Number(baseBodySliders.width?.value ?? 100) / 100
    });
  });

document.querySelector("#moveTool")
  ?.addEventListener("click", () => {
    if (!meshEditing) transform.setMode("translate");
  });

document.querySelector("#rotateTool")
  ?.addEventListener("click", () => {
    if (!meshEditing) transform.setMode("rotate");
  });

document.querySelector("#scaleTool")
  ?.addEventListener("click", () => {
    if (!meshEditing) transform.setMode("scale");
  });

document.querySelector("#duplicateObject")
  ?.addEventListener(
    "click",
    objectActions.duplicateSelectedObject
  );

document.querySelector("#mirrorDuplicateObject")
  ?.addEventListener(
    "click",
    objectActions.mirrorDuplicateSelectedObject
  );

document.querySelector("#deleteObject")
  ?.addEventListener(
    "click",
    objectActions.deleteSelectedObject
  );

document.querySelector("#undoButton")
  ?.addEventListener("click", undo);

document.querySelector("#saveProject")
  ?.addEventListener("click", saveProject);

document.querySelector("#exportGLBButton")
  ?.addEventListener("click", exportGLB);

document.querySelector("#importGLBButton")
  ?.addEventListener("click", () => {
    document.querySelector("#importGLBInput")?.click();
  });

document.querySelector("#importGLBInput")
  ?.addEventListener("change", event => {
    const file = event.target.files?.[0];

    if (file) {
      importGLB(file);
      event.target.value = "";
    }
  });

document.querySelector("#loadProjectButton")
  ?.addEventListener("click", () => {
    document.querySelector("#loadProjectInput")?.click();
  });

document.querySelector("#loadProjectInput")
  ?.addEventListener("change", event => {
    const file = event.target.files?.[0];

    if (file) {
      loadProject(file);
      event.target.value = "";
    }
  });

document.querySelector("#redoButton")
  ?.addEventListener("click", redo);

// =====================================================
// 29. キーボードショートカット
// =====================================================

document.addEventListener("keydown", event => {
  const target = event.target;

  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target?.isContentEditable
  ) {
    return;
  }

  if (!(event.ctrlKey || event.metaKey)) return;

  if (event.key.toLowerCase() === "z") {
    event.preventDefault();

    if (event.shiftKey) {
      redo();
    } else {
      undo();
    }
  }

  if (event.key.toLowerCase() === "y") {
    event.preventDefault();
    redo();
  }
});

// =====================================================
// 30. 初期キューブ
// =====================================================

const initialCubeGeometry = createGeometry("cube");

const initialCube = objectManager.add(
  initialCubeGeometry,
  "Cube"
);

if (initialCube) {
  selectObject(initialCube);
}

// =====================================================
// 31. 描画ループ
// =====================================================

function animate() {
  requestAnimationFrame(animate);

  orbit.update();
  multiSelectionVisual.update();

  renderer.render(scene, camera);
}

animate();

console.log("Inochi Studio 3D Editor Ready");
