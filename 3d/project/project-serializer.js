
import * as THREE from "three";

export function createProjectSerializer() {
  // エディター表示専用の子（選択枠・メッシュ編集表示）は
  // 保存データに入れない。GLB書き出し（Stage 0-3）と同じ判定。
  function isEditorVisual(node) {
    return (
      node.name === "MeshEditVisuals" ||
      node.type === "BoxHelper"
    );
  }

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

    // 元ノードと並行に走査しながら複製するので、
    // 表示物を剪定しても対応付け（cloneMap）はずれない。
    // 複製のuuidは元と別に振られるため、objectOrder等は
    // 複製側のuuidで出す（従来どおり）。
    function cloneForSave(node) {
      if (isEditorVisual(node)) return null;
      if (cloneMap.has(node)) return cloneMap.get(node);

      const clone = node.clone(false);
      cloneMap.set(node, clone);

      for (const child of node.children) {
        const childClone = cloneForSave(child);

        if (childClone) {
          clone.add(childClone);
        }
      }

      return clone;
    }

    // グループを先に複製
    for (const group of groups) {
      const clone = cloneForSave(group);

      if (clone) {
        projectScene.add(clone);
      }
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

      const clone = cloneForSave(object);

      if (clone) {
        projectScene.add(clone);
      }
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

  function isPlainObject(value) {
    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value)
    );
  }

  // 欠落（undefined / null）は従来どおり空として許容し、
  // 値がある場合は文字列配列でなければ弾く。
  function validateUuidArray(value, label) {
    if (value === undefined || value === null) {
      return [];
    }

    if (
      !Array.isArray(value) ||
      value.some(uuid => typeof uuid !== "string")
    ) {
      throw new Error(
        `プロジェクトデータが壊れています（${label}）。`
      );
    }

    return value;
  }

  // 現在の作業を消す前に、データの形をすべて検証する。
  // ここで例外になれば、現在の作業には一切触れていない。
  function validateProjectData(data) {
    if (!isPlainObject(data) || data.format !== "inochi") {
      throw new Error("イノチプロジェクトではありません。");
    }

    // version欠落は旧形式として許容し、2以上だけ弾く
    if (
      data.version !== undefined &&
      data.version !== null &&
      (
        typeof data.version !== "number" ||
        !Number.isFinite(data.version) ||
        data.version > 1
      )
    ) {
      throw new Error(
        "このプロジェクトは新しい形式のため読み込めません。"
      );
    }

    // sceneはthree.jsのtoJSON形式
    // （{ metadata, geometries, materials, object: {...} }）
    if (
      !isPlainObject(data.scene) ||
      !isPlainObject(data.scene.object)
    ) {
      throw new Error(
        "プロジェクトデータが壊れています（scene）。"
      );
    }

    const sceneObject = data.scene.object;

    if (
      sceneObject.children !== undefined &&
      !Array.isArray(sceneObject.children)
    ) {
      throw new Error(
        "プロジェクトデータが壊れています（scene）。"
      );
    }

    for (const key of ["geometries", "materials", "textures"]) {
      if (
        data.scene[key] !== undefined &&
        !Array.isArray(data.scene[key])
      ) {
        throw new Error(
          "プロジェクトデータが壊れています（scene）。"
        );
      }
    }

    const objectOrder = validateUuidArray(
      data.objectOrder,
      "objectOrder"
    );

    const lockedObjects = validateUuidArray(
      data.lockedObjects,
      "lockedObjects"
    );

    let groups = data.groups;

    if (groups === undefined || groups === null) {
      groups = [];
    }

    if (!Array.isArray(groups)) {
      throw new Error(
        "プロジェクトデータが壊れています（groups）。"
      );
    }

    for (const groupData of groups) {
      if (
        !isPlainObject(groupData) ||
        typeof groupData.uuid !== "string"
      ) {
        throw new Error(
          "プロジェクトデータが壊れています（groups）。"
        );
      }

      validateUuidArray(groupData.children, "groups.children");
    }

    return {
      objectOrder,
      lockedObjects,
      groups
    };
  }

  function deserialize(data, scene, objectManager, objectGroup, objectLock) {
    const {
      objectOrder,
      lockedObjects: lockedUuids,
      groups
    } = validateProjectData(data);

    if (!scene) {
      throw new Error("読み込み先のシーンがありません。");
    }

    if (!objectManager) {
      throw new Error("オブジェクト管理情報がありません。");
    }

    const loader = new THREE.ObjectLoader();
    const loadedScene = loader.parse(data.scene);

    if (!loadedScene || !Array.isArray(loadedScene.children)) {
      throw new Error(
        "プロジェクトデータが壊れています（scene）。"
      );
    }

    // 管理登録の対象になるuuidは、表示物除去の対象にしない
    const protectedUuids = new Set([
      ...objectOrder,
      ...lockedUuids
    ]);

    for (const groupData of groups) {
      protectedUuids.add(groupData.uuid);

      for (const uuid of groupData.children || []) {
        protectedUuids.add(uuid);
      }
    }

    // 旧ファイルに混入したメッシュ編集表示を掃除する。
    // 選択枠の残骸は復元後の型が未確認のため自動除去しない。
    const staleVisuals = [];

    loadedScene.traverse(node => {
      if (
        node !== loadedScene &&
        node.name === "MeshEditVisuals" &&
        !protectedUuids.has(node.uuid)
      ) {
        staleVisuals.push(node);
      }
    });

    for (const visual of staleVisuals) {
      visual.parent?.remove(visual);
    }

    // 現在の作業を消す前に、参照uuidが全て存在するか確認する。
    // 1つでも欠けたら、現在の作業に触れずに失敗させる。
    const loadedUuids = new Set();

    loadedScene.traverse(node => {
      loadedUuids.add(node.uuid);
    });

    for (const uuid of protectedUuids) {
      if (!loadedUuids.has(uuid)) {
        throw new Error(
          "プロジェクトデータが壊れています（参照先がありません）。"
        );
      }
    }

    // ここから先は現在の作業を置き換える
    objectGroup?.clear?.();
    objectManager.clear();

    while (loadedScene.children.length > 0) {
      scene.add(loadedScene.children[0]);
    }

    const loadedObjects = [];

    for (const uuid of objectOrder) {
      const object = scene.getObjectByProperty("uuid", uuid);

      if (object) {
        loadedObjects.push(object);
      }
    }

    loadedObjects.forEach((object, index) => {
      objectManager.register(object, index);
    });

    // グループを復元
    for (const groupData of groups) {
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
    const lockedObjects = lockedUuids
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
