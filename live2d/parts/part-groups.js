
const DEFAULT_GROUPS = [
  "顔",
  "左目",
  "右目",
  "眉毛",
  "口",
  "前髪",
  "後ろ髪",
  "横髪",
  "体",
  "服",
  "アクセサリー",
  "その他"
];

export function initializePartGroups(state) {
  if (!Array.isArray(state.partGroups)) {
    state.partGroups = DEFAULT_GROUPS.map((name, index) => ({
      id: `group-${index + 1}`,
      name,
      visible: true,
      collapsed: false
    }));
  }

  for (const part of state.parts || []) {
    if (!part.groupId) {
      part.groupId = null;
    }
  }

  console.log("Part Groups: Ready");
}

export function createPartGroup(state, name) {
  const groupName = String(name || "").trim();

  if (!groupName) return null;

  const group = {
    id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: groupName,
    visible: true,
    collapsed: false
  };

  state.partGroups.push(group);

  return group;
}

export function renamePartGroup(state, groupId, name) {
  const group = state.partGroups.find(
    item => item.id === groupId
  );

  const groupName = String(name || "").trim();

  if (!group || !groupName) return false;

  group.name = groupName;

  return true;
}

export function deletePartGroup(state, groupId) {
  const index = state.partGroups.findIndex(
    item => item.id === groupId
  );

  if (index === -1) return false;

  state.partGroups.splice(index, 1);

  for (const part of state.parts || []) {
    if (part.groupId === groupId) {
      part.groupId = null;
    }
  }

  return true;
}

export function movePartToGroup(state, partId, groupId) {
  const part = state.parts.find(
    item => item.id === partId
  );

  if (!part) return false;

  if (
    groupId !== null &&
    !state.partGroups.some(group => group.id === groupId)
  ) {
    return false;
  }

  part.groupId = groupId;

  return true;
}

export function togglePartGroup(state, groupId) {
  const group = state.partGroups.find(
    item => item.id === groupId
  );

  if (!group) return false;

  group.collapsed = !group.collapsed;

  return true;
}

export function setPartGroupVisibility(state, groupId, visible) {
  const group = state.partGroups.find(
    item => item.id === groupId
  );

  if (!group) return false;

  group.visible = Boolean(visible);

  for (const part of state.parts || []) {
    if (part.groupId === groupId) {
      part.visible = group.visible;
    }
  }

  return true;
}
