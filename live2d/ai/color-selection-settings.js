export const COLOR_TOLERANCE_DEFAULT = 36;
export const COLOR_TOLERANCE_MIN = 1;
export const COLOR_TOLERANCE_MAX = 100;

export function createColorSelectionSettings(
  initialValue = COLOR_TOLERANCE_DEFAULT
) {
  let tolerance = clampTolerance(initialValue);

  function clampTolerance(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
      return COLOR_TOLERANCE_DEFAULT;
    }

    return Math.max(
      COLOR_TOLERANCE_MIN,
      Math.min(COLOR_TOLERANCE_MAX, Math.round(number))
    );
  }

  return {
    getTolerance() {
      return tolerance;
    },

    setTolerance(value) {
      tolerance = clampTolerance(value);
      return tolerance;
    },

    reset() {
      tolerance = COLOR_TOLERANCE_DEFAULT;
      return tolerance;
    }
  };
}
