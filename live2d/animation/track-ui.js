
import { getSelectedAnimation } from "./animation-manager.js?v=10100";

import {
  getAllTracks,
  renameTrack,
  removeTrack,
  setTrackEnabled,
  clearTrackKeyframes,
  reorderTrack
} from "./animation-track.js?v=10100";

import { recordHistory } from "../core/history-manager.js?v=10100";

export function initializeTrackUI(state, parent) {
  if (!parent) return null;

  document.getElementById("trackManagementPanel")?.remove();

  const panel = document.createElement("div");
  panel.id = "trackManagementPanel";

  Object.assign(panel.style, {
    width: "100%",
    marginTop: "12px",
    padding: "10px",
    borderRadius: "8px",
    background: "#202331",
    color: "#fff",
    boxSizing: "border-box"
  });

  const heading = document.createElement("h3");
  heading.textContent = "トラック管理";
  heading.style.margin = "0 0 5px";

  const hint = document.createElement("div");
  hint.textContent = "≡ のつまみを上下にドラッグして順番を変更";
  Object.assign(hint.style, {
    fontSize: "12px",
    color: "#aeb6ca",
    marginBottom: "10px"
  });

  const list = document.createElement("div");
  list.id = "trackManagementList";

  panel.append(heading, hint, list);
  parent.appendChild(panel);

  function makeButton(label, action) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);

    Object.assign(button.style, {
      padding: "6px 9px",
      margin: "3px",
      borderRadius: "5px",
      border: "1px solid #666",
      color: "#fff",
      background: "#34384b",
      touchAction: "manipulation"
    });

    return button;
  }

  let dragState = null;

  function finishReorder() {
    if (!dragState) return;

    const { trackId, targetIndex, row, handle } = dragState;

    handle.releasePointerCapture?.(dragState.pointerId);

    row.style.opacity = "1";
    row.style.outline = "none";

    dragState = null;

    if (targetIndex === null) return;

    const animation = getSelectedAnimation(state);
    if (!animation) return;

    const tracks = getAllTracks(state, animation.id);
    const oldIndex = tracks.findIndex(
      track => track.id === trackId
    );

    if (oldIndex === -1 || oldIndex === targetIndex) return;

    recordHistory(state);

    const success = reorderTrack(
      state,
      animation.id,
      trackId,
      targetIndex
    );

    if (!success) return;

    recordHistory(state);

    state.project.modified = true;
    state.requestTimelineRender?.();
    refresh();
  }

  function refresh() {
    list.replaceChildren();

    const animation = getSelectedAnimation(state);

    if (!animation) {
      list.textContent = "アニメーションがありません";
      return;
    }

    const tracks = getAllTracks(state, animation.id);

    if (tracks.length === 0) {
      list.textContent = "トラックがありません";
      return;
    }

    tracks.forEach((track, index) => {
      const row = document.createElement("div");

      row.dataset.trackId = track.id;

      Object.assign(row.style, {
        padding: "9px",
        marginBottom: "7px",
        borderRadius: "6px",
        background: "#2b3040",
        opacity: track.enabled === false ? "0.55" : "1",
        border: "1px solid transparent",
        boxSizing: "border-box"
      });

      const top = document.createElement("div");

      Object.assign(top.style, {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        marginBottom: "6px"
      });

      const handle = document.createElement("button");
      handle.type = "button";
      handle.textContent = "≡";

      Object.assign(handle.style, {
        minWidth: "38px",
        minHeight: "38px",
        border: "1px solid #68718c",
        borderRadius: "6px",
        background: "#34394e",
        color: "#fff",
        fontSize: "21px",
        cursor: "grab",
        touchAction: "none"
      });

      const title = document.createElement("div");
      title.textContent = `${index + 1}. ${track.name || "名称未設定"}`;
      title.style.fontWeight = "bold";
      title.style.flex = "1";

      top.append(handle, title);

      handle.addEventListener("pointerdown", event => {
        if (dragState) return;

        event.preventDefault();
        event.stopPropagation();

        dragState = {
          trackId: track.id,
          startIndex: index,
          targetIndex: index,
          pointerId: event.pointerId,
          row,
          handle
        };

        row.style.opacity = "0.65";
        row.style.outline = "2px solid #a78bfa";

        try {
          handle.setPointerCapture(event.pointerId);
        } catch {}
      });

      handle.addEventListener("pointermove", event => {
        if (
          !dragState ||
          dragState.pointerId !== event.pointerId
        ) {
          return;
        }

        const element = document.elementFromPoint(
          event.clientX,
          event.clientY
        );

        const targetRow = element?.closest?.("[data-track-id]");

        if (!targetRow || !list.contains(targetRow)) return;

        const targetId = targetRow.dataset.trackId;
        const targetIndex = tracks.findIndex(
          item => item.id === targetId
        );

        if (targetIndex < 0) return;

        const rect = targetRow.getBoundingClientRect();
        const after = event.clientY > rect.top + rect.height / 2;

        dragState.targetIndex = Math.max(
          0,
          Math.min(
            tracks.length - 1,
            targetIndex + (after ? 1 : 0)
          )
        );
      });

      handle.addEventListener("pointerup", event => {
        if (
          dragState &&
          dragState.pointerId === event.pointerId
        ) {
          finishReorder();
        }
      });

      handle.addEventListener("pointercancel", finishReorder);

      const info = document.createElement("div");

      const target = track.targetType === "part"
        ? `${track.partId} / ${track.property}`
        : `パラメータ: ${track.parameterId}`;

      info.textContent =
        `${target} ・ ${track.keyframes?.length || 0} キーフレーム`;

      Object.assign(info.style, {
        fontSize: "12px",
        color: "#b9bfd0",
        marginBottom: "6px"
      });

      const enabledLabel = document.createElement("label");

      Object.assign(enabledLabel.style, {
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        marginRight: "5px"
      });

      const enabled = document.createElement("input");
      enabled.type = "checkbox";
      enabled.checked = track.enabled !== false;

      enabled.addEventListener("change", () => {
        recordHistory(state);

        setTrackEnabled(
          state,
          animation.id,
          track.id,
          enabled.checked
        );

        recordHistory(state);

        state.project.modified = true;
        state.requestTimelineRender?.();
        refresh();
      });

      enabledLabel.append(enabled, "有効");

      const renameButton = makeButton("名前変更", () => {
        const name = prompt(
          "トラック名を入力してね",
          track.name || ""
        );

        if (name === null || !name.trim()) return;

        recordHistory(state);

        const success = renameTrack(
          state,
          animation.id,
          track.id,
          name
        );

        if (!success) return;

        recordHistory(state);

        state.project.modified = true;
        state.requestTimelineRender?.();
        refresh();
      });

      const clearButton = makeButton("キー全削除", () => {
        if (!confirm("このトラックのキーフレームを全部削除する？")) {
          return;
        }

        recordHistory(state);

        const success = clearTrackKeyframes(
          state,
          animation.id,
          track.id
        );

        if (!success) return;

        recordHistory(state);

        state.project.modified = true;
        state.requestTimelineRender?.();
        refresh();
      });

      const deleteButton = makeButton("トラック削除", () => {
        if (!confirm("このトラックを削除する？")) {
          return;
        }

        recordHistory(state);

        const success = removeTrack(
          state,
          animation.id,
          track.id
        );

        if (!success) return;

        recordHistory(state);

        state.project.modified = true;
        state.requestTimelineRender?.();
        refresh();
      });

      row.append(
        top,
        info,
        enabledLabel,
        document.createElement("br"),
        renameButton,
        clearButton,
        deleteButton
      );

      list.appendChild(row);
    });
  }

  state.refreshTrackUI = refresh;

  refresh();

  return {
    refresh,
    element: panel
  };
}
