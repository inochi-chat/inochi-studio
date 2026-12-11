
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
  const scale = state.zoom || 1;

  context.save();

  for (const part of state.parts) {
    if (!part.visible || !part.image) continue;

    const width = part.width || part.image.naturalWidth || part.image.width;
    const height = part.height || part.image.naturalHeight || part.image.height;

    const x = (part.x || 0) * scale + state.panX;
    const y = (part.y || 0) * scale + state.panY;

    const mesh = state.meshes?.find(
      item => item.partId === part.id
    );

        // メッシュがない場合はパーツの変形を反映して描画
    if (!mesh || !mesh.vertices?.length || !mesh.triangles?.length) {
      const drawWidth = width * scale;
      const drawHeight = height * scale;

      const centerX = x + drawWidth / 2;
      const centerY = y + drawHeight / 2;

      context.save();

      context.globalAlpha = Math.max(
        0,
        Math.min(1, part.opacity ?? 1)
      );

      context.translate(centerX, centerY);

      context.rotate(
        (part.rotation || 0) * Math.PI / 180
      );

      context.scale(
        part.scaleX ?? 1,
        part.scaleY ?? 1
      );

      context.drawImage(
        part.image,
        -drawWidth / 2,
        -drawHeight / 2,
        drawWidth,
        drawHeight
      );

      context.restore();

      continue;
    }

    // 頂点が元の位置から動いていない場合は通常描画
    const isUndeformed = mesh.vertices.every(vertex =>
      Math.abs(vertex.x - vertex.originalX) < 0.001 &&
      Math.abs(vertex.y - vertex.originalY) < 0.001
    );

    if (isUndeformed) {
      context.drawImage(
        part.image,
        x,
        y,
        width * scale,
        height * scale
      );
      continue;
    }

    // 頂点が動いた場合だけ三角形変形描画
    for (const triangle of mesh.triangles) {
      const indices = triangle.vertices;

      if (!indices || indices.length !== 3) continue;

      const a = mesh.vertices[indices[0]];
      const b = mesh.vertices[indices[1]];
      const c = mesh.vertices[indices[2]];

      if (!a || !b || !c) continue;

      const sourceWidth =
        part.image.naturalWidth || part.image.width;

      const sourceHeight =
        part.image.naturalHeight || part.image.height;

      const source = [
        { x: a.u * sourceWidth, y: a.v * sourceHeight },
        { x: b.u * sourceWidth, y: b.v * sourceHeight },
        { x: c.u * sourceWidth, y: c.v * sourceHeight }
      ];

      const destination = [
        {
          x: x + a.x * scale,
          y: y + a.y * scale
        },
        {
          x: x + b.x * scale,
          y: y + b.y * scale
        },
        {
          x: x + c.x * scale,
          y: y + c.y * scale
        }
      ];

      drawImageTriangle(
        context,
        part.image,
        source,
        destination
      );
    }
  }

  context.restore();
}

function drawImageTriangle(context, image, source, destination) {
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

  if (!part || !part.image) return;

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

  if (!part || !part.image) return;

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
