import {
  getWorldTransform,
  transformPoint
} from "../deformers/deformer-transform.js?v=10100";
import { keyedExpressionImage }
  from "../canvas/part-renderer.js?v=11500";
// ボーン Stage 3: スキニング。骨/ウェイト無し・ロック・全骨0°では
// skin 系が null を返し、従来の書き出しと完全に同じ経路になる。
import {
  skinMeshVertices,
  skinDisplacementVertices,
  hasBoneWeights
} from "../bones/bone-skinning.js?v=11500";
import { computeBonePoses }
  from "../bones/bone-model.js?v=11300";
// ワープ+メッシュ+骨のとき、画面側（part-renderer）と同じ
// ワープ変形済み頂点を土台に骨の変位を足すための既存関数。
// 版数は他参照元と同じ ?v=10100（重複読み込み防止）。
import { getDeformedMeshVertices }
  from "../deformers/deformed-geometry.js?v=10100";


function getPartSize(part) {
  return {
    width: Math.max(1, Math.round(
      part.width ||
      part.image?.naturalWidth ||
      part.image?.width ||
      1
    )),
    height: Math.max(1, Math.round(
      part.height ||
      part.image?.naturalHeight ||
      part.image?.height ||
      1
    ))
  };
}

function getColorFilter(part) {
  return [
    `brightness(${100 + Number(part.brightness ?? 0)}%)`,
    `contrast(${100 + Number(part.contrast ?? 0)}%)`,
    `saturate(${100 + Number(part.saturation ?? 0)}%)`,
    `hue-rotate(${Number(part.hue ?? 0)}deg)`
  ].join(" ");
}

function releaseCanvas(canvas) {
  if (!canvas) return;

  canvas.width = 1;
  canvas.height = 1;
}

// ========================================
// ブラシ
// ========================================

function pressureFactor(point) {
  const pressure = Math.max(
    0.1,
    Math.min(1, point.pressure ?? 1)
  );

  return 0.15 + pressure * 0.85;
}

function drawStroke(context, stroke) {
  const points = stroke.points || [];
  if (!points.length) return;

  const size = Math.max(1, stroke.size || 1);
  const taper = Math.max(
    0,
    Math.min(1, stroke.taper ?? 0)
  );

  context.strokeStyle = stroke.color || "#ff6699";
  context.fillStyle = stroke.color || "#ff6699";
  context.lineCap = "round";
  context.lineJoin = "round";

  if (points.length === 1) {
    const radius =
      size * pressureFactor(points[0]) / 2;

    context.beginPath();
    context.arc(
      points[0].x,
      points[0].y,
      radius,
      0,
      Math.PI * 2
    );
    context.fill();
    return;
  }

  const lengths = [];
  let totalLength = 0;

  for (let i = 1; i < points.length; i++) {
    const distance = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    );

    lengths.push(distance);
    totalLength += distance;
  }

  if (totalLength < 0.001) {
    const radius =
      size * pressureFactor(points[0]) / 2;

    context.beginPath();
    context.arc(
      points[0].x,
      points[0].y,
      radius,
      0,
      Math.PI * 2
    );
    context.fill();
    return;
  }

  const taperLength = totalLength * taper * 0.35;
  let traveled = 0;

  for (let i = 0; i < lengths.length; i++) {
    const start = points[i];
    const end = points[i + 1];
    const distance = lengths[i];

    if (distance < 0.001) {
      traveled += distance;
      continue;
    }

    const middle = traveled + distance / 2;

    const startFactor = taperLength > 0
      ? Math.min(1, middle / taperLength)
      : 1;

    const endFactor = taperLength > 0
      ? Math.min(1, (totalLength - middle) / taperLength)
      : 1;

    const taperFactor = Math.max(
      0.08,
      Math.min(startFactor, endFactor)
    );

    const pressure = (
      pressureFactor(start) +
      pressureFactor(end)
    ) / 2;

    context.lineWidth =
      size * taperFactor * pressure;

    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();

    traveled += distance;
  }
}

// ========================================
// 塗りつぶし
// ========================================

function drawFill(context, stroke) {
  const width = Math.max(1, stroke.width || 1);
  const runs = stroke.runs || [];

  context.fillStyle = stroke.color || "#ff6699";

  for (let i = 0; i < runs.length; i += 2) {
    let index = runs[i];
    let remaining = runs[i + 1];

    while (remaining > 0) {
      const y = Math.floor(index / width);
      const x = index % width;
      const length = Math.min(
        remaining,
        width - x
      );

      context.fillRect(x, y, length, 1);

      index += length;
      remaining -= length;
    }
  }
}

// ========================================
// 対称ブラシ
// ========================================

function drawSymmetricStroke(
  context,
  stroke,
  width,
  height
) {
  const symmetry = stroke.symmetry;

  if (!symmetry) {
    drawStroke(context, stroke);
    return;
  }

  const centerX = symmetry.centerX ?? width / 2;
  const centerY = symmetry.centerY ?? height / 2;

  const variants = [{ x: 1, y: 1 }];

  if (symmetry.horizontal) {
    variants.push({ x: -1, y: 1 });
  }

  if (symmetry.vertical) {
    variants.push({ x: 1, y: -1 });
  }

  if (symmetry.horizontal && symmetry.vertical) {
    variants.push({ x: -1, y: -1 });
  }

  for (const variant of variants) {
    context.save();

    try {
      context.translate(
        variant.x < 0 ? centerX * 2 : 0,
        variant.y < 0 ? centerY * 2 : 0
      );

      context.scale(variant.x, variant.y);

      drawStroke(context, stroke);
    } finally {
      context.restore();
    }
  }
}

// ========================================
// 塗装レイヤー
// ========================================

function drawPaintLayer(part, width, height) {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;

  let adjustedLayer = null;

  try {
    const context = layer.getContext("2d");

    if (!context) {
      throw new Error("塗りレイヤーを作成できません");
    }

    for (const stroke of part.paintStrokes || []) {
      context.save();

      try {
        context.globalAlpha = Math.max(
          0,
          Math.min(1, stroke.opacity ?? 1)
        );

        context.globalCompositeOperation =
          stroke.eraser
            ? "destination-out"
            : "source-over";

        if (stroke.type === "fill") {
          drawFill(context, stroke);
        } else {
          drawSymmetricStroke(
            context,
            stroke,
            width,
            height
          );
        }
      } finally {
        context.restore();
      }
    }

    // 元画像の透明部分には塗らない
    context.save();

    try {
      context.globalCompositeOperation =
        "destination-in";

      context.drawImage(
        keyedExpressionImage(part, part.image),
        0,
        0,
        width,
        height
      );
    } finally {
      context.restore();
    }

    adjustedLayer = document.createElement("canvas");
    adjustedLayer.width = width;
    adjustedLayer.height = height;

    const adjustedContext =
      adjustedLayer.getContext("2d");

    if (!adjustedContext) {
      throw new Error(
        "色調補正レイヤーを作成できません"
      );
    }

    adjustedContext.filter = getColorFilter(part);

    adjustedContext.drawImage(
      layer,
      0,
      0
    );

    adjustedContext.filter = "none";

    return adjustedLayer;
  } catch (error) {
    releaseCanvas(adjustedLayer);
    throw error;
  } finally {
    releaseCanvas(layer);
  }
}

// ========================================
// マスク
// ========================================

function applyMask(canvas, part, width, height) {
  const strokes = part.maskStrokes || [];

  if (!strokes.length) return;

  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;

  try {
    const context = mask.getContext("2d");

    if (!context) {
      throw new Error("マスクを作成できません");
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);

    for (const stroke of strokes) {
      const points = stroke.points || [];
      if (!points.length) continue;

      context.save();

      try {
        context.globalCompositeOperation =
          stroke.mode === "reveal"
            ? "source-over"
            : "destination-out";

        context.strokeStyle = "#ffffff";
        context.fillStyle = "#ffffff";

        context.lineWidth = Math.max(
          1,
          stroke.size || 1
        );

        context.lineCap = "round";
        context.lineJoin = "round";

        if (points.length === 1) {
          context.beginPath();

          context.arc(
            points[0].x,
            points[0].y,
            context.lineWidth / 2,
            0,
            Math.PI * 2
          );

          context.fill();
        } else {
          context.beginPath();

          context.moveTo(
            points[0].x,
            points[0].y
          );

          for (let i = 1; i < points.length; i++) {
            context.lineTo(
              points[i].x,
              points[i].y
            );
          }

          context.stroke();
        }
      } finally {
        context.restore();
      }
    }

    const target = canvas.getContext("2d");

    if (!target) {
      throw new Error("マスクの合成に失敗しました");
    }

    target.save();

    try {
      target.globalCompositeOperation =
        "destination-in";

      target.drawImage(mask, 0, 0);
    } finally {
      target.restore();
    }
  } finally {
    releaseCanvas(mask);
  }
}

// ========================================
// 三角形変形
// ========================================

function drawTriangle(
  context,
  image,
  source,
  destination
) {
  const [s0, s1, s2] = source;
  const [d0, d1, d2] = destination;

  const denominator =
    s0.x * (s1.y - s2.y) +
    s1.x * (s2.y - s0.y) +
    s2.x * (s0.y - s1.y);

  if (Math.abs(denominator) < 0.000001) {
    return;
  }

  const A = (
    d0.x * (s1.y - s2.y) +
    d1.x * (s2.y - s0.y) +
    d2.x * (s0.y - s1.y)
  ) / denominator;

  const C = (
    d0.y * (s1.y - s2.y) +
    d1.y * (s2.y - s0.y) +
    d2.y * (s0.y - s1.y)
  ) / denominator;

  const B = (
    d0.x * (s2.x - s1.x) +
    d1.x * (s0.x - s2.x) +
    d2.x * (s1.x - s0.x)
  ) / denominator;

  const D = (
    d0.y * (s2.x - s1.x) +
    d1.y * (s0.x - s2.x) +
    d2.y * (s1.x - s0.x)
  ) / denominator;

  const E = d0.x - A * s0.x - B * s0.y;
  const F = d0.y - C * s0.x - D * s0.y;

  context.save();

  try {
    context.beginPath();
    context.moveTo(d0.x, d0.y);
    context.lineTo(d1.x, d1.y);
    context.lineTo(d2.x, d2.y);
    context.closePath();
    context.clip();

    context.transform(A, C, B, D, E, F);
    context.drawImage(image, 0, 0);
  } finally {
    context.restore();
  }
}

// ========================================
// 変形後の範囲
// ========================================

function getDeformedBounds(
  width,
  height,
  mesh,
  deformer,
  part,
  state = null
) {
  let minX = 0;
  let minY = 0;
  let maxX = width;
  let maxY = height;

  if (deformer?.warp?.vertices?.length) {
    // 親デフォーマー込みのワールド変換で範囲を取る
    // （親・回転・拡縮が無い場合は従来の offset 計算と一致）
    const world = state
      ? getWorldTransform(state, deformer.id)
      : null;

    for (const vertex of deformer.warp.vertices) {
      const point = world
        ? transformPoint(vertex, world)
        : null;
      const localX = point
        ? point.x - (part.x || 0)
        : (deformer.x || 0) - (part.x || 0) + vertex.x;
      const localY = point
        ? point.y - (part.y || 0)
        : (deformer.y || 0) - (part.y || 0) + vertex.y;

      minX = Math.min(minX, localX);
      minY = Math.min(minY, localY);
      maxX = Math.max(maxX, localX);
      maxY = Math.max(maxY, localY);
    }
  }

  // ワープとメッシュ（スキニング済み頂点を含む）が両方渡されたら
  // 範囲は両方の和集合にする。片方だけの従来呼び出しでは不変。
  if (mesh?.vertices?.length) {
    for (const vertex of mesh.vertices) {
      minX = Math.min(minX, vertex.x);
      minY = Math.min(minY, vertex.y);
      maxX = Math.max(maxX, vertex.x);
      maxY = Math.max(maxY, vertex.y);
    }
  }

  const padding = 2;

  minX = Math.floor(minX - padding);
  minY = Math.floor(minY - padding);
  maxX = Math.ceil(maxX + padding);
  maxY = Math.ceil(maxY + padding);

  return {
    minX,
    minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY)
  };
}

// ========================================
// メッシュ描画
// ========================================

function drawMesh(context, image, mesh) {
  for (const triangle of mesh.triangles || []) {
    const indices = triangle.vertices;

    if (!indices || indices.length !== 3) {
      continue;
    }

    const a = mesh.vertices[indices[0]];
    const b = mesh.vertices[indices[1]];
    const c = mesh.vertices[indices[2]];

    if (!a || !b || !c) continue;

    const sourceWidth = image.width;
    const sourceHeight = image.height;

    drawTriangle(
      context,
      image,
      [
        {
          x: a.u * sourceWidth,
          y: a.v * sourceHeight
        },
        {
          x: b.u * sourceWidth,
          y: b.v * sourceHeight
        },
        {
          x: c.u * sourceWidth,
          y: c.v * sourceHeight
        }
      ],
      [
        { x: a.x, y: a.y },
        { x: b.x, y: b.y },
        { x: c.x, y: c.y }
      ]
    );
  }
}

// ========================================
// ワープ描画
// ========================================

function drawWarp(context, image, deformer, part, state = null) {
  const warp = deformer.warp;

  const columns = warp.columns;
  const rows = warp.rows;

  if (
    !columns ||
    !rows ||
    !Array.isArray(warp.vertices) ||
    warp.vertices.length !==
      (columns + 1) * (rows + 1)
  ) {
    return false;
  }

  const sourceWidth = image.width;
  const sourceHeight = image.height;

  const offsetX =
    (deformer.x || 0) - (part.x || 0);

  const offsetY =
    (deformer.y || 0) - (part.y || 0);

  // 親デフォーマー込み（循環は祖先取得側で打ち切り）
  const world = state
    ? getWorldTransform(state, deformer.id)
    : null;

  const toLocal = vertex => {
    const point = world
      ? transformPoint(vertex, world)
      : null;
    return point
      ? {
          x: point.x - (part.x || 0),
          y: point.y - (part.y || 0)
        }
      : {
          x: offsetX + vertex.x,
          y: offsetY + vertex.y
        };
  };

  const getVertex = (column, row) =>
    warp.vertices[
      row * (columns + 1) + column
    ];

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const tl = getVertex(column, row);
      const tr = getVertex(column + 1, row);
      const bl = getVertex(column, row + 1);
      const br = getVertex(column + 1, row + 1);

      if (!tl || !tr || !bl || !br) {
        continue;
      }

      const sx1 =
        column / columns * sourceWidth;

      const sx2 =
        (column + 1) / columns * sourceWidth;

      const sy1 =
        row / rows * sourceHeight;

      const sy2 =
        (row + 1) / rows * sourceHeight;

      const destination = [
        toLocal(tl),
        toLocal(tr),
        toLocal(bl),
        toLocal(br)
      ];

      drawTriangle(
        context,
        image,
        [
          { x: sx1, y: sy1 },
          { x: sx2, y: sy1 },
          { x: sx1, y: sy2 }
        ],
        [
          destination[0],
          destination[1],
          destination[2]
        ]
      );

      drawTriangle(
        context,
        image,
        [
          { x: sx2, y: sy1 },
          { x: sx2, y: sy2 },
          { x: sx1, y: sy2 }
        ],
        [
          destination[1],
          destination[3],
          destination[2]
        ]
      );
    }
  }

  return true;
}

// ========================================
// 書き出し用パーツ描画
// ========================================

export function renderPartForExport(state, part, clipStack = []) {
  if (!part?.image) {
    throw new Error("画像がないパーツです");
  }

  const { width, height } = getPartSize(part);

  let source = null;
  let paint = null;
  let output = null;

  try {
    // 元画像の色調補正
    source = document.createElement("canvas");
    source.width = width;
    source.height = height;

    const sourceContext = source.getContext("2d");

    if (!sourceContext) {
      throw new Error("画像を作成できません");
    }

    sourceContext.filter = getColorFilter(part);

    sourceContext.drawImage(
      keyedExpressionImage(part, part.image),
      0,
      0,
      width,
      height
    );

    sourceContext.filter = "none";

    // 塗装レイヤーを合成
    paint = drawPaintLayer(
      part,
      width,
      height
    );

    sourceContext.drawImage(paint, 0, 0);

    // マスク適用
    applyMask(
      source,
      part,
      width,
      height
    );

    // ワープ変形を取得
    const deformer = (state.deformers || []).find(item =>
      item.partId === part.id &&
      item.visible !== false &&
      item.warp &&
      Array.isArray(item.warp.vertices)
    );

    // メッシュを取得（ワープ併用時も骨スキニング判定のため取る。
    // スキニングが null なら従来通りワープのみで書き出す）
    const mesh = (state.meshes || []).find(item =>
      item.partId === part.id &&
      item.visible !== false &&
      item.vertices?.length &&
      item.triangles?.length
    ) || null;

    const isDeformedMesh =
      mesh &&
      !mesh.vertices.every(vertex =>
        Math.abs(
          vertex.x - vertex.originalX
        ) < 0.001 &&
        Math.abs(
          vertex.y - vertex.originalY
        ) < 0.001
      );

    // ボーン Stage 3: ポーズ計算は、骨がありウェイト付き
    // メッシュがあるときだけ行う。
    const bones = state.bones || [];
    const bonePoses =
      bones.length &&
      mesh &&
      hasBoneWeights(mesh)
        ? computeBonePoses(bones)
        : null;

    let skinnedVertices = null;

    if (bonePoses && deformer) {
      // ワープ併用: 画面側と同じくワープ変形済み頂点を土台に
      // 骨の変位だけを足す（差分方式）。
      skinnedVertices = skinDisplacementVertices({
        part,
        width,
        height,
        mesh,
        bones,
        poses: bonePoses,
        baseVertices: getDeformedMeshVertices(
          state,
          part,
          mesh,
          deformer
        )
      });
    } else if (bonePoses) {
      skinnedVertices = skinMeshVertices({
        part,
        width,
        height,
        mesh,
        bones,
        poses: bonePoses
      });
    }

    // スキニングで動くときは、手動変形が無くてもメッシュ描画にし、
    // ワープ併用時は画面側と同じメッシュ経路で描く。
    // null（0°・ウェイト無し等）では従来の選択と完全一致。
    const activeMesh = skinnedVertices
      ? { ...mesh, vertices: skinnedVertices }
      : (!deformer && isDeformedMesh ? mesh : null);

    const activeDeformer =
      skinnedVertices ? null : (deformer || null);

    // 範囲はスキニング済み頂点まで含める（広がった分も切れない）。
    // ワープ併用時はワープ範囲との和集合にする。
    const bounds = getDeformedBounds(
      width,
      height,
      activeMesh,
      skinnedVertices && deformer
        ? deformer
        : activeDeformer,
      part,
      state
    );

    output = document.createElement("canvas");

    output.width = bounds.width;
    output.height = bounds.height;

    const context = output.getContext("2d");

    if (!context) {
      throw new Error("変形画像を作成できません");
    }

    context.save();

    try {
      context.translate(
        -bounds.minX,
        -bounds.minY
      );

      if (activeDeformer) {
        const rendered = drawWarp(
          context,
          source,
          activeDeformer,
          part,
          state
        );

        if (!rendered) {
          context.drawImage(source, 0, 0);
        }
      } else if (activeMesh) {
        drawMesh(
          context,
          source,
          activeMesh
        );
      } else {
        context.drawImage(source, 0, 0);
      }
    } finally {
      context.restore();
    }

    // クリッピングマスク（対象パーツのアルファで切り抜く）。
    // 書き出しはパーツローカル座標なので、対象との位置差
    // （平行移動）だけを合わせる。両パーツの回転・拡縮は
    // この書き出し自体が元々反映していないため対象外。
    const clipTarget = part.clipToPartId &&
      part.clipToPartId !== part.id &&
      !clipStack.includes(part.clipToPartId)
      ? (state.parts || []).find(
          item => item.id === part.clipToPartId && item.image)
      : null;

    if (clipTarget) {
      let targetCanvas = null;
      try {
        targetCanvas = renderPartForExport(
          state, clipTarget, [...clipStack, part.id]);
        const clipContext = output.getContext("2d");
        if (clipContext) {
          clipContext.save();
          try {
            clipContext.globalCompositeOperation =
              part.clipMode === "inverse"
                ? "destination-out"
                : "destination-in";
            clipContext.drawImage(
              targetCanvas,
              (clipTarget.x || 0) +
                (targetCanvas.exportOffsetX || 0) -
                ((part.x || 0) + bounds.minX),
              (clipTarget.y || 0) +
                (targetCanvas.exportOffsetY || 0) -
                ((part.y || 0) + bounds.minY)
            );
          } finally {
            clipContext.restore();
          }
        }
      } catch (error) {
        // 対象が描けない場合はクリッピング無しで書き出す
        console.warn("クリッピング対象の描画に失敗:", error);
      } finally {
        releaseCanvas(targetCanvas);
      }
    }

    output.exportOffsetX = bounds.minX;
    output.exportOffsetY = bounds.minY;
    output.originalWidth = width;
    output.originalHeight = height;

    const result = output;
    output = null;

    return result;
  } catch (error) {
    releaseCanvas(output);
    throw error;
  } finally {
    releaseCanvas(paint);
    releaseCanvas(source);
  }
}
