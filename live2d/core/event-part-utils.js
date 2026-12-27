
import {
  candidatesAt,
  cycleCandidate
} from "../ui/part-select.js?v=10100";

// ========================================
// パーツ選択処理
// ========================================

export function createPartPicker(state) {
  let lastTap = {
    x: -9999,
    y: -9999,
    time: 0
  };

  return function pickPartAt(point, zoom, tool) {
    const candidates = candidatesAt(
      state,
      point,
      zoom,
      {
        includeLocked: tool !== "select"
      }
    );

    if (!candidates.length) return null;

    const now = Date.now();

    const sameSpot =
      Math.hypot(
        point.x - lastTap.x,
        point.y - lastTap.y
      ) <= 28 &&
      now - lastTap.time <= 3000;

    lastTap = {
      x: point.x,
      y: point.y,
      time: now
    };

    if (
      tool === "select" &&
      candidates.length > 1 &&
      sameSpot
    ) {
      const picked = cycleCandidate(
        candidates,
        state.selectedPartId
      );

      state.partSelectToast?.(
        `${picked.part.name || "パーツ"} ${picked.index + 1}/${picked.total}` +
        "（もう一度タップで次のパーツ）"
      );

      return picked.part;
    }

    if (
      tool === "select" &&
      candidates.length > 1
    ) {
      state.partSelectToast?.(
        `${candidates[0].name || "パーツ"} 1/${candidates.length}` +
        "（もう一度タップで奥のパーツ）"
      );
    }

    return candidates[0];
  };
}

// ========================================
// 親子パーツをまとめて移動
// ========================================

export function movePartHierarchy(
  state,
  partId,
  dx,
  dy
) {
  const visited = new Set();

  function moveRecursive(id) {
    if (visited.has(id)) return;

    visited.add(id);

    const part = state.parts.find(
      item => item.id === id
    );

    if (!part) return;

    part.x = (part.x || 0) + dx;
    part.y = (part.y || 0) + dy;

    state.deformers
      ?.filter(deformer => deformer.partId === id)
      .forEach(deformer => {
        deformer.x = (deformer.x || 0) + dx;
        deformer.y = (deformer.y || 0) + dy;
      });

    if (!state.soloLock) {
      state.parts
        .filter(item => item.parentId === id)
        .forEach(child => {
          moveRecursive(child.id);
        });
    }
  }

  moveRecursive(partId);
}

// ========================================
// 三角形の内外判定
// ========================================

export function isPointInTriangle(
  px,
  py,
  a,
  b,
  c
) {
  const cross = (p1, p2, p3) =>
    (p2.x - p1.x) * (p3.y - p1.y) -
    (p2.y - p1.y) * (p3.x - p1.x);

  const point = {
    x: px,
    y: py
  };

  const d1 = cross(a, b, point);
  const d2 = cross(b, c, point);
  const d3 = cross(c, a, point);

  const negative =
    d1 < 0 || d2 < 0 || d3 < 0;

  const positive =
    d1 > 0 || d2 > 0 || d3 > 0;

  return !(negative && positive);
}
