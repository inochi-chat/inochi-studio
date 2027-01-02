
import * as THREE from "three";

export function createObjectManager(scene) {
  const objects = [];

  let selectedObject = null;
  let objectCounter = 0;

  const detachedInfo = new Map();

  function add(geometry, type, options = {}) {
    if (!geometry) return null;

    objectCounter++;

    const material = new THREE.MeshStandardMaterial({
      color: options.color ?? 0x9b83ff,
      roughness: 0.55,
      metalness: 0.05
    });

    const object = new THREE.Mesh(geometry, material);

    object.name = options.name || `${type}_${objectCounter}`;
    object.position.y = 0.5;

    if (options.position) {
      object.position.set(...options.position);
    }

    if (options.rotation) {
      object.rotation.set(...options.rotation);
    }

    if (options.scale) {
      object.scale.set(...options.scale);
    }
    object.castShadow = true;
    object.receiveShadow = true;

    if (options.parent) {
      options.parent.add(object);
    } else {
      scene.add(object);
    }

    objects.push(object);

    return object;
  }

    function register(object, index) {
    if (!object || objects.includes(object)) return false;

    const safeIndex = Math.max(
      0,
      Math.min(index ?? objects.length, objects.length)
    );

    objects.splice(safeIndex, 0, object);

    if (!object.parent) {
      scene.add(object);
    }

    return true;
  }
  
  function detach(object) {
    if (!object) return;

    const index = objects.indexOf(object);
    if (index === -1) return;

    detachedInfo.set(object, {
      parent: object.parent || scene,
      index
    });

    if (object.parent) {
      object.parent.remove(object);
    }

    objects.splice(index, 1);

    if (selectedObject === object) {
      selectedObject = null;
    }
  }

  function restore(object, index) {
    if (!object || objects.includes(object)) return;

    const info = detachedInfo.get(object);

    const safeIndex = Math.max(
      0,
      Math.min(
        index ?? info?.index ?? objects.length,
        objects.length
      )
    );

    objects.splice(safeIndex, 0, object);

    let parent = info?.parent || scene;

    if (parent !== scene && !scene.getObjectById(parent.id)) {
      parent = scene;
    }

    parent.add(object);
    detachedInfo.delete(object);
  }

  function dispose(object) {
    if (!object) return;

    if (objects.includes(object)) {
      detach(object);
    } else if (object.parent) {
      object.parent.remove(object);
    }

    if (object.geometry) {
      object.geometry.dispose();
    }

    if (Array.isArray(object.material)) {
      object.material.forEach(material => material.dispose());
    } else if (object.material) {
      object.material.dispose();
    }

    if (selectedObject === object) {
      selectedObject = null;
    }
  }

  function remove(object) {
    dispose(object);
  }

    function clear() {
    for (const object of objects) {
      if (object.parent) {
        object.parent.remove(object);
      }
    }

    objects.length = 0;
    selectedObject = null;
    detachedInfo.clear();
  }
  
  function select(object) {
    if (object && !objects.includes(object)) return;
    selectedObject = object || null;
  }

  function move(object, targetIndex) {
    const fromIndex = objects.indexOf(object);

    if (fromIndex === -1) return false;

    const safeIndex = Math.max(
      0,
      Math.min(targetIndex, objects.length - 1)
    );

    if (fromIndex === safeIndex) return false;

    objects.splice(fromIndex, 1);
    objects.splice(safeIndex, 0, object);

    return true;
  }

  return {
    add,
    register,
    remove,
    clear,
    detach,
    restore,
    dispose,
    select,
    move,

    getAll() {
      return [...objects];
    },

    getSelected() {
      return selectedObject;
    },

    setSelected(object) {
      select(object);
    },

    getCount() {
      return objects.length;
    },

    getIndex(object) {
      return objects.indexOf(object);
    }
  };
}
