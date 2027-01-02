
import * as THREE from "three";

function copyObjectProperties(source, target) {
  target.name = `${source.name}_Copy`;

  target.position.copy(source.position);
  target.rotation.copy(source.rotation);
  target.scale.copy(source.scale);

  target.visible = source.visible;

  if (Array.isArray(source.material)) {
    target.material = source.material.map(
      material => material.clone()
    );
  } else if (source.material) {
    target.material = source.material.clone();
  }

  return target;
}

export function createAddObjectCommand(
  objectManager,
  geometry,
  type,
  onChange
) {
  let object = null;
  let index = -1;

  return {
    undo() {
      if (!object) return;

      index = objectManager.getIndex(object);
      objectManager.detach(object);

      if (onChange) onChange(null);
    },

    redo() {
      if (!object) {
        object = objectManager.add(geometry, type);
      } else {
        objectManager.restore(object, index);
      }

      if (onChange) onChange(object);
    }
  };
}

export function createDeleteObjectCommand(
  objectManager,
  object,
  onChange
) {
  let index = objectManager.getIndex(object);

  return {
    undo() {
      objectManager.restore(object, index);

      if (onChange) onChange(object);
    },

    redo() {
      index = objectManager.getIndex(object);
      objectManager.detach(object);

      if (onChange) onChange(null);
    }
  };
}

export function createDeleteObjectsCommand(
  objectManager,
  selectedObjects,
  onChange
) {
  const targets = selectedObjects
    .map(object => ({
      object,
      index: objectManager.getIndex(object)
    }))
    .filter(item => item.index !== -1);

  return {
    undo() {
      const sorted = [...targets].sort(
        (a, b) => a.index - b.index
      );

      for (const item of sorted) {
        objectManager.restore(
          item.object,
          item.index
        );
      }

      if (onChange) {
        onChange(sorted[0]?.object ?? null);
      }
    },

    redo() {
      const sorted = [...targets].sort(
        (a, b) => b.index - a.index
      );

      for (const item of sorted) {
        objectManager.detach(item.object);
      }

      if (onChange) onChange(null);
    }
  };
}

export function createDuplicateObjectCommand(
  objectManager,
  sourceObject,
  onChange
) {
  let duplicate = null;
  let index = -1;

  return {
    undo() {
      if (!duplicate) return;

      index = objectManager.getIndex(duplicate);
      objectManager.detach(duplicate);

      if (onChange) onChange(null);
    },

    redo() {
      if (!duplicate) {
        duplicate = objectManager.add(
          sourceObject.geometry.clone(),
          sourceObject.name
        );

        if (!duplicate) return;

        copyObjectProperties(
          sourceObject,
          duplicate
        );

        duplicate.position.x += 1;
        index = objectManager.getIndex(duplicate);
      } else {
        objectManager.restore(
          duplicate,
          index
        );
      }

      if (onChange) onChange(duplicate);
    }
  };
}

export function createDuplicateObjectsCommand(
  objectManager,
  selectedObjects,
  onChange
) {
  const targets = selectedObjects.filter(
    object => objectManager.getIndex(object) !== -1
  );

  const duplicates = [];

  return {
    undo() {
      const sorted = [...duplicates].sort(
        (a, b) => b.index - a.index
      );

      for (const item of sorted) {
        item.index = objectManager.getIndex(item.object);
        objectManager.detach(item.object);
      }

      if (onChange) onChange(null);
    },

    redo() {
      if (duplicates.length === 0) {
        for (const source of targets) {
          const duplicate = objectManager.add(
            source.geometry.clone(),
            source.name
          );

          if (!duplicate) continue;

          copyObjectProperties(
            source,
            duplicate
          );

          duplicate.position.x += 1;

          duplicates.push({
            object: duplicate,
            index: objectManager.getIndex(duplicate)
          });
        }
      } else {
        const sorted = [...duplicates].sort(
          (a, b) => a.index - b.index
        );

        for (const item of sorted) {
          objectManager.restore(
            item.object,
            item.index
          );
        }
      }

      if (onChange) {
        onChange(duplicates[0]?.object ?? null);
      }
    }
  };
}

// =====================================================
// Stage 2-1: 左右反転複製
// 形状そのものを鏡映する（負のscaleは使わない）。
// 元オブジェクトとそのGeometryは一切変更しない。
// =====================================================

// 頂点に紐づく全属性で、三角形の2番目と3番目の頂点を入れ替える。
// 鏡映で裏返った面の向き（巻き順）を戻すため。
function swapTriangleWinding(geometry) {
  const attributes = Object.values(geometry.attributes);

  for (const list of Object.values(geometry.morphAttributes)) {
    attributes.push(...list);
  }

  const index = geometry.getIndex();

  if (index) {
    const array = index.array;

    for (let i = 0; i + 2 < array.length; i += 3) {
      const tmp = array[i + 1];
      array[i + 1] = array[i + 2];
      array[i + 2] = tmp;
    }

    index.needsUpdate = true;
    return;
  }

  const position = geometry.getAttribute("position");
  if (!position) return;

  for (let i = 0; i + 2 < position.count; i += 3) {
    for (const attribute of attributes) {
      for (let c = 0; c < attribute.itemSize; c++) {
        const a = attribute.getComponent(i + 1, c);
        const b = attribute.getComponent(i + 2, c);
        attribute.setComponent(i + 1, c, b);
        attribute.setComponent(i + 2, c, a);
      }

      attribute.needsUpdate = true;
    }
  }
}

// clone済みGeometryのx座標を鏡映する。
// position / normal / tangent のx成分を反転し、
// tangentは手の向き（w）も反転する。
// uv / uv2 / color など座標でない属性はそのまま維持する。
function mirrorGeometryX(geometry) {
  const flipX = attribute => {
    if (!attribute) return;

    for (let i = 0; i < attribute.count; i++) {
      attribute.setX(i, -attribute.getX(i));
    }

    attribute.needsUpdate = true;
  };

  flipX(geometry.getAttribute("position"));
  flipX(geometry.getAttribute("normal"));

  const tangent = geometry.getAttribute("tangent");

  if (tangent) {
    for (let i = 0; i < tangent.count; i++) {
      tangent.setX(i, -tangent.getX(i));

      if (tangent.itemSize >= 4) {
        tangent.setW(i, -tangent.getW(i));
      }
    }

    tangent.needsUpdate = true;
  }

  for (const name of ["position", "normal"]) {
    for (const attribute of geometry.morphAttributes[name] || []) {
      flipX(attribute);
    }
  }

  swapTriangleWinding(geometry);

  // groups（材質の割り当て範囲）は頂点順の入れ替えでは変わらない。
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

// 反転複製物の配置を決める。
// 形状はローカルxを鏡映済みなので、ワールド変換は
//   鏡映行列 M（平面 x=centerX）× 元のワールド変換 W × S（x反転）
// になる。行列式は正になるため、正のscaleに分解できる。
// 分解で表せない成分（回転＋非均一scaleの剪断）が残る場合は、
// 残りをGeometry側に焼き込んで見た目を正確に保つ。
function planMirrorTransform(source, geometry, centerX, parent) {
  source.updateWorldMatrix(true, false);

  const mirror = new THREE.Matrix4().set(
    -1, 0, 0, centerX * 2,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  );
  const flip = new THREE.Matrix4().makeScale(-1, 1, 1);

  const world = mirror
    .multiply(source.matrixWorld)
    .multiply(flip);

  // 複製先の親空間へ変換する。
  // 親が管理オブジェクトなら同じ親の下へ、それ以外はscene直下。
  const parentWorld = new THREE.Matrix4();

  if (parent) {
    parent.updateWorldMatrix(true, false);
    parentWorld.copy(parent.matrixWorld);
  }

  const local = parentWorld
    .clone()
    .invert()
    .multiply(world);

  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  local.decompose(position, quaternion, scale);

  // scaleは正に保つ（分解結果が負になることは通常ないが念のため）。
  scale.set(
    Math.abs(scale.x),
    Math.abs(scale.y),
    Math.abs(scale.z)
  );

  const recomposed = new THREE.Matrix4().compose(
    position,
    quaternion,
    scale
  );

  const residual = recomposed
    .clone()
    .invert()
    .multiply(local);

  const elements = residual.elements;
  const identity = new THREE.Matrix4().elements;
  let maxDiff = 0;

  for (let i = 0; i < 16; i++) {
    maxDiff = Math.max(
      maxDiff,
      Math.abs(elements[i] - identity[i])
    );
  }

  if (maxDiff > 1e-6) {
    geometry.applyMatrix4(residual);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }

  return { position, quaternion, scale };
}

export function createMirrorDuplicateObjectsCommand(
  objectManager,
  selectedObjects,
  centerX,
  onChange
) {
  const targets = selectedObjects.filter(
    object =>
      objectManager.getIndex(object) !== -1 &&
      object.geometry
  );

  const duplicates = [];

  return {
    undo() {
      const sorted = [...duplicates].sort(
        (a, b) => b.index - a.index
      );

      for (const item of sorted) {
        item.index = objectManager.getIndex(item.object);
        objectManager.detach(item.object);
      }

      if (onChange) onChange(null);
    },

    redo() {
      if (duplicates.length === 0) {
        for (const source of targets) {
          // 元のGeometryは変更せず、cloneだけを鏡映する。
          const geometry = mirrorGeometryX(
            source.geometry.clone()
          );

          const parent =
            source.parent &&
            objectManager.getIndex(source.parent) !== -1
              ? source.parent
              : null;

          const plan = planMirrorTransform(
            source,
            geometry,
            centerX,
            parent
          );

          const duplicate = objectManager.add(
            geometry,
            source.name
          );

          if (!duplicate) continue;

          copyObjectProperties(source, duplicate);
          duplicate.name = `${source.name}_Mirror`;

          duplicate.position.copy(plan.position);
          duplicate.quaternion.copy(plan.quaternion);
          duplicate.scale.copy(plan.scale);

          // 元と同じ親（管理オブジェクト）の下へ入れる。
          // 計画時点で親空間に変換済みなので、そのまま付け替える。
          if (parent) {
            parent.add(duplicate);
          }

          duplicates.push({
            object: duplicate,
            index: objectManager.getIndex(duplicate)
          });
        }
      } else {
        // Redoでは同じ複製物を復元する（Geometryは再生成しない）。
        const sorted = [...duplicates].sort(
          (a, b) => a.index - b.index
        );

        for (const item of sorted) {
          objectManager.restore(
            item.object,
            item.index
          );
        }
      }

      if (onChange) {
        onChange(duplicates[0]?.object ?? null);
      }
    }
  };
}

export const deleteObjectsTest = true;

// 複数オブジェクトをまとめて追加する（人形素体など）。
// Undo1回で全部取り外し、Redoで同じものを復元する。
export function createAddObjectsCommand(
  objectManager,
  items,
  onChange
) {
  const added = [];

  return {
    undo() {
      const sorted = [...added].sort(
        (a, b) => b.index - a.index
      );

      for (const item of sorted) {
        item.index = objectManager.getIndex(item.object);
        objectManager.detach(item.object);
      }

      if (onChange) onChange(null);
    },

    redo() {
      if (added.length === 0) {
        const byName = new Map();

        for (const item of items) {
          const object = objectManager.add(
            item.geometry,
            item.name,
            {
              ...item,
              parent: item.parentName
                ? byName.get(item.parentName)
                : undefined
            }
          );

          if (object) byName.set(item.name, object);

          if (object) {
            added.push({
              object,
              index: objectManager.getIndex(object)
            });
          }
        }
      } else {
        // 親から先に復元する（addedは作成順）
        for (const item of added) {
          objectManager.restore(item.object, item.index);
        }
      }

      if (onChange) {
        onChange(added[0]?.object ?? null);
      }
    }
  };
}
