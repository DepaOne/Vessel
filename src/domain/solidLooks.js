import { defaultSolidPiece, solidFinishes } from './solidAppearance';

// Values stay in inspector units until they reach the renderer. Resetting
// lighting leaves the independent tone and lens adjustments alone.
export const lightDefaults = Object.freeze({ preset: 'studio', direction: 0, exposure: 0, shadows: true });
export const defaultLighting = Object.freeze({
  ...lightDefaults, contrast: 100, shadowLift: 0, haze: 0, lightSoftness: 0,
  highlightRollOff: 0, saturation: 100, blurPx: 0
});

export const porcelain01 = Object.freeze({
  id: 'porcelain-01', name: 'Porcelain 01',
  piece: Object.freeze({
    finish: 'porcelain', grainStrength: 3, particleSize: .8, particleDensity: 0, wheelMarks: 44
  }),
  lighting: Object.freeze({
    preset: 'studio', shadows: true, contrast: 197, shadowLift: -100, haze: 10,
    lightSoftness: 31, highlightRollOff: -89, saturation: 119,
    direction: -12, exposure: -.10, blurPx: .25
  })
});

export const terracotta01 = Object.freeze({
  id: 'terracotta-01', name: 'Terracotta 01',
  piece: Object.freeze({
    finish: 'custom', customColor: '#873521', grainStrength: 3,
    particleSize: .8, particleDensity: 0, wheelMarks: 46.17578
  }),
  lighting: Object.freeze({
    preset: 'studio', shadows: true, contrast: 94.08594, shadowLift: -76.25781, haze: 14.79726,
    lightSoftness: -100, highlightRollOff: -6.12109, saturation: 144.01953,
    direction: -12, exposure: -.49664, blurPx: .25
  })
});

export const solidLooks = Object.freeze([porcelain01, terracotta01]);

// Only Terracotta 01 specifies a custom colour. Porcelain leaves it available
// for the next custom finish, without including it in the match.
const matches = (actual, recipe) => Object.keys(recipe).every(key => actual[key] === recipe[key]);

export function solidLookStatus(piece, lighting) {
  const active = solidLooks.find(look => matches(piece, look.piece) && matches(lighting, look.lighting));
  const temporary = piece.grainStrength > 2 || piece.wheelMarks > 0 ||
    piece.particleSize !== defaultSolidPiece.particleSize || piece.particleDensity > 0;
  const modified = temporary || !matches(lighting, defaultLighting);
  return { active, temporary, label: active ? 'Applied' : modified ? 'Modified' : '' };
}

// Retain the reference padding without rounding away a typed or fine-scrubbed value.
function decimal(value, places) {
  const formatted = value.toFixed(places);
  return Number(formatted) === value ? formatted : String(value);
}

export function solidSettingsText(piece, lighting) {
  const { preset, contrast, shadowLift, haze, lightSoftness, highlightRollOff, saturation,
    direction, exposure, blurPx, shadows } = lighting;
  const finish = solidFinishes[piece.finish] + (piece.finish === 'custom' ? ' ' + piece.customColor : '');
  return [
    'Ware · Solid',
    'Contrast ' + contrast + '%',
    'Shadow lift ' + shadowLift + '%',
    'Haze ' + decimal(haze, 1) + '%',
    'Light softness ' + lightSoftness + '%',
    'Highlight roll-off ' + highlightRollOff + '%',
    'Saturation ' + saturation + '%',
    'Light direction ' + direction + '°',
    'Exposure ' + decimal(exposure, 2) + 'EV',
    'Grain strength ' + decimal(piece.grainStrength, 2) + '×',
    'Particle size ' + piece.particleSize,
    'Particle density ' + piece.particleDensity,
    'Wheel marks ' + piece.wheelMarks + '%',
    'Blur ' + decimal(blurPx, 2) + 'px',
    'Light ' + preset[0].toUpperCase() + preset.slice(1),
    'Finish ' + finish,
    'Ground shadows ' + (shadows ? 'on' : 'off')
  ].join('\n');
}
