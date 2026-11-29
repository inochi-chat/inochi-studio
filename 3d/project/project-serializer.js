import * as THREE from "three";

export function createProjectSerializer() {
  function serialize(scene, objectManager) {
    if (!scene || !objectManager) {
      throw new Error("保存に必要な情報がありません。");
    }

    const objects = objectManager.getAll();

    return {
      format: "inochi",
      version: 1,
      createdAt: new Date().toISOString(),
      scene: scene.toJSON(),
      objectOrder: objects.map(object => object.uuid)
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

return {
  objects: loadedObjects
};
  }

  return {
    serialize,
    deserialize
  };
}
