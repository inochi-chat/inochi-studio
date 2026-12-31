
import {
  getCanvasPoint,
  getPartSize,
  getPartCenter,
  screenToPaintLocal,
  distance,
  midpoint
} from "./event-coordinates.js?v=10100";

import {
  findNearestWarpVertex
} from "./event-deformer.js?v=10100";

import {
  getOriginalPartPointFromDeformed
} from "../deformers/deformed-geometry.js?v=10100";

import {
  setPaintSettings
} from "../painting/paint-manager.js?v=10100";

// ?v=8900: 複数選択の土台
import {
  isMultiSelectMode,
  toggleMultiSelected,
  refreshMultiSelectBar
} from "../parts/part-multiselect.js?v=10100";

// ?v=9000: グループ選択中はメンバーをドラッグでまとめて移動
import {
  getSelectedMoveGroup
} from "../parts/part-move-groups.js?v=10100";

export function handlePointerDown(
  event,
  {
    state,
    canvas,
    interaction,
    render,
    updateBrushCursor,
    finishPainting,
    finishMasking,
    finishHistoryGesture,
    beginHistoryGesture,
    fillPartArea,
    beginMaskStroke,
    beginPaintStroke,
    findVertexAt,
    selectVertex,
    selectTriangle,
    isPointInTriangle,
    pickPartAt,
    selectPart
  }
) {
  if (event.button !== 0) return;

  const point = getCanvasPoint(event, canvas);

  updateBrushCursor(point);
  render();

  interaction.pointers.set(event.pointerId, point);

  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {}

  // 2本指ズーム開始
  if (interaction.pointers.size === 2) {
    finishPainting();
    finishMasking();
    finishHistoryGesture();

    interaction.draggingWarp = false;
    interaction.warpDeformerId = null;
    interaction.warpVertexIndex = null;
    interaction.draggingBone = false;
    interaction.boneId = null;
    interaction.boneJoint = null;
    // Stage 4: 2本目が入ったら未確定の手動ウェイトストロークは破棄
    // （差分方式のため実データは無変更。古いbone-uiでも落ちない）。
    if (interaction.weightPainting) {
      interaction.weightPainting = false;
      try { state.cancelBoneWeightBrush?.(); } catch {}
    }
    // 最小修正: 2本目が入ったら未確定の配置タップはキャンセル。
    interaction.pendingBoneTap = null;

    if (state.meshEditor) {
      state.meshEditor.dragging = false;
    }

    const points = [...interaction.pointers.values()];
    const middle = midpoint(points[0], points[1]);

    interaction.pinching = true;
    interaction.dragging = false;
    interaction.draggingPart = false;
    interaction.draggingMoveGroupId = null;
    interaction.resizingPart = false;
    interaction.rotatingPart = false;
    interaction.pointerId = null;

    interaction.pinchStartDistance = Math.max(
      distance(points[0], points[1]),
      1
    );

    interaction.pinchStartZoom = state.zoom || 1;

    interaction.pinchAnchorX =
      (middle.x - (state.panX || 0)) /
      interaction.pinchStartZoom;

    interaction.pinchAnchorY =
      (middle.y - (state.panY || 0)) /
      interaction.pinchStartZoom;

    return;
  }

  if (interaction.pointers.size > 1) return;

  const zoom = state.zoom || 1;

  const activeButton = document.querySelector(
    ".tool-button.active"
  );

  const brushButton = document.querySelector(
    '.tool-button[data-tool="brush"]'
  );

  const tool =
    state.activeTool === "brush" ||
    brushButton?.classList.contains("active")
      ? "brush"
      : activeButton?.dataset.tool ||
        state.activeTool ||
        "select";

  state.activeTool = tool;

  interaction.pointerId = event.pointerId;
  interaction.lastX = event.clientX;
  interaction.lastY = event.clientY;

  // ?v=8900: 複数選択モードでは、選択系ツールのタップで
  // パーツを複数選択に入れる/外す（移動・回転・拡縮はしない）。
  // ブラシ・マスク等の描画系ツールは今までどおり邪魔しない。
  // 重なったパーツは同じ場所の再タップで候補が切り替わる
  // 既存の仕組み (pickPartAt) をそのまま使う。
  // 空白タップは下の通常処理に任せてキャンバス移動できる
  // （選択は消えない）。
  if (
    isMultiSelectMode(state) &&
    ["select", "move", "rotate", "scale"].includes(tool)
  ) {
    const hitPart = pickPartAt(point, zoom, tool);

    if (hitPart) {
      event.preventDefault();

      const added = toggleMultiSelected(state, hitPart.id);
      if (added) {
        selectPart(state, hitPart.id);
        state.onPartSelected?.(hitPart);
        state.refreshPaintUI?.();
      }

      refreshMultiSelectBar(state);
      state.refreshPartList?.();

      interaction.pointerId = null;
      interaction.dragging = false;
      interaction.draggingPart = false;
      interaction.resizingPart = false;
      interaction.rotatingPart = false;

      render();
      return;
    }
  }

  // スポイト
  if (tool === "eyedropper") {
    event.preventDefault();

    const rect = canvas.getBoundingClientRect();

    const pixelX = Math.floor(
      point.x * canvas.width / rect.width
    );

    const pixelY = Math.floor(
      point.y * canvas.height / rect.height
    );

    if (
      pixelX < 0 ||
      pixelY < 0 ||
      pixelX >= canvas.width ||
      pixelY >= canvas.height
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    try {
      const context = state.context ||
        canvas.getContext("2d", {
          willReadFrequently: true
        });

      if (!context) {
        throw new Error("Canvas context not found");
      }

      const pixel = context.getImageData(
        pixelX,
        pixelY,
        1,
        1
      ).data;

      if (pixel[3] === 0) {
        state.editorStatus &&
          (state.editorStatus.textContent =
            "透明な場所からは色を取得できません");

        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const hex = "#" +
        [pixel[0], pixel[1], pixel[2]]
          .map(value =>
            value.toString(16).padStart(2, "0")
          )
          .join("");

      setPaintSettings(state, {
        color: hex,
        eraser: false
      });

      // スポイト後はブラシへ戻す
      state.activeTool = "brush";

      document.querySelectorAll(".tool-button").forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.tool === "brush"
        );
      });

      state.refreshPaintUI?.();
      state.refreshPaletteUI?.();

      if (state.editorStatus) {
        state.editorStatus.textContent =
          `スポイトで ${hex} を取得しました`;
      }

    } catch (error) {
      console.error("スポイトで色を取得できませんでした:", error);

      if (state.editorStatus) {
        state.editorStatus.textContent =
          "色を取得できませんでした";
      }
    }

    interaction.pointerId = null;
    interaction.dragging = false;

    render();
    return;
  }

  // バケツ塗りつぶし
  if (tool === "fill") {
    event.preventDefault();

    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (
      !part ||
      !part.visible ||
      part.locked ||
      !part.image
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    const local = screenToPaintLocal(point, part, state);
    const size = getPartSize(part);

    if (
      local.x < 0 ||
      local.y < 0 ||
      local.x >= size.width ||
      local.y >= size.height
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    fillPartArea(
      state,
      part.id,
      local,
      state.fillTolerance ?? 32
    );

    interaction.pointerId = null;
    interaction.dragging = false;

    state.refreshPaintUI?.();
    render();
    return;
  }

    // マスク描画
  if (tool === "mask") {
    event.preventDefault();

    // まずタップ位置のパーツを調べる
    const hitPart = pickPartAt(point, zoom, tool);

    // 別のパーツをタップした場合は選択だけ行う
    // 描画は次の操作から開始する
    if (
      hitPart &&
      hitPart.id !== state.selectedPartId
    ) {
      selectPart(state, hitPart.id);

      state.refreshPartList?.();
      state.onPartSelected?.(hitPart);
      state.refreshPaintUI?.();
      state.refreshMaskUI?.();

      interaction.pointerId = null;
      interaction.dragging = false;
      interaction.masking = false;

      render();
      return;
    }

    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (
      !part ||
      !part.visible ||
      part.locked ||
      !part.image
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    const local = screenToPaintLocal(point, part, state);
    const size = getPartSize(part);

    if (
      local.x < 0 ||
      local.y < 0 ||
      local.x > size.width ||
      local.y > size.height
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    const started = beginMaskStroke(
      state,
      part.id,
      local
    );

    if (started) {
      interaction.masking = true;
      interaction.maskPartId = part.id;
      interaction.dragging = true;
    } else {
      interaction.pointerId = null;
      interaction.dragging = false;
    }

    render();
    return;
  }

  // ブラシ描画
  if (tool === "brush") {
    event.preventDefault();

    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (
      !part ||
      !part.visible ||
      part.locked ||
      !part.image
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    const local = screenToPaintLocal(point, part, state);
    const size = getPartSize(part);

    if (
      local.x < 0 ||
      local.y < 0 ||
      local.x > size.width ||
      local.y > size.height
    ) {
      interaction.pointerId = null;
      interaction.dragging = false;
      return;
    }

    const started = beginPaintStroke(
      state,
      part.id,
      {
        ...local,
        pressure: event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 1
      }
    );

    if (started) {
      interaction.painting = true;
      interaction.paintPartId = part.id;
      interaction.dragging = true;
    } else {
      interaction.pointerId = null;
      interaction.dragging = false;
    }

    render();
    return;
  }

  // ボーン Stage 1: 骨の配置タップ・選択・関節ドラッグ開始
  if (tool === "bone") {
    // Stage 4: 手動ウェイトブラシON時は骨選択・配置・空白パンより
    // 塗りを優先する（骨の上でも塗れる。対象骨切替はパネル一覧）。
    // 入口が無い古いbone-uiキャッシュでは従来動作に落とす。
    let weightBrushActive = false;
    try { weightBrushActive = state.isBoneWeightBrushActive?.() === true; }
    catch { weightBrushActive = false; }
    if (weightBrushActive) {
      event.preventDefault();
      const worldX = (point.x - (state.panX || 0)) / zoom;
      const worldY = (point.y - (state.panY || 0)) / zoom;
      let result = null;
      try {
        result = state.beginBoneWeightBrush?.({
          screenX: point.x, screenY: point.y, worldX, worldY
        });
      } catch { result = null; }
      if (result?.handled) {
        interaction.weightPainting = true;
        interaction.dragging = true;
        interaction.pendingBoneTap = null;
        interaction.pendingBlankPan = null;
      } else {
        // 開始できなかった理由はbone-ui側で表示済み。骨選択へは落とさない。
        interaction.weightPainting = false;
        interaction.dragging = false;
      }
      render();
      return;
    }
    // 最小修正: 配置の確定は pointerup（移動6px未満のタップのみ）。
    // pointerdown では候補を記録するだけにして、ピンチ開始・空白パンで
    // 意図しない骨が作られないようにする。確定処理は event-manager。
    if (state.isBonePlacing?.()) {
      interaction.pendingBoneTap = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY
      };
      interaction.dragging = false;
      render();
      return;
    }
    const worldX = (point.x - (state.panX || 0)) / zoom;
    const worldY = (point.y - (state.panY || 0)) / zoom;
    beginHistoryGesture();
    const result = state.handleBonePointerDown?.(worldX, worldY)
      || { handled: false, mutated: false };
    if (result.dragBoneId) {
      interaction.draggingBone = true;
      interaction.boneId = result.dragBoneId;
      interaction.boneJoint = result.dragJoint;
      interaction.dragging = true;
    } else {
      finishHistoryGesture();
      interaction.dragging = false;
      if (!result.handled) {
        // 空白タップ: パーツ選択へ落とさず、空白ドラッグ＝パンに任せる
        interaction.pointerId = null;
      }
    }
    render();
    return;
  }

  // デフォーマ頂点選択
  if (tool === "deform") {
    const deformer = state.deformers?.find(
      item =>
        item.id === state.deformerManager?.selectedDeformerId
    );

    const part = deformer && state.parts.find(
      item => item.id === deformer.partId
    );

    if (
      !deformer ||
      !part ||
      (state.soloLock && part.id !== state.selectedPartId) ||
      !part.visible ||
      !deformer.visible ||
      deformer.locked ||
      part.locked ||
      !deformer.warp
    ) {
      interaction.pointerId = null;
      return;
    }

    const nearestIndex = findNearestWarpVertex(
      state,
      deformer,
      part,
      point,
      18
    );

    if (nearestIndex === -1) {
      interaction.pointerId = null;
      return;
    }

    beginHistoryGesture();

    interaction.draggingWarp = true;
    interaction.warpDeformerId = deformer.id;
    interaction.warpVertexIndex = nearestIndex;
    interaction.dragging = true;

    render();
    return;
  }

  // メッシュ編集 (対象は常に選択パーツへ同期、パンへ落とさない)
  if (tool === "mesh") {
    let mesh = (state.meshes || []).find(
      item => item.partId === state.selectedPartId
    );
    if (mesh && state.meshManager) {
      state.meshManager.selectedMeshId = mesh.id;
      if (state.meshEditor) state.meshEditor.enabled = true;
    }
    if (!mesh || !state.meshEditor?.enabled) {
      state.soloLockToast?.("メッシュのあるパーツを選んでね");
      interaction.pointerId = null;
      render();
      return;
    }

    const part = mesh && state.parts.find(
      item => item.id === mesh.partId
    );

    if (
      mesh &&
      part &&
      state.soloLock &&
      part.id !== state.selectedPartId
    ) {
      state.soloLockToast?.(
        "🔒 選択中パーツのメッシュだけ編集できます"
      );

      interaction.pointerId = null;
      return;
    }

    if (mesh && part) {
      const paintLocal = screenToPaintLocal(
        point,
        part,
        state
      );

      const local = getOriginalPartPointFromDeformed(
        state,
        part,
        paintLocal
      );

      if (!local) {
        render();
        return;
      }

      const found = findVertexAt(
        state,
        local.x,
        local.y,
        22 / zoom
      );

      if (found) {
        beginHistoryGesture();
        selectVertex(state, found.index);
        const ed = state.meshEditor;
        if (ed.multiSelect) {
          ed.selectedVertexIndices = ed.selectedVertexIndices?.includes(found.index)
            ? ed.selectedVertexIndices.filter(i => i !== found.index)
            : [...(ed.selectedVertexIndices || []), found.index];
        } else if (!ed.selectedVertexIndices?.includes(found.index)) {
          ed.selectedVertexIndices = [found.index];
        }
        interaction.meshLastLocal = { x: local.x, y: local.y };
        ed.dragging = true;
        interaction.dragging = true;
        render();
        return;
      }

      // 辺選択: 近い辺の両端を選んでドラッグできる
      let bestEdge = null;
      for (const tri of mesh.triangles || []) {
        const vs = tri.vertices;
        for (let e = 0; e < 3; e++) {
          const a = mesh.vertices[vs[e]], b = mesh.vertices[vs[(e + 1) % 3]];
          if (!a || !b) continue;
          const vx = b.x - a.x, vy = b.y - a.y;
          const len2 = vx * vx + vy * vy || 1;
          const t = Math.max(0, Math.min(1, ((local.x - a.x) * vx + (local.y - a.y) * vy) / len2));
          const d = Math.hypot(local.x - (a.x + vx * t), local.y - (a.y + vy * t));
          if (!bestEdge || d < bestEdge.d) bestEdge = { d, a: vs[e], b: vs[(e + 1) % 3] };
        }
      }
      if (bestEdge && bestEdge.d <= 14 / zoom) {
        beginHistoryGesture();
        state.meshEditor.selectedVertexIndices = [bestEdge.a, bestEdge.b];
        state.meshEditor.selectedVertexIndex = bestEdge.a;
        interaction.meshLastLocal = { x: local.x, y: local.y };
        state.meshEditor.dragging = true;
        interaction.dragging = true;
        render();
        return;
      }

      for (const triangle of mesh.triangles || []) {
        const [ia, ib, ic] = triangle.vertices;

        const a = mesh.vertices[ia];
        const b = mesh.vertices[ib];
        const c = mesh.vertices[ic];

        if (!a || !b || !c) continue;

        if (
          isPointInTriangle(
            local.x,
            local.y,
            a,
            b,
            c
          )
        ) {
          // 面選択: 3頂点を選んでそのままドラッグで動かせる
          beginHistoryGesture();
          selectTriangle(state, triangle.id);
          state.meshEditor.selectedVertexIndices = [...triangle.vertices];
          state.meshEditor.selectedVertexIndex = triangle.vertices[0];
          interaction.meshLastLocal = { x: local.x, y: local.y };
          state.meshEditor.dragging = true;
          interaction.dragging = true;
          render();
          return;
        }
      }

      state.meshEditor.selectedTriangleId = null;
      state.meshEditor.selectedVertexIndex = null;
      state.meshEditor.selectedVertexIndices = [];
      render();
      return;
    }
    interaction.pointerId = null;
    render();
    return;
  }

  const selectedPart = state.parts.find(
    item => item.id === state.selectedPartId
  );

  // 選択ツールの四隅ハンドル
  if (
    tool === "select" &&
    selectedPart &&
    selectedPart.visible &&
    selectedPart.image &&
    !selectedPart.locked
  ) {
    const { width, height } = getPartSize(selectedPart);
    const center = getPartCenter(selectedPart);

    const angle =
      (selectedPart.rotation || 0) * Math.PI / 180;

    const corners = [
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
      [-width / 2, height / 2],
      [width / 2, height / 2]
    ];

    const handleIndex = corners.findIndex(
      ([cx, cy]) => {
        const rx =
          cx * Math.cos(angle) -
          cy * Math.sin(angle);

        const ry =
          cx * Math.sin(angle) +
          cy * Math.cos(angle);

        const hx =
          (center.x + rx) * zoom +
          (state.panX || 0);

        const hy =
          (center.y + ry) * zoom +
          (state.panY || 0);

        return (
          Math.abs(point.x - hx) <= 18 &&
          Math.abs(point.y - hy) <= 18
        );
      }
    );

    if (handleIndex !== -1) {
      beginHistoryGesture();

      const opposite = [3, 2, 1, 0][handleIndex];
      const anchor = corners[opposite];

      const rotatedX =
        anchor[0] * Math.cos(angle) -
        anchor[1] * Math.sin(angle);

      const rotatedY =
        anchor[0] * Math.sin(angle) +
        anchor[1] * Math.cos(angle);

      interaction.resizeAnchorX = center.x + rotatedX;
      interaction.resizeAnchorY = center.y + rotatedY;

      interaction.resizingPart = true;
      interaction.dragging = true;

      return;
    }
  }

  // パーツ選択
  const hitPart = pickPartAt(point, zoom, tool);

  if (hitPart) {
    const wasSelected =
      hitPart.id === state.selectedPartId;

    selectPart(state, hitPart.id);

    state.refreshPartList?.();
    state.onPartSelected?.(hitPart);
    state.refreshPaintUI?.();

    // ?v=9000: グループ選択中、選択/移動ツールでメンバーを
    // ドラッグすると全員同じだけ動く（拡大縮小・回転はしない）。
    // 非メンバー・空白は従来どおり個別操作／キャンバス移動。
    const moveGroup = getSelectedMoveGroup(state);
    if (
      moveGroup &&
      (tool === "select" || tool === "move") &&
      moveGroup.memberIds.includes(hitPart.id)
    ) {
      const say = text => {
        if (state.editorStatus) {
          state.editorStatus.textContent = text;
        }
      };
      if (moveGroup.visible === false) {
        say(`「${moveGroup.name}」は非表示中なので動かせません`);
        interaction.dragging = false;
        render();
        return;
      }
      if (hitPart.locked) {
        say("🔒固定中パーツからはグループを動かせません。"
          + "固定していないメンバーをドラッグしてください");
        interaction.dragging = false;
        render();
        return;
      }
      if (state.soloLock) {
        state.soloLockToast?.(
          "🔒選択中だけ編集がONのため、グループ移動はできません");
        interaction.dragging = false;
        render();
        return;
      }
      beginHistoryGesture();
      interaction.dragging = true;
      interaction.draggingPart = false;
      interaction.draggingMoveGroupId = moveGroup.id;
      render();
      return;
    }

    if (tool === "select") {
      interaction.dragging = false;
      render();
      return;
    }

    if (hitPart.locked) {
      interaction.dragging = false;
      render();
      return;
    }

    if (state.soloLock && !wasSelected) {
      interaction.dragging = false;

      state.soloLockToast?.(
        `「${hitPart.name || "パーツ"}」を選択しました。もう一度ドラッグで動きます`
      );

      render();
      return;
    }

    // パーツ移動
    if (tool === "move") {
      beginHistoryGesture();

      interaction.dragging = true;
      interaction.draggingPart = true;

      render();
      return;
    }

    // パーツ回転
    if (tool === "rotate") {
      beginHistoryGesture();

      const center = getPartCenter(hitPart);

      const worldX =
        (point.x - (state.panX || 0)) / zoom;

      const worldY =
        (point.y - (state.panY || 0)) / zoom;

      interaction.rotateStartAngle = Math.atan2(
        worldY - center.y,
        worldX - center.x
      );

      interaction.rotateStartValue =
        hitPart.rotation || 0;

      interaction.rotatingPart = true;
      interaction.dragging = true;

      render();
      return;
    }

    render();
    return;
  }

  // 空白部分はキャンバス移動
  interaction.dragging = true;
  interaction.draggingPart = false;
  interaction.resizingPart = false;
  interaction.rotatingPart = false;
}
