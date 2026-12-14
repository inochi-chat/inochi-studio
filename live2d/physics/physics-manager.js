
const DEFAULT_PHYSICS = {
  enabled: true,
  strength: 1,
  speed: 4,
  damping: 0.85,
  angle: 0,
  velocity: 0
};

export function initializePhysicsManager(state) {
  if (!state) {
    throw new Error("Editor state が見つかりません");
  }

  state.physicsManager = createPhysicsManager(state);

  return state.physicsManager;
}

export function createPhysicsManager(state) {
  let enabled = true;
  let motionX = 0;
  let motionY = 0;

  function getPhysics(part) {
    if (!part.physics) {
      part.physics = { ...DEFAULT_PHYSICS };
    }

    return part.physics;
  }

  function setPartPhysics(partId, settings = {}) {
    const part = state.parts.find(item => item.id === partId);

    if (!part) return false;

    const physics = getPhysics(part);

    Object.assign(physics, settings);

    physics.strength = Math.max(
      0,
      Number(physics.strength) || 0
    );

    physics.speed = Math.max(
      0.1,
      Number(physics.speed) || 4
    );

    physics.damping = Math.min(
      0.99,
      Math.max(0, Number(physics.damping) || 0)
    );

    return true;
  }

  function setMotion(x = 0, y = 0) {
    motionX = Math.max(-1, Math.min(1, x));
    motionY = Math.max(-1, Math.min(1, y));
  }

  function update(deltaTime = 1 / 60) {
    if (!enabled) return;

    const dt = Math.min(
      Math.max(deltaTime, 0),
      0.05
    );

    for (const part of state.parts || []) {
      if (!part.physics) continue;

      const physics = getPhysics(part);

      if (!physics.enabled) {
        part.physicsRotation = 0;
        continue;
      }

      const target =
        (-motionX * 15 + motionY * 5) *
        physics.strength;

      const stiffness = physics.speed * physics.speed;

      const acceleration =
        (target - physics.angle) * stiffness;

      physics.velocity += acceleration * dt;

      physics.velocity *= Math.pow(
        physics.damping,
        dt * 60
      );

      physics.angle += physics.velocity * dt;

      part.physicsRotation = physics.angle;
    }

    state.requestRender?.();
  }

  function enable() {
    enabled = true;
  }

  function disable() {
    enabled = false;
    reset();
  }

  function reset() {
    for (const part of state.parts || []) {
      if (!part.physics) continue;

      part.physics.angle = 0;
      part.physics.velocity = 0;
      part.physicsRotation = 0;
    }

    motionX = 0;
    motionY = 0;

    state.requestRender?.();
  }

  function setEnabled(partId, value) {
    return setPartPhysics(partId, {
      enabled: Boolean(value)
    });
  }

  return {
    setPartPhysics,
    setEnabled,
    setMotion,
    update,
    enable,
    disable,
    reset,

    get enabled() {
      return enabled;
    }
  };
}
