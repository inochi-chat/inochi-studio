
import {
  downloadProjectFile,
  readProjectFile
} from "./project-serializer.js?v=11700";

export function initializeProjectControls(
  state,
  renderParameterUI,
  initializeHistory
) {
  const saveButton = document.getElementById("saveButton");
  const exportButton = document.getElementById("exportButton");

  if (!saveButton) {
    console.warn("保存ボタンが見つかりません");
    return;
  }

  const buttonArea = saveButton.parentElement;

  if (!buttonArea) return;

  let loadButton = document.getElementById("loadProjectButton");

  if (!loadButton) {
    loadButton = document.createElement("button");
    loadButton.id = "loadProjectButton";
    loadButton.type = "button";
    loadButton.textContent = "読み込み";
    loadButton.className = saveButton.className;

    if (exportButton && exportButton.parentElement === buttonArea) {
      buttonArea.insertBefore(loadButton, exportButton);
    } else {
      buttonArea.appendChild(loadButton);
    }
  }

  const fileInput = document.createElement("input");

  fileInput.type = "file";
  fileInput.accept = ".json,.inochi.json,application/json";
  fileInput.hidden = true;

  document.body.appendChild(fileInput);

  saveButton.addEventListener("click", () => {
    try {
      downloadProjectFile(state);
      alert("プロジェクトを保存したよ！");
    } catch (error) {
      console.error(error);
      alert("保存に失敗しました: " + error.message);
    }
  });

  loadButton.addEventListener("click", () => {
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];

    if (!file) return;

    try {
      await readProjectFile(state, file);

      state.refreshDeformerList?.();
      state.refreshPartList?.();
      state.refreshPaintUI?.();

      renderParameterUI(state);

      state.requestRender?.();
      state.requestTimelineRender?.();

      state.refreshAnimationSelect?.();
      state.refreshTrackUI?.();

      initializeHistory(state);

      alert("プロジェクトを読み込んだよ！");
    } catch (error) {
      console.error(error);
      alert("読み込みに失敗しました: " + error.message);
    }

    fileInput.value = "";
  });
}
