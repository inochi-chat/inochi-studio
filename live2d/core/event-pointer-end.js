
export function handlePointerEnd(
  event,
  {
    state,
    interaction,
    finishPainting,
    finishMasking,
    finishHistoryGesture,
    render
  }
) {
  interaction.pointers.delete(event.pointerId);

  // 2本指操作の終了
  if (interaction.pinching) {
    if (interaction.pointers.size < 2) {
      interaction.pinching = false;
      interaction.pointerId = null;
      interaction.dragging = false;
    }

    return;
  }

  // 操作中のポインター以外は無視
  if (interaction.pointerId !== event.pointerId) {
    return;
  }

  // 描画・マスク・履歴を終了
  finishPainting();
  finishMasking();
  finishHistoryGesture();

  // ドラッグ状態をリセット
  interaction.dragging = false;
  interaction.draggingPart = false;
  interaction.resizingPart = false;
  interaction.rotatingPart = false;

  // デフォーマ操作をリセット
  interaction.draggingWarp = false;
  interaction.warpDeformerId = null;
  interaction.warpVertexIndex = null;

  interaction.pointerId = null;

  // メッシュ操作を終了
  if (state.meshEditor) {
    state.meshEditor.dragging = false;
  }

  // UIを更新
  state.refreshPartList?.();
  state.refreshDeformerList?.();
  state.refreshPaintUI?.();

  render();
}
