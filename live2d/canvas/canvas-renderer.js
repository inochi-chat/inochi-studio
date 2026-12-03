
export function renderCanvas(state) {
  const canvas = state.canvas;
  const context = state.context;

  if (!canvas || !context) {
    return;
  }

  const width = state.canvasWidth || canvas.clientWidth;
  const height = state.canvasHeight || canvas.clientHeight;

  // キャンバスをクリア
  context.clearRect(0, 0, width, height);

  // 背景
  drawBackground(context, width, height);

  // グリッド
  if (state.gridEnabled) {
    drawGrid(state, context, width, height);
  }

  // 画像・パーツ
  drawParts(state, context);

  // メッシュ
  drawMeshes(state, context);
  
  // 選択中パーツ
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
  const gridSize = 24 * state.zoom;

  if (gridSize < 4) {
    return;
  }

  const offsetX = width / 2 + state.panX;
  const offsetY = height / 2 + state.panY;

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

function drawParts(state, context) {
  context.save();

  for (const part of state.parts) {
    if (!part.visible || !part.image) continue;

    const scale = state.zoom || 1;

    const x = (part.x || 0) * scale + state.panX;
    const y = (part.y || 0) * scale + state.panY;

    const width = (part.width || part.image.width) * scale;
    const height = (part.height || part.image.height) * scale;

    const mesh = state.meshes?.find(
      item => item.partId === part.id
    );

    // メッシュがない場合は通常描画
    if (!mesh || !mesh.vertices?.length || !mesh.triangles?.length) {
      context.drawImage(
        part.image,
        x,
        y,
        width,
        height
      );
      continue;
    }

    // メッシュの三角形ごとに画像を描画
    for (const triangle of mesh.triangles) {
      const [ia, ib, ic] = triangle.vertices;

      const a = mesh.vertices[ia];
      const b = mesh.vertices[ib];
      const c = mesh.vertices[ic];

      if (!a || !b || !c) continue;

      const sourceWidth = part.image.naturalWidth || part.image.width;
      const sourceHeight = part.image.naturalHeight || part.image.height;

      const ax = a.x * scale + x;
      const ay = a.y * scale + y;

      const bx = b.x * scale + x;
      const by = b.y * scale + y;

      const cx = c.x * scale + x;
      const cy = c.y * scale + y;

      const sx = a.u * sourceWidth;
      const sy = a.v * sourceHeight;

      const sbx = b.u * sourceWidth;
      const sby = b.v * sourceHeight;

      const scx = c.u * sourceWidth;
      const scy = c.v * sourceHeight;

      const denominator =
        sx * (sby - scy) +
        sbx * (scy - sy) +
        scx * (sy - sby);

      if (Math.abs(denominator) < 0.0001) continue;

      const A =
        (ax * (sby - scy) +
          bx * (scy - sy) +
          cx * (sy - sby)) / denominator;

      const C =
        (ay * (sby - scy) +
          by * (scy - sy) +
          cy * (sy - sby)) / denominator;

      const B =
        (ax * (scy - sy) +
          bx * (sy - sby) +
          cx * (sby - scy)) / denominator;

      const D =
        (ay * (scy - sy) +
          by * (sy - sby) +
          cy * (sby - scy)) / denominator;

      const E = ax - A * sx - B * sy;
      const F = ay - C * sx - D * sy;

      context.save();

      context.beginPath();
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
      context.lineTo(cx, cy);
      context.closePath();
      context.clip();

      context.transform(A, C, B, D, E, F);

      context.drawImage(part.image, 0, 0);

      context.restore();
    }
  }

  context.restore();
}

function drawMeshes(state, context) {
  if (!state.meshes) return;

  const scale = state.zoom || 1;

  context.save();

  for (const mesh of state.meshes) {
    if (mesh.visible === false) continue;

    const part = state.parts.find(
      item => item.id === mesh.partId
    );

    if (!part || !part.visible || !part.image) continue;

    const vertices = mesh.vertices || [];
    const triangles = mesh.triangles || [];

    // 三角形の線を描画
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

      const ax = (part.x + a.x) * scale + state.panX;
      const ay = (part.y + a.y) * scale + state.panY;

      const bx = (part.x + b.x) * scale + state.panX;
      const by = (part.y + b.y) * scale + state.panY;

      const cx = (part.x + c.x) * scale + state.panX;
      const cy = (part.y + c.y) * scale + state.panY;

      context.moveTo(ax, ay);
      context.lineTo(bx, by);
      context.lineTo(cx, cy);
      context.closePath();
    }

    context.stroke();

    // 頂点を描画
    for (const vertex of vertices) {
      const x = (part.x + vertex.x) * scale + state.panX;
      const y = (part.y + vertex.y) * scale + state.panY;

      context.beginPath();
      context.arc(x, y, 3.5, 0, Math.PI * 2);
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

  if (!part || !part.image) {
    return;
  }

  const scale = state.zoom || 1;

  const x = (part.x || 0) * scale + state.panX;
  const y = (part.y || 0) * scale + state.panY;

  const width = (part.width || part.image.width) * scale;
  const height = (part.height || part.image.height) * scale;

  context.save();

  context.strokeStyle = "#a78bfa";
  context.lineWidth = 2;
  context.setLineDash([6, 4]);

  context.strokeRect(x, y, width, height);

  context.restore();
}

function drawResizeHandles(state, context) {
  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) {
    return;
  }

  const scale = state.zoom || 1;

  const x = (part.x || 0) * scale + state.panX;
  const y = (part.y || 0) * scale + state.panY;
  const width = (part.width || part.image.width) * scale;
  const height = (part.height || part.image.height) * scale;

  const handleSize = 12;

  const points = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height]
  ];

  context.save();

  context.fillStyle = "#ffffff";
  context.strokeStyle = "#8b5cf6";
  context.lineWidth = 2;

  for (const [px, py] of points) {
    context.beginPath();
    context.rect(
      px - handleSize / 2,
      py - handleSize / 2,
      handleSize,
      handleSize
    );
    context.fill();
    context.stroke();
  }

  context.restore();
}
