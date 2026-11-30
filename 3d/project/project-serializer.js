
import * as THREE from "three";

export function createProjectSerializer() {
  function serialize(scene, objectManager, objectGroup, objectLock) {
    if (!scene || !objectManager) {
      throw new Error("保存に必要な情報がありません。");
    }

    const objects = objectManager.getAll();
    const groups = objectGroup?.getAllGroups() || [];

    const objectSet = new Set(objects);
    const groupSet = new Set(groups);
    const projectScene = new THREE.Scene();
    const cloneMap = new Map();

    function mapClones(original, clone) {
      cloneMap.set(original, clone);

      for (let i = 0; i < original.children.length; i++) {
        mapClones(original.children[i], clone.children[i]);
      }
    }

    // グループを先に複製
    for (const group of groups) {
      const clone = group.clone(true);
      mapClones(group, clone);
      projectScene.add(clone);
    }

    // グループに属していないオブジェクトを複製
    for (const object of objects) {
      let parent = object.parent;
      let hasManagedParent = false;

      while (parent && parent !== scene) {
        if (objectSet.has(parent) || groupSet.has(parent)) {
          hasManagedParent = true;
          break;
        }

        parent = parent.parent;
      }

      if (hasManagedParent) continue;
      if (cloneMap.has(object)) continue;

      const clone = object.clone(true);
      mapClones(object, clone);
      projectScene.add(clone);
    }

    return {
      format: "inochi",
      version: 1,
      createdAt: new Date().toISOString(),
      scene: projectScene.toJSON(),

      objectOrder: objects
        .map(object => cloneMap.get(object)?.uuid)
        .filter(Boolean),

      lockedObjects: objects
        .filter(object => objectLock?.isLocked(object))
        .map(object => cloneMap.get(object)?.uuid)
        .filter(Boolean),

      groups: groups.map(group => ({
        uuid: cloneMap.get(group)?.uuid,
        children: objectGroup.getGroupObjects(group)
          .map(child => cloneMap.get(child)?.uuid)
          .filter(Boolean),
        visible: objectGroup.isGroupVisible(group),
        locked: objectGroup.isGroupLocked(group)
      }))
    };
  }

  function deserialize(data, scene, objectManager, objectGroup, objectLock) {
    if (!data || data.format !== "inochi") {
      throw new Error("イノチプロジェクトではありません。");
    }

    if (!scene) {
      throw new Error("読み込み先のシーンがありません。");
    }

    if (!objectManager) {
      throw new Error("オブジェクト管理情報がありません。");
    }

    const loader = new THREE.ObjectLoader();
    const loadedScene = loader.parse(data.scene);

    objectGroup?.clear?.();
    objectManager.clear();

    while (loadedScene.children.length > 0) {
      scene.add(loadedScene.children[0]);
    }

    const loadedObjects = [];

    for (const uuid of data.objectOrder || []) {
      const object = scene.getObjectByProperty("uuid", uuid);

      if (object) {
        loadedObjects.push(object);
      }
    }

    loadedObjects.forEach((object, index) => {
      objectManager.register(object, index);
    });

    // グループを復元
    for (const groupData of data.groups || []) {
      const group = scene.getObjectByProperty(
        "uuid",
        groupData.uuid
      );

      const children = (groupData.children || [])
        .map(uuid => scene.getObjectByProperty("uuid", uuid))
        .filter(Boolean);

      if (group) {
        objectGroup?.registerGroup(
          group,
          children,
          groupData.visible,
          groupData.locked
        );
      }
    }

    // 個別オブジェクトのロックを復元
    const lockedObjects = (data.lockedObjects || [])
      .map(uuid => scene.getObjectByProperty("uuid", uuid))
      .filter(Boolean);

    objectLock?.registerLocked(lockedObjects);

    return {
      objects: loadedObjects
    };
  }

  return {
    serialize,
    deserialize
  };
}
