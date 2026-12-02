/* =====================================================================
   Adlany's Board — tableau blanc perso (style Adlany's)
   Canvas infini, notes, texte, formes, mind map, flèches, crayon,
   images, sections, stickers, liens, commentaires.
   Synchro : Firebase (compte Google) ou mode local.
   ===================================================================== */
(function () {
'use strict';

/* ---------------- Utils ---------------- */
const $ = s => document.querySelector(s);
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACC = '#c6f135';
const FILLS = ['#c6f135', '#23252a', '#ff8fb1', '#7cc4ff', '#ffb347', '#b39dff', '#e8e9ec'];
const INKS = ['#e8e9ec', '#c6f135', '#ff8fb1', '#7cc4ff', '#ffb347', '#9a9ca3'];
const EMOJIS = ['🔥', '⭐', '❤️', '💡', '✅', '❌', '⚡', '🎯', '📌', '🚀', '👍', '👀', '🤔', '😍', '😎', '😂', '🎨', '✏️', '📷', '🎬', '🎵', '📅', '⏰', '🏆', '💬', '❓', '❗', '💰', '📈', '🧠', '🛠️', '🌟'];
const ICONS = ['ti-star', 'ti-heart', 'ti-bolt', 'ti-flag', 'ti-bulb', 'ti-check', 'ti-x', 'ti-alert-triangle', 'ti-target', 'ti-pin', 'ti-rocket', 'ti-palette', 'ti-camera', 'ti-movie', 'ti-music', 'ti-crown'];

function fgFor(hex) {
  if (!hex) return '#e8e9ec';
  const c = hex.replace('#', '');
  const r = parseInt(c.substr(0, 2), 16), g = parseInt(c.substr(2, 2), 16), b = parseInt(c.substr(4, 2), 16);
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (l > 0.58) return hex.toLowerCase() === ACC ? '#1e2a05' : '#141518';
  return '#e8e9ec';
}
function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms || 2600);
}
const LS = {
  get(k, d) { try { const v = localStorage.getItem('adb_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('adb_' + k, JSON.stringify(v)); } catch (e) { } }
};

/* ---------------- IndexedDB (mode local : images) ---------------- */
const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('adlanys-board', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async get(k) { const db = await this.open(); return new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); },
  async set(k, v) { const db = await this.open(); return new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); }); }
};

/* ---------------- Stockage ---------------- */
let store = null;
function LocalStore() {
  let saveT = null;
  return {
    mode: 'local',
    init(onLoad) {
      IDB.get('items').then(v => {
        const data = v || LS.get('items', {}) || {};
        onLoad(data);
        setSync('local');
      }).catch(() => { onLoad(LS.get('items', {})); setSync('local'); });
    },
    put() { this.save(); },
    del() { this.save(); },
    save() {
      clearTimeout(saveT);
      saveT = setTimeout(() => { IDB.set('items', clone(items)).catch(() => LS.set('items', items)); }, 250);
    },
    putBlob(id, d) { return IDB.set('blob_' + id, d); },
    getBlob(id) { return IDB.get('blob_' + id); }
  };
}
function CloudStore(user) {
  const db = firebase.firestore();
  const base = db.collection('users').doc(user.uid);
  const col = base.collection('items');
  const bcol = base.collection('blobs');
  return {
    mode: 'cloud',
    init(onLoad) {
      let first = true;
      col.onSnapshot({ includeMetadataChanges: true }, snap => {
        const m = snap.metadata;
        setSync(m.hasPendingWrites ? 'busy' : (m.fromCache ? (navigator.onLine ? 'busy' : 'off') : 'ok'));
        if (first) {
          const data = {};
          snap.forEach(d => { data[d.id] = d.data(); });
          first = false;
          onLoad(data, { fromCache: m.fromCache });
          return;
        }
        let changed = false;
        snap.docChanges().forEach(ch => {
          const id = ch.doc.id;
          if (id === editingId || drag.ids.has(id)) return;
          if (ch.type === 'removed') { if (items[id]) { delete items[id]; sel.delete(id); changed = true; } }
          else {
            const d = ch.doc.data();
            if (JSON.stringify(d) !== JSON.stringify(items[id])) { items[id] = d; changed = true; }
          }
        });
        if (changed) render();
      }, err => { console.error(err); setSync('off'); toast('Mouchkil f synchro : ' + err.message, 5000); });
    },
    put(id, obj) { col.doc(id).set(clone(obj)).catch(e => toast('Ma tsejelch : ' + e.message, 5000)); },
    del(id) { col.doc(id).delete().catch(() => { }); },
    putBlob(id, d) { return bcol.doc(id).set({ d }); },
    getBlob(id) { return bcol.doc(id).get().then(s => (s.exists ? s.data().d : null)); }
  };
}
function setSync(s) {
  const el = $('#sync'), t = $('#syncTxt');
  el.className = 'sync ' + (s === 'ok' ? 'ok' : s === 'busy' ? 'busy' : s === 'off' ? 'off' : '');
  t.textContent = { ok: 'Synchronisé', busy: 'Kaysynchroniser…', off: 'Hors ligne', local: 'Mode local' }[s] || s;
}

/* ---------------- État ---------------- */
let items = {};
const blobs = {};
const sel = new Set();
let tool = 'A';
let view = LS.get('view', { x: 120, y: 80, z: 1 });
let editingId = null;
let editBefore = null;
let lastShape = 'round';
let zTop = 1;
const dom = {};
let ML = {};
const drag = { ids: new Set() };
const H = { undo: [], redo: [] };

const stage = $('#stage'), world = $('#world'), itemsEl = $('#items'), linksEl = $('#links'), overlay = $('#overlay');

/* ---------------- Historique ---------------- */
function setItem(id, obj) {
  if (obj) { items[id] = clone(obj); store.put(id, items[id]); }
  else { if (items[id]) { delete items[id]; store.del(id); } sel.delete(id); }
}
function commit(changes) {
  changes = changes.filter(c => JSON.stringify(c[1]) !== JSON.stringify(c[2]));
  if (!changes.length) { render(); return; }
  changes.forEach(([id, , a]) => setItem(id, a));
  H.undo.push(changes); if (H.undo.length > 300) H.undo.shift();
  H.redo = [];
  render();
}
function undo() {
  const ch = H.undo.pop(); if (!ch) return;
  for (let i = ch.length - 1; i >= 0; i--) setItem(ch[i][0], ch[i][1]);
  H.redo.push(ch); render();
}
function redo() {
  const ch = H.redo.pop(); if (!ch) return;
  ch.forEach(([id, , a]) => setItem(id, a));
  H.undo.push(ch); render();
}
function nextZ() { zTop = Math.max(zTop, ...Object.values(items).map(i => i.z || 0)) + 1; return zTop; }
function add(obj, edit) {
  const id = uid();
  obj.z = obj.type === 'section' ? -1000 + nextZ() : nextZ();
  commit([[id, null, obj]]);
  sel.clear(); sel.add(id); render();
  if (edit) { startEdit(id); setTimeout(() => { if (editingId === id && dom[id]) { const tx = dom[id].querySelector('.txt'); if (tx && document.activeElement !== tx) tx.focus(); } }, 0); }
  return id;
}

/* ---------------- Vue (pan / zoom) ---------------- */
function applyView() {
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
  let s = 22 * view.z;
  while (s < 14) s *= 2;
  stage.style.backgroundSize = `${s}px ${s}px`;
  stage.style.backgroundImage = view.z < 0.5 ? 'radial-gradient(#2f3d17 1.1px,transparent 1.2px)' : '';
  stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('#zoomPct').textContent = Math.round(view.z * 100) + '%';
  clearTimeout(applyView._t); applyView._t = setTimeout(() => LS.set('view', view), 300);
  placeFbar();
}
function toWorld(cx, cy) {
  const r = stage.getBoundingClientRect();
  return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z };
}
function toScreen(x, y) {
  const r = stage.getBoundingClientRect();
  return { x: x * view.z + view.x + r.left, y: y * view.z + view.y + r.top };
}
function zoomAt(f, cx, cy) {
  const r = stage.getBoundingClientRect();
  const sx = cx - r.left, sy = cy - r.top;
  const wx = (sx - view.x) / view.z, wy = (sy - view.y) / view.z;
  const z2 = clamp(view.z * f, 0.1, 4);
  view.x = sx - wx * z2; view.y = sy - wy * z2; view.z = z2;
  applyView();
}
function zoomCenter(f) { const r = stage.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); }
function fitAll() {
  const b = contentBounds();
  const r = stage.getBoundingClientRect();
  if (!b) { view = { x: r.width / 2, y: r.height / 2, z: 1 }; applyView(); return; }
  const pad = 80;
  const z = clamp(Math.min((r.width - pad * 2) / Math.max(b.w, 1), (r.height - pad * 2) / Math.max(b.h, 1)), 0.1, 1.5);
  view.z = z; view.x = r.width / 2 - (b.x + b.w / 2) * z; view.y = r.height / 2 - (b.y + b.h / 2) * z;
  applyView();
}

/* ---------------- Géométrie ---------------- */
function bbox(it) {
  if (!it) return null;
  const el = dom[it.id];
  switch (it.type) {
    case 'mind': { const m = ML[it.id]; if (!m) return null; return { x: m.cx - m.w / 2, y: m.cy - m.h / 2, w: m.w, h: m.h }; }
    case 'sticker': { const s = it.size || 48; return { x: it.x - s / 2, y: it.y - s / 2, w: s, h: s }; }
    case 'stroke': {
      const p = it.pts || []; if (!p.length) return null;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    case 'arrow': {
      const e = arrowEnds(it); if (!e) return null;
      return { x: Math.min(e.a.x, e.b.x), y: Math.min(e.a.y, e.b.y), w: Math.abs(e.a.x - e.b.x), h: Math.abs(e.a.y - e.b.y) };
    }
    default:
      return { x: it.x, y: it.y, w: it.w || (el ? el.offsetWidth : 100), h: it.h || (el ? el.offsetHeight : 40) };
  }
}
function contentBounds(ids) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, any = false;
  (ids || Object.keys(items)).forEach(id => {
    const b = bbox(items[id]); if (!b) return; any = true;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    if (items[id].type === 'section') y0 = Math.min(y0, b.y - 34);
  });
  return any ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
function edgePoint(b, tx, ty) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = (b.w / 2 + 6) / Math.abs(dx || 1e-9), sy = (b.h / 2 + 6) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}
function endRef(end) {
  if (end && end.id && items[end.id]) { const b = bbox(items[end.id]); if (b) return { b }; }
  if (end && end.x != null) return { p: { x: end.x, y: end.y } };
  return null;
}
function arrowEnds(it) {
  const A = endRef(it.from), B = endRef(it.to);
  if (!A || !B) return null;
  const ca = A.p || { x: A.b.x + A.b.w / 2, y: A.b.y + A.b.h / 2 };
  const cb = B.p || { x: B.b.x + B.b.w / 2, y: B.b.y + B.b.h / 2 };
  const a = A.b ? edgePoint(A.b, cb.x, cb.y) : ca;
  const b = B.b ? edgePoint(B.b, ca.x, ca.y) : cb;
  return { a, b };
}
function hit(b, r) { return b && b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y; }
function inside(b, r) { return b && b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h; }
function smoothPath(p) {
  if (p.length < 4) return '';
  if (p.length === 4) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${mx} ${my}`;
  }
  d += `L${p[p.length - 2]} ${p[p.length - 1]}`;
  return d;
}

/* ---------------- Mind map ---------------- */
function mindKids() {
  const k = {};
  Object.values(items).forEach(n => { if (n.type === 'mind' && n.parent && items[n.parent]) (k[n.parent] = k[n.parent] || []).push(n); });
  Object.values(k).forEach(a => a.sort((x, y) => (x.order || 0) - (y.order || 0)));
  return k;
}
function mindRoot(id) { let n = items[id]; let g = 0; while (n && n.parent && items[n.parent] && g++ < 200) n = items[n.parent]; return n; }
function layoutMind() {
  ML = {};
  const kids = mindKids();
  const sz = id => { const el = dom[id]; return el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 110, h: 40 }; };
  const GY = 16, GX = 54;
  const memo = {};
  const subH = (id, side) => {
    const key = id + '|' + side; if (memo[key] != null) return memo[key];
    const ks = (kids[id] || []).filter(k => (k.side || 1) === side);
    let t = ks.reduce((s, k) => s + subH(k.id, side), 0) + GY * Math.max(0, ks.length - 1);
    return (memo[key] = Math.max(sz(id).h, t));
  };
  const place = (n, cx, cy, side) => {
    const s = sz(n.id);
    ML[n.id] = { cx, cy, w: s.w, h: s.h, side };
    const ks = (kids[n.id] || []).filter(k => (k.side || 1) === side);
    const tot = ks.reduce((a, k) => a + subH(k.id, side), 0) + GY * Math.max(0, ks.length - 1);
    let y = cy - tot / 2;
    ks.forEach(k => {
      const h = subH(k.id, side), ks2 = sz(k.id);
      place(k, cx + side * (s.w / 2 + GX + ks2.w / 2), y + h / 2, side);
      y += h + GY;
    });
  };
  Object.values(items).forEach(n => {
    if (n.type !== 'mind' || (n.parent && items[n.parent])) return;
    const s = sz(n.id);
    ML[n.id] = { cx: n.x, cy: n.y, w: s.w, h: s.h, side: 0 };
    [1, -1].forEach(side => {
      const ks = (kids[n.id] || []).filter(k => (k.side || 1) === side);
      const tot = ks.reduce((a, k) => a + subH(k.id, side), 0) + GY * Math.max(0, ks.length - 1);
      let y = n.y - tot / 2;
      ks.forEach(k => {
        const h = subH(k.id, side), ks2 = sz(k.id);
        place(k, n.x + side * (s.w / 2 + GX + ks2.w / 2), y + h / 2, side);
        y += h + GY;
      });
    });
  });
}
function addMindChild(pid, side) {
  const p = items[pid]; if (!p) return;
  if (!side) side = p.parent ? (p.side || 1) : 1;
  const o = { type: 'mind', parent: pid, side, order: Date.now(), text: 'Idée', font: p.font || 'sans' };
  if (p.parent && p.color) o.color = p.color;
  add(o, true);
}
function addMindSibling(id) {
  const n = items[id]; if (!n || !n.parent) return addMindChild(id);
  const sibs = Object.values(items).filter(x => x.parent === n.parent && (x.side || 1) === (n.side || 1)).sort((a, b) => (a.order || 0) - (b.order || 0));
  const i = sibs.findIndex(x => x.id === id);
  const next = sibs[i + 1];
  const order = next ? ((n.order || 0) + (next.order || 0)) / 2 : (n.order || 0) + 1000;
  add({ type: 'mind', parent: n.parent, side: n.side || 1, order, text: 'Idée', font: n.font || 'sans', color: n.color }, true);
}
function mindSubtree(id) {
  const out = [id]; const kids = mindKids();
  for (let i = 0; i < out.length; i++) (kids[out[i]] || []).forEach(k => out.push(k.id));
  return out;
}

/* ---------------- Rendu ---------------- */
function ensureEl(it) {
  let el = dom[it.id];
  if (el && el.dataset.type === it.type) return el;
  if (el) el.remove();
  el = document.createElement('div');
  el.className = 'it ' + it.type;
  el.dataset.id = it.id; el.dataset.type = it.type;
  switch (it.type) {
    case 'note': case 'text': case 'mind': el.innerHTML = '<div class="txt"></div>'; break;
    case 'shape': el.innerHTML = '<div class="bg"></div><div class="txt"></div>'; break;
    case 'section': el.innerHTML = '<div class="stitle"><span class="txt"></span></div>'; break;
    case 'image': el.innerHTML = '<div class="ph"><i class="ti ti-photo"></i></div>'; break;
    case 'link': el.innerHTML = '<div class="li"><i class="ti ti-link"></i></div><div class="lt"><b></b><span></span></div><div class="go" title="7el l-lien"><i class="ti ti-external-link"></i></div>'; break;
    case 'comment': el.innerHTML = '<div class="pin"><i class="ti ti-message"></i></div><div class="cbody"><span class="txt"></span></div>'; break;
    case 'sticker': break;
  }
  itemsEl.appendChild(el);
  dom[it.id] = el;
  return el;
}
function setText(el, t) {
  const tx = el.querySelector('.txt'); if (!tx) return;
  if (tx.getAttribute('contenteditable') === 'true') return;
  if (tx.textContent !== (t || '')) tx.textContent = t || '';
}
function shapeSvg(kind, w, h, fill, stroke) {
  const sw = 2, a = sw / 2;
  const st = stroke ? `stroke="${stroke}" stroke-width="${sw}"` : 'stroke="none"';
  let s;
  switch (kind) {
    case 'rect': s = `<rect x="${a}" y="${a}" width="${w - sw}" height="${h - sw}" rx="3" fill="${fill}" ${st}/>`; break;
    case 'ellipse': s = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - a}" ry="${h / 2 - a}" fill="${fill}" ${st}/>`; break;
    case 'diamond': s = `<polygon points="${w / 2},${a} ${w - a},${h / 2} ${w / 2},${h - a} ${a},${h / 2}" fill="${fill}" ${st} stroke-linejoin="round"/>`; break;
    case 'pill': s = `<rect x="${a}" y="${a}" width="${w - sw}" height="${h - sw}" rx="${(h - sw) / 2}" fill="${fill}" ${st}/>`; break;
    default: s = `<rect x="${a}" y="${a}" width="${w - sw}" height="${h - sw}" rx="12" fill="${fill}" ${st}/>`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block">${s}</svg>`;
}
function loadBlob(id) {
  if (blobs[id] !== undefined) return;
  blobs[id] = null;
  store.getBlob(id).then(d => { blobs[id] = d || ''; render(); }).catch(() => { blobs[id] = ''; });
}
function updEl(it) {
  const el = ensureEl(it);
  el.classList.toggle('f-hand', it.font === 'hand');
  el.classList.toggle('b', !!it.bold);
  el.classList.toggle('i', !!it.italic);
  el.style.zIndex = (it.z || 0) + 2000;
  switch (it.type) {
    case 'note': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = (it.w || 200) + 'px';
      el.style.minHeight = (it.h || 60) + 'px';
      const c = it.color || ACC; el.style.background = c; el.style.color = fgFor(c);
      setText(el, it.text); break;
    }
    case 'text': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px';
      el.style.width = it.w ? it.w + 'px' : 'auto';
      el.querySelector('.txt').style.whiteSpace = it.w ? 'pre-wrap' : 'pre';
      el.style.color = it.color || '#e8e9ec'; el.style.fontSize = (it.size || 16) + 'px';
      setText(el, it.text); break;
    }
    case 'shape': {
      const w = it.w || 160, h = it.h || 90;
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px';
      const fill = it.fill || '#23252a', stroke = it.noStroke ? null : (it.stroke || ACC);
      const sig = [it.kind, w, h, fill, stroke].join('|');
      const bg = el.querySelector('.bg');
      if (bg.dataset.sig !== sig) { bg.innerHTML = shapeSvg(it.kind || 'round', w, h, fill, stroke); bg.dataset.sig = sig; }
      el.style.color = fgFor(fill === 'none' ? '#141518' : fill);
      el.style.fontSize = (it.size || 14) + 'px';
      setText(el, it.text); break;
    }
    case 'mind': {
      const root = !it.parent || !items[it.parent];
      el.classList.toggle('root', root);
      if (!root && it.color) { el.style.background = it.color; el.style.borderColor = it.color; el.style.color = fgFor(it.color); }
      else { el.style.background = ''; el.style.borderColor = ''; el.style.color = ''; }
      setText(el, it.text); break;
    }
    case 'section': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = (it.w || 400) + 'px'; el.style.height = (it.h || 300) + 'px';
      el.style.borderColor = it.color || ''; el.style.background = it.color ? it.color + '0d' : '';
      el.querySelector('.stitle').style.color = it.color || '';
      setText(el, it.text); break;
    }
    case 'image': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = (it.w || 300) + 'px'; el.style.height = (it.h || 200) + 'px';
      const d = blobs[it.blob];
      if (d === undefined) loadBlob(it.blob);
      if (d && el.dataset.src !== it.blob) { el.innerHTML = ''; const img = document.createElement('img'); img.src = d; img.draggable = false; el.appendChild(img); el.dataset.src = it.blob; }
      break;
    }
    case 'sticker': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px';
      const s = it.size || 48; el.style.fontSize = s + 'px';
      const html = it.icon ? `<i class="ti ${esc(it.icon)}" style="color:${esc(it.color || ACC)}"></i>` : esc(it.emoji || '⭐');
      if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
      break;
    }
    case 'link': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = (it.w || 280) + 'px';
      let host = it.url || ''; try { host = new URL(it.url).hostname.replace(/^www\./, ''); } catch (e) { }
      el.querySelector('.lt b').textContent = it.title || host || 'Lien';
      el.querySelector('.lt span').textContent = it.url || '';
      break;
    }
    case 'comment': {
      el.style.left = it.x + 'px'; el.style.top = it.y + 'px';
      setText(el, it.text || '…'); break;
    }
  }
  el.classList.toggle('sel', sel.has(it.id));
  return el;
}
function render() {
  const live = new Set();
  const list = Object.entries(items).map(([id, it]) => { it.id = id; return it; })
    .filter(it => it.type !== 'arrow' && it.type !== 'stroke');
  list.forEach(it => { live.add(it.id); updEl(it); });
  Object.keys(dom).forEach(id => { if (!live.has(id)) { dom[id].remove(); delete dom[id]; } });
  Object.entries(items).forEach(([id, it]) => { it.id = id; });
  layoutMind();
  Object.entries(ML).forEach(([id, m]) => { const el = dom[id]; if (el) { el.style.left = m.cx + 'px'; el.style.top = m.cy + 'px'; } });
  // handles
  itemsEl.querySelectorAll('.handle,.mdot').forEach(h => h.remove());
  if (sel.size === 1 && !editingId) {
    const id = [...sel][0], it = items[id], el = dom[id];
    if (it && el && ['note', 'shape', 'section', 'image', 'text', 'link', 'sticker'].includes(it.type)) {
      const h = document.createElement('div'); h.className = 'handle'; h.dataset.h = id;
      if (it.type === 'sticker') { h.style.right = 'auto'; h.style.bottom = 'auto'; h.style.left = '100%'; h.style.top = '100%'; }
      el.appendChild(h);
    }
    if (it && it.type === 'mind' && ML[id]) {
      const m = ML[id];
      const sides = m.side === 0 ? [-1, 1] : [m.side];
      sides.forEach(sd => {
        const d = document.createElement('div'); d.className = 'mdot'; d.textContent = '+';
        d.dataset.mdot = id; d.dataset.side = sd;
        d.style.left = (m.cx + sd * (m.w / 2 + 18)) + 'px'; d.style.top = m.cy + 'px';
        itemsEl.appendChild(d);
      });
    }
  }
  renderLinks();
  placeFbar();
}
function renderLinks() {
  let s = '<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="context-stroke" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>';
  // mind connectors
  Object.values(items).forEach(n => {
    if (n.type !== 'mind' || !n.parent || !ML[n.id] || !ML[n.parent]) return;
    const a = ML[n.parent], b = ML[n.id], sd = b.side || 1;
    const x1 = a.cx + sd * a.w / 2, y1 = a.cy, x2 = b.cx - sd * b.w / 2, y2 = b.cy, mx = (x1 + x2) / 2;
    const col = n.color || '#5f6a3a';
    s += `<path d="M${x1} ${y1}C${mx} ${y1},${mx} ${y2},${x2} ${y2}" stroke="${col}" stroke-width="2" fill="none" opacity="${n.color ? .75 : 1}"/>`;
  });
  // strokes + arrows
  Object.values(items).sort((a, b) => (a.z || 0) - (b.z || 0)).forEach(it => {
    if (it.type === 'stroke') {
      const d = smoothPath(it.pts || []); if (!d) return;
      const on = sel.has(it.id);
      if (on) s += `<path d="${d}" stroke="${ACC}" stroke-width="${(it.width || 3) + 6}" opacity=".25" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      s += `<path d="${d}" stroke="${it.color || ACC}" stroke-width="${it.width || 3}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      s += `<path d="${d}" data-id="${it.id}" stroke="transparent" stroke-width="${Math.max(14, (it.width || 3) + 10)}" fill="none" pointer-events="stroke" stroke-linecap="round"/>`;
    } else if (it.type === 'arrow') {
      const e = arrowEnds(it); if (!e) return;
      const on = sel.has(it.id);
      let d;
      if (it.curve) {
        const mx = (e.a.x + e.b.x) / 2, my = (e.a.y + e.b.y) / 2, dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
        d = `M${e.a.x} ${e.a.y}Q${mx - dy * 0.25} ${my + dx * 0.25} ${e.b.x} ${e.b.y}`;
      } else d = `M${e.a.x} ${e.a.y}L${e.b.x} ${e.b.y}`;
      const col = on ? ACC : (it.color || '#9a9ca3');
      const head = it.head || 'end';
      const mk = (head === 'end' || head === 'both') ? 'marker-end="url(#ah)"' : '';
      const ms = head === 'both' ? 'marker-start="url(#ah)"' : '';
      s += `<path d="${d}" stroke="${col}" stroke-width="${on ? 2.5 : 2}" fill="none" ${it.dash ? 'stroke-dasharray="7 6"' : ''} ${mk} ${ms} stroke-linecap="round"/>`;
      s += `<path d="${d}" data-id="${it.id}" stroke="transparent" stroke-width="16" fill="none" pointer-events="stroke"/>`;
    }
  });
  linksEl.innerHTML = s;
}

/* ---------------- Barre de format ---------------- */
const fbar = $('#fbar');
function selItems() { return [...sel].map(id => items[id]).filter(Boolean); }
function placeFbar() {
  if (!sel.size || drag.active || $('#pop').classList.contains('hidden') === false) { fbar.classList.add('hidden'); return; }
  const b = contentBounds([...sel]); if (!b) { fbar.classList.add('hidden'); return; }
  buildFbar();
  fbar.classList.remove('hidden');
  const r = stage.getBoundingClientRect();
  const tl = toScreen(b.x, b.y), br = toScreen(b.x + b.w, b.y + b.h);
  const cx = (tl.x + br.x) / 2;
  let top = tl.y - r.top + 46 - 56;
  if (top < 52) top = br.y - r.top + 46 + 14;
  const half = fbar.offsetWidth / 2;
  fbar.style.left = clamp(cx, half + 8, window.innerWidth - half - 8) + 'px';
  fbar.style.top = clamp(top, 52, window.innerHeight - 60) + 'px';
}
let fbarSig = '';
function buildFbar() {
  const its = selItems();
  const types = [...new Set(its.map(i => i.type))];
  const one = types.length === 1 ? types[0] : null;
  const f = its[0] || {};
  const B = [];
  const btn = (act, html, on, title) => B.push(`<button data-act="${act}" class="${on ? 'on' : ''}" title="${title || ''}">${html}</button>`);
  const sep = () => B.push('<span class="s"></span>');
  const textual = ['note', 'text', 'shape', 'mind', 'section', 'comment'];
  if (one && textual.includes(one) && one !== 'comment') {
    btn('font:sans', '<span class="fm">Montserrat</span>', f.font !== 'hand', 'Police normale');
    btn('font:hand', '<span class="fh">Manuscrite</span>', f.font === 'hand', 'Police manuscrite');
    if (one !== 'section') {
      btn('bold', '<i class="ti ti-bold"></i>', !!f.bold, 'Gras (Ctrl B)');
      btn('italic', '<i class="ti ti-italic"></i>', !!f.italic, 'Italique (Ctrl I)');
    }
    if (one === 'text' || one === 'shape') { btn('size:-', '<i class="ti ti-text-decrease"></i>', false, 'Sghar'); btn('size:+', '<i class="ti ti-text-increase"></i>', false, 'Kber'); }
    sep();
  }
  if (one === 'shape') {
    const kinds = { round: 'ti-square-rounded', rect: 'ti-square', ellipse: 'ti-circle', diamond: 'ti-diamond', pill: 'ti-pill' };
    Object.entries(kinds).forEach(([k, ic]) => btn('kind:' + k, `<i class="ti ${ic}"></i>`, (f.kind || 'round') === k, k));
    btn('stroke', '<i class="ti ti-border-outer"></i>', !f.noStroke, 'Contour');
    sep();
  }
  if (one && ['note', 'shape', 'mind', 'section'].includes(one)) {
    FILLS.forEach(c => btn('fill:' + c, `<span class="sw" style="background:${c}"></span>`, (one === 'shape' ? f.fill : f.color) === c, 'Lon'));
    sep();
  }
  if (one && ['text', 'arrow', 'stroke'].includes(one)) {
    INKS.forEach(c => btn('ink:' + c, `<span class="sw" style="background:${c}"></span>`, f.color === c, 'Lon'));
    sep();
  }
  if (one === 'arrow') {
    btn('dash', '<i class="ti ti-line-dashed"></i>', !!f.dash, 'Pointillé');
    btn('curve', '<i class="ti ti-vector-spline"></i>', !!f.curve, 'Courbe');
    btn('head', '<i class="ti ti-arrows-horizontal"></i>', f.head === 'both', 'Jouj rousat');
    sep();
  }
  if (one === 'stroke') {
    [2, 4, 8].forEach(w => btn('width:' + w, `<span style="display:block;width:16px;height:${w}px;border-radius:4px;background:currentColor"></span>`, (f.width || 3) === w || (w === 4 && !f.width), 'Ghlid'));
    sep();
  }
  if (one === 'sticker') { btn('ssize:-', '<i class="ti ti-minus"></i>', false, 'Sgher'); btn('ssize:+', '<i class="ti ti-plus"></i>', false, 'Kber'); sep(); }
  if (one === 'link' && its.length === 1) { btn('editlink', '<i class="ti ti-edit"></i>', false, 'Bdel'); btn('openlink', '<i class="ti ti-external-link"></i>', false, '7el'); sep(); }
  if (one === 'comment' && its.length === 1) { btn('editcomment', '<i class="ti ti-edit"></i>', false, 'Bdel'); sep(); }
  if (one === 'mind' && its.length === 1) { btn('mchild', '<i class="ti ti-git-branch"></i>', false, 'Zid wlid (Tab)'); sep(); }
  if (!its.every(i => i.type === 'mind' && i.parent)) {
    btn('front', '<i class="ti ti-stack-front"></i>', false, 'L-gdam');
    btn('back', '<i class="ti ti-stack-back"></i>', false, 'L-lor');
  }
  btn('dup', '<i class="ti ti-copy"></i>', false, 'Dupliquer (Ctrl D)');
  btn('del', '<i class="ti ti-trash"></i>', false, 'Mse7 (Suppr)');
  const html = B.join('');
  if (html !== fbarSig) { fbar.innerHTML = html; fbarSig = html; }
}
fbar.addEventListener('pointerdown', e => e.stopPropagation());
fbar.addEventListener('mousedown', e => e.preventDefault());
fbar.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const [act, val] = b.dataset.act.split(':');
  doAct(act, val);
});
function editLive(fn) {
  // modifie la sélection avec historique
  const ch = [];
  selItems().forEach(it => { const before = clone(it); const after = clone(it); if (fn(after) !== false) ch.push([it.id, before, after]); });
  commit(ch);
  if (editingId && dom[editingId]) { const tx = dom[editingId].querySelector('.txt'); if (tx) tx.focus(); }
}
function doAct(act, val) {
  switch (act) {
    case 'font': editLive(i => { i.font = val; }); break;
    case 'bold': { const v = !selItems()[0].bold; editLive(i => { i.bold = v; }); break; }
    case 'italic': { const v = !selItems()[0].italic; editLive(i => { i.italic = v; }); break; }
    case 'size': editLive(i => { const d = i.type === 'text' ? 16 : 14; i.size = clamp((i.size || d) + (val === '+' ? 4 : -2), 10, 120); }); break;
    case 'kind': lastShape = val; editLive(i => { i.kind = val; if (val === 'ellipse' || val === 'diamond') { /* ok */ } }); break;
    case 'stroke': { const v = !selItems()[0].noStroke; editLive(i => { i.noStroke = v; }); break; }
    case 'fill': editLive(i => { if (i.type === 'shape') i.fill = val; else if (i.type === 'mind' && !i.parent) return false; else i.color = val; }); break;
    case 'ink': editLive(i => { i.color = val; }); break;
    case 'dash': { const v = !selItems()[0].dash; editLive(i => { i.dash = v; }); break; }
    case 'curve': { const v = !selItems()[0].curve; editLive(i => { i.curve = v; }); break; }
    case 'head': { const v = selItems()[0].head === 'both' ? 'end' : 'both'; editLive(i => { i.head = v; }); break; }
    case 'width': editLive(i => { i.width = +val; }); break;
    case 'ssize': editLive(i => { i.size = clamp((i.size || 48) + (val === '+' ? 12 : -12), 16, 400); }); break;
    case 'front': editLive(i => { i.z = i.type === 'section' ? -1000 + nextZ() : nextZ(); }); break;
    case 'back': { const mn = Math.min(...Object.values(items).map(x => x.z || 0)); editLive(i => { i.z = i.type === 'section' ? Math.min(mn, -1000) - 1 : mn - 1; }); break; }
    case 'dup': duplicate(); break;
    case 'del': deleteSel(); break;
    case 'editlink': linkForm(selItems()[0]); break;
    case 'openlink': openUrl(selItems()[0].url); break;
    case 'editcomment': commentForm(selItems()[0]); break;
    case 'mchild': addMindChild(selItems()[0].id); break;
  }
}
function openUrl(u) { if (u) window.open(u, '_blank', 'noopener'); }

/* ---------------- Édition texte ---------------- */
function startEdit(id) {
  const it = items[id], el = dom[id]; if (!it || !el) return;
  const tx = el.querySelector('.txt'); if (!tx) return;
  if (editingId) finishEdit();
  editingId = id; editBefore = clone(it);
  sel.clear(); sel.add(id);
  tx.setAttribute('contenteditable', 'true');
  tx.focus();
  const r = document.createRange(); r.selectNodeContents(tx);
  const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  render();
  tx.onblur = () => setTimeout(() => { if (editingId === id && document.activeElement !== tx) finishEdit(); }, 0);
  tx.oninput = () => { if (it.type === 'mind') { layoutMind(); Object.entries(ML).forEach(([k, m]) => { const e = dom[k]; if (e) { e.style.left = m.cx + 'px'; e.style.top = m.cy + 'px'; } }); renderLinks(); } placeFbar(); };
}
function finishEdit() {
  const id = editingId; if (!id) return;
  editingId = null;
  const el = dom[id], it = items[id];
  if (!el || !it) { render(); return; }
  const tx = el.querySelector('.txt');
  tx.setAttribute('contenteditable', 'false'); tx.onblur = null; tx.oninput = null;
  let t = tx.innerText.replace(/\n$/, '');
  if (it.type === 'mind' || it.type === 'section') t = t.replace(/\n/g, ' ');
  const after = Object.assign(clone(items[id]), { text: t });
  if (!t.trim() && it.type === 'text') { commit([[id, editBefore, null]]); return; }
  // garder les changements de style faits pendant l'édition
  commit([[id, editBefore, after]]);
  window.getSelection().removeAllRanges();
}

/* ---------------- Sélection / suppression / copie ---------------- */
function deleteSel() {
  if (!sel.size) return;
  const ids = new Set();
  [...sel].forEach(id => { const it = items[id]; if (!it) return; if (it.type === 'mind') mindSubtree(id).forEach(x => ids.add(x)); else ids.add(id); });
  Object.values(items).forEach(a => { if (a.type === 'arrow' && ((a.from && ids.has(a.from.id)) || (a.to && ids.has(a.to.id)))) ids.add(a.id); });
  const ch = [...ids].map(id => [id, clone(items[id]), null]);
  sel.clear();
  commit(ch);
}
let clip = null;
function copySel() {
  if (!sel.size) return false;
  const ids = new Set();
  [...sel].forEach(id => { const it = items[id]; if (it && it.type === 'mind') mindSubtree(id).forEach(x => ids.add(x)); else ids.add(id); });
  clip = [...ids].map(id => clone(items[id])).filter(Boolean);
  try { navigator.clipboard.writeText('ADB:' + JSON.stringify(clip)).catch(() => { }); } catch (e) { }
  return true;
}
function pasteItems(list, offset) {
  if (!list || !list.length) return;
  const map = {}; list.forEach(it => { map[it.id] = uid(); });
  const dx = offset == null ? 30 : offset, ch = [];
  sel.clear();
  list.forEach(src => {
    const it = clone(src); const nid = map[src.id]; it.id = nid; it.z = nextZ() + ch.length;
    if (it.type === 'section') it.z -= 1000;
    if (it.type === 'mind') { if (it.parent && map[it.parent]) it.parent = map[it.parent]; else if (it.parent) { delete it.parent; it.x = (ML[src.id] || {}).cx || 0; it.y = (ML[src.id] || {}).cy || 0; } }
    if (it.x != null && !(it.type === 'mind' && it.parent)) { it.x += dx; it.y += dx; }
    if (it.type === 'stroke') it.pts = it.pts.map(v => v + dx);
    if (it.type === 'arrow') ['from', 'to'].forEach(k => { const e = it[k]; if (e && e.id) { if (map[e.id]) e.id = map[e.id]; } else if (e) { e.x += dx; e.y += dx; } });
    ch.push([nid, null, it]);
    if (!(it.type === 'mind' && it.parent)) sel.add(nid);
  });
  commit(ch);
}
function duplicate() { if (copySel()) pasteItems(clip, 30); }

/* ---------------- Images ---------------- */
function compress(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        let max = 1600, out = null, q = 0.85;
        for (let k = 0; k < 8; k++) {
          const s = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/webp', q);
          if (out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/jpeg', q);
          if (out.length < 900000) break;
          max *= 0.8; q = Math.max(0.6, q - 0.05);
        }
        res({ d: out, w: img.width, h: img.height });
      };
      img.onerror = rej; img.src = fr.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}
async function addImages(files, at) {
  let p = at || viewCenter();
  for (const f of files) {
    if (!f.type || f.type.indexOf('image') !== 0) continue;
    try {
      toast('Kantelle3 tswira…', 8000);
      const r = await compress(f);
      const bid = uid();
      blobs[bid] = r.d;
      await store.putBlob(bid, r.d);
      const w = Math.min(420, r.w), h = Math.round(w * r.h / r.w);
      add({ type: 'image', x: p.x - w / 2, y: p.y - h / 2, w, h, blob: bid });
      p = { x: p.x + 40, y: p.y + 40 };
      toast('Tswira tzadat');
    } catch (e) { console.error(e); toast('Ma t9edrtch nzid tswira : ' + (e.message || e), 5000); }
  }
}
function viewCenter() { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); }

/* ---------------- Popovers ---------------- */
const pop = $('#pop');
function closePop() { pop.classList.add('hidden'); pop.innerHTML = ''; placeFbar(); }
function openPopAt(sx, sy, html) {
  pop.innerHTML = html; pop.classList.remove('hidden');
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = clamp(sx, 8, window.innerWidth - w - 8) + 'px';
  pop.style.top = clamp(sy, 54, window.innerHeight - h - 8) + 'px';
  fbar.classList.add('hidden');
}
pop.addEventListener('pointerdown', e => e.stopPropagation());
function stickerPicker(wp, sx, sy) {
  openPopAt(sx, sy, `<div class="emo">${EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div><div class="icons">${ICONS.map(i => `<button data-i="${i}"><i class="ti ${i}"></i></button>`).join('')}</div>`);
  pop.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    closePop(); pop.onclick = null;
    if (b.dataset.e) add({ type: 'sticker', x: wp.x, y: wp.y, size: 56, emoji: b.dataset.e });
    else add({ type: 'sticker', x: wp.x, y: wp.y, size: 56, icon: b.dataset.i, color: ACC });
    setTool('A');
  };
}
function centerXY() { return { x: window.innerWidth / 2 - 150, y: window.innerHeight / 3 }; }
function linkForm(it, wp) {
  const c = centerXY();
  openPopAt(c.x, c.y, `<div class="form"><label>Lien (URL)</label><input id="fUrl" placeholder="https://behance.net/…" value="${esc(it ? it.url : '')}"><label>Titre (ikhtiyari)</label><input id="fTitle" placeholder="Inspiration poster" value="${esc(it ? it.title || '' : '')}"><div class="row"><button class="cancel">Annuler</button><button class="ok">Valider</button></div></div>`);
  const u = $('#fUrl'); u.focus();
  const ok = () => {
    let url = u.value.trim(); const title = $('#fTitle').value.trim();
    if (!url) { closePop(); return; }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    closePop();
    if (it) { const b = clone(it); commit([[it.id, b, Object.assign(clone(it), { url, title })]]); }
    else add({ type: 'link', x: wp.x, y: wp.y, w: 280, url, title });
    setTool('A');
  };
  pop.querySelector('.ok').onclick = ok; pop.querySelector('.cancel').onclick = () => { closePop(); setTool('A'); };
  pop.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { closePop(); setTool('A'); } e.stopPropagation(); });
}
function commentForm(it, wp) {
  const c = centerXY();
  openPopAt(c.x, c.y, `<div class="form"><label>Commentaire</label><textarea id="fCom" rows="4" placeholder="Mola7ada…">${esc(it ? it.text : '')}</textarea><div class="row"><button class="cancel">Annuler</button><button class="ok">Valider</button></div></div>`);
  const t = $('#fCom'); t.focus();
  const ok = () => {
    const text = t.value.trim(); closePop();
    if (it) commit([[it.id, clone(it), Object.assign(clone(it), { text })]]);
    else if (text) add({ type: 'comment', x: wp.x, y: wp.y, text });
    setTool('A');
  };
  pop.querySelector('.ok').onclick = ok; pop.querySelector('.cancel').onclick = () => { closePop(); setTool('A'); };
  t.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok(); if (e.key === 'Escape') { closePop(); setTool('A'); } e.stopPropagation(); };
}

/* ---------------- Menus ---------------- */
const menu = $('#menu');
function closeMenu() { menu.classList.add('hidden'); menu.innerHTML = ''; }
menu.addEventListener('pointerdown', e => e.stopPropagation());
function openMenu(anchor, html, below) {
  menu.innerHTML = html; menu.classList.remove('hidden');
  const r = anchor.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.offsetHeight;
  let x = below ? r.right - w : r.right + 8, y = below ? r.bottom + 6 : r.top;
  menu.style.left = clamp(x, 8, window.innerWidth - w - 8) + 'px';
  menu.style.top = clamp(y, 50, window.innerHeight - h - 8) + 'px';
}
function addMenu(anchor) {
  openMenu(anchor, `
    <div class="mh">Zid</div>
    <button class="mi" data-m="img"><i class="ti ti-photo"></i>Tswira<kbd>I</kbd></button>
    <button class="mi" data-m="note"><i class="ti ti-note"></i>Note<kbd>N</kbd></button>
    <button class="mi" data-m="mind"><i class="ti ti-sitemap"></i>Mind map<kbd>M</kbd></button>
    <button class="mi" data-m="link"><i class="ti ti-link"></i>Lien<kbd>K</kbd></button>
    <button class="mi" data-m="stk"><i class="ti ti-mood-heart"></i>Sticker<kbd>S</kbd></button>
    <button class="mi" data-m="sec"><i class="ti ti-frame"></i>Section<kbd>F</kbd></button>
    <div class="msep"></div>
    <button class="mi" data-m="png"><i class="ti ti-photo-down"></i>Exporter PNG</button>
    <button class="mi" data-m="keys"><i class="ti ti-keyboard"></i>Raccourcis<kbd>?</kbd></button>`);
  menu.onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return; closeMenu();
    const c = viewCenter(), r = stage.getBoundingClientRect();
    switch (b.dataset.m) {
      case 'img': pendingImg = c; $('#filePick').click(); break;
      case 'note': add({ type: 'note', x: c.x - 100, y: c.y - 40, w: 200, color: ACC, font: 'hand', text: '' }, true); break;
      case 'mind': add({ type: 'mind', x: c.x, y: c.y, text: 'Idée centrale', font: 'sans' }, true); break;
      case 'link': linkForm(null, c); break;
      case 'stk': stickerPicker(c, r.left + r.width / 2 - 140, r.top + r.height / 2 - 100); break;
      case 'sec': add({ type: 'section', x: c.x - 250, y: c.y - 160, w: 500, h: 320, text: 'Section' }, true); break;
      case 'png': exportPng(); break;
      case 'keys': showKeys(); break;
    }
  };
}
function userMenu() {
  const u = currentUser;
  openMenu($('#btnUser'), `
    <div class="mh">${u ? esc(u.email || u.displayName || '') : 'Mode local (bla synchro)'}</div>
    <button class="mi" data-m="png"><i class="ti ti-photo-down"></i>Exporter PNG</button>
    <button class="mi" data-m="save"><i class="ti ti-download"></i>Sauvegarde (.json)</button>
    <button class="mi" data-m="load"><i class="ti ti-upload"></i>Importer sauvegarde</button>
    <button class="mi" data-m="keys"><i class="ti ti-keyboard"></i>Raccourcis<kbd>?</kbd></button>
    <button class="mi" data-m="rail"><i class="ti ti-layout-sidebar"></i>Rje3 l-barre l-blastha</button>
    ${u ? '<button class="mi" data-m="pw"><i class="ti ti-device-mobile"></i>Mot de passe l phone/iPad</button>' : ''}
    ${u ? '<div class="msep"></div><button class="mi" data-m="out"><i class="ti ti-logout"></i>Déconnexion</button>' : ''}`, true);
  menu.onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return; closeMenu();
    switch (b.dataset.m) {
      case 'png': exportPng(); break;
      case 'save': exportJson(); break;
      case 'load': $('#jsonPick').click(); break;
      case 'keys': showKeys(); break;
      case 'rail': railPos = null; LS.set('rail', null); placeRail(); break;
      case 'out': firebase.auth().signOut().then(() => location.reload()); break;
      case 'pw': passwordForm(); break;
    }
  };
}
function passwordForm() {
  const u = currentUser; if (!u) return;
  const has = u.providerData.some(p => p.providerId === 'password');
  const c = centerXY();
  openPopAt(c.x, c.y, `<div class="form"><label>${has ? 'Bdel l-mot de passe' : 'Sayeb mot de passe bach tdkhel men l-phone w l-iPad'}</label><input value="${esc(u.email || '')}" disabled><input id="fPw" type="password" placeholder="Mot de passe (6 7rouf wla kter)"><input id="fPw2" type="password" placeholder="3awed nafs l-mot de passe"><div class="row"><button class="cancel">Annuler</button><button class="ok">Enregistrer</button></div></div>`);
  $('#fPw').focus();
  pop.querySelector('.cancel').onclick = closePop;
  pop.querySelector('.ok').onclick = () => {
    const a = $('#fPw').value, b = $('#fPw2').value;
    if (a.length < 6) { toast('Khass 6 7rouf 3la l-a9al'); return; }
    if (a !== b) { toast('Jouj mots de passe machi b7al b7al'); return; }
    const done = () => { closePop(); toast('Mot de passe tsejel. Daba dkhel bih f l-phone w l-iPad', 5000); };
    const fail = e => {
      if (e.code === 'auth/requires-recent-login') toast('Khrej (Déconnexion) w dkhel 3awtani b Google, w 3awed', 6000);
      else toast((window.__adbAuthMsg ? window.__adbAuthMsg(e) : e.message), 6000);
    };
    if (has) u.updatePassword(a).then(done).catch(fail);
    else u.linkWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, a)).then(done).catch(fail);
  };
  pop.querySelectorAll('input').forEach(i => i.onkeydown = e => e.stopPropagation());
}
function showKeys() {
  const rows = TOOLS.filter(Boolean).map(t => `<div style="display:flex;justify-content:space-between;gap:20px;padding:3px 0"><span>${t[0]}</span><kbd style="color:${ACC}">${t[1]}</kbd></div>`).join('');
  const more = [['Annuler', 'Ctrl Z'], ['Rétablir', 'Ctrl Y'], ['Dupliquer', 'Ctrl D'], ['Copier / Coller', 'Ctrl C / V'], ['Tout sélectionner', 'Ctrl A'], ['Mse7', 'Suppr'], ['Bouger l-canvas', 'Espace + jerr'], ['Zoom', 'Ctrl + molette'], ['Tout voir', 'Shift 1'], ['Mind map : wlid', 'Tab'], ['Mind map : khoh', 'Entrée'], ['Kteb', 'Double-clic']]
    .map(k => `<div style="display:flex;justify-content:space-between;gap:20px;padding:3px 0"><span>${k[0]}</span><kbd style="color:${ACC}">${k[1]}</kbd></div>`).join('');
  const c = centerXY();
  openPopAt(c.x - 120, 70, `<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 28px;font-size:13px;min-width:min(520px,86vw)"><div>${rows}</div><div>${more}</div></div><div class="row" style="display:flex;justify-content:flex-end;margin-top:10px"><button class="ok" style="border:none;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer">Fhemt</button></div>`);
  pop.querySelector('.ok').onclick = closePop;
}

/* ---------------- Export ---------------- */
async function exportPng() {
  if (!window.htmlToImage) { toast('Export ma khdamch (khass internet)'); return; }
  const b = contentBounds(); if (!b) { toast('Tableau khawi'); return; }
  const keep = new Set(sel); sel.clear(); render();
  const pad = 60;
  try {
    toast('Kanwejed PNG…', 10000);
    const url = await htmlToImage.toPng(world, {
      width: Math.ceil(b.w + pad * 2), height: Math.ceil(b.h + pad * 2), pixelRatio: 2, backgroundColor: '#141518',
      style: { transform: `translate(${-b.x + pad}px,${-b.y + pad}px)`, width: Math.ceil(b.w + pad * 2) + 'px', height: Math.ceil(b.h + pad * 2) + 'px' },
      filter: n => !(n.classList && (n.classList.contains('handle') || n.classList.contains('mdot')))
    });
    const a = document.createElement('a'); a.href = url; a.download = 'adlanys-board.png'; a.click();
    toast('PNG wajed');
  } catch (e) { console.error(e); toast('Export ma nja7ch : ' + (e.message || e), 5000); }
  keep.forEach(id => sel.add(id)); render();
}
async function exportJson() {
  const out = { v: 1, items: clone(items), blobs: {} };
  const ids = Object.values(items).filter(i => i.type === 'image').map(i => i.blob);
  for (const id of ids) { try { out.blobs[id] = blobs[id] || await store.getBlob(id); } catch (e) { } }
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'adlanys-board-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
}
$('#jsonPick').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    for (const [id, d] of Object.entries(data.blobs || {})) { if (d) { blobs[id] = d; await store.putBlob(id, d); } }
    const ch = Object.entries(data.items || {}).map(([id, it]) => [id, clone(items[id]) || null, it]);
    commit(ch); toast('Sauvegarde t-importat');
  } catch (err) { toast('Fichier machi mzyan'); }
});

/* ---------------- Rail (barre d'outils) ---------------- */
const TOOLS = [
  ['Sélectionner', 'A', 'ti-pointer'], ['Main', 'H', 'ti-hand-stop'], 0,
  ['Mind map', 'M', 'ti-sitemap'], ['Note', 'N', 'ti-note'], ['Formes', 'R', 'ti-square-rounded'], 0,
  ['Flèche', 'L', 'ti-arrow-up-right'], ['Texte', 'T', 'ti-letter-t'], ['Icônes et stickers', 'S', 'ti-mood-heart'], ['Lien', 'K', 'ti-link'], 0,
  ['Crayon', 'P', 'ti-pencil'], ['Gomme', 'E', 'ti-eraser'], ['Image', 'I', 'ti-photo'], ['Section', 'F', 'ti-frame'], 0,
  ['Commentaire', 'C', 'ti-message'], ['Ajouter', '+', 'ti-square-plus']
];
const rail = $('#rail');
let railPos = LS.get('rail', null);
function buildRail() {
  const g = document.createElement('div'); g.className = 'grip'; g.title = 'Jerr bach t7errek · double-clic bach tdorha';
  g.innerHTML = '<i class="ti ti-grip-horizontal"></i>'; rail.appendChild(g);
  TOOLS.forEach(t => {
    if (!t) { const s = document.createElement('div'); s.className = 'sep'; rail.appendChild(s); return; }
    const b = document.createElement('button'); b.className = 'tb'; b.dataset.k = t[1]; b.setAttribute('aria-label', t[0]);
    b.innerHTML = `<i class="ti ${t[2]}"></i><span class="tip">${t[0]}<kbd>${t[1] === 'A' ? 'A · Esc' : t[1]}</kbd></span>`;
    b.onclick = () => { if (t[1] === '+') addMenu(b); else if (t[1] === 'I') { pendingImg = null; setTool('I'); $('#filePick').click(); } else setTool(t[1]); };
    rail.appendChild(b);
  });
  let d = null;
  g.addEventListener('pointerdown', e => { e.stopPropagation(); d = { x: e.clientX - rail.offsetLeft, y: e.clientY - rail.offsetTop }; g.setPointerCapture(e.pointerId); g.style.cursor = 'grabbing'; });
  g.addEventListener('pointermove', e => {
    if (!d) return;
    rail.style.left = clamp(e.clientX - d.x, 4, window.innerWidth - rail.offsetWidth - 4) + 'px';
    rail.style.top = clamp(e.clientY - d.y, 50, window.innerHeight - rail.offsetHeight - 4) + 'px';
  });
  g.addEventListener('pointerup', () => {
    if (!d) return; d = null; g.style.cursor = '';
    railPos = { x: rail.offsetLeft, y: rail.offsetTop, h: rail.classList.contains('h') }; LS.set('rail', railPos); railBelow();
  });
  g.addEventListener('dblclick', () => {
    rail.classList.toggle('h');
    g.innerHTML = rail.classList.contains('h') ? '<i class="ti ti-grip-vertical"></i>' : '<i class="ti ti-grip-horizontal"></i>';
    rail.style.left = clamp(rail.offsetLeft, 4, window.innerWidth - rail.offsetWidth - 4) + 'px';
    rail.style.top = clamp(rail.offsetTop, 50, window.innerHeight - rail.offsetHeight - 4) + 'px';
    railPos = { x: rail.offsetLeft, y: rail.offsetTop, h: rail.classList.contains('h') }; LS.set('rail', railPos); railBelow();
  });
  rail.addEventListener('pointerdown', e => e.stopPropagation());
}
function railBelow() { rail.classList.toggle('below', rail.offsetTop < 120); }
function placeRail() {
  const p = railPos;
  const h = p ? !!p.h : false;
  rail.classList.toggle('h', h);
  rail.querySelector('.grip').innerHTML = h ? '<i class="ti ti-grip-vertical"></i>' : '<i class="ti ti-grip-horizontal"></i>';
  const x = p ? p.x : 12, y = p ? p.y : 58;
  rail.style.left = clamp(x, 4, Math.max(4, window.innerWidth - rail.offsetWidth - 4)) + 'px';
  rail.style.top = clamp(y, 50, Math.max(50, window.innerHeight - rail.offsetHeight - 4)) + 'px';
  railBelow();
}
function setTool(k) {
  tool = k;
  rail.querySelectorAll('.tb').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  stage.className = 't-' + k;
}

/* ---------------- Interactions pointeur ---------------- */
const pointers = new Map();
let pinch = null, gesture = null, spaceDown = false, pendingImg = null;
let lastTap = { t: 0, x: 0, y: 0, id: null };

function targetInfo(e) {
  const t = e.target;
  if (t.closest && t.closest('.handle')) return { handle: t.closest('.handle').dataset.h };
  if (t.closest && t.closest('.mdot')) { const d = t.closest('.mdot'); return { mdot: d.dataset.mdot, side: +d.dataset.side }; }
  if (t.closest && t.closest('.link .go')) return { go: t.closest('[data-id]').dataset.id };
  const el = t.closest && t.closest('[data-id]');
  return { id: el ? el.dataset.id : null };
}
function isEditable(it) { return it && ['note', 'text', 'shape', 'mind', 'section'].includes(it.type); }

stage.addEventListener('pointerdown', e => {
  closeMenu();
  if (!pop.classList.contains('hidden')) { closePop(); if (tool !== 'A') setTool('A'); }
  if (editingId) {
    const ti = targetInfo(e);
    if (ti.id === editingId) return;
    finishEdit();
  }
  e.preventDefault();
  if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  try { stage.setPointerCapture(e.pointerId); } catch (er) { }
  if (pointers.size === 2) {
    cancelGesture();
    const [p1, p2] = [...pointers.values()];
    pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2, v: clone(view) };
    return;
  }
  if (pointers.size > 2) return;
  const wp = toWorld(e.clientX, e.clientY);
  const ti = targetInfo(e);

  // double clic / double tap
  const now = Date.now();
  const dbl = now - lastTap.t < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 18 && ti.id === lastTap.id;
  lastTap = { t: now, x: e.clientX, y: e.clientY, id: ti.id };
  if (dbl && tool === 'A' && e.button === 0) {
    const it = ti.id && items[ti.id];
    if (isEditable(it)) { e.preventDefault(); startEdit(ti.id); return; }
    if (it && it.type === 'link') { linkForm(it); return; }
    if (it && it.type === 'comment') { commentForm(it); return; }
    if (!it) { add({ type: 'text', x: wp.x, y: wp.y - 12, text: '', font: 'sans', size: 18 }, true); return; }
  }

  if (e.button === 1 || e.button === 2 || spaceDown || tool === 'H') { startPan(e); e.preventDefault(); return; }
  if (e.button !== 0) return;
  if (ti.go) { openUrl(items[ti.go] && items[ti.go].url); return; }
  if (ti.mdot) { addMindChild(ti.mdot, ti.side); return; }
  if (ti.handle) { startResize(e, ti.handle, wp); return; }

  switch (tool) {
    case 'A': {
      if (ti.id && items[ti.id]) {
        if (e.shiftKey) { sel.has(ti.id) ? sel.delete(ti.id) : sel.add(ti.id); render(); return; }
        if (!sel.has(ti.id)) { sel.clear(); sel.add(ti.id); render(); }
        startMove(e, wp);
      } else startMarquee(e);
      break;
    }
    case 'N': add({ type: 'note', x: wp.x - 100, y: wp.y - 30, w: 200, color: ACC, font: 'hand', text: '' }, true); setTool('A'); break;
    case 'T': add({ type: 'text', x: wp.x, y: wp.y - 12, text: '', font: 'sans', size: 18 }, true); setTool('A'); break;
    case 'R': add({ type: 'shape', kind: lastShape, x: wp.x - 80, y: wp.y - 45, w: 160, h: 90, fill: '#23252a', text: '', font: 'sans' }, true); setTool('A'); break;
    case 'M': add({ type: 'mind', x: wp.x, y: wp.y, text: 'Idée centrale', font: 'sans' }, true); setTool('A'); break;
    case 'S': stickerPicker(wp, e.clientX, e.clientY); break;
    case 'K': linkForm(null, wp); break;
    case 'C': commentForm(null, wp); break;
    case 'I': pendingImg = wp; $('#filePick').click(); setTool('A'); break;
    case 'F': startBox(e, wp, 'section'); break;
    case 'L': startArrow(e, wp, ti.id); break;
    case 'P': startStroke(e, wp); break;
    case 'E': startErase(e, wp); break;
  }
});
stage.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  if (pinch && pointers.size >= 2) {
    const [p1, p2] = [...pointers.values()];
    const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    const r = stage.getBoundingClientRect();
    const z = clamp(pinch.v.z * d / pinch.d, 0.1, 4);
    const wx = (pinch.mx - r.left - pinch.v.x) / pinch.v.z, wy = (pinch.my - r.top - pinch.v.y) / pinch.v.z;
    view.z = z; view.x = mx - r.left - wx * z; view.y = my - r.top - wy * z;
    applyView(); return;
  }
  if (gesture && gesture.move) gesture.move(e);
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pinch) { if (pointers.size < 2) pinch = null; return; }
  if (gesture && gesture.up) { const g = gesture; gesture = null; g.up(e); }
  gesture = null;
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); cancelGesture(); pinch = null; });
stage.addEventListener('contextmenu', e => e.preventDefault());
function cancelGesture() { if (gesture && gesture.cancel) gesture.cancel(); gesture = null; drag.active = false; drag.ids = new Set(); $('#marquee').classList.add('hidden'); overlay.innerHTML = ''; }

function startPan(e) {
  const sx = e.clientX, sy = e.clientY, v = clone(view);
  stage.classList.add('grabbing');
  gesture = {
    move(ev) { view.x = v.x + ev.clientX - sx; view.y = v.y + ev.clientY - sy; applyView(); },
    up() { stage.classList.remove('grabbing'); },
    cancel() { stage.classList.remove('grabbing'); }
  };
}
function startMove(e, wp) {
  const ids = new Set();
  [...sel].forEach(id => {
    const it = items[id]; if (!it) return;
    if (it.type === 'mind' && it.parent) { const r = mindRoot(id); if (r) ids.add(r.id); return; }
    ids.add(id);
    if (it.type === 'section') {
      const sb = bbox(it);
      Object.values(items).forEach(o => { if (o.id !== id && o.type !== 'section' && !(o.type === 'mind' && o.parent) && inside(bbox(o), sb)) ids.add(o.id); });
    }
  });
  const before = {}; ids.forEach(id => { before[id] = clone(items[id]); });
  let moved = false;
  drag.ids = ids;
  gesture = {
    move(ev) {
      const p = toWorld(ev.clientX, ev.clientY);
      const dx = p.x - wp.x, dy = p.y - wp.y;
      if (!moved && Math.hypot(dx, dy) * view.z < 3) return;
      moved = true; drag.active = true; fbar.classList.add('hidden');
      ids.forEach(id => {
        const b = before[id], it = items[id]; if (!it) return;
        if (it.type === 'stroke') it.pts = b.pts.map((v, i) => v + (i % 2 ? dy : dx));
        else if (it.type === 'arrow') { ['from', 'to'].forEach(k => { if (b[k] && b[k].id == null) { it[k].x = b[k].x + dx; it[k].y = b[k].y + dy; } }); }
        else if (it.x != null) { it.x = b.x + dx; it.y = b.y + dy; }
      });
      render();
    },
    up() {
      drag.active = false;
      if (moved) commit([...ids].map(id => [id, before[id], clone(items[id])]));
      drag.ids = new Set();
      placeFbar();
    },
    cancel() { ids.forEach(id => { items[id] = before[id]; }); render(); }
  };
}
function startResize(e, id, wp) {
  const it = items[id], before = clone(it);
  const el = dom[id];
  const w0 = it.w || el.offsetWidth, h0 = it.h || el.offsetHeight, s0 = it.size || 48;
  drag.ids = new Set([id]); drag.active = true;
  gesture = {
    move(ev) {
      const p = toWorld(ev.clientX, ev.clientY), dx = p.x - wp.x, dy = p.y - wp.y;
      if (it.type === 'sticker') it.size = clamp(s0 + Math.max(dx, dy) * 2, 16, 600);
      else if (it.type === 'image') { const w = Math.max(40, w0 + dx); it.w = w; it.h = ev.shiftKey ? Math.max(30, h0 + dy) : Math.round(w * h0 / w0); }
      else if (it.type === 'text' || it.type === 'link') it.w = Math.max(60, w0 + dx);
      else if (it.type === 'note') { it.w = Math.max(80, w0 + dx); it.h = Math.max(40, h0 + dy); }
      else { it.w = Math.max(40, w0 + dx); it.h = Math.max(30, h0 + dy); }
      render();
    },
    up() { drag.active = false; drag.ids = new Set(); commit([[id, before, clone(items[id])]]); },
    cancel() { items[id] = before; render(); }
  };
}
function startMarquee(e) {
  const m = $('#marquee'), r = stage.getBoundingClientRect();
  const sx = e.clientX, sy = e.clientY;
  const add = e.shiftKey; const base = new Set(add ? sel : []);
  if (!add) { sel.clear(); render(); }
  gesture = {
    move(ev) {
      const x = Math.min(sx, ev.clientX), y = Math.min(sy, ev.clientY), w = Math.abs(ev.clientX - sx), h = Math.abs(ev.clientY - sy);
      if (w + h < 4) return;
      m.classList.remove('hidden');
      m.style.left = (x - r.left) + 'px'; m.style.top = (y - r.top) + 'px'; m.style.width = w + 'px'; m.style.height = h + 'px';
      const a = toWorld(x, y), b = toWorld(x + w, y + h);
      const wr = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      sel.clear(); base.forEach(id => sel.add(id));
      Object.values(items).forEach(it => { const bb = bbox(it); if (it.type === 'section' ? inside(bb, wr) : hit(bb, wr)) sel.add(it.id); });
      render();
    },
    up() { m.classList.add('hidden'); render(); },
    cancel() { m.classList.add('hidden'); }
  };
}
function startBox(e, wp, type) {
  gesture = {
    move(ev) {
      const p = toWorld(ev.clientX, ev.clientY);
      const x = Math.min(wp.x, p.x), y = Math.min(wp.y, p.y), w = Math.abs(p.x - wp.x), h = Math.abs(p.y - wp.y);
      overlay.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="rgba(198,241,53,.05)" stroke="${ACC}" stroke-dasharray="6 5" stroke-width="${1.5 / view.z}"/>`;
    },
    up(ev) {
      overlay.innerHTML = '';
      const p = toWorld(ev.clientX, ev.clientY);
      let x = Math.min(wp.x, p.x), y = Math.min(wp.y, p.y), w = Math.abs(p.x - wp.x), h = Math.abs(p.y - wp.y);
      if (w < 30 || h < 30) { w = 500; h = 320; x = wp.x - 250; y = wp.y - 160; }
      add({ type, x, y, w, h, text: 'Section', font: 'sans' }, true);
      setTool('A');
    }
  };
}
function startArrow(e, wp, fromId) {
  const fromItem = fromId && items[fromId] && items[fromId].type !== 'arrow' && items[fromId].type !== 'stroke' ? fromId : null;
  const from = fromItem ? { id: fromItem } : { x: wp.x, y: wp.y };
  gesture = {
    move(ev) {
      const p = toWorld(ev.clientX, ev.clientY);
      const tmp = { from, to: { x: p.x, y: p.y } };
      const en = arrowEnds(tmp); if (!en) return;
      overlay.innerHTML = `<path d="M${en.a.x} ${en.a.y}L${en.b.x} ${en.b.y}" stroke="${ACC}" stroke-width="${2 / view.z}" fill="none" stroke-dasharray="6 5"/>`;
    },
    up(ev) {
      overlay.innerHTML = '';
      const p = toWorld(ev.clientX, ev.clientY);
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const tEl = el && el.closest && el.closest('[data-id]');
      const tid = tEl && tEl.dataset.id;
      const to = tid && items[tid] && tid !== fromItem && !['arrow', 'stroke'].includes(items[tid].type) ? { id: tid } : { x: p.x, y: p.y };
      if (!to.id && !from.id && Math.hypot(p.x - wp.x, p.y - wp.y) < 10) return;
      if (!to.id && Math.hypot(p.x - wp.x, p.y - wp.y) < 10) return;
      add({ type: 'arrow', from, to, color: '#9a9ca3', head: 'end' });
    }
  };
}
let penColor = ACC, penWidth = 3;
function startStroke(e, wp) {
  const pts = [Math.round(wp.x * 10) / 10, Math.round(wp.y * 10) / 10];
  const draw = () => { overlay.innerHTML = `<path d="${smoothPath(pts.length === 2 ? pts.concat(pts) : pts)}" stroke="${penColor}" stroke-width="${penWidth}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; };
  draw();
  gesture = {
    move(ev) {
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
      (evs.length ? evs : [ev]).forEach(c => {
        const p = toWorld(c.clientX, c.clientY);
        const lx = pts[pts.length - 2], ly = pts[pts.length - 1];
        if (Math.hypot(p.x - lx, p.y - ly) * view.z > 2) pts.push(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10);
      });
      draw();
    },
    up() {
      overlay.innerHTML = '';
      if (pts.length === 2) pts.push(pts[0] + 0.5, pts[1] + 0.5);
      const id = uid();
      commit([[id, null, { type: 'stroke', pts: pts.slice(0, 7998), color: penColor, width: penWidth, z: nextZ() }]]);
    },
    cancel() { overlay.innerHTML = ''; }
  };
}
function startErase(e, wp) {
  const removed = {};
  const tryErase = p => {
    const r = 8 / view.z;
    Object.values(items).forEach(it => {
      if (it.type !== 'stroke' || removed[it.id]) return;
      const b = bbox(it); if (!b || p.x < b.x - r - 6 || p.x > b.x + b.w + r + 6 || p.y < b.y - r - 6 || p.y > b.y + b.h + r + 6) return;
      const q = it.pts, tol = r + (it.width || 3) / 2;
      for (let i = 0; i < q.length - 2; i += 2) {
        if (segDist(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) < tol) { removed[it.id] = clone(it); delete items[it.id]; render(); break; }
      }
    });
  };
  tryErase(wp);
  gesture = {
    move(ev) { tryErase(toWorld(ev.clientX, ev.clientY)); },
    up() {
      const ch = Object.entries(removed).map(([id, b]) => { items[id] = b; return [id, b, null]; });
      commit(ch);
    }
  };
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/* Molette : pan, Ctrl + molette : zoom */
stage.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.0105), e.clientX, e.clientY);
  else { view.x -= e.shiftKey ? e.deltaY : e.deltaX; view.y -= e.shiftKey ? 0 : e.deltaY; applyView(); }
}, { passive: false });

/* ---------------- Clavier ---------------- */
document.addEventListener('keydown', e => {
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  if (editingId) {
    const it = items[editingId];
    if (k === 'Escape') { e.preventDefault(); const id = editingId; finishEdit(); sel.clear(); sel.add(id); render(); }
    else if (it && it.type === 'mind' && (k === 'Tab' || k === 'Enter') && !e.shiftKey) {
      e.preventDefault(); const id = editingId; finishEdit();
      if (k === 'Tab') addMindChild(id); else addMindSibling(id);
    } else if (it && it.type === 'section' && k === 'Enter') { e.preventDefault(); finishEdit(); }
    else if (ctrl && k.toLowerCase() === 'b') { e.preventDefault(); doAct('bold'); }
    else if (ctrl && k.toLowerCase() === 'i') { e.preventDefault(); doAct('italic'); }
    else if (ctrl && k === 'Enter') { e.preventDefault(); finishEdit(); }
    return;
  }
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (k === ' ' && !spaceDown) { spaceDown = true; stage.classList.add('panning'); e.preventDefault(); return; }
  if (ctrl) {
    const l = k.toLowerCase();
    if (l === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (l === 'y' || (l === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    else if (l === 'd') { e.preventDefault(); duplicate(); }
    else if (l === 'a') { e.preventDefault(); sel.clear(); Object.keys(items).forEach(id => sel.add(id)); render(); }
    else if (l === 'c') { copySel(); }
    else if (l === 'x') { if (copySel()) deleteSel(); }
    else if (l === 'b') { if (sel.size) { e.preventDefault(); doAct('bold'); } }
    else if (l === 'i') { if (sel.size) { e.preventDefault(); doAct('italic'); } }
    else if (k === '=' || k === '+') { e.preventDefault(); zoomCenter(1.2); }
    else if (k === '-') { e.preventDefault(); zoomCenter(1 / 1.2); }
    else if (k === '0') { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomAt(1 / view.z, r.left + r.width / 2, r.top + r.height / 2); }
    return;
  }
  if (k === 'Escape') { closePop(); closeMenu(); sel.clear(); setTool('A'); render(); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteSel(); return; }
  if (k === '!' || (e.shiftKey && e.code === 'Digit1')) { fitAll(); return; }
  if (k === '?') { showKeys(); return; }
  if (sel.size === 1) {
    const id = [...sel][0], it = items[id];
    if (it && it.type === 'mind' && k === 'Tab') { e.preventDefault(); addMindChild(id); return; }
    if (it && it.type === 'mind' && k === 'Enter') { e.preventDefault(); addMindSibling(id); return; }
    if (it && isEditable(it) && k === 'Enter') { e.preventDefault(); startEdit(id); return; }
    if (it && it.type === 'mind' && k === 'F2') { startEdit(id); return; }
  }
  if (k.startsWith('Arrow') && sel.size) {
    e.preventDefault(); const st = e.shiftKey ? 10 : 1;
    const dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0;
    editLive(i => { if (i.type === 'mind' && i.parent) return false; if (i.type === 'stroke') i.pts = i.pts.map((v, j) => v + (j % 2 ? dy : dx)); else if (i.x != null) { i.x += dx; i.y += dy; } else return false; });
    return;
  }
  const up = k.toUpperCase();
  if (k === '+') { addMenu(rail.querySelector('[data-k="+"]')); return; }
  const t = TOOLS.find(x => x && x[1] === up);
  if (t) {
    e.preventDefault();
    if (up === 'I') { pendingImg = null; $('#filePick').click(); return; }
    setTool(up);
  }
});
document.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; stage.classList.remove('panning'); } });

/* ---------------- Coller / glisser-déposer ---------------- */
document.addEventListener('paste', e => {
  if (editingId) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const dt = e.clipboardData; if (!dt) return;
  const files = [...dt.files].filter(f => f.type.indexOf('image') === 0);
  if (files.length) { e.preventDefault(); addImages(files, viewCenter()); return; }
  const txt = dt.getData('text/plain');
  if (!txt) { if (clip) pasteItems(clip, 30); return; }
  e.preventDefault();
  if (txt.indexOf('ADB:') === 0) { try { pasteItems(JSON.parse(txt.slice(4)), 30); } catch (er) { } return; }
  const c = viewCenter();
  if (/^https?:\/\/\S+$/i.test(txt.trim())) add({ type: 'link', x: c.x - 140, y: c.y - 30, w: 280, url: txt.trim() });
  else add({ type: 'text', x: c.x - 100, y: c.y - 12, text: txt.slice(0, 5000), font: 'sans', size: 16, w: txt.length > 60 ? 360 : undefined });
});
stage.addEventListener('dragover', e => { e.preventDefault(); });
stage.addEventListener('drop', e => {
  e.preventDefault();
  const files = [...(e.dataTransfer.files || [])];
  if (files.length) addImages(files, toWorld(e.clientX, e.clientY));
  else { const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (u && /^https?:/.test(u)) { const p = toWorld(e.clientX, e.clientY); add({ type: 'link', x: p.x, y: p.y, w: 280, url: u.trim() }); } }
});
$('#filePick').addEventListener('change', e => {
  const files = [...e.target.files]; e.target.value = '';
  addImages(files, pendingImg || viewCenter()); pendingImg = null; setTool('A');
});

/* ---------------- Zoom bar ---------------- */
(function () {
  const z = $('#zoom');
  z.insertAdjacentHTML('afterbegin', '<button data-z="undo" title="Annuler (Ctrl Z)"><i class="ti ti-arrow-back-up"></i></button><button data-z="redo" title="Rétablir (Ctrl Y)"><i class="ti ti-arrow-forward-up"></i></button><span style="width:1px;background:var(--line);margin:4px 2px"></span>');
  z.addEventListener('pointerdown', e => e.stopPropagation());
  z.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    switch (b.dataset.z) {
      case 'in': zoomCenter(1.2); break;
      case 'out': zoomCenter(1 / 1.2); break;
      case 'pct': { const r = stage.getBoundingClientRect(); zoomAt(1 / view.z, r.left + r.width / 2, r.top + r.height / 2); break; }
      case 'fit': fitAll(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
    }
  });
})();
$('#btnUser').addEventListener('click', e => { e.stopPropagation(); userMenu(); });
window.addEventListener('resize', () => { placeRail(); placeFbar(); });
document.addEventListener('pointerdown', e => { if (!menu.contains(e.target) && !e.target.closest('#btnUser') && !e.target.closest('[data-k="+"]')) closeMenu(); });

/* ---------------- Démarrage ---------------- */
let currentUser = null;
function startBoard(st) {
  store = st;
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  store.init((data, meta) => {
    items = data || {};
    Object.entries(items).forEach(([id, it]) => { it.id = id; });
    zTop = Math.max(1, ...Object.values(items).map(i => i.z || 0));
    render();
    if (!LS.get('view', null)) fitAll(); else applyView();
    if (!Object.keys(items).length && !(meta && meta.fromCache)) welcome();
  });
}
function welcome() {
  const c = viewCenter();
  const ch = [];
  const r = uid(), a = uid(), b = uid(), n = uid();
  ch.push([r, null, { type: 'mind', x: c.x, y: c.y, text: "Adlany's Board", font: 'sans', z: 1 }]);
  ch.push([a, null, { type: 'mind', parent: r, side: 1, order: 1, text: 'Brainstorm', font: 'hand', z: 2 }]);
  ch.push([b, null, { type: 'mind', parent: r, side: 1, order: 2, text: 'Moodboard', font: 'hand', z: 3 }]);
  ch.push([n, null, { type: 'note', x: c.x - 360, y: c.y - 50, w: 210, color: ACC, font: 'hand', text: 'Double-clic bach tkteb.\nTab = idée jdida f l-mind map.\n? = les raccourcis', z: 4 }]);
  commit(ch); H.undo = [];
}
function showLogin(msg) {
  $('#login').classList.remove('hidden');
  $('#loginErr').textContent = msg || '';
}
function boot() {
  buildRail(); placeRail(); setTool('A'); applyView();
  const cfg = window.ADB_FIREBASE_CONFIG;
  if (cfg && window.firebase) {
    try {
      firebase.initializeApp(cfg);
      try { firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch(() => { }); } catch (e) { }
      const auth = firebase.auth();
      auth.getRedirectResult().catch(e => showLogin(e.message));
      auth.onAuthStateChanged(u => {
        if (u) {
          currentUser = u;
          if (u.photoURL) $('#btnUser').innerHTML = `<img src="${esc(u.photoURL)}" alt="">`;
          if (!store) startBoard(CloudStore(u));
        } else { currentUser = null; showLogin(); }
      });
      const msg = e => ({
        'auth/invalid-credential': 'Email wla mot de passe ghalat.',
        'auth/wrong-password': 'Mot de passe ghalat.',
        'auth/user-not-found': 'Had l-email ma 3ndoch mot de passe. Sayebo men l-PC 9bel.',
        'auth/invalid-email': 'Email machi s7i7.',
        'auth/too-many-requests': 'Bzaf dyal les essais. Tsenna chwiya w 3awed.',
        'auth/network-request-failed': 'Ma kaynch internet.',
        'auth/operation-not-allowed': 'Khass t-activer « Adresse e-mail/Mot de passe » f Firebase.',
        'auth/popup-blocked': 'Navigateur bloka l-fenêtre dyal Google. Dkhel b email + mot de passe.',
        'auth/operation-not-supported-in-this-environment': 'Google ma kaykhdemch hna. Dkhel b email + mot de passe.'
      }[e.code] || e.message);
      $('#btnGoogle').onclick = () => {
        const p = new firebase.auth.GoogleAuthProvider();
        p.setCustomParameters({ prompt: 'select_account' });
        auth.signInWithPopup(p).catch(e => { if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') showLogin(msg(e)); });
      };
      $('#emailForm').onsubmit = ev => {
        ev.preventDefault();
        const em = $('#lEmail').value.trim(), pw = $('#lPass').value;
        $('#loginErr').textContent = '';
        auth.signInWithEmailAndPassword(em, pw).catch(e => showLogin(msg(e)));
      };
      window.__adbAuthMsg = msg;
    } catch (e) { console.error(e); toast('Firebase ma khdamch, mode local'); startBoard(LocalStore()); }
  } else {
    startBoard(LocalStore());
    if (cfg && !window.firebase) toast('Ma kaynch internet : mode local', 4000);
  }
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(() => { });
}
window.addEventListener('online', () => { if (store && store.mode === 'cloud') setSync('busy'); });
window.addEventListener('offline', () => { if (store && store.mode === 'cloud') setSync('off'); });
boot();
window.__adb = { get items() { return items; }, sel, render, add, undo, redo, setTool, get view() { return view; }, ML: () => ML, startEdit, finishEdit };
})();
