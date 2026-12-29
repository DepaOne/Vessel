import React, { useLayoutEffect, useRef, useState } from 'react';
import { defaultSolidPiece, solidFinishes } from '../domain/solidAppearance';
import { defaultLighting, lightDefaults, solidLooks, solidLookStatus, solidSettingsText } from '../domain/solidLooks';
import WareNumberField from './WareNumberField';
import './SolidControls.css';

export { defaultLighting };
const presets = [
  ['studio', 'Studio', 'Warm, soft light'],
  ['daylight', 'Daylight', 'Cool, bright light'],
  ['gallery', 'Gallery', 'Directional light on a dark background']
];
const swatches = {
  porcelain: '#d0cdc7', 'warm-white': '#ddc9a9', terracotta: '#b55f3d',
  'red-oxide': '#c43202', charcoal: '#2b2a29'
};

// Browsers emit intermediate input events while the native picker is open.
// Listen for the native change separately so its last sample commits once
// even when React has already seen that colour during preview.
function CustomColour({ solid, onPreview, onCommit, disabled }) {
  const input = useRef(null);
  const start = useRef(null);
  useLayoutEffect(() => {
    const node = input.current;
    function accept() {
      const original = start.current ?? solid.customColor.toLowerCase();
      start.current = null;
      if (node.value === original) onPreview(null);
      else onCommit({ ...solid, customColor: node.value });
    }
    node.addEventListener('change', accept);
    return () => node.removeEventListener('change', accept);
  }, [solid, onPreview, onCommit]);
  return <div className="color-picker-wrapper solid-color">
    <input type="color" id="solid-color" aria-label="Custom finish colour" disabled={disabled}
      ref={input} value={solid.customColor}
      onClick={() => { start.current = solid.customColor.toLowerCase(); }}
      onInput={e => {
        const customColor = e.currentTarget.value;
        start.current ??= solid.customColor.toLowerCase();
        onPreview(customColor === start.current ? null : { ...solid, customColor });
      }}
      onKeyDown={e => {
        if (e.key === 'Escape' && start.current !== null) {
          start.current = null;
          onPreview(null);
        }
      }} />
    <span className="color-value">{solid.customColor}</span>
  </div>;
}

// Geometry previews can publish every frame while the scene is unchanged.
const LightField = React.memo(function LightField({ lighting, onLightingChange, field, ...props }) {
  const start = useRef(null);
  const update = value => onLightingChange({ ...lighting, [field]: value });
  return <WareNumberField {...props} previewEntry value={lighting[field]} resetValue={defaultLighting[field]}
    onInteractionStart={() => { start.current = lighting[field]; }}
    onChange={update}
    onInteractionEnd={commit => { if (!commit) update(start.current); }} />;
});

// Hold the last sample independently of React's render timing. Pointer
// release and the last move sometimes arrive together.
function PieceField({ solid, onPreview, onCommit, disabled, field, ...props }) {
  const pending = useRef(null);
  return <WareNumberField {...props} value={solid[field]}
    resetValue={defaultSolidPiece[field]} disabled={disabled} previewEntry
    onInteractionStart={() => { pending.current = solid; }}
    onChange={value => {
      const next = { ...solid, [field]: value };
      if (pending.current) {
        pending.current = next;
        onPreview(next);
      } else onCommit(next);
    }}
    onInteractionEnd={commit => {
      if (commit) onCommit(pending.current);
      else onPreview(null);
      pending.current = null;
    }} />;
}

function CopySettings({ solid, lighting }) {
  const [result, setResult] = useState(null);
  const text = solidSettingsText(solid, lighting);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ text, copied: true });
    } catch {
      // Offer a manual copy if the browser blocks clipboard access.
      setResult({ text, copied: false });
    }
  }
  return <>
    <button type="button" onClick={copy}>Copy settings</button>
    {result?.text === text && <div className="solid-copy-result" aria-live="polite">
      {result.copied ? 'Settings copied' : <label>
        Select and copy these settings
        <textarea readOnly rows={6} value={text} onFocus={e => e.target.select()} />
      </label>}
    </div>}
  </>;
}

export default function SolidControls({ solid, lighting, onLightingChange, onPreview, onCommit, disabled }) {
  const piece = { solid, onPreview, onCommit, disabled };
  const scene = { lighting, onLightingChange };
  const { active, temporary, label } = solidLookStatus(solid, lighting);
  return <>
    <div className="control-group">
      <div className="solid-caption">
        <span id="solid-preset-label">Preset</span>
        <span aria-live="polite">{label}</span>
      </div>
      <div className="solid-actions" role="group" aria-labelledby="solid-preset-label">
        {solidLooks.map(look =>
          <button key={look.id} type="button" id={look.id} disabled={disabled} aria-pressed={active === look}
            onClick={() => onCommit({ ...solid, ...look.piece }, look.lighting)}>{look.name}</button>)}
      </div>
    </div>
    <div className="control-group">
      <div className="solid-caption">
        <span id="solid-finish-label">Finish</span>
        <span aria-live="polite">{solidFinishes[solid.finish]}</span>
      </div>
      <div className="solid-swatches" role="radiogroup" aria-labelledby="solid-finish-label">
        {Object.entries(solidFinishes).map(([id, name]) =>
          <label key={id} title={name}>
            <input type="radio" name="solidFinish" value={id} aria-label={name}
              style={{ backgroundColor: swatches[id] ?? solid.customColor }}
              checked={solid.finish === id} disabled={disabled}
              onChange={() => onCommit({ ...solid, finish: id })} />
            {id === 'custom' && <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 14l1-4 9-9 3 3-9 9-4 1zm8-11 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>}
          </label>)}
      </div>
      {solid.finish === 'custom' && <CustomColour {...piece} />}
    </div>
    <div className="control-group">
      <div className="solid-caption" id="solid-lighting-label">Lighting</div>
      <div className="render-mode-options" role="radiogroup" aria-labelledby="solid-lighting-label">
        {presets.map(([id, name, hint]) =>
          <label key={id} title={hint}>
            <input type="radio" name="solidLighting" value={id} checked={lighting.preset === id}
              onChange={() => onLightingChange({ ...lighting, preset: id })} />{name}
          </label>)}
      </div>
    </div>
    <details className="control-group solid-advanced">
      <summary>Advanced</summary>
      <div className="solid-surface" role="group" aria-labelledby="solid-surface-label">
        <div className="solid-caption" id="solid-surface-label">Surface</div>
        <PieceField {...piece} id="solid-grain" label="Grain strength" unit="×" min={0} max={10}
          step={.01} unitsPerPixel={.04} field="grainStrength" />
        <PieceField {...piece} id="solid-particle-size" label="Particle size" unit="" min={.05} max={4}
          step={.01} unitsPerPixel={.015} field="particleSize" />
        <PieceField {...piece} id="solid-particle-density" label="Particle density" unit="" min={0} max={30}
          step={.1} unitsPerPixel={.12} field="particleDensity" />
        <PieceField {...piece} id="solid-wheel-marks" label="Wheel marks" unit="%" min={0} max={100}
          field="wheelMarks" />
        <p className="file-help">Try density 4 to see mineral particles.</p>
      </div>
      <div className="solid-caption">Tone and lighting</div>
      <LightField {...scene} id="solid-contrast" label="Contrast" unit="%" min={0} max={200} field="contrast" />
      <LightField {...scene} id="solid-shadow-lift" label="Shadow lift" unit="%" min={-100} max={100} field="shadowLift" />
      <LightField {...scene} id="solid-haze" label="Haze" unit="%" min={0} max={100} step={.1} unitsPerPixel={.1}
        field="haze" />
      <LightField {...scene} id="solid-light-softness" label="Light softness" unit="%" min={-100} max={200}
        field="lightSoftness" />
      <LightField {...scene} id="solid-highlight-roll-off" label="Highlight roll-off" unit="%" min={-100} max={100}
        field="highlightRollOff" />
      <LightField {...scene} id="solid-saturation" label="Saturation" unit="%" min={0} max={200} field="saturation" />
      <LightField {...scene} id="light-direction" label="Light direction" unit="°" min={-180} max={180} field="direction" />
      <LightField {...scene} id="light-exposure" label="Exposure" unit="EV" min={-4} max={4} step={.1} unitsPerPixel={.02}
        field="exposure" />
      <LightField {...scene} id="solid-blur" label="Lens blur" unit="px" min={0} max={3} step={.01} unitsPerPixel={.01}
        field="blurPx" />
      <label>
        <input id="ground-shadows" type="checkbox" checked={lighting.shadows}
          onChange={e => onLightingChange({ ...lighting, shadows: e.target.checked })} />
        Ground shadows
      </label>
      <div className="solid-actions">
        <button type="button" onClick={() => onLightingChange({ ...lighting, ...lightDefaults })}>Reset lighting</button>
        <CopySettings solid={solid} lighting={lighting} />
      </div>
    </details>
    <p className="file-help solid-session" data-active={temporary}>
      Lighting, tone, blur, particles, wheel marks and grain above 2× apply to this session only.
    </p>
  </>;
}
