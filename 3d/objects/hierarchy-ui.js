
import { createHierarchyView } from "./hierarchy-view.js?v=100";
import { createHierarchyControls } from "./hierarchy-controls.js?v=100";

export function createHierarchyUI({
  listContainer,
  controlsContainer,
  scene,
  hierarchy,
  onSelect,
  onSetParent,
  onRemoveParent,
  onMove,
  visibility,
  onVisibilityChange,
  objectLock,
  onLockChange,
  objectGroup,
  onSelectGroup,
  onRenameGroup
}) {
  const hierarchyView = createHierarchyView(
    listContainer,
    scene,
    hierarchy,
    onSelect,
    onSetParent,
    onRemoveParent,
    onMove,
    visibility,
    onVisibilityChange,
    objectLock,
    onLockChange,
    objectGroup,
    onSelectGroup,
    onRenameGroup
  );

  const hierarchyControls = createHierarchyControls(
    controlsContainer,
    onSetParent,
    onRemoveParent
  );

  function update(objects, selectedObject) {
    hierarchyView.render(objects, selectedObject);

    hierarchyControls.update(
      objects,
      selectedObject,
      hierarchy
    );
  }

  return {
    update
  };
}
