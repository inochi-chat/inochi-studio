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

  return {
    serialize
  };
}
