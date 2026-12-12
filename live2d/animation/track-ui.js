
import {
  getSelectedAnimation
} from "./animation-manager.js";

import {
  getAllTracks,
  renameTrack,
  setTrackEnabled,
  clearTrackKeyframes,
  removeTrack
} from "./animation-track.js";

import {
  recordHistory
} from "../core/history-manager.js";

export function initializeTrackUI(state, parent) {
  if (!parent) return;

  const container = document.createElement("div");
  container.id = "trackManagement";
  container.style.display = "flex";
  container.style.flexWrap = "wrap";
  container.style.gap = "6px";
  container.style.alignItems = "center";
  container.style.width = "100%";

  const select = document.createElement("select");
  select.id = "trackSelect";
  select.setAttribute("aria-label", "トラック選択");

  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.textContent = "更新";

  const renameButton = document.createElement("button");
  renameButton.type = "button";
  renameButton.textContent = "名前変更";

  const enabledButton = document.createElement("button");
  enabledButton.type = "button";

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.textContent = "キー全削除";

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.textContent = "トラック削除";

  container.append(
    select,
    refreshButton,
    renameButton,
    enabledButton,
    clearButton,
    deleteButton
  );

  parent.appendChild(container);

  let selectedTrackId = null;

  function getCurrentTrack() {
    const animation = getSelectedAnimation(state);

    if (!animation || !selectedTrackId) return null;

    return getAllTracks(state, animation.id).find(
      track => track.id === selectedTrackId
    ) || null;
  }

  function refresh() {
    const animation = getSelectedAnimation(state);
    const previousId = selectedTrackId;

    select.replaceChildren();

    if (!animation) {
      selectedTrackId = null;
      enabledButton.textContent = "有効／無効";
      return;
    }

    const tracks = getAllTracks(state, animation.id);

    tracks.forEach(track => {
      const option = document.createElement("option");

      option.value = track.id;
      option.textContent =
        `${track.name || track.id}` +
        (track.enabled === false ? "（無効）" : "");

      select.appendChild(option);
    });

    const stillExists = tracks.some(
      track => track.id === previousId
    );

    selectedTrackId = stillExists
      ? previousId
      : tracks[0]?.id || null;

    select.value = selectedTrackId || "";

    const track = getCurrentTrack();

    enabledButton.textContent =
      track?.enabled === false ? "有効にする" : "無効にする";

    const hasTracks = tracks.length > 0;

    renameButton.disabled = !hasTracks;
    enabledButton.disabled = !hasTracks;
    clearButton.disabled = !hasTracks;
    deleteButton.disabled = !hasTracks;
  }

  select.addEventListener("change", () => {
    selectedTrackId = select.value;
    refresh();
  });

  refreshButton.addEventListener("click", refresh);

  renameButton.addEventListener("click", () => {
    const animation = getSelectedAnimation(state);
    const track = getCurrentTrack();

    if (!animation || !track) return;

    const name = prompt(
      "トラック名を入力してね",
      track.name || ""
    );

    if (name === null || !name.trim()) return;

    recordHistory(state);

    if (!renameTrack(
      state,
      animation.id,
      track.id,
      name
    )) {
      return;
    }

    recordHistory(state);
    state.project.modified = true;

    refresh();
    state.requestTimelineRender?.();
  });

  enabledButton.addEventListener("click", () => {
    const animation = getSelectedAnimation(state);
    const track = getCurrentTrack();

    if (!animation || !track) return;

    const nextEnabled = track.enabled === false;

    recordHistory(state);

    if (!setTrackEnabled(
      state,
      animation.id,
      track.id,
      nextEnabled
    )) {
      return;
    }

    recordHistory(state);
    state.project.modified = true;

    refresh();
    state.requestTimelineRender?.();
  });

  clearButton.addEventListener("click", () => {
    const animation = getSelectedAnimation(state);
    const track = getCurrentTrack();

    if (!animation || !track) return;

    if (!track.keyframes?.length) {
      alert("このトラックにはキーフレームがないよ！");
      return;
    }

    if (!confirm("このトラックのキーフレームを全部削除する？")) {
      return;
    }

    recordHistory(state);

    if (!clearTrackKeyframes(
      state,
      animation.id,
      track.id
    )) {
      return;
    }

    recordHistory(state);
    state.project.modified = true;

    refresh();
    state.requestTimelineRender?.();
  });

  deleteButton.addEventListener("click", () => {
    const animation = getSelectedAnimation(state);
    const track = getCurrentTrack();

    if (!animation || !track) return;

    if (!confirm(`「${track.name}」を削除する？`)) {
      return;
    }

    recordHistory(state);

    if (!removeTrack(
      state,
      animation.id,
      track.id
    )) {
      return;
    }

    recordHistory(state);
    state.project.modified = true;

    selectedTrackId = null;

    refresh();
    state.requestTimelineRender?.();
  });

  state.refreshTrackUI = refresh;

  refresh();
}
