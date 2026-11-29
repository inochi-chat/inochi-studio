import * as THREE from "three";

export function createProjectSerializer() {
    function serialize(scene, objectManager) {
    if (!scene || !objectManager) {
      throw new Error("保存に必要な情報がありません。");
    }

    const objects = objectManager.getAll();
    const projectScene = new THREE.Scene();
    const cloneMap = new Map();

    function mapClones(original, clone) {
      if (objects.includes(original)) {
        cloneMap.set(original, clone);
      }

      for (let i = 0; i < original.children.length; i++) {
        mapClones(original.children[i], clone.children[i]);
      }
    }

    const objectSet = new Set(objects);

    for (const object of objects) {
      let parent = object.parent;
      let hasManagedParent = false;

      while (parent) {
        if (objectSet.has(parent)) {
          hasManagedParent = true;
          break;
        }
        parent = parent.parent;
      }

      if (hasManagedParent) continue;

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
        .filter(Boolean)
    };
  }

  function deserialize(data, scene, objectManager) {
    if (!data || data.format !== "inochi") {
      throw new Error("イノチプロジェクトではありません。");
    }

    if (!scene) {
      throw new Error("読み込み先のシーンがありません。");
    }

    const loader = new THREE.ObjectLoader();
    const loadedScene = loader.parse(data.scene);

    if (!objectManager) {
      throw new Error("オブジェクト管理情報がありません。");
    }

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

    return {
      objects: loadedObjects
    };
  }

  return {
    serialize,
    deserialize
  };
}
