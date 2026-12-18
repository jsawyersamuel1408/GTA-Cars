/* ==========================================================
   GTA ONLINE – MY CAR COLLECTION  ·  script.js
   Garage → Floor → Car  ·  LocalStorage + IndexedDB  ·  no dependencies
   ----------------------------------------------------------
   Sections:
   1. Constants & placeholder art
   2. Data layer (state, migration, load, save, CRUD)
   3. Image store (uploads kept in IndexedDB, cleanup)
   4. Helpers (DOM, image URLs, toasts, confirm)
   5. Rendering (dashboard, garage view, floor view)
   6. Forms (dialogs, live preview, upload / drag-drop / paste)
   7. Backup & restore (images included)
   8. Routing & event wiring
   ========================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------
     1. CONSTANTS & PLACEHOLDER ART
     Subtle inline SVGs used whenever an image is empty
     or fails to load. No external files needed.
  ------------------------------------------------------ */
  const STORAGE_KEY = 'gtaOnlineCarCollection.v1';   // same key: old data is migrated in place

  const svgUri = (svg) => 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);

  const CAR_PLACEHOLDER = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
  <defs><radialGradient id="g" cx="50%" cy="40%" r="75%">
    <stop offset="0" stop-color="#26262c"/><stop offset="1" stop-color="#0f0f12"/>
  </radialGradient></defs>
  <rect width="400" height="250" fill="url(#g)"/>
  <g fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path d="M58 162 L66 146 Q72 134 96 130 L140 104 Q156 92 180 90 L246 90 Q270 90 288 106 L322 130 Q346 134 352 148 L358 162 Z"/>
    <path d="M150 106 L176 98 L236 98 L236 128 L128 128 Z" stroke-opacity=".1"/>
    <circle cx="120" cy="164" r="22"/><circle cx="120" cy="164" r="8" stroke-opacity=".1"/>
    <circle cx="296" cy="164" r="22"/><circle cx="296" cy="164" r="8" stroke-opacity=".1"/>
  </g>
  <line x1="40" y1="190" x2="360" y2="190" stroke="#fff" stroke-opacity=".07" stroke-width="2"/>
  <text x="200" y="224" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" letter-spacing="5" fill="#fff" fill-opacity=".2">NO IMAGE</text>
</svg>`);

  const GARAGE_PLACEHOLDER = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#202026"/><stop offset="1" stop-color="#0e0e11"/>
  </linearGradient></defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <g fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path d="M110 150 L320 70 L530 150"/>
    <rect x="130" y="150" width="380" height="150"/>
    <rect x="190" y="180" width="260" height="120"/>
    <g stroke-opacity=".09" stroke-width="2">
      <line x1="190" y1="200" x2="450" y2="200"/><line x1="190" y1="220" x2="450" y2="220"/>
      <line x1="190" y1="240" x2="450" y2="240"/><line x1="190" y1="260" x2="450" y2="260"/>
      <line x1="190" y1="280" x2="450" y2="280"/>
    </g>
  </g>
  <line x1="80" y1="300" x2="560" y2="300" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>
  <text x="320" y="335" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" letter-spacing="7" fill="#fff" fill-opacity=".2">GARAGE</text>
</svg>`);

  // A parking-deck cross-section: stacked slabs with pillars
  const FLOOR_PLACEHOLDER = svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1e1e24"/><stop offset="1" stop-color="#0e0e11"/>
  </linearGradient></defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <g fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <rect x="110" y="70" width="420" height="200"/>
    <line x1="110" y1="137" x2="530" y2="137"/>
    <line x1="110" y1="204" x2="530" y2="204"/>
    <g stroke-opacity=".09" stroke-width="2">
      <line x1="215" y1="70" x2="215" y2="270"/><line x1="320" y1="70" x2="320" y2="270"/><line x1="425" y1="70" x2="425" y2="270"/>
    </g>
    <g stroke-opacity=".1" stroke-width="2">
      <path d="M150 124 l10 -14 h26 l10 14 z"/><path d="M360 191 l10 -14 h26 l10 14 z"/><path d="M240 258 l10 -14 h26 l10 14 z"/>
    </g>
  </g>
  <text x="320" y="318" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" letter-spacing="7" fill="#fff" fill-opacity=".2">FLOOR</text>
</svg>`);

  const PLACEHOLDERS = { car: CAR_PLACEHOLDER, garage: GARAGE_PLACEHOLDER, floor: FLOOR_PLACEHOLDER };

  /* ------------------------------------------------------
     2. DATA LAYER
     state = { garages: [
       { id, name, image, createdAt,
         floors: [
           { id, name, image, createdAt,
             cars: [ { id, name, image, createdAt } ] } ] } ] }

     "image" is one of:
       ""                 → show the placeholder
       "https://…"        → a web link (GitHub, Google Drive, any site)
       "idb:<id>"         → an uploaded image kept in IndexedDB
       "data:image/…"     → uploaded image (fallback if IndexedDB is unavailable)
  ------------------------------------------------------ */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const cleanCar = (c) => ({
    id: String(c.id || uid()),
    name: String(c.name || 'Unnamed Car').slice(0, 80),
    image: String(c.image || ''),
    createdAt: Number(c.createdAt) || Date.now(),
  });

  const cleanFloor = (f) => ({
    id: String(f.id || uid()),
    name: String(f.name || 'Untitled Floor').slice(0, 80),
    image: String(f.image || ''),
    createdAt: Number(f.createdAt) || Date.now(),
    cars: (Array.isArray(f.cars) ? f.cars : []).map(cleanCar),
  });

  function cleanGarage(g) {
    const floors = (Array.isArray(g.floors) ? g.floors : []).map(cleanFloor);

    // MIGRATION: the first version stored cars directly in a garage.
    // Move them into a floor so nothing is ever lost.
    if (Array.isArray(g.cars) && g.cars.length) {
      floors.unshift(cleanFloor({ name: 'Floor 1', cars: g.cars }));
    }

    return {
      id: String(g.id || uid()),
      name: String(g.name || 'Untitled Garage').slice(0, 80),
      image: String(g.image || ''),
      createdAt: Number(g.createdAt) || Date.now(),
      floors,
    };
  }

  /** Clean any raw object (saved data or imported file) into the expected structure. */
  function sanitize(data) {
    const list = Array.isArray(data) ? data : data && data.garages;
    if (!Array.isArray(list)) throw new Error('Not a valid collection file.');
    return { garages: list.map(cleanGarage) };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? sanitize(JSON.parse(raw)) : { garages: [] };
    } catch (err) {
      console.warn('Could not load saved data:', err);
      return { garages: [] };
    }
  }

  let state = loadState();

  /** Persist the whole collection. Called after every change. */
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      toast('Could not save – browser storage is full or blocked.', 'error');
    }
  }

  // Lookups
  const getGarage = (id) => state.garages.find((g) => g.id === id);
  const getFloor = (g, id) => (g ? g.floors.find((f) => f.id === id) : undefined);
  const garageCars = (g) => g.floors.reduce((n, f) => n + f.cars.length, 0);
  const totals = () => ({
    garages: state.garages.length,
    floors: state.garages.reduce((n, g) => n + g.floors.length, 0),
    cars: state.garages.reduce((n, g) => n + garageCars(g), 0),
  });

  /** Every garage / floor / car object, for bulk image work. */
  function allItems(garages = state.garages) {
    const out = [];
    garages.forEach((g) => {
      out.push(g);
      g.floors.forEach((f) => { out.push(f); f.cars.forEach((c) => out.push(c)); });
    });
    return out;
  }

  // Garages
  function saveGarage(id, name, image) {
    if (id) {
      Object.assign(getGarage(id), { name, image });
    } else {
      state.garages.push({ id: uid(), name, image, floors: [], createdAt: Date.now() });
    }
    persist();
  }
  function deleteGarage(id) {
    state.garages = state.garages.filter((g) => g.id !== id);   // floors + cars go with it
    persist();
    pruneImages();
  }

  // Floors
  function saveFloor(garageId, floorId, name, image) {
    const g = getGarage(garageId);
    if (floorId) {
      Object.assign(getFloor(g, floorId), { name, image });
    } else {
      g.floors.push({ id: uid(), name, image, cars: [], createdAt: Date.now() });
    }
    persist();
  }
  function deleteFloor(garageId, floorId) {
    const g = getGarage(garageId);
    g.floors = g.floors.filter((f) => f.id !== floorId);        // cars go with it
    persist();
    pruneImages();
  }

  // Cars
  function saveCar(garageId, floorId, carId, name, image) {
    const f = getFloor(getGarage(garageId), floorId);
    if (carId) {
      Object.assign(f.cars.find((c) => c.id === carId), { name, image });
    } else {
      f.cars.push({ id: uid(), name, image, createdAt: Date.now() });
    }
    persist();
  }
  function deleteCar(garageId, floorId, carId) {
    const f = getFloor(getGarage(garageId), floorId);
    f.cars = f.cars.filter((c) => c.id !== carId);
    persist();
    pruneImages();
  }

  /* ------------------------------------------------------
     3. IMAGE STORE
     Uploaded pictures are shrunk (max 1280 px, WebP keeps
     transparency) and stored as Blobs in IndexedDB, which has
     far more room than LocalStorage. The collection only keeps
     a short "idb:<id>" reference.
  ------------------------------------------------------ */
  const IDB_NAME = 'gtaCollectionImages';
  const IDB_STORE = 'images';
  const IDB_PREFIX = 'idb:';

  const isIdb = (v) => typeof v === 'string' && v.startsWith(IDB_PREFIX);
  const isDataUrl = (v) => typeof v === 'string' && /^data:image\//i.test(v);
  const isStored = (v) => isIdb(v) || isDataUrl(v);
  const idOf = (ref) => ref.slice(IDB_PREFIX.length);

  let dbPromise = null;
  function openDB() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!window.indexedDB) return reject(new Error('IndexedDB not available'));
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
  }

  /** Run one request inside a transaction and resolve with its result. */
  function idb(mode, fn) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(IDB_STORE, mode);
      const req = fn(t.objectStore(IDB_STORE));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  const idbPut = (id, blob) => idb('readwrite', (s) => s.put(blob, id));
  const idbGet = (id) => idb('readonly', (s) => s.get(id));
  const idbDelete = (id) => idb('readwrite', (s) => s.delete(id));
  const idbKeys = () => idb('readonly', (s) => s.getAllKeys());

  /** ref → object URL (cached). Resolves to null if the image is missing. */
  const urlCache = new Map();
  function resolveImage(ref) {
    if (!urlCache.has(ref)) {
      urlCache.set(ref, idbGet(idOf(ref))
        .then((blob) => (blob ? URL.createObjectURL(blob) : null))
        .catch(() => null)
        .then((url) => { if (!url) urlCache.delete(ref); return url; }));
    }
    return urlCache.get(ref);
  }

  /** Shrink an image file to a WebP blob (keeps transparent PNGs transparent). */
  async function compressImage(file, maxDim, quality) {
    const src = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Could not decode image'));
        i.src = src;
      });
      const w0 = img.naturalWidth || 800;    // some SVGs report no size
      const h0 = img.naturalHeight || 500;
      const scale = Math.min(1, maxDim / Math.max(w0, h0));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w0 * scale));
      canvas.height = Math.max(1, Math.round(h0 * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob) throw new Error('Could not encode image');
      return blob;
    } finally {
      URL.revokeObjectURL(src);
    }
  }

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/webp';
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  /** Process + store an uploaded file. Returns the value to save in "image". */
  async function storeUploadedImage(file) {
    const blob = await compressImage(file, 1280, 0.85);
    try {
      const id = uid();
      await idbPut(id, blob);
      return IDB_PREFIX + id;
    } catch (err) {
      // IndexedDB unavailable (e.g. some private modes): keep a small copy inline instead
      console.warn('IndexedDB failed, using inline image:', err);
      return blobToDataUrl(await compressImage(file, 640, 0.7));
    }
  }

  /**
   * Delete stored images that nothing uses any more (after deleting an item,
   * replacing an image, cancelling a dialog or restoring a backup).
   */
  let uploadsInFlight = 0;
  async function pruneImages() {
    if (uploadsInFlight > 0) return;
    try {
      const used = new Set();
      const add = (v) => { if (isIdb(v)) used.add(idOf(v)); };
      allItems().forEach((it) => add(it.image));
      Object.values(forms).forEach((f) => { if (f.dlg.open) { add(f.value); add(f.pending); } });

      const keys = await idbKeys();
      await Promise.all(keys.filter((k) => !used.has(k)).map((k) => {
        const ref = IDB_PREFIX + k;
        const cached = urlCache.get(ref);
        if (cached) cached.then((u) => u && URL.revokeObjectURL(u));
        urlCache.delete(ref);
        return idbDelete(k);
      }));
    } catch (err) { /* nothing to clean, or storage unavailable */ }
  }

  /* ------------------------------------------------------
     4. HELPERS
  ------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);

  /** Tiny DOM builder – text is always inserted safely (no innerHTML). */
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => {
      if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
    });
    return n;
  }

  const DRIVE_FILE = /^https?:\/\/drive\.google\.com\/(?:file\/(?:u\/\d+\/)?d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=|thumbnail\?(?:[^#]*&)?id=)([\w-]{10,})/i;
  const DRIVE_FOLDER = /^https?:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|folders\/)/i;
  const isDriveImage = (u) => /^https:\/\/lh3\.googleusercontent\.com\/d\//i.test(u);

  /**
   * Turns pasted links into direct image links:
   *  - GitHub "blob" page links → raw.githubusercontent.com
   *  - Google Drive share links → direct image link
   * Uploaded images (idb:/data:) and other URLs pass through unchanged.
   */
  function normalizeUrl(input) {
    let url = (input || '').trim();
    if (isStored(url)) return url;

    const gh = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
    if (gh) return `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3].split('?')[0]}`;

    const drive = url.match(DRIVE_FILE);
    if (drive) return `https://lh3.googleusercontent.com/d/${drive[1]}`;

    return url;
  }

  /**
   * Build an image with a loading shimmer and a graceful fallback.
   * kind: 'car' | 'garage' | 'floor'
   */
  function buildImage(value, kind, alt) {
    const placeholder = PLACEHOLDERS[kind];
    const wrap = el('div', { class: `img-wrap ${kind}` });
    const img = el('img', { alt: alt || '', loading: 'lazy', decoding: 'async', draggable: 'false', referrerpolicy: 'no-referrer' });

    const fail = () => {
      wrap.classList.remove('is-loading');
      wrap.classList.add('is-placeholder');
      wrap.title = 'Image could not be loaded';
      img.src = placeholder;
    };

    if (!value) {
      wrap.classList.add('is-placeholder');
      img.src = placeholder;
    } else {
      wrap.classList.add('is-loading');
      img.addEventListener('load', () => wrap.classList.remove('is-loading'));
      img.addEventListener('error', fail, { once: true });
      if (isIdb(value)) {
        resolveImage(value).then((src) => (src ? (img.src = src) : fail()));
      } else {
        img.src = value;
      }
    }
    wrap.append(img);
    return wrap;
  }

  /** Toast notification. */
  function toast(message, type = 'ok') {
    const t = el('div', { class: `toast ${type === 'error' ? 'error' : ''}`, text: message });
    $('toasts').append(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 320);
    }, 2800);
  }

  /** Promise-based confirmation dialog. Resolves true if confirmed. */
  function askConfirm({ title, message, okText = 'Delete' }) {
    return new Promise((resolve) => {
      const dlg = $('confirmDialog');
      $('confirmTitle').textContent = title;
      $('confirmMsg').textContent = message;
      $('confirmOk').textContent = okText;
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
      dlg.returnValue = 'cancel';
      dlg.showModal();
    });
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

  const goDashboard = () => { location.hash = '#/'; };
  const goGarage = (gid) => { location.hash = `#/garage/${encodeURIComponent(gid)}`; };
  const goFloor = (gid, fid) => { location.hash = `#/garage/${encodeURIComponent(gid)}/floor/${encodeURIComponent(fid)}`; };

  /** Breadcrumb trail: [{label, onClick?}] – last item is the current page. */
  function renderCrumbs(container, items) {
    const parts = [];
    items.forEach((it, i) => {
      if (i) parts.push(el('span', { class: 'sep', text: '›' }));
      const last = i === items.length - 1;
      parts.push(last
        ? el('span', { class: 'current', text: it.label })
        : el('button', { type: 'button', class: 'crumb', text: it.label, onclick: it.onClick }));
    });
    container.replaceChildren(...parts);
  }

  /* ------------------------------------------------------
     5. RENDERING
  ------------------------------------------------------ */
  const ui = { garageId: null, floorId: null, gQuery: '', fQuery: '', cQuery: '', fSort: 'added', cSort: 'az' };

  function render() {
    const t = totals();
    $('totalGarages').textContent = t.garages;
    $('totalFloors').textContent = t.floors;
    $('totalCars').textContent = t.cars;

    const g = ui.garageId ? getGarage(ui.garageId) : null;
    const f = g && ui.floorId ? getFloor(g, ui.floorId) : null;

    $('dashboardView').hidden = Boolean(g);
    $('garageView').hidden = !g || Boolean(f);
    $('floorView').hidden = !f;

    if (f) renderFloorView(g, f);
    else if (g) renderGarageView(g);
    else renderDashboard();
  }

  /* ----- Dashboard ----- */
  function renderDashboard() {
    const q = ui.gQuery.trim().toLowerCase();
    const list = state.garages.filter((g) => g.name.toLowerCase().includes(q));
    $('garageGrid').replaceChildren(...list.map(garageCard));

    $('dashEmpty').hidden = list.length > 0;
    if (!list.length) {
      const searching = state.garages.length > 0;
      $('dashEmptyTitle').textContent = searching ? 'No garages match your search' : 'No garages yet';
      $('dashEmptyText').textContent = searching
        ? 'Try a different name.'
        : 'Create your first garage to start building your collection.';
    }
  }

  function garageCard(g) {
    const open = () => goGarage(g.id);
    return el('article', {
      class: 'garage-card', tabindex: '0', role: 'button', 'aria-label': `Open ${g.name}`,
      onclick: open,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
    },
      buildImage(normalizeUrl(g.image), 'garage', g.name),
      el('div', { class: 'shade' }),
      el('span', { class: 'badge', text: `${plural(g.floors.length, 'floor')} · ${plural(garageCars(g), 'car')}` }),
      el('div', { class: 'body' },
        el('h3', { text: g.name, title: g.name }),
        el('span', { class: 'open', text: 'OPEN →' }),
      ),
    );
  }

  /* ----- Garage view: list of floors ----- */
  function renderGarageView(g) {
    renderCrumbs($('garageCrumbs'), [
      { label: 'Dashboard', onClick: goDashboard },
      { label: g.name },
    ]);

    $('gvName').textContent = g.name;
    $('gvCount').textContent = `${plural(g.floors.length, 'floor')} · ${plural(garageCars(g), 'vehicle')}`;
    $('gvCover').replaceChildren(buildImage(normalizeUrl(g.image), 'garage', g.name));

    const q = ui.fQuery.trim().toLowerCase();
    const floors = g.floors.filter((f) => f.name.toLowerCase().includes(q));
    if (ui.fSort === 'az') floors.sort(byName);
    if (ui.fSort === 'za') floors.sort((a, b) => byName(b, a));
    // 'added' keeps the saved order

    $('floorGrid').replaceChildren(...floors.map((f) => floorCard(g, f)));

    $('floorEmpty').hidden = floors.length > 0;
    if (!floors.length) {
      const searching = g.floors.length > 0;
      $('floorEmptyTitle').textContent = searching ? 'No floors match your search' : 'No floors yet';
      $('floorEmptyText').textContent = searching
        ? 'Try a different name.'
        : 'Add a floor (Floor 1, Basement, Ground Floor…) to start parking cars.';
    }
  }

  function floorCard(g, f) {
    const open = () => goFloor(g.id, f.id);
    return el('article', { class: 'garage-card floor-card' },
      el('div', {
        class: 'card-main', tabindex: '0', role: 'button', 'aria-label': `Open ${f.name}`,
        onclick: open,
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
      },
        buildImage(normalizeUrl(f.image), 'floor', f.name),
        el('div', { class: 'shade' }),
        el('span', { class: 'badge', text: plural(f.cars.length, 'car') }),
        el('div', { class: 'body' },
          el('h3', { text: f.name, title: f.name }),
          el('span', { class: 'open', text: 'OPEN →' }),
        ),
      ),
      el('div', { class: 'card-actions' },
        el('button', { class: 'btn btn-ghost', text: 'Edit', onclick: () => openFloorForm(f) }),
        el('button', { class: 'btn btn-danger', text: 'Delete', onclick: () => confirmDeleteFloor(g, f) }),
      ),
    );
  }

  /* ----- Floor view: list of cars ----- */
  function renderFloorView(g, f) {
    renderCrumbs($('floorCrumbs'), [
      { label: 'Dashboard', onClick: goDashboard },
      { label: g.name, onClick: () => goGarage(g.id) },
      { label: f.name },
    ]);

    $('fvGarageName').textContent = g.name;
    $('fvName').textContent = f.name;
    $('fvCount').textContent = plural(f.cars.length, 'vehicle') + ' parked';
    $('fvCover').replaceChildren(buildImage(normalizeUrl(f.image), 'floor', f.name));

    const q = ui.cQuery.trim().toLowerCase();
    const cars = f.cars.filter((c) => c.name.toLowerCase().includes(q));
    const sorters = {
      az: byName,
      za: (a, b) => byName(b, a),
      newest: (a, b) => b.createdAt - a.createdAt,
      oldest: (a, b) => a.createdAt - b.createdAt,
    };
    cars.sort(sorters[ui.cSort] || byName);

    $('carGrid').replaceChildren(...cars.map((c) => carCard(f, c)));

    $('carEmpty').hidden = cars.length > 0;
    if (!cars.length) {
      const searching = f.cars.length > 0;
      $('carEmptyTitle').textContent = searching ? 'No cars match your search' : 'This floor is empty';
      $('carEmptyText').textContent = searching
        ? 'Try a different name.'
        : 'Add your first vehicle to park it here.';
    }
  }

  function carCard(f, c) {
    return el('article', { class: 'car-card' },
      buildImage(normalizeUrl(c.image), 'car', c.name),
      el('div', { class: 'info' },
        el('h3', { text: c.name, title: c.name }),
        el('div', { class: 'car-actions' },
          el('button', { class: 'btn btn-ghost', text: 'Edit', onclick: () => openCarForm(c) }),
          el('button', { class: 'btn btn-danger', text: 'Delete', onclick: () => confirmDeleteCar(f, c) }),
        ),
      ),
    );
  }

  /* ------------------------------------------------------
     6. FORMS (dialogs, live preview, upload / drag-drop / paste)
     Each form keeps its current image in `value` (a URL, an
     "idb:" reference or a data URL) and remembers an image
     uploaded during this dialog in `pending`.
  ------------------------------------------------------ */
  const forms = {
    garage: { dlg: $('garageDialog'), form: $('garageForm'), title: $('gDialogTitle'), name: $('gName'), image: $('gImage'), box: $('gPreview'), msg: $('gMsg'), upload: $('gUpload'), file: $('gFile'), clear: $('gClear'), editId: null, value: '', pending: null },
    floor:  { dlg: $('floorDialog'),  form: $('floorForm'),  title: $('fDialogTitle'), name: $('fName'), image: $('fImage'), box: $('fPreview'), msg: $('fMsg'), upload: $('fUpload'), file: $('fFile'), clear: $('fClear'), editId: null, value: '', pending: null },
    car:    { dlg: $('carDialog'),    form: $('carForm'),    title: $('cDialogTitle'), name: $('cName'), image: $('cImage'), box: $('cPreview'), msg: $('cMsg'), upload: $('cUpload'), file: $('cFile'), clear: $('cClear'), editId: null, value: '', pending: null },
  };
  Object.values(forms).forEach((f) => { f.defaultPlaceholder = f.image.placeholder; });

  /** Keep the URL box in sync with the current image value. */
  function syncUrlField(f) {
    if (isStored(f.value)) {
      f.image.value = '';
      f.image.placeholder = 'Using an uploaded image – paste a link here to replace it';
    } else {
      f.image.value = f.value;
      f.image.placeholder = f.defaultPlaceholder;
    }
  }

  /** Show a preview of the current image (or the placeholder) inside the dialog. */
  function updatePreview(kind) {
    const f = forms[kind];
    const value = f.value;
    const token = (f.box._token = (f.box._token || 0) + 1);   // ignore stale loads
    const show = (src) => f.box.replaceChildren(el('img', { src, alt: 'Preview' }));
    const say = (cls, text) => { f.msg.className = `hint ${cls}`.trim(); f.msg.textContent = text; };

    f.box.classList.remove('loading');

    if (!value) {
      show(PLACEHOLDERS[kind]);
      say('', 'No image – a subtle placeholder will be used. Upload one or paste a link.');
      return;
    }

    if (isStored(value)) {
      say('ok', 'Uploaded image – saved in this browser and included in your Backup.');
      if (isIdb(value)) resolveImage(value).then((src) => { if (token === f.box._token) show(src || PLACEHOLDERS[kind]); });
      else show(value);
      return;
    }

    if (DRIVE_FOLDER.test(value)) {
      show(PLACEHOLDERS[kind]);
      say('warn', 'That is a Drive folder link. Open the image file itself, click Share → "Anyone with the link", and paste that link.');
      return;
    }

    f.box.classList.add('loading');
    say('', 'Loading preview…');

    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      if (token !== f.box._token) return;
      f.box.classList.remove('loading');
      show(value);
      say('ok', isDriveImage(value) ? 'Google Drive image loaded.' : 'Image loaded successfully.');
    };
    probe.onerror = () => {
      if (token !== f.box._token) return;
      f.box.classList.remove('loading');
      show(PLACEHOLDERS[kind]);
      say('warn', isDriveImage(value)
        ? 'Google Drive would not load this. Set the file to "Anyone with the link can view" – or upload it from your device instead.'
        : 'Could not load this image. Check the link – the placeholder will be shown instead.');
    };
    probe.src = value;
  }

  function debounce(fn, ms = 350) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  /** Open a dialog in "add" (item = null) or "edit" mode. */
  function openForm(kind, item, titles) {
    const f = forms[kind];
    f.editId = item ? item.id : null;
    f.pending = null;
    f.value = item ? item.image : '';
    f.title.textContent = item ? titles.edit : titles.add;
    f.name.value = item ? item.name : '';
    syncUrlField(f);
    updatePreview(kind);
    f.dlg.showModal();
    f.name.focus();
  }

  const openGarageForm = (g) => openForm('garage', g, { add: 'NEW GARAGE', edit: 'EDIT GARAGE' });
  const openFloorForm  = (f) => openForm('floor',  f, { add: 'ADD FLOOR',  edit: 'EDIT FLOOR' });
  const openCarForm    = (c) => openForm('car',    c, { add: 'ADD CAR',    edit: 'EDIT CAR' });

  /** Handle a picked / dropped / pasted image file. */
  async function handleFile(kind, file) {
    const f = forms[kind];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Please choose an image file (PNG, JPG, WebP…).', 'error'); return; }
    if (file.size > 30 * 1024 * 1024) { toast('That image is over 30 MB – please pick a smaller one.', 'error'); return; }

    f.msg.className = 'hint';
    f.msg.textContent = 'Processing image…';
    uploadsInFlight++;
    try {
      const ref = await storeUploadedImage(file);
      if (!f.dlg.open) return;               // dialog was closed meanwhile → cleaned up below
      f.pending = ref;
      f.value = ref;
      syncUrlField(f);
      updatePreview(kind);
    } catch (err) {
      console.warn(err);
      f.msg.className = 'hint warn';
      f.msg.textContent = 'Could not read that image. Try a PNG, JPG or WebP file.';
    } finally {
      uploadsInFlight--;
      if (!f.dlg.open) pruneImages();
    }
  }

  /** Shared validation: name required; image must be a web link, upload or empty. */
  function validate(f, label) {
    const name = f.name.value.trim();
    const image = f.value;
    if (!name) { toast(`Please enter a ${label} name.`, 'error'); f.name.focus(); return null; }
    if (image && !isStored(image) && !/^https?:\/\//i.test(image)) {
      toast('Image link must start with http:// or https://', 'error'); f.image.focus(); return null;
    }
    return { name, image };
  }

  function onGarageSubmit(e) {
    e.preventDefault();
    const f = forms.garage;
    const v = validate(f, 'garage');
    if (!v) return;
    const editing = Boolean(f.editId);
    saveGarage(f.editId, v.name, v.image);
    f.dlg.close();
    render();
    toast(editing ? 'Garage updated.' : 'Garage saved.');
  }

  function onFloorSubmit(e) {
    e.preventDefault();
    const f = forms.floor;
    const v = validate(f, 'floor');
    if (!v) return;
    const editing = Boolean(f.editId);
    saveFloor(ui.garageId, f.editId, v.name, v.image);
    f.dlg.close();
    render();
    toast(editing ? 'Floor updated.' : 'Floor added.');
  }

  function onCarSubmit(e) {
    e.preventDefault();
    const f = forms.car;
    const v = validate(f, 'car');
    if (!v) return;
    const editing = Boolean(f.editId);
    saveCar(ui.garageId, ui.floorId, f.editId, v.name, v.image);
    f.dlg.close();
    render();
    toast(editing ? 'Car updated.' : 'Car added to floor.');
  }

  /* ----- Delete confirmations ----- */
  async function confirmDeleteGarage(g) {
    const ok = await askConfirm({
      title: 'Delete garage?',
      message: `"${g.name}" will be permanently removed together with its ${plural(g.floors.length, 'floor')} and ${plural(garageCars(g), 'car')}.`,
      okText: 'Delete Garage',
    });
    if (!ok) return;
    deleteGarage(g.id);
    toast('Garage deleted.');
    goDashboard();
    render();
  }

  async function confirmDeleteFloor(g, f) {
    const ok = await askConfirm({
      title: 'Delete floor?',
      message: `"${f.name}" and its ${plural(f.cars.length, 'car')} will be permanently removed from "${g.name}".`,
      okText: 'Delete Floor',
    });
    if (!ok) return;
    deleteFloor(g.id, f.id);
    toast('Floor deleted.');
    if (ui.floorId === f.id) goGarage(g.id);   // we were inside the floor → go up one level
    render();
  }

  async function confirmDeleteCar(f, c) {
    const ok = await askConfirm({
      title: 'Delete car?',
      message: `"${c.name}" will be removed from "${f.name}".`,
      okText: 'Delete Car',
    });
    if (!ok) return;
    deleteCar(ui.garageId, f.id, c.id);
    render();
    toast('Car deleted.');
  }

  /* ------------------------------------------------------
     7. BACKUP & RESTORE
     Backups are a single JSON file. Uploaded images are embedded
     inside it, so restoring brings everything back.
  ------------------------------------------------------ */
  async function exportBackup() {
    try {
      const garages = JSON.parse(JSON.stringify(state.garages));
      const items = allItems(garages);
      const stored = items.filter((it) => isIdb(it.image)).length;
      if (stored > 20) toast(`Preparing backup with ${stored} images…`);

      await Promise.all(items.filter((it) => isIdb(it.image)).map(async (it) => {
        const blob = await idbGet(idOf(it.image)).catch(() => null);
        it.image = blob ? await blobToDataUrl(blob) : '';
      }));

      const payload = {
        app: 'gta-online-car-collection',
        version: 2,                         // Garage → Floor → Car, images embedded
        exportedAt: new Date().toISOString(),
        garages,
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `gta-collection-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Backup downloaded.');
    } catch (err) {
      console.warn(err);
      toast('Could not create the backup.', 'error');
    }
  }

  /** Move embedded images from a backup into IndexedDB (keeps LocalStorage small). */
  async function externalizeImages(garages) {
    for (const it of allItems(garages)) {
      if (!isDataUrl(it.image)) continue;
      try {
        const id = uid();
        await idbPut(id, dataUrlToBlob(it.image));
        it.image = IDB_PREFIX + id;
      } catch (err) { /* keep the inline image */ }
    }
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      // sanitize() also upgrades old backups that have cars directly in garages
      const imported = sanitize(JSON.parse(await file.text()));
      const floors = imported.garages.reduce((n, g) => n + g.floors.length, 0);
      const ok = await askConfirm({
        title: 'Restore backup?',
        message: `This will replace your current collection with ${plural(imported.garages.length, 'garage')} and ${plural(floors, 'floor')} from the file.`,
        okText: 'Restore',
      });
      if (!ok) return;

      await externalizeImages(imported.garages);
      state = imported;
      persist();
      goDashboard();
      ui.garageId = null;
      ui.floorId = null;
      render();
      pruneImages();
      toast('Collection restored.');
    } catch (err) {
      toast('That file is not a valid backup.', 'error');
    }
  }

  /* ------------------------------------------------------
     8. ROUTING & EVENT WIRING
     #/                          → dashboard
     #/garage/<id>               → floors of a garage
     #/garage/<id>/floor/<id>    → cars on a floor
  ------------------------------------------------------ */
  function route() {
    const m = location.hash.match(/^#\/garage\/([^/]+)(?:\/floor\/([^/]+))?$/);
    let gid = m ? decodeURIComponent(m[1]) : null;
    let fid = m && m[2] ? decodeURIComponent(m[2]) : null;

    const g = gid ? getGarage(gid) : null;
    if (!g) { gid = null; fid = null; }
    else if (fid && !getFloor(g, fid)) fid = null;

    // Reset the search boxes when moving between views
    if (gid !== ui.garageId) { ui.fQuery = ''; $('fSearch').value = ''; }
    if (fid !== ui.floorId)  { ui.cQuery = ''; $('cSearch').value = ''; }
    if (gid !== ui.garageId || fid !== ui.floorId) window.scrollTo(0, 0);

    ui.garageId = gid;
    ui.floorId = fid;
    render();
  }

  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');

  function init() {
    persist();   // saves any migrated data right away

    // Dashboard
    $('btnAddGarage').addEventListener('click', () => openGarageForm(null));
    $('gSearch').addEventListener('input', (e) => { ui.gQuery = e.target.value; renderDashboard(); });

    // Garage view (floors)
    $('btnBackDash').addEventListener('click', goDashboard);
    $('btnAddFloor').addEventListener('click', () => openFloorForm(null));
    $('btnEditGarage').addEventListener('click', () => openGarageForm(getGarage(ui.garageId)));
    $('btnDeleteGarage').addEventListener('click', () => confirmDeleteGarage(getGarage(ui.garageId)));
    $('fSearch').addEventListener('input', (e) => { ui.fQuery = e.target.value; renderGarageView(getGarage(ui.garageId)); });
    $('fSort').addEventListener('change', (e) => { ui.fSort = e.target.value; renderGarageView(getGarage(ui.garageId)); });

    // Floor view (cars)
    $('btnBackGarage').addEventListener('click', () => goGarage(ui.garageId));
    $('btnAddCar').addEventListener('click', () => openCarForm(null));
    $('btnEditFloor').addEventListener('click', () => openFloorForm(getFloor(getGarage(ui.garageId), ui.floorId)));
    $('btnDeleteFloor').addEventListener('click', () => confirmDeleteFloor(getGarage(ui.garageId), getFloor(getGarage(ui.garageId), ui.floorId)));
    $('cSearch').addEventListener('input', (e) => { ui.cQuery = e.target.value; render(); });
    $('cSort').addEventListener('change', (e) => { ui.cSort = e.target.value; render(); });

    // Forms
    forms.garage.form.addEventListener('submit', onGarageSubmit);
    forms.floor.form.addEventListener('submit', onFloorSubmit);
    forms.car.form.addEventListener('submit', onCarSubmit);

    Object.entries(forms).forEach(([kind, f]) => {
      const preview = debounce(() => updatePreview(kind));

      // Typing / pasting a link (GitHub, Google Drive, any URL)
      f.image.addEventListener('input', () => {
        f.value = normalizeUrl(f.image.value);
        preview();
      });

      // Upload button + file picker (on phones this also offers Google Drive)
      f.upload.addEventListener('click', () => f.file.click());
      f.file.addEventListener('change', () => { handleFile(kind, f.file.files[0]); f.file.value = ''; });

      // Remove image
      f.clear.addEventListener('click', () => { f.value = ''; syncUrlField(f); updatePreview(kind); });

      // Drag & drop an image anywhere on the dialog
      f.dlg.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); f.box.classList.add('drag'); } });
      f.dlg.addEventListener('dragleave', (e) => { if (e.target === f.dlg) f.box.classList.remove('drag'); });
      f.dlg.addEventListener('drop', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        f.box.classList.remove('drag');
        handleFile(kind, e.dataTransfer.files[0]);
      });

      // Paste an image (Ctrl+V) – e.g. a screenshot or a copied picture
      f.dlg.addEventListener('paste', (e) => {
        const img = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => x.type.startsWith('image/'));
        if (img) { e.preventDefault(); handleFile(kind, img); }
      });

      // Reset + clean up unused uploads whenever the dialog closes
      f.dlg.addEventListener('close', () => {
        f.value = '';
        f.pending = null;
        f.box.classList.remove('drag');
        pruneImages();
      });
    });

    // Close buttons + click on the dimmed backdrop
    document.querySelectorAll('dialog').forEach((dlg) => {
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close('cancel'); });
      dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close('cancel')));
    });

    // Backup / restore
    $('btnExport').addEventListener('click', exportBackup);
    $('btnImport').addEventListener('click', () => $('fileImport').click());
    $('fileImport').addEventListener('change', (e) => {
      importBackup(e.target.files[0]);
      e.target.value = '';
    });

    // Stop the browser from opening a file that is dropped outside a dialog
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

    window.addEventListener('hashchange', route);
    route();
    pruneImages();
  }

  init();
})();
