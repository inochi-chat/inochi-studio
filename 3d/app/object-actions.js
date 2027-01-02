
import * as THREE from "three";

import {
  createGeometry,
  createBaseBodyParts,
  createHairClothesParts
} from "../objects/object-factory.js?v=1400";

import {
  createAddObjectCommand,
  createDeleteObjectCommand,
  createDeleteObjectsCommand,
  createDuplicateObjectCommand,
  createDuplicateObjectsCommand,
  createAddObjectsCommand,
  createMirrorDuplicateObjectsCommand
} from "../history/object-commands.js?v=1200";

import {
  createGroupCommand,
  createUngroupCommand,
  createDeleteGroupCommand
} from "../history/group-commands.js?v=100";

export function createObjectActions({
  objectManager,
  objectGroup,
  multiSelection,
  multiSelectionController,
  transform,
  history,
  hierarchy,
  isObjectEffectivelyLocked,
  isEditing,
  getSelectedObject,
  getActiveGroup,
  setActiveGroup,
  onHistoryChange,
  refreshEditorUI,
  refreshProperties
}) {
  function addObject(type) {
    if (isEditing()) return;

    const geometry = createGeometry(type);
    if (!geometry) return;

    const command = createAddObjectCommand(
      objectManager,
      geometry,
      type,
      onHistoryChange
    );

    history.execute(command);
  }

  function addCube() {
    addObject("cube");
  }

  function addPlane() {
    addObject("plane");
  }

  function addSphere() {
    addObject("sphere");
  }

  function addCylinder() {
    addObject("cylinder");
  }

  function addCone() {
    addObject("cone");
  }

  function addCapsule() {
    addObject("capsule");
  }

  function addTorus() {
    addObject("torus");
  }

  // 人形素体をまとめて追加する
  function addBaseBody(variant = "standard") {
    if (isEditing()) return;

    const command = createAddObjectsCommand(
      objectManager,
      createBaseBodyParts(variant),
      onHistoryChange
    );

    history.execute(command);
    refreshEditorUI();
    refreshProperties();
  }

  // 髪・服の基本形状を追加する
  function addHairClothesPart(kind) {
    if (isEditing()) return;

    const parts = createHairClothesParts(kind);
    if (parts.length === 0) return;

    const command = createAddObjectsCommand(
      objectManager,
      parts,
      onHistoryChange
    );

    history.execute(command);
    refreshEditorUI();
    refreshProperties();
  }

  function deleteSelectedObject() {
    if (isEditing()) return;

    const activeGroup = getActiveGroup();

    if (activeGroup && objectGroup.isGroup(activeGroup)) {
      if (objectGroup.isGroupLocked(activeGroup)) {
        alert("ロック中のグループは削除できません。先にロックを解除してください。");
        return;
      }

      const targetGroup = activeGroup;

      const command = createDeleteGroupCommand(
        objectGroup,
        objectManager,
        targetGroup,
        group => {
          setActiveGroup(group);

          if (group) {
            transform.attach(group);
          } else {
            transform.detach();
          }

          refreshEditorUI();
          refreshProperties();
        }
      );

      transform.detach();
      history.execute(command);
      return;
    }

    const selectedObjects = multiSelection.getAll();

    const targets = selectedObjects.length > 1
      ? selectedObjects
      : [getSelectedObject()].filter(Boolean);

    if (targets.length === 0) return;

    for (const object of targets) {
      if (isObjectEffectivelyLocked(object)) {
        alert("ロック中のオブジェクトが含まれているため削除できません。");
        return;
      }

      if (hierarchy.hasChildren(object)) {
        alert("子オブジェクトがあるものは、先に子オブジェクトを解除してください。");
        return;
      }
    }

    transform.detach();

    const command = targets.length === 1
      ? createDeleteObjectCommand(
          objectManager,
          targets[0],
          onHistoryChange
        )
      : createDeleteObjectsCommand(
          objectManager,
          targets,
          onHistoryChange
        );

    multiSelectionController.clear();
    setActiveGroup(null);

    history.execute(command);

    refreshEditorUI();
    refreshProperties();
  }

  function duplicateSelectedObject() {
    if (isEditing()) return;

    const activeGroup = getActiveGroup();

    if (activeGroup && objectGroup.isGroup(activeGroup)) {
      alert("グループの複製機能は現在準備中です。");
      return;
    }

    const selectedObjects = multiSelection.getAll();

    const targets = selectedObjects.length > 0
      ? selectedObjects
      : [getSelectedObject()].filter(Boolean);

    if (targets.length === 0) return;

    for (const object of targets) {
      if (isObjectEffectivelyLocked(object)) {
        alert("ロック中のオブジェクトが含まれているため複製できません。");
        return;
      }

      if (hierarchy.hasChildren(object)) {
        alert("子オブジェクトがあるものが含まれています。現在は複製できません。");
        return;
      }
    }

    const command = targets.length === 1
      ? createDuplicateObjectCommand(
          objectManager,
          targets[0],
          onHistoryChange
        )
      : createDuplicateObjectsCommand(
          objectManager,
          targets,
          onHistoryChange
        );

    transform.detach();
    multiSelectionController.clear();
    setActiveGroup(null);

    history.execute(command);

    refreshEditorUI();
    refreshProperties();
  }

  // Stage 2-1: 左右反転複製。
  // 選択範囲全体のワールド境界ボックス中心を反転軸にする。
  // 単体選択ではその部品の中心、複数選択では全体の中心を一度だけ計算する。
  function mirrorDuplicateSelectedObject() {
    if (isEditing()) return;

    const activeGroup = getActiveGroup();

    if (activeGroup && objectGroup.isGroup(activeGroup)) {
      alert("グループの左右反転複製は現在準備中です。");
      return;
    }

    const selectedObjects = multiSelection.getAll();

    const targets = selectedObjects.length > 0
      ? selectedObjects
      : [getSelectedObject()].filter(Boolean);

    if (targets.length === 0) {
      alert("左右反転複製するオブジェクトを選択してください。");
      return;
    }

    for (const object of targets) {
      if (isObjectEffectivelyLocked(object)) {
        alert("ロック中のオブジェクトが含まれているため左右反転複製できません。");
        return;
      }

      if (hierarchy.hasChildren(object)) {
        alert("子オブジェクトがあるものが含まれています。現在は左右反転複製できません。");
        return;
      }

      if (!object.geometry) {
        alert("形状のないオブジェクトが含まれているため左右反転複製できません。");
        return;
      }
    }

    const bounds = new THREE.Box3();

    for (const object of targets) {
      object.updateWorldMatrix(true, false);
      bounds.expandByObject(object);
    }

    if (bounds.isEmpty()) {
      alert("選択範囲の中心を計算できませんでした。");
      return;
    }

    const center = bounds.getCenter(new THREE.Vector3());

    const command = createMirrorDuplicateObjectsCommand(
      objectManager,
      targets,
      center.x,
      onHistoryChange
    );

    transform.detach();
    multiSelectionController.clear();
    setActiveGroup(null);

    history.execute(command);

    refreshEditorUI();
    refreshProperties();
  }

  function groupSelectedObjects() {
    if (isEditing()) return;

    if (getActiveGroup()) {
      alert("すでにグループが選択されています。");
      return;
    }

    const selectedObjects = multiSelection.getAll();

    const targets = selectedObjects.length > 0
      ? selectedObjects
      : [getSelectedObject()].filter(Boolean);

    if (targets.length < 2) {
      alert("グループ化するオブジェクトを2個以上選択してください。");
      return;
    }

    for (const object of targets) {
      if (isObjectEffectivelyLocked(object)) {
        alert("ロック中のオブジェクトが含まれているためグループ化できません。");
        return;
      }

      if (hierarchy.hasChildren(object)) {
        alert("子オブジェクトがあるものは現在グループ化できません。");
        return;
      }
    }

    transform.detach();
    multiSelectionController.clear();
    setActiveGroup(null);

    const command = createGroupCommand(
      objectGroup,
      targets,
      group => {
        setActiveGroup(group);

        if (group) {
          transform.attach(group);
        } else {
          transform.detach();
        }

        refreshEditorUI();
        refreshProperties();
      }
    );

    history.execute(command);
  }

  function ungroupSelectedObject() {
    if (isEditing()) return;

    const activeGroup = getActiveGroup();

    if (!activeGroup || !objectGroup.isGroup(activeGroup)) {
      alert("グループを選択してください。");
      return;
    }

    if (objectGroup.isGroupLocked(activeGroup)) {
      alert("ロック中のグループは解除できません。先にロックを解除してください。");
      return;
    }

    const group = activeGroup;

    transform.detach();

    const command = createUngroupCommand(
      objectGroup,
      group,
      result => {
        setActiveGroup(result || null);

        if (result) {
          transform.attach(result);
        } else {
          transform.detach();
        }

        refreshEditorUI();
        refreshProperties();
      }
    );

    if (command) {
      history.execute(command);
    }
  }

  return {
    addObject,
    addCube,
    addSphere,
    addCone,
    addCapsule,
    addTorus,
    addBaseBody,
    addHairClothesPart,
    addCylinder,
    addPlane,
    deleteSelectedObject,
    duplicateSelectedObject,
    mirrorDuplicateSelectedObject,
    groupSelectedObjects,
    ungroupSelectedObject
  };
}
