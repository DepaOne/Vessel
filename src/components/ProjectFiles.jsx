import React, { useRef, useState } from 'react';
import { readProject } from '../utils/wareDocument';

const fileTypes = [{ description: 'Ware project', accept: { 'application/json': ['.json'] } }];
const nameFromFile = filename => filename.replace(/\.json$/i, '');
const safeName = name => Array.from(nameFromFile(name.trim()))
  .map(char => char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? '-' : char)
  .join('').replace(/\.+$/, '') || 'Untitled vessel';

export default function ProjectFiles({ getProject, onLoad }) {
  const [name, setName] = useState('Untitled vessel');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const handleRef = useRef(null);
  const inputRef = useRef(null);
  const protectedSourceRef = useRef(null);
  const migratedRef = useRef(false);
  const canChooseLocation = typeof window.showSaveFilePicker === 'function';

  const save = async (saveAs = false) => {
    setError('');
    setBusy(true);
    // Capture the vessel at the time Save was clicked.
    try {
      const project = getProject();
      const suggestedName = `${safeName(name)}${migratedRef.current ? "-ware" : ""}.json`;
      if (canChooseLocation) {
        const handle = !saveAs && !migratedRef.current && handleRef.current
          ? handleRef.current
          : await window.showSaveFilePicker({
            id: 'vessel-project', suggestedName, types: fileTypes,
            ...(handleRef.current ? { startIn: handleRef.current } : {})
          });
        const protectedSource = protectedSourceRef.current;
        if (protectedSource) {
          // Check before opening a writable stream. Names are a conservative fallback
          // when the browser cannot prove two handles refer to different entries.
          const same = protectedSource.handle && typeof handle.isSameEntry === 'function'
            ? await handle.isSameEntry(protectedSource.handle)
            : handle.name === protectedSource.name;
          if (handle === protectedSource.handle || same) throw new Error('Choose a different destination to protect the original Vessel file.');
        }
        const projectName = nameFromFile(handle.name);
        const writable = await handle.createWritable();
        try {
          await writable.write(JSON.stringify({ ...project, name: projectName }, null, 2));
          await writable.close();
        } catch (writeError) {
          try { await writable.abort(); } catch { /* Stream may already be closed. */ }
          throw writeError;
        }
        handleRef.current = handle;
        migratedRef.current = false;
        setName(projectName);
        setStatus(`Saved ${handle.name}`);
      } else {
        if (protectedSourceRef.current?.name === suggestedName) throw new Error('Choose a different project name to protect the original Vessel file.');
        const projectName = nameFromFile(suggestedName);
        const blob = new Blob([JSON.stringify({ ...project, name: projectName }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = suggestedName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setName(projectName);
        setStatus(`Download started: ${suggestedName}`);
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError(`Could not save: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const loadFile = async (file, handle = null) => {
    // Parse and validate before changing either the vessel or its save destination.
    const patch = readProject(JSON.parse(await file.text()));
    onLoad(patch);
    handleRef.current = handle;
    migratedRef.current = patch.requiresSaveAs;
    protectedSourceRef.current = patch.requiresSaveAs ? { handle, name:file.name } : null;
    setName(nameFromFile(file.name) || patch.projectName || 'Untitled vessel');
    const conflicts = Object.values(patch.document.designs).some(d => d.profile.conflict);
    setStatus(`Opened ${file.name}${conflicts ? ' — profile curves and samples differ; original outline retained.' : ''}`);
  };

  const open = async () => {
    if (typeof window.showOpenFilePicker !== 'function') {
      inputRef.current?.click();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const [handle] = await window.showOpenFilePicker({ id: 'vessel-project', multiple: false, types: fileTypes });
      await loadFile(await handle.getFile(), handle);
    } catch (err) {
      if (err.name !== 'AbortError') setError(`Could not open: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try { await loadFile(file); }
    catch (err) { setError(`Could not open: ${err.message}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="project-files">
      <label htmlFor="project-name">Project name</label>
      <input id="project-name" value={name} disabled={busy} onChange={event => {
        setName(event.target.value);
        handleRef.current = null;
        setStatus('');
        setError('');
      }} />
      <div className="project-actions">
        <button disabled={busy} onClick={() => save()}>{canChooseLocation ? 'Save' : 'Download'}</button>
        {canChooseLocation && <button disabled={busy} onClick={() => save(true)}>Save as…</button>}
        <button disabled={busy} onClick={open}>Open…</button>
      </div>
      {!canChooseLocation && <p className="file-help">Files use your browser’s download location. Enable “Ask where to save” in browser settings to choose a folder each time.</p>}
      <p className="file-status" role={error ? 'alert' : 'status'}>{busy ? 'Working…' : error || status}</p>
      <input ref={inputRef} type="file" accept=".json,application/json" onChange={handleUpload} hidden aria-label="Open Vessel project" />
    </div>
  );
}
