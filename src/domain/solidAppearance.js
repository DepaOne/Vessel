// These are the only Solid choices stored on a design. Lighting belongs to
// the scene and the legacy material fields remain available to other views.
export const solidFinishes = Object.freeze({
  porcelain: 'Porcelain', 'warm-white': 'Warm white', terracotta: 'Terracotta',
  'red-oxide': 'Red oxide', charcoal: 'Charcoal', custom: 'Custom colour'
});

export const defaultSolidAppearance = Object.freeze({
  finish: 'porcelain', customColor: '#6a8180', grain: 100
});

const owns = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export function validSolidAppearance(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === 3 && Object.keys(defaultSolidAppearance).every(key => owns(value, key)) &&
    typeof value.finish === 'string' && owns(solidFinishes, value.finish) &&
    typeof value.customColor === 'string' && /^#[0-9a-f]{6}$/i.test(value.customColor) &&
    Number.isFinite(value.grain) && value.grain >= 0 && value.grain <= 200;
}

// Earlier files used the workspace stroke as their surface colour. Interpret
// that colour once from the opened theme, keeping the stored source untouched.
// Solid is opaque, so ignore any alpha component in old #RGBA / #RRGGBBAA.
export function getSolidAppearance(design, legacyStrokeColor) {
  const saved = design?.material?.solid;
  if (validSolidAppearance(saved)) return saved;
  if (typeof legacyStrokeColor !== 'string') return defaultSolidAppearance;
  const hex = legacyStrokeColor.toLowerCase();
  const color = /^#[0-9a-f]{3,4}$/.test(hex) ? '#' + hex.slice(1, 4).replace(/./g, '$&$&') :
    /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex) ? hex.slice(0, 7) : null;
  return color && color !== '#363636' ?
    { ...defaultSolidAppearance, finish: 'custom', customColor: color } : defaultSolidAppearance;
}

// Ware v5 stores grain as a percentage. Move the decimal point in its
// written representation so 1.1× saves as 110%, without rounding away
// extra digits in typed values or introducing binary multiplication noise.
function shiftDecimal(value, places) {
  if (!Number.isFinite(value)) return NaN;
  const [digits, exponent = 0] = String(value).split('e');
  return Number(digits + 'e' + (Number(exponent) + places));
}

export const defaultSolidOverrides = Object.freeze({
  grainStrength: null, wheelMarks: 0, particleSize: .8, particleDensity: 0
});

// Only fields explicitly named grain are percentages, including the old
// in-memory 300% Porcelain override. Live strength is already a ratio.
export function getSolidPiece(saved = defaultSolidAppearance, overrides = {}) {
  const { finish, customColor } = saved;
  return {
    finish, customColor,
    grainStrength: overrides.grainStrength ?? saved.grainStrength ?? shiftDecimal(overrides.grain ?? saved.grain, -2),
    wheelMarks: overrides.wheelMarks ?? saved.wheelMarks ?? defaultSolidOverrides.wheelMarks,
    particleSize: overrides.particleSize ?? saved.particleSize ?? defaultSolidOverrides.particleSize,
    particleDensity: overrides.particleDensity ?? saved.particleDensity ?? defaultSolidOverrides.particleDensity
  };
}

export const defaultSolidPiece = Object.freeze(getSolidPiece());

export function splitSolidPiece(next, saved = defaultSolidAppearance) {
  const { finish, customColor, grainStrength, wheelMarks, particleSize, particleDensity } = next;
  const overrides = { grainStrength: grainStrength > 2 ? grainStrength : null, wheelMarks, particleSize, particleDensity };
  // Preserve the exact underlying percentage across unrelated edits and
  // temporary strengths outside the range accepted by existing v5 readers.
  const grain = overrides.grainStrength !== null || grainStrength === shiftDecimal(saved.grain, -2)
    ? saved.grain : shiftDecimal(grainStrength, 2);
  const changed = finish !== saved.finish || customColor !== saved.customColor || grain !== saved.grain;
  return { solid: changed ? { finish, customColor, grain } : undefined, overrides };
}
