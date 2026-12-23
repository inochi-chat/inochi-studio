
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getNextParameterId(parameters) {
  let maxId = 0;

  for (const parameter of parameters) {
    const match = String(parameter.id).match(/^parameter_(\d+)$/);

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

function ensureParameterManager(state) {
  if (!Array.isArray(state.parameters)) {
    state.parameters = [];
  }

  if (!state.parameterManager) {
    state.parameterManager = {
      nextId: getNextParameterId(state.parameters),
      selectedParameterId: state.parameters[0]?.id || null
    };
  }

  if (!Number.isFinite(state.parameterManager.nextId)) {
    state.parameterManager.nextId =
      getNextParameterId(state.parameters);
  }

  return state.parameterManager;
}

function markModified(state) {
  if (state.project) {
    state.project.modified = true;
  }
}

export function initializeParameterManager(state) {
  if (!Array.isArray(state.parameters)) {
    state.parameters = [];
  }

  const previousSelectedId =
    state.parameterManager?.selectedParameterId;

  state.parameterManager = {
    nextId: getNextParameterId(state.parameters),
    selectedParameterId: state.parameters.some(
      parameter => parameter.id === previousSelectedId
    )
      ? previousSelectedId
      : state.parameters[0]?.id || null
  };

  console.log("Parameter Manager: Ready");
}

export function createParameter(state, options = {}) {
  const manager = ensureParameterManager(state);

  const min = options.min ?? -1;
  const max = options.max ?? 1;
  const step = options.step ?? 0.01;

  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max
  ) {
    throw new Error(
      "パラメータの最小値と最大値が正しくありません"
    );
  }

  if (!Number.isFinite(step) || step <= 0) {
    throw new Error(
      "パラメータの刻み幅は0より大きい数値にしてください"
    );
  }

  const requestedId = options.id;
  const id = requestedId ||
    `parameter_${manager.nextId++}`;

  if (state.parameters.some(parameter => parameter.id === id)) {
    throw new Error("同じIDのパラメータがすでに存在します");
  }

  const parameter = {
    id,
    name: options.name?.trim() || "新しいパラメータ",
    value: options.value ?? 0,
    defaultValue: options.defaultValue ?? 0,
    min,
    max,
    step,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    createdAt: options.createdAt ?? Date.now()
  };

  if (
    !Number.isFinite(parameter.value) ||
    !Number.isFinite(parameter.defaultValue)
  ) {
    throw new Error("パラメータの値が正しくありません");
  }

  parameter.defaultValue = clamp(
    parameter.defaultValue,
    min,
    max
  );

  parameter.value = clamp(
    parameter.value,
    min,
    max
  );

  state.parameters.push(parameter);

  if (requestedId) {
    manager.nextId = Math.max(
      manager.nextId,
      getNextParameterId(state.parameters)
    );
  }

  selectParameter(state, parameter.id);
  markModified(state);

  return parameter;
}

export function getParameterById(state, parameterId) {
  if (!Array.isArray(state.parameters)) {
    return null;
  }

  return state.parameters.find(
    parameter => parameter.id === parameterId
  ) || null;
}

export function getAllParameters(state) {
  return Array.isArray(state.parameters)
    ? [...state.parameters]
    : [];
}

export function getSelectedParameter(state) {
  const manager = ensureParameterManager(state);

  return getParameterById(
    state,
    manager.selectedParameterId
  );
}

export function selectParameter(state, parameterId) {
  const parameter = getParameterById(state, parameterId);

  if (!parameter) {
    return false;
  }

  ensureParameterManager(state);
  state.parameterManager.selectedParameterId = parameterId;

  return true;
}

export function removeParameter(state, parameterId) {
  if (!Array.isArray(state.parameters)) {
    return false;
  }

  const manager = ensureParameterManager(state);

  const index = state.parameters.findIndex(
    parameter => parameter.id === parameterId
  );

  if (index === -1) {
    return false;
  }

  state.parameters.splice(index, 1);

  // 削除したパラメータに属する連動設定も削除
  if (Array.isArray(state.bindings)) {
    state.bindings = state.bindings.filter(
      binding => binding.parameterId !== parameterId
    );
  }

  if (manager.selectedParameterId === parameterId) {
    manager.selectedParameterId =
      state.parameters[0]?.id || null;
  }

  markModified(state);

  return true;
}

export function setParameterValue(state, parameterId, value) {
  const parameter = getParameterById(state, parameterId);

  if (
    !parameter ||
    parameter.locked ||
    !Number.isFinite(value)
  ) {
    return false;
  }

  const nextValue = clamp(
    value,
    parameter.min,
    parameter.max
  );

  if (parameter.value === nextValue) {
    return true;
  }

  parameter.value = nextValue;
  markModified(state);

  return true;
}

export function setParameterRange(
  state,
  parameterId,
  min,
  max
) {
  const parameter = getParameterById(state, parameterId);

  if (
    !parameter ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max
  ) {
    return false;
  }

  parameter.min = min;
  parameter.max = max;

  parameter.value = clamp(
    parameter.value,
    min,
    max
  );

  parameter.defaultValue = clamp(
    parameter.defaultValue,
    min,
    max
  );

  markModified(state);

  return true;
}

export function setParameterStep(state, parameterId, step) {
  const parameter = getParameterById(state, parameterId);

  if (
    !parameter ||
    !Number.isFinite(step) ||
    step <= 0
  ) {
    return false;
  }

  parameter.step = step;
  markModified(state);

  return true;
}

export function setParameterLocked(state, parameterId, locked) {
  const parameter = getParameterById(state, parameterId);

  if (!parameter) {
    return false;
  }

  parameter.locked = Boolean(locked);
  markModified(state);

  return true;
}

export function setParameterVisible(state, parameterId, visible) {
  const parameter = getParameterById(state, parameterId);

  if (!parameter) {
    return false;
  }

  parameter.visible = Boolean(visible);
  markModified(state);

  return true;
}

export function resetParameter(state, parameterId) {
  const parameter = getParameterById(state, parameterId);

  if (!parameter || parameter.locked) {
    return false;
  }

  parameter.value = parameter.defaultValue;
  markModified(state);

  return true;
}

export function resetAllParameters(state) {
  if (!Array.isArray(state.parameters)) {
    return false;
  }

  let changed = false;

  for (const parameter of state.parameters) {
    if (parameter.locked) continue;

    if (parameter.value !== parameter.defaultValue) {
      parameter.value = parameter.defaultValue;
      changed = true;
    }
  }

  if (changed) {
    markModified(state);
  }

  return changed;
}

export function renameParameter(state, parameterId, newName) {
  const parameter = getParameterById(state, parameterId);

  if (!parameter || typeof newName !== "string") {
    return false;
  }

  const name = newName.trim();

  if (!name) {
    return false;
  }

  if (parameter.name === name) {
    return true;
  }

  parameter.name = name;
  markModified(state);

  return true;
}

export function getNormalizedParameterValue(parameter) {
  if (
    !parameter ||
    !Number.isFinite(parameter.value) ||
    !Number.isFinite(parameter.min) ||
    !Number.isFinite(parameter.max) ||
    parameter.max <= parameter.min
  ) {
    return 0;
  }

  return clamp(
    (parameter.value - parameter.min) /
      (parameter.max - parameter.min),
    0,
    1
  );
}

export function getParameterProgress(parameter) {
  return getNormalizedParameterValue(parameter) * 100;
}
