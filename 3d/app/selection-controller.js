
import { createObjectSelection } from "../selection/object-selection.js?v=100";
import { createMultiSelection } from "../selection/multi-selection.js?v=100";
import { createMultiSelectionVisual } from "../selection/multi-selection-visual.js?v=100";
import { createMultiSelectionController } from "../selection/multi-selection-controller.js?v=100";
import { createMultiSelectionMode } from "../selection/multi-selection-mode.js?v=100";

export function createSelectionSystem({
  objectManager,
  objectLock,
  onChange
}) {
  const multiSelection = createMultiSelection();
  const visual = createMultiSelectionVisual();
  const mode = createMultiSelectionMode();

  const controller = createMultiSelectionController({
    multiSelection,
    visual,
    objectManager,
    objectLock,
    onChange
  });

  function createObjectPicker({
    camera,
    renderer,
    transform,
    onSelect,
    isEnabled
  }) {
    return createObjectSelection({
      camera,
      renderer,
      objectManager,
      transform,
      objectLock,
      onSelect,
      multiSelectionController: controller,
      multiSelectionMode: mode,
      isEnabled
    });
  }

  return {
    multiSelection,
    visual,
    mode,
    controller,
    createObjectPicker
  };
}
