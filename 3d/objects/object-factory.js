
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

// =====================================================
// 髪・服の基本形状
// 素体に合わせて置いて、大きさ・回転・色を変えて使う。
// =====================================================

// 髪束：曲がりながら先細りする形
export function createHairStrandGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.03, -0.28, 0.02),
    new THREE.Vector3(0.10, -0.55, 0.03),
    new THREE.Vector3(0.20, -0.78, 0.02)
  ]);

  const segments = 24;
  const radial = 14;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const frames = curve.computeFrenetFrames(segments, false);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = curve.getPointAt(t);
    const radius = 0.13 * (1 - t) + 0.012;
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];

    for (let j = 0; j <= radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const nx = cos * normal.x + sin * binormal.x;
      const ny = cos * normal.y + sin * binormal.y;
      const nz = cos * normal.z + sin * binormal.z;

      positions.push(
        point.x + radius * nx,
        point.y + radius * ny,
        point.z + radius * nz * 0.72
      );
      normals.push(nx, ny, nz);
      uvs.push(j / radial, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(normals, 3)
  );
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(uvs, 2)
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// スカート：腰から裾へ広がる形
export function createSkirtGeometry() {
  return latheGeometry([
    [0.20, 0.22],
    [0.23, 0.12],
    [0.30, -0.02],
    [0.40, -0.16],
    [0.47, -0.28],
    [0.46, -0.30],
    [0.38, -0.17],
    [0.28, -0.03],
    [0.21, 0.10],
    [0.19, 0.20]
  ]);
}

// 袖：肩から袖口へ広がる形
export function createSleeveGeometry() {
  const geometry = latheGeometry([
    [0.001, 0.26],
    [0.10, 0.24],
    [0.13, 0.12],
    [0.15, -0.04],
    [0.19, -0.20],
    [0.21, -0.28],
    [0.19, -0.29],
    [0.16, -0.18],
    [0.12, -0.02],
    [0.10, 0.10]
  ]);
  geometry.translate(0, -0.26, 0);
  return geometry;
}

// えり：首まわりの輪
export function createCollarGeometry() {
  return new THREE.TorusGeometry(0.17, 0.055, 14, 36);
}

// 髪・服の形状を種類で作る
export function createHairClothesPart(kind) {
  switch (kind) {
    case "hair":
      return {
        name: "髪束",
        geometry: createHairStrandGeometry(),
        position: [0.24, 2.38, 0],
        color: 0x4a3428
      };
    case "skirt":
      return {
        name: "スカート",
        geometry: createSkirtGeometry(),
        position: [0, 1.08, 0],
        scale: [1.08, 1, 0.82],
        color: 0xf2a7bb
      };
    case "sleeve":
      return {
        name: "袖",
        geometry: createSleeveGeometry(),
        position: [0.34, 1.66, 0],
        rotation: [0, 0, 0.16],
        color: 0xf7f7f5
      };
    case "collar":
      return {
        name: "えり",
        geometry: createCollarGeometry(),
        position: [0, 1.70, 0],
        rotation: [Math.PI / 2, 0, 0],
        scale: [1.1, 0.85, 1],
        color: 0xf7f7f5
      };
    default:
      return null;
  }
}

// リボン・猫耳（複数部品で1セット）
export function createHairClothesParts(kind) {
  if (kind === "ribbon") {
    const wing = () => {
      const geometry = new THREE.ConeGeometry(0.16, 0.34, 20);
      geometry.rotateZ(Math.PI / 2);
      geometry.scale(1, 1, 0.45);
      return geometry;
    };

    return [
      {
        name: "リボン_右",
        geometry: wing(),
        position: [0.18, 2.42, 0.10],
        rotation: [0, 0, 0.25],
        color: 0xe5484d
      },
      {
        name: "リボン_左",
        geometry: wing(),
        position: [-0.18, 2.42, 0.10],
        rotation: [0, 0, Math.PI - 0.25],
        color: 0xe5484d
      },
      {
        name: "リボン_中心",
        geometry: new THREE.SphereGeometry(0.075, 18, 14),
        position: [0, 2.42, 0.12],
        scale: [1, 0.9, 0.7],
        color: 0xc2333a
      }
    ];
  }

  if (kind === "catear") {
    const ear = new THREE.ConeGeometry(0.17, 0.38, 20);
    ear.scale(1, 1, 0.55);

    const inner = new THREE.ConeGeometry(0.10, 0.24, 16);
    inner.scale(1, 1, 0.4);

    return [
      {
        name: "猫耳",
        geometry: ear,
        position: [0.22, 2.52, 0],
        rotation: [0, 0, -0.22],
        color: 0x333333
      },
      {
        name: "猫耳_内側",
        geometry: inner,
        position: [0.225, 2.50, 0.055],
        rotation: [0, 0, -0.22],
        color: 0xf2a7bb
      }
    ];
  }

  const part = createHairClothesPart(kind);
  return part ? [part] : [];
}
