// Keeps the Sound Lab in step with the student's project folder (e.g. in OneDrive).
//
//   Connect:   pick a folder. If it already holds a sound set, load it; if it is
//              empty, copy the current set into it.
//   Working:   every change in the Lab is written to the folder as well.
//   Watching:  every 2 s the folder's audio/ is checked; a file saved there under
//              a slot's name (a DAW re-bounce, say) is loaded and heard in the game.
//   Next time: the folder is remembered; one click ("Reconnect") gives permission
//              again. On a machine whose browser data was wiped, connect again.
//
// The folder is never emptied or deleted by the Lab: only slot files it wrote,
// and only when a slot is cleared or reset. Files with other names are ignored.

import { createStore, get, set, del } from 'idb-keyval';
import { ProjectFolder, folderSupported } from '../audio/projectFolder.js';
import { buildSoundsetJson } from '../audio/soundsetFile.js';

const POLL_MS = 2000;
const handleStore = createStore('pearl-rescue-folder', 'handle'); // separate, so "Reset everything" keeps it

export function createFolderSync(d) {
  // d: { manifest, audio, adaptive, state, getPlaceholders, decodeAudio, analyse, storage,
  //      commitSet(set), applySet(set), afterSlotChange(id), getProject(), toast(msg, bad),
  //      choose({ title, html, buttons }), paint(status) }
  let folder = null;
  let status = folderSupported() ? 'none' : 'unsupported'; // none | needs-permission | connected | unsupported
  let timer = 0;
  let busy = false;
  let jsonTimer = 0;
  let lastSaved = null;
  let stray = [];
  let duplicates = [];
  const failed = new Set(); // "id|name|lastModified" that failed to decode (don't retry)

  const info = () => ({ status, name: folder?.name ?? null, lastSaved, stray, duplicates });
  const paint = () => d.paint(info());

  // ---- Lifecycle --------------------------------------------------------------------

  async function init() {
    if (status === 'unsupported') return paint();
    let handle = null;
    try {
      handle = await get('folder', handleStore);
    } catch {
      /* storage unavailable */
    }
    if (!handle) return paint();
    folder = new ProjectFolder(handle, d.manifest);
    const p = await folder.permission(false).catch(() => 'prompt');
    if (p === 'granted') await attach({ fresh: false });
    else {
      status = 'needs-permission';
      paint();
    }
  }

  async function connect() {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: 'pearl-rescue', mode: 'readwrite', startIn: 'documents' });
    } catch (err) {
      if (err?.name !== 'AbortError') d.toast('Could not open that folder. Your college may block folder access; use Export zip instead.', true);
      return;
    }
    await useHandle(handle, { fresh: true });
  }

  // Also used by the dev test hook, with any directory handle.
  async function useHandle(handle, { fresh }) {
    const next = new ProjectFolder(handle, d.manifest);
    if ((await next.permission(true).catch(() => 'denied')) !== 'granted') {
      d.toast('The browser did not allow editing that folder.', true);
      return;
    }
    stop();
    folder = next;
    await set('folder', handle, handleStore).catch(() => {});
    await attach({ fresh });
  }

  async function reconnect() {
    if (!folder) return connect();
    if ((await folder.permission(true).catch(() => 'denied')) !== 'granted') {
      d.toast('Permission was not given, so the Lab cannot save to your folder yet.', true);
      return;
    }
    await attach({ fresh: false });
  }

  async function disconnect({ quiet = false } = {}) {
    stop();
    folder = null;
    status = folderSupported() ? 'none' : 'unsupported';
    stray = [];
    duplicates = [];
    await del('folder', handleStore).catch(() => {});
    await del('dirty', handleStore).catch(() => {});
    if (!quiet) d.toast('Folder disconnected. Its files are untouched.');
    paint();
  }

  // Decide which way to sync, then start watching.
  async function attach({ fresh }) {
    busy = true;
    try {
      const meta = await folder.readMeta();
      const listing = await folder.list();
      const folderHasSet = meta.ok || Object.keys(listing.files).length > 0;
      const dirty = await get('dirty', handleStore).catch(() => false);
      const browserHasWork = [...d.state.values()].some((s) => s.source === 'student' || s.source === 'empty');

      let direction = 'load';
      if (!folderHasSet) direction = 'save';
      else if ((fresh && browserHasWork) || (!fresh && dirty)) {
        const nFiles = Object.keys(listing.files).length;
        direction = await d.choose({
          title: fresh ? `“${folder.name}” already has a sound set` : 'Changes not saved to your folder',
          html: fresh
            ? `<p>The folder has ${nFiles} audio file${nFiles === 1 ? '' : 's'}${meta.project ? ` from “${escapeHtml(meta.project)}”` : ''}. The Sound Lab also has sounds in it right now. Which should win?</p>`
            : `<p>You changed sounds while the folder was disconnected. Keep those changes (and save them into the folder), or load what is in the folder?</p>`,
          buttons: [
            { label: 'Cancel', value: 'cancel' },
            { label: 'Save the Lab’s set into the folder', value: 'save' },
            { label: 'Load the folder’s set', value: 'load', primary: true },
          ],
        });
        if (direction === 'cancel' || !direction) {
          if (fresh) await disconnect({ quiet: true });
          else {
            status = 'needs-permission';
            paint();
          }
          return;
        }
      }

      if (direction === 'load') await loadFromFolder(meta, listing);
      else await saveAllToFolder();
      stray = listing.stray;
      duplicates = listing.duplicates;
      await del('dirty', handleStore).catch(() => {});
      status = 'connected';
      start();
      d.toast(direction === 'load' ? `Loaded your sound set from “${folder.name}”.` : `Saving to “${folder.name}” from now on.`);
    } catch (err) {
      console.error(err);
      d.toast('Something went wrong reading the folder. Your sounds in the Lab are unchanged.', true);
      status = 'needs-permission';
    } finally {
      busy = false;
      paint();
    }
  }

  // ---- Folder -> Lab ----------------------------------------------------------------

  async function loadFromFolder(meta, listing) {
    const set = { project: meta.project || d.getProject() || folder.name, adaptive: meta.adaptive, slots: {}, problems: [] };
    const savedAt = meta.exportedAt ? Date.parse(meta.exportedAt) : 0;
    for (const def of d.manifest.slots) {
      const m = meta.slots[def.id];
      const f = listing.files[def.id];
      if (f) {
        const data = await f.file.arrayBuffer();
        try {
          const { buffer, header } = await d.decodeAudio(data);
          // Keep the original file name if the Lab wrote this file; a file bounced in
          // later is shown under its own name.
          const name = m.originalName && f.lastModified <= savedAt + 5000 ? m.originalName : f.name;
          set.slots[def.id] = { source: 'student', settings: m.settings, buffer, header, record: { name, type: f.file.type || '', size: f.size, data } };
        } catch {
          set.problems.push(`${f.name} could not be decoded`);
          set.slots[def.id] = { source: 'placeholder', settings: m.settings };
        }
      } else {
        set.slots[def.id] = { source: m.source === 'empty' ? 'empty' : 'placeholder', settings: m.settings };
      }
    }
    await d.commitSet(set);
    d.applySet(set);
    folder.rememberListing(listing.files);
    if (set.problems.length) d.toast(`Loaded, but: ${set.problems.join('; ')}.`, true);
    await writeJsonNow(); // tidy soundset.json to match what was loaded
  }

  async function poll() {
    if (status !== 'connected' || busy || document.hidden) return;
    busy = true;
    try {
      const result = await folder.scan();
      stray = result.stray;
      duplicates = result.duplicates;
      let touched = false;
      for (const c of result.changed) {
        const key = `${c.id}|${c.name}|${c.lastModified}`;
        if (failed.has(key)) continue;
        try {
          const data = await c.file.arrayBuffer();
          const { buffer, header } = await d.decodeAudio(data);
          const record = { name: c.name, type: c.file.type || '', size: c.size, data, addedAt: Date.now() };
          await d.storage.saveFileRecord(c.id, record); // tells an open game tab
          d.audio.setBuffer(c.id, buffer, 'student');
          d.state.set(c.id, { source: 'student', buffer, header, record, analysis: d.analyse(buffer) });
          d.afterSlotChange(c.id);
          d.toast(`Picked up ${c.name} from your folder → ${c.id}`);
          touched = true;
        } catch {
          failed.add(key);
          d.toast(`${c.name} in your folder could not be decoded (still being saved, or not audio?).`, true);
        }
      }
      for (const id of result.removed) {
        if (d.state.get(id)?.source !== 'student') continue;
        await d.storage.resetToPlaceholder(id);
        const buffer = d.getPlaceholders()[id] ?? null;
        d.audio.setBuffer(id, buffer, 'placeholder');
        d.state.set(id, { source: 'placeholder', buffer, analysis: buffer ? d.analyse(buffer) : null });
        d.afterSlotChange(id);
        d.toast(`${id}'s file was removed from your folder, so it is back to the placeholder.`);
        touched = true;
      }
      if (touched) scheduleJson();
      paint();
    } catch (err) {
      lost(err);
    } finally {
      busy = false;
    }
  }

  // ---- Lab -> folder ----------------------------------------------------------------

  async function saveAllToFolder() {
    for (const def of d.manifest.slots) {
      const st = d.state.get(def.id);
      if ((st.source === 'student' || st.source === 'error') && st.record?.data) await folder.writeSlotFile(def.id, st.record);
      else await folder.removeSlotFiles(def.id);
    }
    await writeJsonNow();
  }

  function currentJson() {
    const slots = {};
    for (const def of d.manifest.slots) {
      const st = d.state.get(def.id);
      const source = st.source === 'error' ? 'student' : st.source;
      slots[def.id] = { source, record: st.record, settings: d.audio.slots.get(def.id).settings };
    }
    return buildSoundsetJson({ manifest: d.manifest, slots, adaptive: d.adaptive.settings, project: d.getProject() }).json;
  }

  async function writeJsonNow() {
    await folder.writeJson(currentJson());
    lastSaved = new Date();
  }

  function scheduleJson() {
    clearTimeout(jsonTimer);
    jsonTimer = setTimeout(async () => {
      if (status !== 'connected') return;
      try {
        await writeJsonNow();
        paint();
      } catch (err) {
        lost(err);
      }
    }, 600);
  }

  // Hooks the Lab calls after each change.
  async function slotFileChanged(id) {
    if (status === 'needs-permission') return markDirty();
    if (status !== 'connected') return;
    try {
      const st = d.state.get(id);
      if (st.source === 'student' && st.record?.data) await folder.writeSlotFile(id, st.record);
      else await folder.removeSlotFiles(id);
      scheduleJson();
    } catch (err) {
      lost(err);
    }
  }

  function settingsChanged() {
    if (status === 'needs-permission') return markDirty();
    if (status === 'connected') scheduleJson();
  }

  async function wholeSetReplaced() {
    if (status === 'needs-permission') return markDirty();
    if (status !== 'connected') return;
    busy = true;
    try {
      await saveAllToFolder();
      paint();
    } catch (err) {
      lost(err);
    } finally {
      busy = false;
    }
  }

  function markDirty() {
    set('dirty', true, handleStore).catch(() => {});
  }

  // Permission revoked, folder moved or deleted, or offline drive.
  function lost(err) {
    console.warn('Project folder unavailable', err);
    stop();
    status = 'needs-permission';
    markDirty();
    d.toast('Lost access to your project folder. Click Reconnect to carry on saving there.', true);
    paint();
  }

  function start() {
    stop();
    timer = setInterval(poll, POLL_MS);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
  }

  return { init, connect, reconnect, disconnect, useHandle, slotFileChanged, settingsChanged, wholeSetReplaced, info, poll };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
