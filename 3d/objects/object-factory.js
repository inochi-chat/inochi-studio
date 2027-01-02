
import * as THREE from "three";

/**
 * 立方体の形状を作成
 */
export function createCubeGeometry() {
  return new THREE.BoxGeometry(1, 1, 1);
}

/**
 * 球の形状を作成
 */
export function createSphereGeometry() {
  return new THREE.SphereGeometry(0.7, 32, 24);
}

/**
 * 円柱の形状を作成
 */
export function createCylinderGeometry() {
  return new THREE.CylinderGeometry(
    0.6,
    0.6,
    1.5,
    32
  );
}

/**
 * 編集用の平面形状を作成
 */
export function createPlaneGeometry() {
  return new THREE.PlaneGeometry(
    2,
    2,
    4,
    4
  );
}

/**
 * 円錐の形状を作成
 */
export function createConeGeometry() {
  return new THREE.ConeGeometry(0.6, 1.2, 32);
}

/**
 * カプセルの形状を作成
 */
export function createCapsuleGeometry() {
  return new THREE.CapsuleGeometry(0.45, 0.8, 8, 24);
}

/**
 * ドーナツ（トーラス）の形状を作成
 */
export function createTorusGeometry() {
  return new THREE.TorusGeometry(0.55, 0.22, 20, 40);
}

/**
 * 種類を指定して形状を作成
 */
export function createGeometry(type) {
  switch (type) {
    case "cube":
      return createCubeGeometry();

    case "sphere":
      return createSphereGeometry();

    case "cylinder":
      return createCylinderGeometry();

    case "plane":
      return createPlaneGeometry();

    case "cone":
      return createConeGeometry();

    case "capsule":
      return createCapsuleGeometry();

    case "torus":
      return createTorusGeometry();

    default:
      console.warn("未対応のオブジェクトタイプ:", type);
      return null;
  }
}
