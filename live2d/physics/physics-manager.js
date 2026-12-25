
const DEFAULT_PHYSICS = {
  enabled: true,
  strength: 1,
  speed: 1,
  damping: 0.85,
  angleLimit: 7,
  horizontal: 0,
  vertical: 0,
  angle: 0,
  velocity: 0,
  phase: Math.random() * Math.PI * 2
};

export function initializePhysicsManager(state) {
  if (!state) {
    throw new Error("Editor state が見つかりません");
  }

  const manager = createPhysicsManager(state);
  state.physicsManager = manager;

  let lastTime = null;
  let animationFrameId = null;
  let idleTimerId = null;

  function hasActivePhysicsPart() {
    return (state.parts || []).some(
      part => part.physics && part.physics.enabled !== false);
  }

  function animate(timestamp) {
    if (!manager.enabled) {
      animationFrameId = null;
      lastTime = null;
      return;
    }

    // 揺れるパーツが無い間は毎フレーム回さず、時々だけ確認する
    // （電池と発熱を抑える。パーツ追加後 0.5 秒以内に再開する）
    if (!hasActivePhysicsPart()) {
      animationFrameId = null;
      lastTime = null;
      idleTimerId = setTimeout(() => {
        idleTimerId = null;
        if (manager.enabled) start();
      }, 500);
      return;
    }

    if (lastTime === null) {
      lastTime = timestamp;
    }

    const deltaTime = Math.min(
      (timestamp - lastTime) / 1000,
      0.05
    );

    lastTime = timestamp;
    manager.update(deltaTime);

    animationFrameId = requestAnimationFrame(animate);
  }

  function start() {
    if (animationFrameId !== null || idleTimerId !== null) return;

    lastTime = null;
    animationFrameId = requestAnimationFrame(animate);
  }

  function stop() {
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    if (idleTimerId !== null) {
      clearTimeout(idleTimerId);
      idleTimerId = null;
    }

    lastTime = null;
  }

  const originalEnable = manager.enable;
  const originalDisable = manager.disable;

  manager.enable = () => {
    originalEnable();
    start();
  };

  manager.disable = () => {
    originalDisable();
    stop();
  };

  manager.dispose = stop;

  start();

  return manager;
}

export function createPhysicsManager(state) {
  let enabled = true;
  let elapsedTime = 0;

  function getPhysics(part) {
    if (!part.physics) {
      part.physics = {
        ...DEFAULT_PHYSICS,
        phase: Math.random() * Math.PI * 2
      };
    }

    return part.physics;
  }

  function setPartPhysics(partId, settings = {}) {
    const part = (state.parts || []).find(
      item => item.id === partId
    );

    if (!part) return false;

    const physics = getPhysics(part);

    Object.assign(physics, settings);

    physics.strength = Math.max(
      0,
      Number(physics.strength) || 0
    );

    physics.speed = Math.max(
      0.1,
      Number(physics.speed) || 1
    );

    physics.damping = Math.min(
      0.99,
      Math.max(0, Number(physics.damping) || 0)
    );

    physics.angleLimit = Math.max(
      0,
      Number(physics.angleLimit) || 0
    );

    physics.horizontal = Math.max(
      0,
      Number(physics.horizontal) || 0
    );

    physics.vertical = Math.max(
      0,
      Number(physics.vertical) || 0
    );

    return true;
  }

  function update(deltaTime = 1 / 60) {
    if (!enabled) return;

    const dt = Math.min(
      Math.max(deltaTime, 0),
      0.05
    );

    elapsedTime += dt;

    let hasPhysicsPart = false;

    for (const part of state.parts || []) {
      if (!part.physics) continue;

      const physics = getPhysics(part);

      if (!physics.enabled) {
        part.physicsRotation = 0;
        part.physicsOffsetX = 0;
        part.physicsOffsetY = 0;
        continue;
      }

      hasPhysicsPart = true;

      const time = elapsedTime * physics.speed;
      const phase = physics.phase;

      const wave = Math.sin(time + phase);
      const secondaryWave = Math.sin(
        time * 0.5 + phase
      );

      const target =
        (wave * 5 + secondaryWave * 2) *
        physics.strength;

      const limit = Number.isFinite(physics.angleLimit)
        ? Math.abs(physics.angleLimit) : 7;
      if (!Number.isFinite(physics.angle)) physics.angle = 0;
      if (!Number.isFinite(physics.velocity)) physics.velocity = 0;
      if (!Number.isFinite(physics.phase)) physics.phase = 0;

      const targetAngle = Math.max(
        -limit,
        Math.min(limit, target)
      );

      const stiffness =
        physics.speed * physics.speed;

      const acceleration =
        (targetAngle - physics.angle) * stiffness;

      physics.velocity += acceleration * dt;

      physics.velocity *= Math.pow(
        physics.damping,
        dt * 60
      );

      physics.angle += physics.velocity * dt;

      physics.angle = Math.max(
        -limit,
        Math.min(limit, physics.angle)
      );

      part.physicsRotation = physics.angle;

      // 横方向の揺れ
      part.physicsOffsetX =
        wave *
        physics.horizontal *
        physics.strength;

      // 縦方向の揺れ
      part.physicsOffsetY =
        secondaryWave *
        physics.vertical *
        physics.strength;
    }

    if (hasPhysicsPart) {
      state.requestRender?.();
    }
  }

  function enable() {
    enabled = true;
  }

  function disable() {
    enabled = false;
    reset();
  }

  function reset() {
    elapsedTime = 0;

    for (const part of state.parts || []) {
      if (!part.physics) continue;

      part.physics.angle = 0;
      part.physics.velocity = 0;

      part.physicsRotation = 0;
      part.physicsOffsetX = 0;
      part.physicsOffsetY = 0;
    }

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
    update,
    enable,
    disable,
    reset,

    get enabled() {
      return enabled;
    }
  };
}
