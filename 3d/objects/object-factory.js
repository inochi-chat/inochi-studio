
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

// =====================================================
// 人形素体
// アニメ作画用の素体みたいな、なめらかな体型。
// 回転体（Lathe）で胴や手足のラインを作り、
// 各部品は独立したオブジェクトとして追加される。
// =====================================================

// プロフィール [[半径, 高さ], ...] から回転体を作る
function latheGeometry(profile, segments = 28) {
  const points = profile.map(
    ([radius, y]) => new THREE.Vector2(Math.max(radius, 0.001), y)
  );

  const geometry = new THREE.LatheGeometry(points, segments);
  geometry.computeVertexNormals();
  return geometry;
}

// 頭：球体を下に向かって細くして顎を作る
function headGeometry() {
  const geometry = new THREE.SphereGeometry(0.30, 32, 24);
  const position = geometry.getAttribute("position");

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);

    if (y < 0) {
      const t = -y / 0.30;
      const narrow = 1 - 0.38 * t * t;
      position.setX(i, x * narrow);
      position.setZ(i, z * (1 - 0.22 * t * t) + 0.03 * t);
    }
  }

  geometry.computeVertexNormals();
  return geometry;
}

// 手足：両端が丸く、途中で細くなる回転体
function limbGeometry(length, radiusTop, radiusBottom) {
  const half = length / 2;

  const geometry = latheGeometry([
    [0.001, -half],
    [radiusBottom * 0.72, -half + radiusBottom * 0.55],
    [radiusBottom, -half + radiusBottom * 1.15],
    [(radiusTop + radiusBottom) / 2 * 0.94, 0],
    [radiusTop, half - radiusTop * 1.15],
    [radiusTop * 0.74, half - radiusTop * 0.55],
    [0.001, half]
  ]);

  // 回転の中心を上端（関節）に置く
  geometry.translate(0, -half, 0);
  return geometry;
}

function createStandardBaseBodyParts() {
  const body = 0xf7f7f5;
  const joint = 0xb9c8e8;

  const sphere = r => new THREE.SphereGeometry(r, 24, 18);

  // 胴：腰から胸・肩までのライン
  const torso = latheGeometry([
    [0.001, -0.42],
    [0.155, -0.40],
    [0.235, -0.30],
    [0.245, -0.16],
    [0.185, 0.02],
    [0.195, 0.16],
    [0.235, 0.30],
    [0.215, 0.42],
    [0.135, 0.52],
    [0.001, 0.56]
  ]);

  // 胴の回転中心は腰。形状を上へずらす
  torso.translate(0, 0.25, 0);

  const head = headGeometry();
  head.translate(0, 0.28, 0);

  const neck = limbGeometry(0.28, 0.075, 0.09);
  neck.translate(0, 0.28, 0);

  const parts = [
    { name: "素体_胴", geometry: torso,
      position: [0, 1.05, 0], scale: [1.1, 1, 0.72], color: body },
    { name: "素体_腰帯",
      geometry: new THREE.TorusGeometry(0.205, 0.032, 12, 32),
      position: [0, 0.27, 0], rotation: [Math.PI / 2, 0, 0],
      scale: [1.1, 0.72, 1], color: joint, parentName: "素体_胴" },
    { name: "素体_首", geometry: neck,
      position: [0, 0.61, 0], color: joint, parentName: "素体_胴" },
    { name: "素体_頭", geometry: head,
      position: [0, 0.20, 0], scale: [0.92, 1.14, 0.95], color: body,
      parentName: "素体_首" }
  ];

  for (const side of [1, -1]) {
    const label = side > 0 ? "右" : "左";

    parts.push(
      { name: `素体_${label}肩`, geometry: sphere(0.135),
        position: [0.285 * side, 0.58, 0],
        color: joint, parentName: "素体_胴" },
      { name: `素体_${label}上腕`,
        geometry: limbGeometry(0.56, 0.095, 0.068),
        position: [0, 0, 0],
        rotation: [0, 0, 0.16 * side], color: body,
        parentName: `素体_${label}肩` },
      { name: `素体_${label}肘`, geometry: sphere(0.078),
        position: [0, -0.56, 0], color: joint,
        parentName: `素体_${label}上腕` },
      { name: `素体_${label}前腕`,
        geometry: limbGeometry(0.52, 0.075, 0.05),
        position: [0, 0, 0],
        rotation: [0, 0, -0.09 * side], color: body,
        parentName: `素体_${label}肘` },
      { name: `素体_${label}手`, geometry: sphere(0.085),
        position: [0, -0.56, 0.01],
        scale: [0.72, 1.35, 0.42], color: body,
        parentName: `素体_${label}前腕` },
      { name: `素体_${label}股関節`, geometry: sphere(0.125),
        position: [0.135 * side, -0.07, 0], color: joint,
        parentName: "素体_胴" },
      { name: `素体_${label}太もも`,
        geometry: limbGeometry(0.62, 0.14, 0.092),
        position: [0, 0, 0],
        scale: [1, 1, 0.88], color: body,
        parentName: `素体_${label}股関節` },
      { name: `素体_${label}膝`, geometry: sphere(0.095),
        position: [0, -0.60, 0], color: joint,
        parentName: `素体_${label}太もも` },
      { name: `素体_${label}すね`,
        geometry: limbGeometry(0.42, 0.092, 0.055),
        position: [0, 0, -0.01],
        scale: [0.92, 1, 0.9], color: body,
        parentName: `素体_${label}膝` },
      { name: `素体_${label}足`, geometry: sphere(0.1),
        position: [0, -0.32, 0.085],
        scale: [0.78, 0.42, 1.65], color: body,
        parentName: `素体_${label}すね` }
    );
  }

  return parts;
}

// 等身・体型の種類
export const BASE_BODY_VARIANTS = {
  standard: {
    label: "標準",
    height: 1, width: 1, head: 1, torsoWidth: 1, limbWidth: 1
  },
  chibi: {
    label: "ちび",
    height: 0.8, width: 1.04, head: 1.28, torsoWidth: 1.05, limbWidth: 1.05
  },
  adult: {
    label: "大人",
    height: 1.14, width: 0.92, head: 0.8, torsoWidth: 0.94, limbWidth: 0.9
  },
  plump: {
    label: "ふっくら",
    height: 0.96, width: 1.18, head: 1.06, torsoWidth: 1.28, limbWidth: 1.24
  }
};

export function createBaseBodyParts(variant = "standard") {
  // スライダーからの指定（オブジェクト）も受け付ける
  const preset = typeof variant === "object" && variant !== null
    ? {
        height: variant.height ?? 1,
        width: variant.width ?? 1,
        head: variant.head ?? 1,
        torsoWidth: variant.width ?? 1,
        limbWidth: variant.width ?? 1
      }
    : BASE_BODY_VARIANTS[variant] ?? BASE_BODY_VARIANTS.standard;
  const parts = createStandardBaseBodyParts();

  for (const part of parts) {
    if (!part.parentName) {
      const [x, y, z] = part.position;
      part.position = [
        x * preset.width,
        y * preset.height,
        z * preset.width
      ];
    }

    const scale = part.scale ?? [1, 1, 1];
    let [sx, sy, sz] = scale;

    if (part.name === "素体_頭") {
      sx *= preset.head;
      sy *= preset.head;
      sz *= preset.head;
    } else if (part.name === "素体_胴") {
      // 親子関係があるので、拡大は胴だけに掛ける（子は追従する）
      sx *= preset.torsoWidth;
      sy *= preset.height;
      sz *= preset.torsoWidth;
    }

    part.scale = [sx, sy, sz];
  }

  return parts;
}
