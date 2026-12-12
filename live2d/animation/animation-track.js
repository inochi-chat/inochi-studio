
// live2d/animation/animation-track.js

// アニメーションを取得
function getAnimation(state, animationId) {
  return state.animations?.find(
    item => item.id === animationId
  ) || null;
}

// トラック配列を安全に取得
function ensureTracks(animation) {
  if (!Array.isArray(animation.tracks)) {
    animation.tracks = [];
  }

  return animation.tracks;
}

// トラックIDを作成
function createTrackId(prefix = "track") {
  return `${prefix}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
}

// パラメータ用トラックを作成
export function createTrack(
  state,
  animationId,
  parameterId
) {
  const animation = getAnimation(state, animationId);

  if (!animation || !parameterId) {
    return null;
  }

  const tracks = ensureTracks(animation);

  const existing = tracks.find(
    track =>
      track.targetType !== "part" &&
      track.parameterId === parameterId
  );

  if (existing) {
    return existing;
  }

  const track = {
    id: createTrackId(),
    targetType: "parameter",
    parameterId,
    name: String(parameterId),
    keyframes: [],
    enabled: true,
    createdAt: Date.now()
  };

  tracks.push(track);

  return track;
}

// パーツのプロパティ用トラックを作成
export function createPartTrack(
  state,
  animationId,
  partId,
  property,
  partName = ""
) {
  const animation = getAnimation(state, animationId);

  if (!animation || !partId || !property) {
    return null;
  }

  const tracks = ensureTracks(animation);

  const existing = tracks.find(
    track =>
      track.targetType === "part" &&
      track.partId === partId &&
      track.property === property
  );

  if (existing) {
    return existing;
  }

  const track = {
    id: createTrackId("part_track"),
    name: `${partName || partId} / ${property}`,
    targetType: "part",
    partId,
    property,
    keyframes: [],
    enabled: true,
    createdAt: Date.now()
  };

  tracks.push(track);

  return track;
}

// IDからトラックを取得
export function getTrackById(
  state,
  animationId,
  trackId
) {
  const animation = getAnimation(state, animationId);

  if (!animation) return null;

  return ensureTracks(animation).find(
    track => track.id === trackId
  ) || null;
}

// パラメータIDからトラックを取得
export function getTrackByParameterId(
  state,
  animationId,
  parameterId
) {
  const animation = getAnimation(state, animationId);

  if (!animation) return null;

  return ensureTracks(animation).find(
    track =>
      track.targetType !== "part" &&
      track.parameterId === parameterId
  ) || null;
}

// パーツとプロパティからトラックを取得
export function getTrackByPartProperty(
  state,
  animationId,
  partId,
  property
) {
  const animation = getAnimation(state, animationId);

  if (!animation) return null;

  return ensureTracks(animation).find(
    track =>
      track.targetType === "part" &&
      track.partId === partId &&
      track.property === property
  ) || null;
}

// すべてのトラックを取得
export function getAllTracks(state, animationId) {
  const animation = getAnimation(state, animationId);

  if (!animation) return [];

  return [...ensureTracks(animation)];
}

// トラックを削除
export function removeTrack(
  state,
  animationId,
  trackId
) {
  const animation = getAnimation(state, animationId);

  if (!animation) return false;

  const tracks = ensureTracks(animation);

  const index = tracks.findIndex(
    track => track.id === trackId
  );

  if (index === -1) return false;

  tracks.splice(index, 1);

  return true;
}

// トラック名を変更
export function renameTrack(
  state,
  animationId,
  trackId,
  newName
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track || typeof newName !== "string") {
    return false;
  }

  const name = newName.trim();

  if (!name) return false;

  track.name = name;

  return true;
}

// トラックの有効・無効を切り替え
export function setTrackEnabled(
  state,
  animationId,
  trackId,
  enabled
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return false;

  track.enabled = Boolean(enabled);

  return true;
}

// トラック内のキーフレームをすべて削除
export function clearTrackKeyframes(
  state,
  animationId,
  trackId
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return false;

  track.keyframes = [];

  return true;
}
