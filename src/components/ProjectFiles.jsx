import React, { useLayoutEffect, useRef, useState } from 'react';
import { readProject } from '../utils/wareDocument';

const fileTypes = [{ description: 'Ware project', accept: { 'application/json': ['.json'] } }];
const nameFromFile = filename => filename.replace(/\.json$/i, '');
const safeName = name => Array.from(nameFromFile(name.trim()))
  .map(char => char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? '-' : char)
  .join('').replace(/\.+$/, '') || 'Untitled vessel';

export default function ProjectFiles({ getProject, onLoad, sessionId }) {
  const [name, setName] = useState('Untitled vessel');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const handleRef = useRef(null);
  const inputRef = useRef(null);
  const protectedSources = useRef([]);
  const migratedRef = useRef(false);
  const opened = useRef(null);
  // Buttons normally serialize file operations. A pending picker or fallback
  // change can still overlap another read. Only the newest read owns adoption.
  const pendingOpen = useRef(null);
  const saving = useRef(false);
  useLayoutEffect(() => () => { pendingOpen.current = null; }, []);
  const canChooseLocation = typeof window.showSaveFilePicker === 'function';

  const save = async (saveAs = false) => {
    if (pendingOpen.current || saving.current) return;
    saving.current = true;
    setError('');
    setBusy(true);
    // Capture the vessel at the time Save was clicked.
    try {
      const project = getProject();
      if (opened.current && project.version > opened.current.version) {
        migratedRef.current = true;
        if (!protectedSources.current.includes(opened.current)) protectedSources.current.push(opened.current);
      }
      const suggestedName = `${safeName(name)}${migratedRef.current ? "-ware" : ""}.json`;
      if (canChooseLocation) {
        const handle = !saveAs && !migratedRef.current && handleRef.current
          ? handleRef.current
          : await window.showSaveFilePicker({
            id: 'vessel-project', suggestedName, types: fileTypes,
            ...(handleRef.current ? { startIn: handleRef.current } : {})
          });
        for (const protectedSource of protectedSources.current) {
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
        opened.current = { handle, name: handle.name, version: project.version };
        migratedRef.current = false;
        setName(projectName);
        setStatus(`Saved ${handle.name}`);
      } else {
        if (protectedSources.current.some(source => source.name === suggestedName)) throw new Error('Choose a different project name to protect the original Vessel file.');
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
      saving.current = false;
      setBusy(false);
    }
  };

  const open = async (upload = null) => {
    if (saving.current) return;
    if (!upload && typeof window.showOpenFilePicker !== 'function') {
      inputRef.current?.click();
      return;
    }
    const request = {};
    pendingOpen.current = request;
    setError('');
    setBusy(true);
    try {
      let handle = null;
      let file = upload;
      if (!file) {
        [handle] = await window.showOpenFilePicker({ id: 'vessel-project', multiple: false, types: fileTypes });
        if (pendingOpen.current !== request) return;
        file = await handle.getFile();
        if (pendingOpen.current !== request) return;
      }
      const text = await file.text();
      if (pendingOpen.current !== request) return;

      // Decode and validate before replacing either the session or destination.
      const patch = readProject(JSON.parse(text));
      if (onLoad(patch) === false) return;
      handleRef.current = handle;
      opened.current = { handle, name: file.name, version: patch.document.version };
      migratedRef.current = patch.requiresSaveAs;
      protectedSources.current = patch.requiresSaveAs ? [opened.current] : [];
      setName(nameFromFile(file.name) || patch.projectName || 'Untitled vessel');
      const conflicts = Object.values(patch.document.designs).some(d => d.profile.conflict);
      setStatus(`Opened ${file.name}${conflicts ? ' — profile curves and samples differ; original outline retained.' : ''}`);
    } catch (err) {
      if (pendingOpen.current === request && err.name !== 'AbortError') setError(`Could not open: ${err.message}`);
    } finally {
      if (pendingOpen.current === request) {
        pendingOpen.current = null;
        setBusy(false);
      }
    }
  };

  const handleUpload = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) open(file);
  };

  return (
    <div className="project-files">
      <label htmlFor="project-name">Project name</label>
      <input key={sessionId} id="project-name" value={name} disabled={busy} onChange={event => {
        setName(event.target.value);
        handleRef.current = null;
        setStatus('');
        setError('');
      }} />
      <div className="project-actions">
        <button disabled={busy} onClick={() => save()}>{canChooseLocation ? 'Save' : 'Download'}</button>
        {canChooseLocation && <button disabled={busy} onClick={() => save(true)}>Save as…</button>}
        <button disabled={busy} onClick={() => open()}>Open…</button>
      </div>
      {!canChooseLocation && <p className="file-help">Files use your browser’s download location. Enable “Ask where to save” in browser settings to choose a folder each time.</p>}
      <p className="file-status" role={error ? 'alert' : 'status'}>{busy ? 'Working…' : error || status}</p>
      <input key={`open-${sessionId}`} ref={inputRef} type="file" accept=".json,application/json" onChange={handleUpload} hidden aria-label="Open Vessel project" />
    </div>
  );
}
