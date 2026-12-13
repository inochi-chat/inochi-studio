
export function renderCanvas(state) {
  const canvas = state.canvas;
  const context = state.context;

  if (!canvas || !context) return;

  const width = state.canvasWidth || canvas.clientWidth;
  const height = state.canvasHeight || canvas.clientHeight;

  context.clearRect(0, 0, width, height);
  drawBackground(context, width, height);

  if (state.gridEnabled) {
    drawGrid(state, context, width, height);
  }

  drawParts(state, context);
  drawMeshes(state, context);
  drawDeformers(state, context);
  drawSelection(state, context);
  drawResizeHandles(state, context);
}

function drawBackground(context, width, height) {
  context.save();
  context.fillStyle = "#151620";
  context.fillRect(0, 0, width, height);
  context.restore();
}

function drawGrid(state, context, width, height) {
  const gridSize = 24 * (state.zoom || 1);
  if (gridSize < 4) return;

  const offsetX = width / 2 + (state.panX || 0);
  const offsetY = height / 2 + (state.panY || 0);

  context.save();
  context.strokeStyle = "rgba(255,255,255,0.06)";
  context.lineWidth = 1;
  context.beginPath();

  const startX = ((offsetX % gridSize) + gridSize) % gridSize;
  const startY = ((offsetY % gridSize) + gridSize) % gridSize;

  for (let x = startX; x < width; x += gridSize) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }

  for (let y = startY; y < height; y += gridSize) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }

  context.stroke();
  context.restore();
}

function getPartSize(part) {
  return {
    width:
      part.width ||
      part.image?.naturalWidth ||
      part.image?.width ||
      0,

    height:
      part.height ||
      part.image?.naturalHeight ||
      part.image?.height ||
      0
  };
}

// パーツ内の座標を画面座標へ変換
function partPointToScreen(state, part, localX, localY) {
  const scale = state.zoom || 1;
  const { width, height } = getPartSize(part);

  const centerX = width / 2;
  const centerY = height / 2;

  let dx = localX - centerX;
  let dy = localY - centerY;

  dx *= part.scaleX ?? 1;
  dy *= part.scaleY ?? 1;

  const angle = (part.rotation || 0) * Math.PI / 180;

  const rotatedX =
    dx * Math.cos(angle) -
    dy * Math.sin(angle);

  const rotatedY =
    dx * Math.sin(angle) +
    dy * Math.cos(angle);

  return {
    x:
      ((part.x || 0) + centerX + rotatedX) *
      scale +
      (state.panX || 0),

    y:
      ((part.y || 0) + centerY + rotatedY) *
      scale +
      (state.panY || 0)
  };
}

function getWarpDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.visible !== false &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
  ) || null;
}

function drawParts(state, context) {
  const scale = state.zoom || 1;

  context.save();

  for (const part of state.parts || []) {
    if (!part.visible || !part.image) continue;

    const { width, height } = getPartSize(part);
    if (!width || !height) continue;

    context.save();

    context.globalAlpha = Math.max(
      0,
      Math.min(1, part.opacity ?? 1)
    );

    // デフォーマがある場合は格子に合わせて画像を描画
    const deformer = getWarpDeformer(state, part.id);

    if (deformer) {
      drawWarpedImage(
        state,
        context,
        part,
        deformer
      );

      context.restore();
      continue;
    }

    const x =
      (part.x || 0) * scale +
      (state.panX || 0);

    const y =
      (part.y || 0) * scale +
      (state.panY || 0);

    const mesh = state.meshes?.find(
      item => item.partId === part.id
    );

    if (
      !mesh ||
      !mesh.vertices?.length ||
      !mesh.triangles?.length
    ) {
      drawNormalPart(
        state,
        context,
        part,
        x,
        y,
        width,
        height
      );

      context.restore();
      continue;
    }

    const isUndeformed = mesh.vertices.every(vertex =>
      Math.abs(vertex.x - vertex.originalX) < 0.001 &&
      Math.abs(vertex.y - vertex.originalY) < 0.001
    );

    if (isUndeformed) {
      drawNormalPart(
        state,
        context,
        part,
        x,
        y,
        width,
        height
      );

      context.restore();
      continue;
    }

    drawMeshImage(
      state,
      context,
      part,
      mesh
    );

    context.restore();
  }

  context.restore();
}

function drawNormalPart(
  state,
  context,
  part,
  x,
  y,
  width,
  height
) {
  const scale = state.zoom || 1;

  const centerX = x + width * scale / 2;
  const centerY = y + height * scale / 2;

  context.translate(centerX, centerY);
  context.rotate((part.rotation || 0) * Math.PI / 180);
  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

  context.drawImage(
    part.image,
    -width * scale / 2,
    -height * scale / 2,
    width * scale,
    height * scale
  );
}

// デフォーマ格子に沿って画像を三角形分割して描画
function drawWarpedImage(
  state,
  context,
  part,
  deformer
) {
  const warp = deformer.warp;

  const columns = warp.columns;
  const rows = warp.rows;

  if (
    !columns ||
    !rows ||
    !Array.isArray(warp.vertices) ||
    warp.vertices.length !== (columns + 1) * (rows + 1)
  ) {
    drawFallbackPart(state, context, part);
    return;
  }

  const sourceWidth =
    part.image.naturalWidth ||
    part.image.width;

  const sourceHeight =
    part.image.naturalHeight ||
    part.image.height;

  if (!sourceWidth || !sourceHeight) return;

  const partWidth = getPartSize(part).width;
  const partHeight = getPartSize(part).height;

  const offsetX =
    (deformer.x || 0) - (part.x || 0);

  const offsetY =
    (deformer.y || 0) - (part.y || 0);

  function getVertex(column, row) {
    const index =
      row * (columns + 1) + column;

    return warp.vertices[index];
  }

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const topLeft = getVertex(column, row);
      const topRight = getVertex(column + 1, row);
      const bottomLeft = getVertex(column, row + 1);
      const bottomRight = getVertex(column + 1, row + 1);

      if (
        !topLeft ||
        !topRight ||
        !bottomLeft ||
        !bottomRight
      ) {
        continue;
      }

      const sourceX1 =
        (column / columns) * sourceWidth;

      const sourceX2 =
        ((column + 1) / columns) * sourceWidth;

      const sourceY1 =
        (row / rows) * sourceHeight;

      const sourceY2 =
        ((row + 1) / rows) * sourceHeight;

      const sourceTopLeft = {
        x: sourceX1,
        y: sourceY1
      };

      const sourceTopRight = {
        x: sourceX2,
        y: sourceY1
      };

      const sourceBottomLeft = {
        x: sourceX1,
        y: sourceY2
      };

      const sourceBottomRight = {
        x: sourceX2,
        y: sourceY2
      };

      const destinationTopLeft =
        partPointToScreen(
          state,
          part,
          offsetX + topLeft.x,
          offsetY + topLeft.y
        );

      const destinationTopRight =
        partPointToScreen(
          state,
          part,
          offsetX + topRight.x,
          offsetY + topRight.y
        );

      const destinationBottomLeft =
        partPointToScreen(
          state,
          part,
          offsetX + bottomLeft.x,
          offsetY + bottomLeft.y
        );

      const destinationBottomRight =
        partPointToScreen(
          state,
          part,
          offsetX + bottomRight.x,
          offsetY + bottomRight.y
        );

      // 左上・右上・左下
      drawImageTriangle(
        context,
        part.image,
        [
          sourceTopLeft,
          sourceTopRight,
          sourceBottomLeft
        ],
        [
          destinationTopLeft,
          destinationTopRight,
          destinationBottomLeft
        ]
      );

      // 右上・右下・左下
      drawImageTriangle(
        context,
        part.image,
        [
          sourceTopRight,
          sourceBottomRight,
          sourceBottomLeft
        ],
        [
          destinationTopRight,
          destinationBottomRight,
          destinationBottomLeft
        ]
      );
    }
  }
}

function drawFallbackPart(state, context, part) {
  const { width, height } = getPartSize(part);
  const scale = state.zoom || 1;

  const centerX =
    ((part.x || 0) + width / 2) * scale +
    (state.panX || 0);

  const centerY =
    ((part.y || 0) + height / 2) * scale +
    (state.panY || 0);

  context.save();
  context.translate(centerX, centerY);
  context.rotate((part.rotation || 0) * Math.PI / 180);
  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

  context.drawImage(
    part.image,
    -width * scale / 2,
    -height * scale / 2,
    width * scale,
    height * scale
  );

  context.restore();
}

function drawMeshImage(state, context, part, mesh) {
  for (const triangle of mesh.triangles) {
    const indices = triangle.vertices;

    if (!indices || indices.length !== 3) continue;

    const a = mesh.vertices[indices[0]];
    const b = mesh.vertices[indices[1]];
    const c = mesh.vertices[indices[2]];

    if (!a || !b || !c) continue;

    const sourceWidth =
      part.image.naturalWidth ||
      part.image.width;

    const sourceHeight =
      part.image.naturalHeight ||
      part.image.height;

    const source = [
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
    ];

    const destination = [
      partPointToScreen(state, part, a.x, a.y),
      partPointToScreen(state, part, b.x, b.y),
      partPointToScreen(state, part, c.x, c.y)
    ];

    drawImageTriangle(
      context,
      part.image,
      source,
      destination
    );
  }
}

function drawImageTriangle(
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

  if (Math.abs(denominator) < 0.000001) return;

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

  context.beginPath();
  context.moveTo(d0.x, d0.y);
  context.lineTo(d1.x, d1.y);
  context.lineTo(d2.x, d2.y);
  context.closePath();
  context.clip();

  context.transform(A, C, B, D, E, F);
  context.drawImage(image, 0, 0);

  context.restore();
}

function drawMeshes(state, context) {
  if (!state.meshes) return;

  context.save();

  for (const mesh of state.meshes) {
    if (mesh.visible === false) continue;

    const part = state.parts.find(
      item => item.id === mesh.partId
    );

    if (!part || !part.visible || !part.image) continue;

    // デフォーマが画像を変形している場合は
    // その格子を優先して表示する
    if (getWarpDeformer(state, part.id)) continue;

    const vertices = mesh.vertices || [];
    const triangles = mesh.triangles || [];

    context.strokeStyle = "#44e5ff";
    context.lineWidth = 1.5;
    context.beginPath();

    for (const triangle of triangles) {
      const indices = triangle.vertices;

      if (!indices || indices.length !== 3) continue;

      const a = vertices[indices[0]];
      const b = vertices[indices[1]];
      const c = vertices[indices[2]];

      if (!a || !b || !c) continue;

      const pa = partPointToScreen(state, part, a.x, a.y);
      const pb = partPointToScreen(state, part, b.x, b.y);
      const pc = partPointToScreen(state, part, c.x, c.y);

      context.moveTo(pa.x, pa.y);
      context.lineTo(pb.x, pb.y);
      context.lineTo(pc.x, pc.y);
      context.closePath();
    }

    context.stroke();

    for (const vertex of vertices) {
      const point = partPointToScreen(
        state,
        part,
        vertex.x,
        vertex.y
      );

      context.beginPath();
      context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
      context.fillStyle = "#ffffff";
      context.fill();
      context.strokeStyle = "#8b5cf6";
      context.lineWidth = 1.5;
      context.stroke();
    }
  }

  context.restore();
}

function drawSelection(state, context) {
  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, width, height),
    partPointToScreen(state, part, 0, height)
  ];

  context.save();
  context.strokeStyle = "#a78bfa";
  context.lineWidth = 2;
  context.setLineDash([6, 4]);
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length; i++) {
    context.lineTo(points[i].x, points[i].y);
  }

  context.closePath();
  context.stroke();
  context.restore();
}

function drawResizeHandles(state, context) {
  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);
  const handleSize = 12;

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, 0, height),
    partPointToScreen(state, part, width, height)
  ];

  context.save();
  context.fillStyle = "#ffffff";
  context.strokeStyle = "#8b5cf6";
  context.lineWidth = 2;

  for (const point of points) {
    context.beginPath();
    context.rect(
      point.x - handleSize / 2,
      point.y - handleSize / 2,
      handleSize,
      handleSize
    );
    context.fill();
    context.stroke();
  }

  context.restore();
}

function drawDeformers(state, context) {
  const deformers = state.deformers || [];
  const selectedId =
    state.deformerManager?.selectedDeformerId;

  for (const deformer of deformers) {
    if (deformer.visible === false || !deformer.warp) continue;
    if (deformer.id !== selectedId) continue;

    const part = state.parts.find(
      item => item.id === deformer.partId
    );

    if (!part || !part.visible) continue;

    const warp = deformer.warp;
    const columns = warp.columns;
    const rows = warp.rows;

    if (!columns || !rows) continue;

    const offsetX =
      (deformer.x || 0) - (part.x || 0);

    const offsetY =
      (deformer.y || 0) - (part.y || 0);

    const toScreen = vertex =>
      partPointToScreen(
        state,
        part,
        offsetX + vertex.x,
        offsetY + vertex.y
      );

    context.save();

    context.strokeStyle = "#ffb347";
    context.lineWidth = 2;

    // 横方向の格子
    for (let row = 0; row <= rows; row++) {
      context.beginPath();

      for (let column = 0; column <= columns; column++) {
        const index =
          row * (columns + 1) + column;

        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);

        if (column === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    // 縦方向の格子
    for (let column = 0; column <= columns; column++) {
      context.beginPath();

      for (let row = 0; row <= rows; row++) {
        const index =
          row * (columns + 1) + column;

        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);

        if (row === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    // 頂点
    for (const vertex of warp.vertices) {
      const point = toScreen(vertex);

      context.beginPath();
      context.arc(point.x, point.y, 6, 0, Math.PI * 2);

      context.fillStyle = vertex.locked
        ? "#888888"
        : "#ffffff";

      context.fill();

      context.strokeStyle = "#ff8c42";
      context.lineWidth = 2;
      context.stroke();
    }

    context.restore();
  }
}
