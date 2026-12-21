
const STORAGE_KEY = "inochi-studio-custom-palette";
const MAX_COLORS = 48;

function isValidColor(color) {
  return typeof color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(color);
}

function loadColors() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) return [];

    const colors = JSON.parse(saved);

    if (!Array.isArray(colors)) return [];

    return [...new Set(colors.filter(isValidColor))]
      .slice(0, MAX_COLORS);
  } catch (error) {
    console.warn("Palette: 読み込みに失敗しました", error);
    return [];
  }
}

function saveColors(colors) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(colors)
    );
    return true;
  } catch (error) {
    console.warn("Palette: 保存に失敗しました", error);
    return false;
  }
}

export function initializePalette(state) {
  state.customPalette = loadColors();
  state.refreshPaletteUI?.();

  return state.customPalette;
}

export function getPaletteColors(state) {
  if (!Array.isArray(state.customPalette)) {
    state.customPalette = loadColors();
  }

  return [...state.customPalette];
}

export function addPaletteColor(state, color) {
  if (!isValidColor(color)) return false;

  const colors = getPaletteColors(state);
  const normalized = color.toLowerCase();

  if (colors.includes(normalized)) {
    return false;
  }

  if (colors.length >= MAX_COLORS) {
    return false;
  }

  colors.push(normalized);

  if (!saveColors(colors)) {
    return false;
  }

  state.customPalette = colors;
  state.refreshPaletteUI?.();

  return true;
}

export function removePaletteColor(state, color) {
  const normalized = String(color).toLowerCase();

  const colors = getPaletteColors(state)
    .filter(item => item !== normalized);

  if (!saveColors(colors)) {
    return false;
  }

  state.customPalette = colors;
  state.refreshPaletteUI?.();

  return true;
}
