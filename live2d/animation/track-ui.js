
import { getSelectedAnimation } from "./animation-manager.js";

import {
  getAllTracks,
  renameTrack,
  removeTrack,
  setTrackEnabled,
  clearTrackKeyframes
} from "./animation-track.js";

import { recordHistory } from "../core/history-manager.js";

export function initializeTrackUI(state, parent) {
  if (!parent) return null;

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
  heading.style.margin = "0 0 10px";

  const list = document.createElement("div");
  list.id = "trackManagementList";

  panel.append(heading, list);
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
      background: "#34384b"
    });

    return button;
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

    tracks.forEach(track => {
      const row = document.createElement("div");

      Object.assign(row.style, {
        padding: "9px",
        marginBottom: "7px",
        borderRadius: "6px",
        background: "#2b3040",
        opacity: track.enabled === false ? "0.55" : "1"
      });

      const title = document.createElement("div");
      title.textContent = track.name || "名称未設定";
      title.style.fontWeight = "bold";
      title.style.marginBottom = "6px";

      const info = document.createElement("div");

      const target = track.targetType === "part"
        ? `${track.partId} / ${track.property}`
        : `パラメータ: ${track.parameterId}`;

      info.textContent =
        `${target} ・ ${track.keyframes?.length || 0} キーフレーム`;

      info.style.fontSize = "12px";
      info.style.color = "#b9bfd0";
      info.style.marginBottom = "6px";

      const enabledLabel = document.createElement("label");
      enabledLabel.style.display = "inline-flex";
      enabledLabel.style.alignItems = "center";
      enabledLabel.style.gap = "5px";
      enabledLabel.style.marginRight = "5px";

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
        title,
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
