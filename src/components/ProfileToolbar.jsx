import React from 'react';
import ProfilePrecision from './ProfilePrecision';
import { ConstructionControls } from './ProfileConstruction';
import { moveHandle } from '../domain/profileCurves';
import { translate } from '../domain/profileSelection';
import { toolList } from './useProfileTools';

const icons = {
  object: 'M4 2L17 13H11L14 19L11 20L8 14L4 18Z',
  direct: 'M4 2L17 13H11L14 19L11 20L8 14L4 18Z',
  pen: 'M3 19L6 7L14 5L17 8L15 16ZM3 19L10 12M11 10a1 1 0 1 1 -1 1a1 1 0 0 1 1 -1M13 3L19 9',
  insert: 'M3 11H19M11 3V19',
  anchor: 'M2 17L11 5L20 17M9 3H13V7H9Z',
  hand: 'M6 12V5a1.5 1.5 0 0 1 3 0V10V3a1.5 1.5 0 0 1 3 0V10V4a1.5 1.5 0 0 1 3 0V10V6a1.5 1.5 0 0 1 3 0V14Q18 20 12 20Q7 20 5 16L2 11Q3 8 6 12Z',
  zoom: 'M15 9a6 6 0 1 1 -12 0a6 6 0 1 1 12 0M14 14L20 20M6 9H12M9 6V12'
};

function DrawingTools({ tools }) {
  return <div className="tool-group drawing-tools" role="group" aria-label="Tools">
    {toolList.map(([key, label, shortcut, hint]) =>
      <button key={key} aria-pressed={tools.tool === key} aria-label={label}
        title={label + ' (' + shortcut + ') · ' + hint} onClick={() => tools.changeTool(key)}
        data-key={shortcut === 'Shift+C' ? '⇧C' : shortcut}>
        <svg aria-hidden="true" viewBox="0 0 22 22" width="19" height="19"
          fill={key === 'object' ? 'currentColor' : 'none'} stroke="currentColor"
          strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
          <path d={icons[key]} />
        </svg>
        <span>{key === 'pen' ? 'Draw' : label}</span>
      </button>)}
  </div>;
}

function Context({ draft, tools, datum }) {
  const { indices, handle, segment, object } = tools.selection;
  const { anchors, lockRight } = draft;
  const single = indices.length === 1;
  const contiguous = indices.at(-1) - indices[0] === indices.length - 1;
  const behavior = anchors[indices[0]]?.behavior || 'corner';
  return <div className="editor-context" aria-label="Drawing properties">
    <span className="editor-eyebrow">{object ? 'Profile' : handle ? 'Tangent' : segment != null ? 'Segment' :
      single ? 'Anchor' : indices.length ? indices.length + ' anchors' : 'Drawing'}</span>
    {!indices.length ? <span className="drawing-datum">Millimetres · Height from baseline · Radius from centre</span> : <>
      <ProfilePrecision anchors={anchors} indices={indices} handle={handle} datum={datum}
        lockRight={lockRight} radialLocked={tools.radialLocked} onBegin={draft.begin}
        onTranslate={d => draft.sample({ anchors: translate(draft.before().anchors, indices, d, tools.radialLocked, lockRight) })}
        onHandle={p => draft.sample({ anchors: moveHandle(draft.before().anchors, handle.i, handle.side, p) })}
        onEnd={draft.end} onCancel={draft.cancel} />
      {single && !object && <div role="group" aria-label="Anchor behaviour" className="tool-group">
        {['Corner', 'Smooth', 'Symmetrical'].map(label => <button key={label}
          aria-pressed={behavior === label.toLowerCase()} onClick={() => tools.behavior(label.toLowerCase())}>{label}</button>)}
      </div>}
      {!object && !handle && <div className="tool-group" role="group" aria-label="Segment shape">
        {!single && <button disabled={!contiguous} onClick={tools.smooth}
          title="Interpolate the selected run of anchors">Smooth</button>}
        <button onClick={() => tools.convert('curve')}>Curve</button>
        <button onClick={() => tools.convert('line')}>Line</button>
      </div>}
      <button onClick={tools.remove} disabled={!handle && single && tools.radialLocked && anchors.length > 1}
        title={!handle && tools.radialLocked ? 'Keep the centre point unless deleting the entire outline' : undefined}>
        {handle ? 'Retract' : 'Delete'}
      </button>
      {tools.radialLocked && !handle && <span className="drawing-datum">Centred · vertical movement only</span>}
    </>}
  </div>;
}

export default function ProfileToolbar({ tools, draft, viewport, datum, diagnostics, toggleDiagnostics,
  onApply, onCancel, applyLabel, applyDisabled }) {
  return <div className="editor-chrome">
    <div className="toolbar" aria-label="Drawing tools">
      <DrawingTools tools={tools} />
      <div className="tool-group" role="group" aria-label="History and canvas">
        <button onClick={() => tools.step(false)} disabled={!draft.canUndo} title="Undo (⌘Z)">Undo</button>
        <button onClick={() => tools.step(true)} disabled={!draft.canRedo} title="Redo (⇧⌘Z)">Redo</button>
        <button onClick={() => viewport.fit()} title="Fit drawing and visible grid">Fit</button>
        <ConstructionControls construction={draft.construction} anchors={draft.anchors} datum={datum}
          onBegin={draft.begin} onSample={construction => draft.sample({ construction })}
          onEnd={draft.end} onCancel={draft.cancel}
          onChange={construction => draft.commit({ construction })} onFit={grid => viewport.fit(grid, true)} />
        <button onClick={tools.clear} disabled={!draft.anchors.length}>Clear</button>
        {toggleDiagnostics && <button aria-pressed={diagnostics} onClick={toggleDiagnostics}>Geometry diagnostics</button>}
      </div>
    </div>
    <details className="editor-settings">
      <summary>Options</summary>
      <div className="editor-options">
        <label><input type="checkbox" checked={draft.mirror} onChange={e => draft.setMirror(e.target.checked)} /> Mirror preview</label>
        <label><input type="checkbox" checked={draft.lockRight} onChange={e => draft.setLockRight(e.target.checked)} /> Keep right of axis</label>
      </div>
    </details>
    <div className="editor-actions">
      <button onClick={onCancel}>Cancel</button>
      <button className="apply-profile" onClick={onApply} disabled={!draft.inspected.points || applyDisabled}>{applyLabel}</button>
    </div>
    <Context draft={draft} tools={tools} datum={datum} />
  </div>;
}
