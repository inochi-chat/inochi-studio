
// live2d/animation/animation-track.js

function getAnimation(state, animationId) {
  return state.animations?.find(
    item => item.id === animationId
  ) || null;
}

function ensureTracks(animation) {
  if (!Array.isArray(animation.tracks)) {
    animation.tracks = [];
  }

  return animation.tracks;
}

function createTrackId(prefix = "track") {
  return `${prefix}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
}

export function createTrack(state, animationId, parameterId) {
  const animation = getAnimation(state, animationId);

  if (!animation || !parameterId) return null;

  const tracks = ensureTracks(animation);

  const existing = tracks.find(
    track =>
      track.targetType !== "part" &&
      track.parameterId === parameterId
  );

  if (existing) return existing;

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

export function createPartTrack(
  state,
  animationId,
  partId,
  property,
  partName = ""
) {
  const animation = getAnimation(state, animationId);

  if (!animation || !partId || !property) return null;

  const tracks = ensureTracks(animation);

  const existing = tracks.find(
    track =>
      track.targetType === "part" &&
      track.partId === partId &&
      track.property === property
  );

  if (existing) return existing;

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

export function getTrackById(state, animationId, trackId) {
  const animation = getAnimation(state, animationId);

  if (!animation) return null;

  return ensureTracks(animation).find(
    track => track.id === trackId
  ) || null;
}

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

export function getAllTracks(state, animationId) {
  const animation = getAnimation(state, animationId);

  if (!animation) return [];

  return [...ensureTracks(animation)];
}

export function reorderTrack(
  state,
  animationId,
  trackId,
  newIndex
) {
  const animation = getAnimation(state, animationId);

  if (!animation || !Number.isInteger(newIndex)) {
    return false;
  }

  const tracks = ensureTracks(animation);

  const oldIndex = tracks.findIndex(
    track => track.id === trackId
  );

  if (
    oldIndex === -1 ||
    newIndex < 0 ||
    newIndex >= tracks.length
  ) {
    return false;
  }

  if (oldIndex === newIndex) return true;

  const [track] = tracks.splice(oldIndex, 1);
  tracks.splice(newIndex, 0, track);

  return true;
}

export function removeTrack(state, animationId, trackId) {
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

export function renameTrack(
  state,
  animationId,
  trackId,
  newName
) {
  const track = getTrackById(state, animationId, trackId);

  if (!track || typeof newName !== "string") return false;

  const name = newName.trim();

  if (!name) return false;

  track.name = name;
  return true;
}

export function setTrackEnabled(
  state,
  animationId,
  trackId,
  enabled
) {
  const track = getTrackById(state, animationId, trackId);

  if (!track) return false;

  track.enabled = Boolean(enabled);
  return true;
}

export function clearTrackKeyframes(
  state,
  animationId,
  trackId
) {
  const track = getTrackById(state, animationId, trackId);

  if (!track) return false;

  track.keyframes = [];
  return true;
}
