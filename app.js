// Látogatási portál – felület. Adatot kizárólag az API-n (api.js) keresztül ér el.
'use strict';
(function () {
const CFG = window.PORTAL_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const EV = '<span class="e">ellenőrizendő</span>';
const ERE = /\(E\)|(^|\s)E(?=$|[\s;,.)])/;
function eb(s) {
  s = esc(s);
  if (s.trim() === 'E') return EV;
  s = s.replace(/\(E\)/g, '<span class="e">(ellenőrizendő)</span>');
  return s.replace(/(^|\s)E(?=$|[\s;,.)])/g, '$1' + EV);
}
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '';
const linkA = (u, t) => safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t || u)}</a>` : esc(t || u);

// ---------------------------------------------------------------- állapot
let ME = null;
const DB = { settings: [], countries: [], scoring: [], visits: [], commitments: [], contacts: [] };
let SET = {};
let GEO = null;
const canWrite = () => !!ME && (ME.szerep === 'admin' || ME.szerep === 'szerkeszto');
const isAdmin = () => !!ME && ME.szerep === 'admin';
const ROLE_L = { admin: 'admin', szerkeszto: 'szerkesztő', olvaso: 'olvasó' };

const DEFAULTS = {
  kategoriak: { krit: { nev: 'kapcsolaterősítés', szin: '#c0392b' }, part: { nev: 'stratégiai partner', szin: '#1f7a4d' }, egyeb: { nev: 'egyéb', szin: '#5b6b7b' }, tart: { nev: 'tartalék', szin: '#8a6d1f' } },
  statuszok: { tervezett: 'Tervezett', egyeztetes: 'Egyeztetés alatt', visszaigazolt: 'Visszaigazolt', megtortent: 'Megtörtént', elmaradt: 'Elmaradt' },
  pontozas: { szempontok: ['Kutatás, rangsor', 'HUN-REN, nemzeti labor, ELI', 'Vállalati K+F', 'Stratégiai ágazat'], sulyok: [25, 25, 25, 25], eredeti_sulyok: [25, 25, 25, 25] },
  naptar: { kezdet: '2027-01-18', hetek: 24, vege: '2027-06-30', unnepek: [], eu_csucsok: [], esemenyek: [], vizsga_hetek: [], szunet_hetek: [], megjegyzesek: {} },
  biztonsag: { inaktivitas_ora: 8 },
  ellenorizendo: [], feltevesek: [], forrasok: [], modszertan: []
};
const STATUS_KEYS = ['tervezett', 'egyeztetes', 'visszaigazolt', 'megtortent', 'elmaradt'];
const GRP_KEYS = ['krit', 'part', 'egyeb', 'tart'];
const STL = k => (SET.statuszok || {})[k] || k;
const GRL = k => ((SET.kategoriak || {})[k] || {}).nev || k;

function buildSettings() {
  SET = JSON.parse(JSON.stringify(DEFAULTS));
  for (const r of DB.settings) {
    if (r.ertek && typeof r.ertek === 'object' && !Array.isArray(r.ertek) && SET[r.id] && !Array.isArray(SET[r.id])) SET[r.id] = Object.assign({}, SET[r.id], r.ertek);
    else SET[r.id] = r.ertek;
  }
  if (!Array.isArray(SET.pontozas.sulyok) || SET.pontozas.sulyok.length !== 4) SET.pontozas.sulyok = DEFAULTS.pontozas.sulyok.slice();
}
const setRow = id => DB.settings.find(r => r.id === id);

// ---------------------------------------------------------------- dátumok
const DAY = 864e5;
const HON = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'];
const NAP = ['hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat', 'vasárnap'];
const pd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
const iso = d => d.toISOString().slice(0, 10);
const addD = (d, n) => new Date(d.getTime() + n * DAY);
const fd = d => d ? HON[d.getUTCMonth()] + ' ' + d.getUTCDate() + '.' : '–';
const fdy = d => d ? d.getUTCFullYear() + '. ' + fd(d) : '–';
const wd = d => NAP[(d.getUTCDay() + 6) % 7];
const now = new Date(), TODAY = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
let START = pd(DEFAULTS.naptar.kezdet), NW = 24;
const monday = w => addD(START, (w - 1) * 7);
const weekOfDate = d => Math.floor((d - START) / (7 * DAY)) + 1;
const TODAY_W = () => Math.floor((TODAY - START) / (7 * DAY)) + 1;

// ---------------------------------------------------------------- látogatás-segédek
const isK = v => v.tipus === 'kulfold';
const vDate = v => pd(v.datum);
const vDays = v => isK(v) && v.indulas_datum ? [pd(v.indulas_datum), pd(v.datum)] : [pd(v.datum)];
const weekOf = v => weekOfDate(vDate(v));
const country = v => DB.countries.find(c => c.id === v.orszag_id);
const grpOf = v => isK(v) ? ((country(v) || {}).csoport || 'egyeb') : 'hu';
const colOf = v => isK(v) ? 'var(--' + grpOf(v) + ')' : 'var(--hu)';
const vTitle = v => isK(v) ? (v.sorszam ? v.sorszam + '. ' : '') + v.cim + (v.varos ? ' – ' + v.varos : '') : v.cim;
const vShort = v => isK(v) ? String(v.cim).split(' (')[0] : String(v.cim).split(' (')[0];
const glab = v => v.rovid_cimke || (isK(v) ? ((country(v) || {}).kod || v.cim.slice(0, 5)) : (v.cim.startsWith('Budapest') ? 'Bp ' + (v.cim.split(' ')[1] || '') : v.cim.split(/[ –(]/)[0].slice(0, 7)));
const sortV = (a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0) || (a.tipus < b.tipus ? -1 : 1);
const vById = id => DB.visits.find(v => v.id === id);
const vCommits = id => DB.commitments.filter(c => c.visit_id === id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
const vContacts = id => DB.contacts.filter(c => c.visit_id === id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
function dayRange(v) {
  const ds = vDays(v);
  if (ds.length === 1) return fd(ds[0]) + ' (' + wd(ds[0]) + ')';
  return fd(ds[0]) + ' este → ' + fd(ds[1]) + ' (' + wd(ds[1]) + ')';
}
const inSet = (arr, d) => (arr || []).includes(iso(d));
function warnings(v) {
  const out = []; const N = SET.naptar;
  for (const [i, d] of vDays(v).entries()) {
    const lbl = isK(v) ? (i === 0 && vDays(v).length > 1 ? 'Az indulás' : 'A programnap') : 'A látogatás';
    if (inSet(N.unnepek, d)) out.push(`${lbl} (${fd(d)}) munkaszüneti napra esik.`);
    if (inSet(N.eu_csucsok, d)) out.push(`${lbl} (${fd(d)}) EU-csúcs napjára esik.`);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) out.push(`${lbl} (${fd(d)}) hétvégére esik.`);
  }
  const w = weekOf(v);
  if (w < 1 || w > NW) out.push(`A dátum a tervidőszakon (${NW} hét) kívül esik.`);
  for (const o of DB.visits) {
    if (o.id === v.id || o.statusz === 'elmaradt' || v.statusz === 'elmaradt') continue;
    const mine = vDays(v).map(iso), theirs = vDays(o).map(iso);
    if (mine.some(x => theirs.includes(x))) out.push(`Ütközik ezzel: ${vTitle(o)} (${dayRange(o)}).`);
  }
  if (!isK(v) && DB.visits.some(o => o.id !== v.id && !isK(o) && weekOf(o) === w && o.statusz !== 'elmaradt')) out.push('Ezen a héten több belföldi nap is van.');
  if (isK(v) && DB.visits.some(o => o.id !== v.id && isK(o) && weekOf(o) === w && o.statusz !== 'elmaradt')) out.push('Ezen a héten több külföldi út is van.');
  return out;
}

// ---------------------------------------------------------------- vetületek (azonosak a régi terkepek.py-val)
function huProj(W = 900, H = 560) {
  const lon0 = 16.05, lon1 = 22.95, lat0 = 45.70, lat1 = 48.62, k = Math.cos(47.2 * Math.PI / 180);
  const s = Math.min((W - 40) / ((lon1 - lon0) * k), (H - 100) / (lat1 - lat0)), ox = (W - (lon1 - lon0) * k * s) / 2;
  return (x, y) => [ox + (x - lon0) * k * s, 70 + (lat1 - y) * s];
}
function euProj(W = 900, H = 760) {
  const r = Math.PI / 180, p1 = 43 * r, p2 = 62 * r, la0 = 52 * r, lo0 = 11 * r, q = Math.PI / 4;
  const n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(Math.tan(q + p2 / 2) / Math.tan(q + p1 / 2));
  const F = Math.cos(p1) * Math.pow(Math.tan(q + p1 / 2), n) / n, rho0 = F / Math.pow(Math.tan(q + la0 / 2), n);
  const lcc = (lon, lat) => { lat = Math.max(Math.min(lat, 85), -80); const rho = F / Math.pow(Math.tan(q + lat * r / 2), n), th = n * (lon * r - lo0); return [rho * Math.sin(th), rho0 - rho * Math.cos(th)]; };
  const xmin = lcc(-9.5, 40)[0], xmax = lcc(30.5, 45)[0], ymin = lcc(11, 35.5)[1], ymax = lcc(25, 66.5)[1];
  const s = Math.min((W - 30) / (xmax - xmin), (H - 60) / (ymax - ymin));
  return (lo, la) => { const p = lcc(lo, la); return [(p[0] - xmin) * s + 15, 45 + (ymax - p[1]) * s]; };
}
const PH = huProj(), PE = euProj();

// ---------------------------------------------------------------- szűrők
const F = { type: 'all', grp: new Set(GRP_KEYS), st: '', q: '' };
function vText(v) {
  const c = country(v) || {};
  return norm([v.cim, v.varos, v.regio, v.pont_kulcs, v.cel, v.intezmenyek, v.cegek, v.miniszterium, v.miniszter, v.felelos, v.megjegyzes, v.logisztika, c.nev,
    (v.program || []).map(p => p.cim + ' ' + p.helyszin + ' ' + p.resztvevok).join(' '),
    vCommits(v.id).map(x => x.szoveg + ' ' + x.felelos).join(' '), vContacts(v.id).map(x => x.nev + ' ' + x.szervezet).join(' ')].join(' '));
}
function visible(v) {
  if (F.type !== 'all' && F.type !== v.tipus) return false;
  if (isK(v) && !F.grp.has(grpOf(v))) return false;
  if (F.st && v.statusz !== F.st) return false;
  if (F.q) { const words = norm(F.q).split(/\s+/).filter(Boolean); const tx = vText(v); if (!words.every(w => tx.includes(w))) return false; }
  return true;
}
let selW = 0;
function applyFilters() {
  const vis = new Set(DB.visits.filter(visible).map(v => v.id));
  $$('[data-open]').forEach(el => {
    const id = el.dataset.open; const v = vById(id); if (!v) return;
    if (el.closest('#drawer')) return;
    const inMap = el.closest('svg'); const off = !vis.has(id);
    if (el.tagName === 'TR') { el.classList.toggle('hide', off); return; }
    el.classList.toggle('off', off);
    if (inMap) { el.classList.toggle('dim', !off && selW > 0 && weekOf(v) !== selW); el.classList.toggle('wk', !off && selW > 0 && weekOf(v) === selW); }
  });
  $$('[data-lab]').forEach(el => { const v = vById(el.dataset.lab); if (!v) return; const off = !vis.has(v.id); el.classList.toggle('off', off); el.classList.toggle('dim', !off && selW > 0 && weekOf(v) !== selW); });
  $$('#weekTable tbody tr').forEach(tr => { const w = +tr.dataset.w; tr.classList.toggle('hide', !DB.visits.some(v => weekOf(v) === w && vis.has(v.id)) && !!(F.q || F.type !== 'all' || F.st)); });
  const n = DB.visits.length;
  $('#fcount').textContent = vis.size === n ? n + ' látogatás' : vis.size + ' / ' + n + ' látogatás látszik';
}

// ---------------------------------------------------------------- térképek
function marker(v, x, y, num, r) {
  return `<g class="mk" data-open="${v.id}" tabindex="0" role="button" aria-label="${esc(vTitle(v))}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">` +
    `<circle class="ring" r="${r + 5}"/><circle class="core" r="${r}" fill="${colOf(v)}"/><text y="5" text-anchor="middle" font-size="${num < 10 ? 14 : 12.5}">${num}</text></g>`;
}
function huSVG() {
  if (!GEO) return '<p class="mut">A térkép betöltése…</p>';
  let s = `<svg class="map" viewBox="0 48 900 492" role="group" aria-label="Belföldi látogatások térképe"><rect class="m-sea" x="0" y="0" width="900" height="560"/><path class="m-cty" d="${GEO.hu}"/>`;
  const groups = {};
  DB.visits.filter(v => !isK(v) && v.lat != null && v.lon != null).forEach(v => { const k = (+v.lat).toFixed(2) + ',' + (+v.lon).toFixed(2); (groups[k] = groups[k] || []).push(v); });
  let labs = '', mks = '';
  for (const g of Object.values(groups)) {
    const [x, y] = PH(+g[0].lon, +g[0].lat);
    if (g.length === 1) {
      const v = g[0], t = v.terkep || {}, dx = t.dx != null ? t.dx : 14, dy = t.dy != null ? t.dy : 4;
      mks += marker(v, x, y, weekOf(v), 13);
      labs += `<text class="mlab" data-lab="${v.id}" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${dx > 0 ? 'start' : 'end'}">${weekOf(v)}. ${esc(v.varos || v.cim)}</text>`;
    } else {
      g.sort(sortV);
      const ry = y - 70, n = g.length, x0 = x - (n - 1) * 15;
      mks += `<circle class="bpdot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/><line class="lead" x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${ry.toFixed(1)}"/>` +
        `<rect class="pill" x="${(x0 - 19).toFixed(1)}" y="${(ry - 17).toFixed(1)}" width="${(n - 1) * 30 + 38}" height="34" rx="17"/>`;
      g.forEach((v, i) => { mks += marker(v, x0 + i * 30, ry, weekOf(v), 13); });
      const nm = String(g[0].varos || g[0].cim).split(/ [A-E]$| –/)[0].replace(/ [A-E]$/, '');
      labs += `<text class="mlab b" x="${(x0 - 26).toFixed(1)}" y="${(ry + 4).toFixed(1)}" text-anchor="end">${esc(nm)}</text>`;
    }
  }
  return s + labs + mks + '</svg>';
}
function euSVG() {
  if (!GEO) return '';
  const [bx, by] = PE(19.04, 47.50);
  let s = `<svg class="map" viewBox="-60 40 960 720" role="group" aria-label="Külföldi utak térképe"><rect class="m-sea" x="-60" y="0" width="960" height="760"/><g><path class="m-non" d="${GEO.non}"/><path class="m-eu" d="${GEO.eu}"/><path class="m-huf" d="${GEO.euhu}"/>`;
  const FOR = DB.visits.filter(v => isK(v) && v.lat != null && v.lon != null).sort(sortV);
  FOR.forEach(v => { const [x, y] = PE(+v.lon, +v.lat); s += `<line class="mline" data-lab="${v.id}" x1="${bx.toFixed(1)}" y1="${by.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${colOf(v)}"/>`; });
  s += `<circle class="bpdot" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="5"/><text class="mlab b" x="${(bx - 6).toFixed(1)}" y="${(by + 20).toFixed(1)}" text-anchor="end">Budapest</text>`;
  let labs = '', mks = '';
  FOR.forEach((v, i) => {
    const [px, py] = PE(+v.lon, +v.lat), t = v.terkep || {};
    const ox = +t.ox || 0, oy = +t.oy || 0, dx = t.dx != null ? +t.dx : 15, dy = t.dy != null ? +t.dy : 4, x = px + ox, y = py + oy;
    if (ox || oy) mks += `<circle class="bpdot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.5"/><line class="lead" x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
    mks += marker(v, x, y, v.sorszam || i + 1, 14);
    labs += `<text class="mlab" data-lab="${v.id}" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${dx > 0 ? 'start' : 'end'}">${esc(String(v.varos || v.cim).split(' (')[0])} (${fd(vDate(v))})</text>`;
  });
  return s + labs + mks + '</g></svg>';
}
function renderMaps() { $('#mapHU').innerHTML = huSVG(); $('#mapEU').innerHTML = euSVG(); ['mapHU', 'mapEU'].forEach(applyView); }

// ---- nagyítás és mozgatás (görgő, két ujj, húzás, gombok); a jelölők és feliratok mérete visszaskálázódik
const VIEW = { mapHU: null, mapEU: null };
const baseVB = svg => { if (!svg.dataset.vb) svg.dataset.vb = svg.getAttribute('viewBox'); return svg.dataset.vb.split(' ').map(Number); };
function applyView(id) {
  const svg = $('#' + id + ' svg'); if (!svg) return;
  const b = baseVB(svg), v = VIEW[id] || b, z = b[2] / v[2];
  svg.setAttribute('viewBox', v.map(n => n.toFixed(2)).join(' '));
  const k = 1 / Math.sqrt(z);
  svg.querySelectorAll('g.mk').forEach(g => { if (!g.dataset.t) g.dataset.t = g.getAttribute('transform'); g.setAttribute('transform', g.dataset.t + (z > 1.01 ? ` scale(${k.toFixed(3)})` : '')); });
  svg.querySelectorAll('.mlab').forEach(t => { t.style.fontSize = z > 1.01 ? (17 * k).toFixed(1) + 'px' : ''; });
}
function zoomAt(id, f, cx, cy) {
  const svg = $('#' + id + ' svg'); if (!svg) return;
  const b = baseVB(svg), v = (VIEW[id] || b).slice();
  let w = Math.min(b[2], Math.max(b[2] / 8, v[2] / f)), h = w * b[3] / b[2];
  if (cx == null) { cx = v[0] + v[2] / 2; cy = v[1] + v[3] / 2; }
  const rx = (cx - v[0]) / v[2], ry = (cy - v[1]) / v[3];
  let x = cx - rx * w, y = cy - ry * h;
  VIEW[id] = clampV(b, [x, y, w, h]); applyView(id);
}
function clampV(b, v) {
  const [x, y, w, h] = v;
  return [Math.min(Math.max(x, b[0]), b[0] + b[2] - w), Math.min(Math.max(y, b[1]), b[1] + b[3] - h), w, h];
}
function svgPt(svg, ex, ey) { const r = svg.getBoundingClientRect(), v = svg.viewBox.baseVal; const s = Math.max(v.width / r.width, v.height / r.height); const ox = (r.width * s - v.width) / 2, oy = (r.height * s - v.height) / 2; return [v.x + (ex - r.left) * s - ox, v.y + (ey - r.top) * s - oy, s]; }
function setupZoom() {
  const ptrs = new Map(); let pan = null, pinch = null, moved = false;
  document.addEventListener('wheel', e => {
    const svg = e.target.closest && e.target.closest('.mapbox svg.map'); if (!svg) return;
    e.preventDefault(); const id = svg.parentNode.id, [px, py] = svgPt(svg, e.clientX, e.clientY);
    zoomAt(id, e.deltaY < 0 ? 1.25 : 0.8, px, py);
  }, { passive: false });
  document.addEventListener('pointerdown', e => {
    const svg = e.target.closest && e.target.closest('.mapbox svg.map'); if (!svg) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = false;
    const id = svg.parentNode.id;
    if (ptrs.size === 1) pan = { id, svg, x: e.clientX, y: e.clientY, v: (VIEW[id] || baseVB(svg)).slice() };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { id, svg, d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; pan = null; }
  });
  document.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (!pinch.d) return;
      const [px, py] = svgPt(pinch.svg, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); zoomAt(pinch.id, d / pinch.d, px, py); pinch.d = d; moved = true; return;
    }
    if (pan) {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y; if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true; pan.svg.classList.add('panning');
      const b = baseVB(pan.svg), [, , s] = svgPt(pan.svg, 0, 0);
      VIEW[pan.id] = clampV(b, [pan.v[0] - dx * s, pan.v[1] - dy * s, pan.v[2], pan.v[3]]); applyView(pan.id);
    }
  });
  const end = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size && pan) { pan.svg.classList.remove('panning'); pan = null; } };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  // húzás után ne nyíljon meg a jelölő adatlapja
  document.addEventListener('click', e => { if (moved && e.target.closest && e.target.closest('.mapbox svg.map')) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  document.addEventListener('click', e => {
    const zb = e.target.closest && e.target.closest('[data-zoom]'); if (!zb) return;
    const id = zb.parentNode.dataset.map, a = zb.dataset.zoom;
    if (a === 'reset') { VIEW[id] = null; applyView(id); } else zoomAt(id, a === 'in' ? 1.5 : 1 / 1.5);
  });
}

// ---------------------------------------------------------------- Gantt + húzás
function calFlags(w) {
  const N = SET.naptar, m = monday(w), days = [0, 1, 2, 3, 4, 5, 6].map(i => iso(addD(m, i)));
  const f = [];
  if (days.some(d => (N.unnepek || []).includes(d))) f.push(['U', 'Ü', 'ünnepnap']);
  if (days.some(d => (N.eu_csucsok || []).includes(d))) f.push(['EU', 'EU', 'EU-csúcs']);
  for (const e of N.esemenyek || []) { const a = e.datum, b = e.datum_ig || e.datum; if (days.some(d => d >= a && d <= b)) f.push([e.tipus === 'V' ? 'V' : 'T', e.tipus === 'V' ? 'V' : 'T', e.cimke]); }
  return f;
}
const calChips = w => calFlags(w).map(([c, l, t]) => `<span class="cc ${c}" title="${esc(t)}">${l}</span>`).join('');
function szorg(w) { const N = SET.naptar; return (N.vizsga_hetek || []).includes(w) ? ['v', 'vizsga vagy félévközi szünet'] : (N.szunet_hetek || []).includes(w) ? ['t', 'tavaszi szünet'] : ['s', 'szorgalmi időszak']; }
function cell(list, w, cls) {
  if (!list.length) return `<div class="g-c g-e" data-col="${w}" data-drop="${w}"></div>`;
  const v = list[0], wx = list.some(x => warnings(x).length);
  const k = isK(v) ? 'g-k ' + grpOf(v) : 'g-b';
  return `<button type="button" class="g-c ${k}" data-open="${v.id}" data-col="${w}" data-drop="${w}" data-st="${v.statusz}"${canWrite() ? ` draggable="true" data-drag="${v.id}"` : ''} title="${w}. hét · ${esc(vTitle(v))} · ${esc(dayRange(v))} · ${esc(STL(v.statusz))}${list.length > 1 ? ' · +' + (list.length - 1) + ' további' : ''}">${list.length > 1 ? `<span class="more">+${list.length - 1}</span>` : ''}${wx ? '<span class="wx" aria-label="figyelmeztetés">⚠</span>' : ''}${esc(glab(v))}</button>`;
}
function gantt(el, big) {
  const cols = `grid-template-columns:${big ? 96 : 86}px repeat(${NW},minmax(${big ? 44 : 34}px,1fr));min-width:${(big ? 96 : 86) + NW * (big ? 44 : 34) + 12}px`;
  let h = `<div class="gantt${big ? ' big' : ''}" style="${cols}"><div class="g-rl">Hét</div>`;
  for (let w = 1; w <= NW; w++) { const m = monday(w); h += `<button type="button" class="g-c g-h${w === TODAY_W() ? ' today' : ''}" data-week="${w}" data-col="${w}" data-drop="${w}" title="${w}. hét kijelölése (${fdy(m)})"><b>${w}</b><small>${String(m.getUTCMonth() + 1).padStart(2, '0')}.${String(m.getUTCDate()).padStart(2, '0')}</small></button>`; }
  h += '<div class="g-rl">Szorgalmi</div>';
  for (let w = 1; w <= NW; w++) { const [c, t] = szorg(w); h += `<div class="g-c g-sz ${c}" data-col="${w}" title="${w}. hét: ${t}"></div>`; }
  const byW = {}; DB.visits.slice().sort(sortV).forEach(v => { const w = weekOf(v); (byW[w] = byW[w] || []).push(v); });
  h += '<div class="g-rl">Belföld</div>';
  for (let w = 1; w <= NW; w++) h += cell((byW[w] || []).filter(v => !isK(v)), w);
  h += '<div class="g-rl">Külföld</div>';
  for (let w = 1; w <= NW; w++) h += cell((byW[w] || []).filter(isK), w);
  h += '<div class="g-rl">Naptár</div>';
  for (let w = 1; w <= NW; w++) { const m = (SET.naptar.megjegyzesek || {})[w] || ''; h += `<button type="button" class="g-c g-cal" data-weekinfo="${w}" data-col="${w}" title="${esc(w + '. hét' + (m ? ': ' + m.replace('(E)', '(ellenőrizendő)') : ''))}">${calChips(w)}</button>`; }
  el.innerHTML = h + '</div>';
}
function legendHTML() {
  return '<span><span class="sw" style="background:var(--szorg)"></span>szorgalmi időszak</span><span><span class="sw" style="background:var(--vizsga)"></span>vizsga / félévközi szünet</span><span><span class="sw" style="background:var(--szunet)"></span>tavaszi szünet</span>' +
    '<span><span class="dot d-hu"></span>belföld</span>' + ['krit', 'part', 'egyeb'].map(k => `<span><span class="dot d-${k}"></span>${esc(GRL(k))}</span>`).join('') +
    '<span><span class="cc U">Ü</span>ünnep</span><span><span class="cc EU">EU</span>EU-csúcs</span><span><span class="cc T">T</span>tanácsülés</span><span><span class="cc V">V</span>vásár</span><span>✓ megtörtént · • visszaigazolt · … egyeztetés alatt · ⚠ ütközés vagy naptári figyelmeztetés · +1 több látogatás a héten</span>';
}
function renderGantts() { gantt($('#g1'), false); gantt($('#g2'), true); markWeek(); }
let dragId = null;
function setupDnD() {
  document.addEventListener('dragstart', e => {
    const el = e.target.closest && e.target.closest('[data-drag]'); if (!el || !canWrite()) return;
    dragId = el.dataset.drag; el.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (er) {}
  });
  document.addEventListener('dragend', () => { dragId = null; $$('.dragging,.dropok').forEach(x => x.classList.remove('dragging', 'dropok')); });
  document.addEventListener('dragover', e => { if (!dragId) return; const t = e.target.closest && e.target.closest('[data-drop]'); if (!t) return; e.preventDefault(); $$('.dropok').forEach(x => x.classList.remove('dropok')); t.classList.add('dropok'); });
  document.addEventListener('drop', e => {
    if (!dragId) return; const t = e.target.closest && e.target.closest('[data-drop]'); if (!t) return;
    e.preventDefault(); const id = dragId; dragId = null; $$('.dragging,.dropok').forEach(x => x.classList.remove('dragging', 'dropok'));
    moveToWeek(id, +t.dataset.drop);
  });
}
async function moveToWeek(id, w) {
  const v = vById(id); if (!v) return; const d = (w - weekOf(v)) * 7; if (!d) return;
  const patch = { datum: iso(addD(vDate(v), d)) }; if (isK(v) && v.indulas_datum) patch.indulas_datum = iso(addD(pd(v.indulas_datum), d));
  const old = { datum: v.datum, indulas_datum: v.indulas_datum };
  const r = await saveRow('visits', v, patch, 'Áthelyezve: ' + vShort(v) + ' → ' + w + '. hét (' + fd(pd(patch.datum)) + ').');
  if (r) {
    const ws = warnings(r); if (ws.length) toast('Figyelem: ' + ws[0], 'Visszavonás', () => saveRow('visits', vById(id), old, 'Áthelyezés visszavonva.'));
  }
}

// ---------------------------------------------------------------- kiválasztott hét
function markWeek() { $$('.selw').forEach(e => e.classList.remove('selw')); if (selW) $$(`[data-col="${selW}"]`).forEach(e => e.classList.add('selw')); }
function vcard(v, sub) {
  if (!v) return '';
  return `<button type="button" class="vcard ${isK(v) ? grpOf(v) : 'hu'}" data-open="${v.id}"><span class="k">${esc(sub)}</span><b>${esc(vTitle(v))}</b><span class="k">${eb(isK(v) ? GRL(grpOf(v)) : v.cel)}</span> <span class="st ${v.statusz}">${esc(STL(v.statusz))}</span></button>`;
}
function renderWeekInfo() {
  const wl = $('#wklabel'), wi = $('#weekinfo');
  $('#wk').max = NW;
  if (!selW) {
    wl.textContent = `Összes hét (${fd(START)} – ${fd(pd(SET.naptar.vege) || addD(START, NW * 7 - 1))})`;
    wi.innerHTML = '<div class="card" style="grid-column:1/-1;font-size:13.5px">A csúszkával vagy a ▶ gombbal hétről hétre végiglépkedhetsz; a térképen kiemelve látszik az adott hét belföldi és külföldi állomása. Egy pontra, idővonal-cellára vagy táblázatsorra kattintva megnyílik az adatlap.</div>';
  } else {
    const m = monday(selW), list = DB.visits.filter(v => weekOf(v) === selW).sort(sortV);
    wl.textContent = `${selW}. hét · ${fd(m)} – ${fd(addD(m, 4))}`;
    const note = (SET.naptar.megjegyzesek || {})[selW];
    wi.innerHTML = (list.length ? list.map(v => vcard(v, (isK(v) ? 'Külföld · ' : 'Belföld · ') + dayRange(v))).join('') : '<div class="card mut" style="font-size:13.5px">Ezen a héten nincs látogatás.</div>') +
      (list.some(isK) ? '' : '<div class="card mut" style="font-size:13.5px">Ezen a héten nincs külföldi út.</div>') +
      (note ? `<div class="card" style="grid-column:1/-1;font-size:13.5px"><b>Naptár:</b> ${eb(note)}</div>` : '');
  }
  $('#wk').value = selW;
}
function selectWeek(w) { selW = Math.max(0, Math.min(NW, w | 0)); markWeek(); renderWeekInfo(); applyFilters(); }
let timer = null;
function play(on) {
  if (on === undefined) on = !timer;
  clearInterval(timer); timer = null;
  $('#play').textContent = on ? '⏸ Szünet' : '▶ Lejátszás'; $('#play').setAttribute('aria-label', on ? 'Szünet' : 'Lejátszás');
  if (!on) return;
  if (selW === 0 || selW === NW) selectWeek(1);
  timer = setInterval(() => { if (selW >= NW) { play(false); return; } selectWeek(selW + 1); }, 1300);
}
function renderWeekTable() {
  let h = '';
  for (let w = 1; w <= NW; w++) {
    const list = DB.visits.filter(v => weekOf(v) === w).sort(sortV);
    const card = v => `<button type="button" class="vcard ${isK(v) ? grpOf(v) : 'hu'}" data-open="${v.id}" style="margin:2px 0"><b>${esc(vTitle(v))}</b><span class="k">${esc(dayRange(v))}${warnings(v).length ? ' · ⚠' : ''}</span> <span class="st ${v.statusz}">${esc(STL(v.statusz))}</span></button>`;
    const b = list.filter(v => !isK(v)), k = list.filter(isK);
    const vz = (SET.naptar.vizsga_hetek || []).includes(w) ? ' <span class="tag">vizsga/szünet: oktatói-kutatói fórum</span>' : '';
    h += `<tr data-w="${w}" data-col="${w}"><td class="num"><b>${w}</b></td><td style="white-space:nowrap">${fd(monday(w))}</td><td style="min-width:200px">${b.map(card).join('') || '–'}</td><td style="min-width:180px">${k.map(card).join('') || '–'}</td><td style="min-width:180px">${eb((SET.naptar.megjegyzesek || {})[w] || '')}${vz}</td></tr>`;
  }
  const out = DB.visits.filter(v => weekOf(v) < 1 || weekOf(v) > NW);
  if (out.length) h += `<tr><td colspan="5"><b>A tervidőszakon kívül:</b> ${out.map(v => `<button type="button" class="vcard" data-open="${v.id}"><b>${esc(vTitle(v))}</b><span class="k">${esc(dayRange(v))}</span></button>`).join('')}</td></tr>`;
  $('#weekTable tbody').innerHTML = h;
}

// ---------------------------------------------------------------- pontozás
let W = [25, 25, 25, 25];
const CRITK = ['kutatas', 'hunren', 'vallalati', 'strategiai'];
const pts = r => CRITK.map(k => +r[k] || 0);
const score = (r, ws) => { const t = ws.reduce((a, b) => a + b, 0) || 1; return pts(r).reduce((a, p, i) => a + p * ws[i] / t, 0); };
function ranks(ws) {
  const arr = DB.scoring.slice().sort((a, b) => (score(b, ws) - score(a, ws)) || (a.sorrend - b.sorrend));
  return Object.fromEntries(arr.map((r, i) => [r.id, i + 1]));
}
let sortS = { col: 'new', dir: 1 };
function renderSliders() {
  const tot = W.reduce((a, b) => a + b, 0) || 1, W0 = SET.pontozas.sulyok;
  $('#sliders').innerHTML = SET.pontozas.szempontok.map((c, i) => `<div class="sl"><label for="sw${i}">${esc(c)}</label><input type="range" id="sw${i}" min="0" max="100" step="1" value="${W[i]}" data-i="${i}"><span class="v">súly: ${W[i]} · arányosan ${Math.round(W[i] / tot * 100)}% (mentett ${W0[i]})</span></div>`).join('');
}
function updSliderLabels() {
  const tot = W.reduce((a, b) => a + b, 0) || 1, W0 = SET.pontozas.sulyok;
  $$('#sliders .sl').forEach((el, i) => { el.querySelector('.v').textContent = `súly: ${W[i]} · arányosan ${Math.round(W[i] / tot * 100)}% (mentett ${W0[i]})`; });
}
function renderScore() {
  const W0 = SET.pontozas.sulyok, R0 = ranks(W0), R1 = ranks(W), changed = W.some((x, i) => x !== W0[i]), ed = canWrite();
  const rows = DB.scoring.map(r => {
    const vs = DB.visits.filter(v => v.pont_kulcs === r.id).sort(sortV);
    return { r, r0: R0[r.id], r1: R1[r.id], d: R0[r.id] - R1[r.id], s0: score(r, W0), s1: score(r, W), weeks: vs.map(weekOf), id: vs[0] && vs[0].id, ids: vs.map(v => v.id) };
  });
  const keyf = { r0: x => x.r0, new: x => x.r1, d: x => -x.d, name: x => x.r.id, c0: x => -x.r.kutatas, c1: x => -x.r.hunren, c2: x => -x.r.vallalati, c3: x => -x.r.strategiai, s0: x => -x.s0, s1: x => -x.s1, w: x => x.weeks[0] || 99 };
  const f = keyf[sortS.col] || keyf.new;
  rows.sort((a, b) => { const x = f(a), y = f(b); const c = typeof x === 'string' ? x.localeCompare(y, 'hu') : (x < y ? -1 : x > y ? 1 : 0); return (c || a.r1 - b.r1) * sortS.dir; });
  const th = (c, t, cls = 'num') => `<th class="sort ${cls}${sortS.col === c ? (sortS.dir > 0 ? ' asc' : ' desc') : ''}" data-sort="${c}" scope="col">${t}</th>`;
  let h = '<thead><tr>' + th('r0', 'Mentett #') + th('new', 'Új #') + th('d', 'Változás') + th('name', 'Város / klaszter', '') +
    SET.pontozas.szempontok.map((c, i) => th('c' + i, esc(c) + ` <small>(${W[i]})</small>`)).join('') + th('s0', 'Mentett pont') + th('s1', 'Új pont') + th('w', 'Hét') + (ed ? '<th class="w-only"></th>' : '') + '</tr></thead><tbody>';
  for (const x of rows) {
    const dd = x.d > 0 ? `<span class="up">▲ ${x.d}</span>` : x.d < 0 ? `<span class="down">▼ ${-x.d}</span>` : '<span class="mut">–</span>';
    const pc = CRITK.map(k => ed ? `<td class="num"><input class="inl num" type="number" name="pont-${esc(x.r.id)}-${k}" min="1" max="5" step="1" value="${x.r[k]}" data-score="${esc(x.r.id)}" data-k="${k}" aria-label="${esc(x.r.id)} – ${k}"></td>` : `<td class="num">${x.r[k]}</td>`).join('');
    h += `<tr class="${x.id ? 'click' : ''}" ${x.id ? `data-open="${x.id}"` : ''} data-ids="${x.ids.join(' ')}"><td class="num">${x.r0}</td><td class="num"><b>${x.r1}</b></td><td class="num">${dd}</td><td><b>${esc(x.r.id)}</b></td>` +
      pc + `<td class="num">${x.s0.toFixed(2)}</td><td class="num"><b>${x.s1.toFixed(2)}</b></td><td class="num">${x.weeks.join(', ') || '–'}</td>` +
      (ed ? `<td class="w-only"><button type="button" class="iconbtn" data-delscore="${esc(x.r.id)}" ${x.ids.length ? 'disabled title="Látogatás hivatkozik rá"' : ''}>Törlés</button></td>` : '') + '</tr>';
  }
  $('#scoreTable').innerHTML = h + '</tbody>';
  $('#rankHint').textContent = changed ? '(nem mentett súlyokkal; a „Változás” a mentett rangsorhoz képest)' : '(mentett súlyok)';
  $('#wState').textContent = changed ? 'A súlyok még nincsenek elmentve.' : '';
  const srcs = (SET.forrasok || []).filter(f => /THE World|KSH|Nemzeti Lab/.test(f[0]));
  $('#scoreSrc').innerHTML = srcs.length ? '<h3>A pontozás forrásai</h3><ol class="src">' + srcs.map(srcLi).join('') + '</ol>' : '';
}

// ---------------------------------------------------------------- külföld
const srcLi = f => `<li>${esc(f[0])}: ${linkA(f[1])}</li>`;
function renderKulf() {
  const FOR = DB.visits.filter(isK).sort(sortV);
  let h = '<thead><tr><th class="num">#</th><th>Időpont</th><th>Ország, város</th><th>Besorolás</th><th>Indoklás</th><th>Felelős</th><th>Státusz</th></tr></thead><tbody>';
  for (const v of FOR) h += `<tr class="click" data-open="${v.id}"><td class="num"><b>${v.sorszam || ''}</b></td><td style="white-space:nowrap">${weekOf(v)}. hét<br><small>${esc(dayRange(v))}</small></td><td style="min-width:150px"><b>${esc(v.cim)}</b><br><small>${esc(v.varos)}</small></td><td><span class="cls"><span class="dot d-${grpOf(v)}"></span>${esc(GRL(grpOf(v)))}</span></td><td style="min-width:260px">${eb(v.cel)}</td><td>${esc(v.felelos) || '<span class="mut">–</span>'}</td><td><span class="st ${v.statusz}">${esc(STL(v.statusz))}</span></td></tr>`;
  $('#tripTable').innerHTML = h + (FOR.length ? '' : '<tr><td colspan="7" class="empty">Nincs külföldi út.</td></tr>') + '</tbody>';
  renderBiz();
}
function renderBiz() {
  const fv = $('#bizF').value, ed = canWrite();
  $('#bizF').innerHTML = '<option value="">mind</option>' + GRP_KEYS.map(k => `<option value="${k}"${fv === k ? ' selected' : ''}>${esc(GRL(k))}</option>`).join('');
  let h = '<thead><tr><th>Ország</th><th>2025. máj. 27-i 20 tagállami nyilatkozat</th><th>C-769/22 per beavatkozója</th><th>Egyéb nyilvános jel</th><th>Besorolás</th><th>Megjegyzés</th>' + (ed ? '<th class="w-only"></th>' : '') + '</tr></thead><tbody>';
  for (const c of DB.countries.slice().sort((a, b) => a.nev.localeCompare(b.nev, 'hu'))) {
    if (fv && c.csoport !== fv) continue;
    if (c.csoport !== 'tart' && !F.grp.has(c.csoport)) continue;
    if (F.type === 'belfold') continue;
    const trip = DB.visits.find(v => v.orszag_id === c.id);
    if (F.q && !(norm(Object.values(c).join(' ')).includes(norm(F.q)) || (trip && visible(trip)))) continue;
    const sel = ed ? `<select class="inl" name="csoport-${esc(c.id)}" data-cgrp="${esc(c.id)}" aria-label="Besorolás: ${esc(c.nev)}">${GRP_KEYS.map(k => `<option value="${k}"${c.csoport === k ? ' selected' : ''}>${esc(GRL(k))}</option>`).join('')}</select>` : `<span class="cls">${c.csoport !== 'tart' ? `<span class="dot d-${c.csoport}"></span>` : ''}${esc(GRL(c.csoport))}</span>`;
    h += `<tr${trip ? ` class="click" data-open="${trip.id}"` : ''}><td><b>${esc(c.nev)}</b></td><td>${esc(c.nyilatkozat_2025)}</td><td>${esc(c.c769)}</td><td style="min-width:220px">${esc(c.egyeb_jel)}</td><td>${sel}</td><td style="min-width:140px"><small>${esc(c.megjegyzes)}</small></td>` +
      (ed ? `<td class="w-only"><button type="button" class="iconbtn" data-editcountry="${esc(c.id)}">Szerkesztés</button></td>` : '') + '</tr>';
  }
  $('#bizTable').innerHTML = h + '</tbody>';
}

// ---------------------------------------------------------------- követés, KPI
const lastDay = v => vDate(v);
const commitDue = (v, days) => addD(lastDay(v), days);
function kpi() {
  const c = Object.fromEntries(STATUS_KEYS.map(k => [k, 0])), k = { all: 0, done: 0, open: 0, due30: 0, due90: 0 };
  for (const v of DB.visits) {
    c[v.statusz] = (c[v.statusz] || 0) + 1;
    for (const cm of vCommits(v.id)) {
      k.all++; cm.kesz ? k.done++ : k.open++;
      if (!cm.f30 && +commitDue(v, 30) <= TODAY) k.due30++;
      if (!cm.f90 && +commitDue(v, 90) <= TODAY) k.due90++;
    }
  }
  const past = DB.visits.filter(v => +lastDay(v) < TODAY).length;
  const conf = DB.visits.filter(v => warnings(v).length).length;
  return { c, k, past, conf };
}
function renderKPI() {
  const { c, k, past, conf } = kpi(), n = DB.visits.length;
  const nb = DB.visits.filter(v => !isK(v)).length, nk = n - nb, cities = new Set(DB.visits.filter(v => !isK(v)).map(v => v.pont_kulcs || v.cim)).size;
  $('#stats').innerHTML = [[nb, 'belföldi nap'], [nk, 'külföldi út (0. nap este + 1 programnap)'], [cities, 'város vagy klaszter'], [conf, 'ütközés / naptári figyelmeztetés', 0, conf > 0],
    [c.megtortent + ' / ' + n, 'megtörtént', 1], [c.visszaigazolt, 'visszaigazolt', 1], [k.open, 'nyitott vállalás', 1], [k.done, 'teljesült vállalás', 1]]
    .map(([b, s, live, w]) => `<div class="stat${live ? ' live' : ''}"><b${w ? ' style="color:var(--warn)"' : ''}>${b}</b><span>${s}</span></div>`).join('');
  $('#kpis').innerHTML = [[c.megtortent, 'megtörtént látogatás', `tervezett eddig: ${past}`], [c.visszaigazolt, 'visszaigazolt'], [c.egyeztetes, 'egyeztetés alatt'], [c.tervezett, 'tervezett'], [c.elmaradt, 'elmaradt'],
    [k.all ? Math.round(k.done / k.all * 100) + '%' : '–', 'vállalások teljesülése'], [k.all, 'vállalás összesen'], [k.open, 'nyitott vállalás'], [k.done, 'teljesült vállalás'],
    [k.due30, 'esedékes 30 napos utókövetés', '', k.due30 > 0], [k.due90, 'esedékes 90 napos utókövetés', '', k.due90 > 0],
    [new Set(DB.contacts.map(x => x.visit_id)).size + ' / ' + n, 'kapcsolattartó megadva']]
    .map(([b, s, sub, w]) => `<div class="kpi${w ? ' warn' : ''}"><b>${b}</b><span>${s}${sub ? '<br><small>' + sub + '</small>' : ''}</span></div>`).join('');
}
function stSelect(v, attr) {
  return `<select class="stsel" name="statusz-${v.id}" ${attr} aria-label="Státusz: ${esc(vShort(v))}">${STATUS_KEYS.map(k => `<option value="${k}"${v.statusz === k ? ' selected' : ''}>${esc(STL(k))}</option>`).join('')}</select>`;
}
function renderTrack() {
  let h = '<thead><tr><th class="num">Hét</th><th>Típus</th><th>Látogatás</th><th>Napok</th><th>Státusz</th><th>Felelős</th><th>Kapcsolattartó</th><th class="num">Vállalások</th><th>Megjegyzés</th></tr></thead><tbody>';
  for (const v of DB.visits.slice().sort(sortV)) {
    const cm = vCommits(v.id), open = cm.filter(c => !c.kesz).length, ct = vContacts(v.id);
    h += `<tr class="click" data-open="${v.id}"><td class="num"><b>${weekOf(v)}</b></td><td><span class="cls"><span class="dot d-${grpOf(v)}"></span>${isK(v) ? 'külföld' : 'belföld'}</span></td>` +
      `<td style="min-width:180px"><b>${esc(vTitle(v))}</b>${warnings(v).length ? ' <span title="' + esc(warnings(v).join(' ')) + '">⚠</span>' : ''}</td><td style="white-space:nowrap">${esc(dayRange(v))}</td>` +
      `<td>${canWrite() ? stSelect(v, `data-st-for="${v.id}"`) : `<span class="st ${v.statusz}">${esc(STL(v.statusz))}</span>`}</td><td>${esc(v.felelos) || '<span class="mut">–</span>'}</td>` +
      `<td>${ct.length ? esc(ct[0].nev) + (ct.length > 1 ? ` <small>+${ct.length - 1}</small>` : '') : '<span class="mut">–</span>'}</td><td class="num">${cm.length ? `${open} nyitott / ${cm.length}` : '–'}</td>` +
      `<td style="max-width:240px">${v.megjegyzes ? eb(v.megjegyzes.length > 80 ? v.megjegyzes.slice(0, 80) + '…' : v.megjegyzes) : '<span class="mut">–</span>'}</td></tr>`;
  }
  $('#trackTable').innerHTML = h + '</tbody>';
}

// ---------------------------------------------------------------- mentés (optimista ütközéskezelés)
const TBL_HU = { visits: 'látogatás', commitments: 'vállalás', contacts: 'kapcsolattartó', countries: 'ország', scoring: 'pontozási kulcs', settings: 'beállítás', members: 'tag' };
function replaceLocal(table, row) { const arr = DB[table]; if (!arr) return; const i = arr.findIndex(x => x.id === row.id); if (i >= 0) arr[i] = row; else arr.push(row); }
async function reloadTable(table) { if (DB[table]) DB[table] = await API.list(table); if (table === 'settings') applySettings(); }
let conflictCtx = null;
function showConflict(table, id, e) {
  conflictCtx = { table, id };
  const msg = (e && e.message) || 'Ütközés: valaki más közben módosította ezt a rekordot.';
  toast(msg + ' Töltsd újra, és csináld meg újra a módosítást.', 'Újratöltés', () => reloadAfterConflict());
  const box = $('#conflictBox'); if (box) { box.classList.remove('hide'); box.querySelector('span').textContent = msg; }
}
async function reloadAfterConflict() {
  const c = conflictCtx; conflictCtx = null;
  await reloadTable(c ? c.table : 'visits'); if (c && c.table !== 'visits') await reloadTable('visits');
  rerenderAll();
  if (curId && vById(curId)) openVisit(curId, curMode === 'edit' ? 'edit' : 'view'); else if (curId) closeDrawer();
  toast('Újratöltve: a legfrissebb változat látszik.');
}
async function saveRow(table, row, patch, okMsg) {
  try {
    const r = await API.update(table, row.id, patch, row.updated_at);
    replaceLocal(table, r); if (table === 'settings') applySettings();
    rerenderAll(); if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    if (e instanceof API.ConflictError) { showConflict(table, row.id, e); return null; }
    toast('Nem sikerült menteni: ' + API.huErr(e)); return null;
  }
}
async function insertRow(table, row, okMsg) {
  try { const r = await API.insert(table, row); replaceLocal(table, r); rerenderAll(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast('Nem sikerült menteni: ' + API.huErr(e)); return null; }
}
async function deleteRow(table, row, okMsg) {
  try {
    await API.remove(table, row.id, row.updated_at);
    DB[table] = DB[table].filter(x => x.id !== row.id);
    if (table === 'visits') { DB.commitments = DB.commitments.filter(x => x.visit_id !== row.id); DB.contacts = DB.contacts.filter(x => x.visit_id !== row.id); }
    rerenderAll(); if (okMsg) toast(okMsg); return true;
  } catch (e) {
    if (e instanceof API.ConflictError) { showConflict(table, row.id, e); return false; }
    toast('Nem sikerült törölni: ' + API.huErr(e)); return false;
  }
}

// ---------------------------------------------------------------- fiók (drawer): látogatás
let curId = null, curMode = 'view', lastFocus = null;
const dlRow = (t, v) => v ? `<dt>${t}</dt><dd>${v}</dd>` : '';
function programHTML(v) {
  const it = (v.program || []).slice();
  if (!it.length) return '<p class="mut" style="font-size:13px">Nincs program megadva.</p>';
  const ds = vDays(v); let h = '<ul class="plist">', lastN = null;
  for (const p of it) {
    const n = isK(v) ? (+p.nap === 0 ? 0 : 1) : 1;
    if (isK(v) && n !== lastN) { h += `<li class="day">${n === 0 ? '0. nap – ' + fd(ds[0]) + ' este (indulás)' : '1. nap – ' + fd(ds[ds.length - 1]) + ' (programnap, este hazaút)'}</li>`; lastN = n; }
    h += `<li><span class="t">${esc(p.ido)}</span><span><b>${eb(p.cim)}</b>${p.helyszin ? '<br><small>' + eb(p.helyszin) + '</small>' : ''}${p.resztvevok ? '<br><small class="mut">' + eb(p.resztvevok) + '</small>' : ''}</span></li>`;
  }
  return h + '</ul>';
}
function headHTML(v, sub) {
  return `<div style="flex:1;min-width:0"><div class="k">${sub}</div><h2 id="dTitle">${esc(vTitle(v))}</h2><div class="k">${weekOf(v)}. hét · ${esc(dayRange(v))}</div></div>${API.mode === 'demo' && canWrite() ? '<button type="button" id="dSim" title="DEMO: egy kolléga módosítja ezt a látogatást a háttérben">Ütközés szimulálása</button>' : ''}<button type="button" id="dClose" aria-label="Bezárás">✕</button>`;
}
function openVisit(id, mode) {
  const v = vById(id); if (!v) return;
  if (!$('#drawer').classList.contains('on')) lastFocus = document.activeElement;
  curId = id; curMode = mode || 'view';
  const c = country(v), sub = isK(v) ? 'Külföld · ' + (v.sorszam ? v.sorszam + '. út · ' : '') + esc(GRL(grpOf(v))) : 'Belföld · ' + esc(v.regio);
  $('#dHead').className = 'dh ' + (isK(v) ? grpOf(v) : '');
  $('#dHead').innerHTML = headHTML(v, sub);
  if (curMode === 'edit') { $('#dBody').innerHTML = visitForm(v); bindVisitForm(v); }
  else {
    const ws = warnings(v), sc = DB.scoring.find(s => s.id === v.pont_kulcs);
    let b = '<div id="conflictBox" class="conflict hide"><span></span><button type="button" class="btn sm" id="cfReload">Újratöltés</button></div>';
    if (ws.length) b += `<div class="warnbox">⚠ ${ws.map(esc).join('<br>⚠ ')}</div>`;
    b += `<div class="row w-only" style="margin:8px 0"><button type="button" class="btn pri sm" id="vEdit">Szerkesztés</button><label class="mut" style="font-size:13px">Státusz: ${stSelect(v, 'id="vSt"')}</label><button type="button" class="btn sm danger" id="vDel">Törlés</button></div>`;
    b += '<dl>';
    if (!isK(v)) {
      b += dlRow('Cél', eb(v.cel)) + dlRow('Intézmények', eb(v.intezmenyek)) + dlRow('Vállalatok', eb(v.cegek)) +
        dlRow('Program (egy nap)', programHTML(v)) + dlRow('Megjegyzés', eb(v.megjegyzes)) +
        (sc ? dlRow('Pontszám', `${score(sc, SET.pontozas.sulyok).toFixed(2)} (${SET.pontozas.szempontok.map((n, i) => esc(n) + ': ' + pts(sc)[i]).join(', ')}) · kulcs: ${esc(sc.id)}`) : '');
    } else {
      b += dlRow('Miért most', eb(v.cel)) + dlRow('Egyetemek, kutatóhelyek', eb(v.intezmenyek)) + dlRow('Magyarországon K+F-et végző cégek', eb(v.cegek)) +
        dlRow('Minisztérium', eb(v.miniszterium)) + dlRow('Miniszter / államtitkár', v.miniszter ? eb(v.miniszter) + (safeUrl(v.miniszter_forras) ? ` <small>(${linkA(v.miniszter_forras, 'forrás')})</small>` : '') : '') +
        dlRow('Program (előző este + 1 nap)', programHTML(v)) + dlRow('Logisztika', eb(v.logisztika)) + dlRow('Megjegyzés', eb(v.megjegyzes));
      if (c) b += dlRow('Nyilvános jelek', `2025-ös nyilatkozat: ${esc(c.nyilatkozat_2025)} · C-769/22: ${esc(c.c769)} · ${esc(c.egyeb_jel)} · besorolás: <b>${esc(GRL(c.csoport))}</b>`);
    }
    b += dlRow('Felelős', esc(v.felelos) || '<span class="mut">nincs megadva</span>');
    const note = (SET.naptar.megjegyzesek || {})[weekOf(v)]; if (note) b += dlRow('Naptár a héten', eb(note));
    b += '<dt>Források</dt><dd>' + ((v.forrasok || []).length ? '<ol class="src">' + v.forrasok.map(srcLi).join('') + '</ol>' : '<span class="mut" style="font-size:13px">Nincs külön forrás.</span>') + '</dd></dl>';
    b += `<div class="trk"><h3 style="margin:6px 0 0">Vállalások</h3><div id="cmList"></div>
      <div class="row w-only"><input type="text" id="fCm" maxlength="1000" placeholder="új vállalás (pl. közös pályázat beadása)" style="flex:1 1 200px;border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:var(--panel)"><button type="button" class="btn" id="cmAdd">Hozzáadás</button></div>
      <p class="mut" style="font-size:12px">Utókövetés: a programnap után 30 és 90 nappal (${fdy(commitDue(v, 30))}, ${fdy(commitDue(v, 90))}).</p>
      <h3 style="margin:10px 0 0">Kapcsolattartók</h3><div id="ctList"></div>
      <button type="button" class="btn sm w-only" id="ctAdd">+ Kapcsolattartó</button></div>`;
    $('#dBody').innerHTML = b; renderCommits(); renderContacts();
  }
  $('#dBody').scrollTop = 0;
  const order = DB.visits.slice().sort(sortV), ix = order.indexOf(v), pv = order[ix - 1], nx = order[ix + 1];
  $('#dNav').innerHTML = `<button type="button" class="btn" ${pv ? `data-open="${pv.id}"` : 'disabled'}>‹ Előző</button><button type="button" class="btn" ${nx ? `data-open="${nx.id}"` : 'disabled'}>Következő ›</button>`;
  showDrawer();
  $$('.mk.sel').forEach(e => e.classList.remove('sel')); $$(`.mk[data-open="${id}"]`).forEach(e => e.classList.add('sel'));
}
function renderCommits() {
  const v = vById(curId); if (!v || !$('#cmList')) return; const list = vCommits(v.id), ed = canWrite();
  const d30 = commitDue(v, 30), d90 = commitDue(v, 90);
  $('#cmList').innerHTML = list.length ? list.map(c => `<div class="cm${c.kesz ? ' done' : ''}"><div class="ct">${esc(c.szoveg)}</div>
    <div class="ck">${ed ? `<label>felelős <input type="text" class="inl" name="cmf-${c.id}-felelos" value="${esc(c.felelos)}" data-cmf="${c.id}" data-f="felelos" maxlength="200" style="width:130px"></label><label>határidő <input type="date" class="inl" name="cmf-${c.id}-hatarido" value="${esc(c.hatarido || '')}" data-cmf="${c.id}" data-f="hatarido"></label>` : `${c.felelos ? 'felelős: ' + esc(c.felelos) : ''} ${c.hatarido ? 'határidő: ' + fdy(pd(c.hatarido)) : ''}`}</div>
    <div class="ck"><label><input type="checkbox" name="cmf-${c.id}-kesz" data-cmf="${c.id}" data-f="kesz"${c.kesz ? ' checked' : ''}${ed ? '' : ' disabled'}> teljesült</label>
    <label><input type="checkbox" name="cmf-${c.id}-f30" data-cmf="${c.id}" data-f="f30"${c.f30 ? ' checked' : ''}${ed ? '' : ' disabled'}> 30 napos utókövetés${!c.f30 && +d30 <= TODAY ? ' <span class="due">esedékes</span>' : ''}</label>
    <label><input type="checkbox" name="cmf-${c.id}-f90" data-cmf="${c.id}" data-f="f90"${c.f90 ? ' checked' : ''}${ed ? '' : ' disabled'}> 90 napos utókövetés${!c.f90 && +d90 <= TODAY ? ' <span class="due">esedékes</span>' : ''}</label>
    <button type="button" class="iconbtn w-only" data-cmdel="${c.id}" aria-label="Vállalás törlése">Törlés</button></div></div>`).join('') : '<p class="mut" style="font-size:13px;margin:2px 0 6px">Még nincs rögzített vállalás.</p>';
}
function renderContacts() {
  const v = vById(curId); if (!v || !$('#ctList')) return; const list = vContacts(v.id);
  $('#ctList').innerHTML = list.length ? list.map(c => `<div class="cm"><div class="ct">${esc(c.nev)}${c.szerep ? ' <small class="mut">· ' + esc(c.szerep) + '</small>' : ''}</div>
    <div class="ck">${c.szervezet ? '<span>' + esc(c.szervezet) + '</span>' : ''}${c.email ? `<span>${esc(c.email)}</span>` : ''}${c.telefon ? '<span>' + esc(c.telefon) + '</span>' : ''}${c.megjegyzes ? '<span class="mut">' + esc(c.megjegyzes) + '</span>' : ''}
    <button type="button" class="iconbtn w-only" data-ctedit="${c.id}">Szerkesztés</button><button type="button" class="iconbtn w-only" data-ctdel="${c.id}">Törlés</button></div></div>`).join('') : '<p class="mut" style="font-size:13px;margin:2px 0 6px">Nincs kapcsolattartó.</p>';
}

// ---- látogatás-űrlap
function inp(k, label, val, type = 'text', extra = '') { return `<div><label class="f" for="vf_${k}">${label}</label><input type="${type}" id="vf_${k}" name="${k}" value="${esc(val == null ? '' : val)}" ${extra}></div>`; }
function ta(k, label, val, max = 4000) { return `<label class="f" for="vf_${k}">${label}</label><textarea id="vf_${k}" name="${k}" maxlength="${max}">${esc(val || '')}</textarea>`; }
function sel(k, label, val, opts) { return `<div><label class="f" for="vf_${k}">${label}</label><select id="vf_${k}" name="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(val == null ? '' : val) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`; }
function places() {
  const seen = new Map();
  for (const v of DB.visits) if (v.lat != null) { const k = (isK(v) ? v.cim + ' – ' : '') + (v.varos || v.cim); if (!seen.has(k)) seen.set(k, [v.lat, v.lon, isK(v) ? 'K' : 'B']); }
  for (const p of window.PORTAL_HELYEK || []) if (!seen.has(p[0])) seen.set(p[0], [p[1], p[2], p[3]]);
  return Array.from(seen.entries()).sort((a, b) => a[0].localeCompare(b[0], 'hu'));
}
function progRows(v) {
  return (v.program || []).map((p, i) => progRow(p, i, isK(v))).join('');
}
function progRow(p, i, k) {
  return `<div class="prow${k ? '' : ' b'}" data-pi="${i}">${k ? `<select name="p_nap" aria-label="Nap"><option value="0"${+p.nap === 0 ? ' selected' : ''}>0. nap</option><option value="1"${+p.nap !== 0 ? ' selected' : ''}>1. nap</option></select>` : ''}
    <input type="text" name="p_ido" value="${esc(p.ido)}" placeholder="idő" maxlength="20" aria-label="Időpont">
    <div class="pf"><input type="text" name="p_cim" value="${esc(p.cim)}" placeholder="programpont" maxlength="300" aria-label="Programpont"><input type="text" name="p_helyszin" value="${esc(p.helyszin)}" placeholder="helyszín" maxlength="300" aria-label="Helyszín"><input type="text" name="p_resztvevok" value="${esc(p.resztvevok)}" placeholder="résztvevők" maxlength="300" aria-label="Résztvevők"></div>
    <div class="pb"><button type="button" data-pmove="-1" aria-label="Fel">↑</button><button type="button" data-pmove="1" aria-label="Le">↓</button><button type="button" data-pdel aria-label="Programpont törlése">✕</button></div></div>`;
}
function visitForm(v) {
  const k = isK(v), isNew = !v.id;
  let h = '<form class="frm" id="vForm" novalidate><div id="conflictBox" class="conflict hide"><span></span><button type="button" class="btn sm" id="cfReload">Újratöltés</button></div>';
  if (isNew) h += sel('tipus', 'Típus', v.tipus, [['belfold', 'Belföldi látogatás (egy nap)'], ['kulfold', 'Külföldi út (előző esti indulás + egy programnap)']]);
  h += '<div class="two">' + inp('datum', k ? 'Programnap (1. nap)' : 'Dátum', v.datum, 'date', 'required') + (k ? inp('indulas_datum', 'Indulás (0. nap, este)', v.indulas_datum, 'date') : '<div></div>') + '</div>';
  h += '<p class="hint" id="vfWarn"></p>';
  h += inp('cim', k ? 'Ország (megjelenített név)' : 'Helyszín / klaszter neve', v.cim, 'text', 'maxlength="200" required');
  h += '<div class="two">' + inp('varos', k ? 'Város(ok)' : 'Rövid név a térképen', v.varos, 'text', 'maxlength="200"') + inp('rovid_cimke', 'Címke az idővonalon (max. 12)', v.rovid_cimke, 'text', 'maxlength="12"') + '</div>';
  if (k) h += '<div class="two">' + sel('orszag_id', 'Ország a besoroláshoz', v.orszag_id, [['', '– nincs –']].concat(DB.countries.slice().sort((a, b) => a.nev.localeCompare(b.nev, 'hu')).map(c => [c.id, c.nev + ' (' + GRL(c.csoport) + ')']))) + inp('sorszam', 'Út sorszáma', v.sorszam, 'number', 'min="1" max="99"') + '</div>';
  else h += '<div class="two">' + inp('regio', 'Régió', v.regio, 'text', 'maxlength="120"') + sel('pont_kulcs', 'Pontozási kulcs', v.pont_kulcs, [['', '– nincs –']].concat(DB.scoring.map(s => [s.id, s.id]))) + '</div>';
  h += `<label class="f" for="vf_hely">Hely a térképen (ismert helyről)</label><select id="vf_hely"><option value="">– válassz, vagy add meg kézzel –</option>${places().map(([n, p]) => `<option value="${p[0]},${p[1]}">${esc(n)}</option>`).join('')}</select>`;
  h += '<div class="two">' + inp('lat', 'Szélesség (lat)', v.lat, 'number', 'step="0.0001" min="-90" max="90"') + inp('lon', 'Hosszúság (lon)', v.lon, 'number', 'step="0.0001" min="-180" max="180"') + '</div>';
  h += ta('cel', k ? 'Indoklás (miért most)' : 'Cél', v.cel) + ta('intezmenyek', 'Intézmények (pontosvesszővel)', v.intezmenyek) + ta('cegek', 'Vállalatok (pontosvesszővel)', v.cegek);
  if (k) h += ta('miniszterium', 'Minisztérium', v.miniszterium, 1000) + '<div class="two">' + inp('miniszter', 'Miniszter / államtitkár', v.miniszter, 'text', 'maxlength="1000"') + inp('miniszter_forras', 'Forrás (URL)', v.miniszter_forras, 'url', 'maxlength="1000"') + '</div>';
  h += '<div class="two">' + inp('felelos', 'Felelős', v.felelos, 'text', 'maxlength="200"') + sel('statusz', 'Státusz', v.statusz, STATUS_KEYS.map(s => [s, STL(s)])) + '</div>';
  h += ta('megjegyzes', 'Megjegyzés', v.megjegyzes, 8000) + (k ? ta('logisztika', 'Logisztika', v.logisztika) : '');
  h += `<span class="f">Program</span><div id="progList">${progRows(v)}</div><div class="row"><button type="button" class="btn sm" id="pAdd">+ Programpont</button>${isNew ? '<button type="button" class="btn sm" id="pTpl">Sablon betöltése</button>' : ''}</div>`;
  h += ta('forrasok', 'Források (soronként: cím | URL)', (v.forrasok || []).map(f => f[0] + ' | ' + f[1]).join('\n'), 20000);
  h += `<div class="actions"><button type="submit" class="btn pri">${isNew ? 'Létrehozás' : 'Mentés'}</button><button type="button" class="btn" id="vCancel">Mégse</button>${isNew ? '' : '<button type="button" class="btn danger" id="vDel2">Törlés</button>'}</div></form>`;
  return h;
}
function template(k) {
  if (k) return [
    { nap: 0, ido: '19:00', cim: 'Kiutazás esti járattal; rövid nagyköveti eligazítás', helyszin: '', resztvevok: 'nagykövetség' },
    { nap: 1, ido: '09:30–11:30', cim: 'Egyetem: rektor, kutatócsoportok, magyar kutatók', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '12:00–13:30', cim: 'Munkaebéd cégvezetőkkel', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '14:30–16:00', cim: 'Minisztérium: megbeszélés a miniszterrel vagy az államtitkárral', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '18:30', cim: 'Hazaút esti járattal', helyszin: '', resztvevok: '' }];
  return [{ nap: 1, ido: '07:30', cim: 'Indulás Budapestről', helyszin: '', resztvevok: '' }, { nap: 1, ido: '10:00', cim: 'Rektor, kari vezetők', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '11:00', cim: 'Laborlátogatás, fiatal kutatók', helyszin: '', resztvevok: '' }, { nap: 1, ido: '12:30', cim: 'Munkaebéd kutatókkal', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '14:00', cim: 'Hallgatói fórum', helyszin: '', resztvevok: '' }, { nap: 1, ido: '15:30', cim: 'Vállalati K+F-központ', helyszin: '', resztvevok: '' },
    { nap: 1, ido: '17:00', cim: 'Sajtó; visszaút', helyszin: '', resztvevok: '' }];
}
function readProg(k) {
  return $$('#progList .prow').map(r => ({ nap: k ? +($('[name=p_nap]', r) || {}).value || 0 : 1, ido: $('[name=p_ido]', r).value.trim(), cim: $('[name=p_cim]', r).value.trim(), helyszin: $('[name=p_helyszin]', r).value.trim(), resztvevok: $('[name=p_resztvevok]', r).value.trim() }))
    .filter(p => p.ido || p.cim);
}
function bindVisitForm(v) {
  const f = $('#vForm'); const k = () => (v.id ? v.tipus : ($('#vf_tipus') || {}).value) === 'kulfold';
  let indManual = !!v.indulas_datum && v.id;
  const upd = () => {
    const tmp = Object.assign({}, v, { datum: $('#vf_datum').value, indulas_datum: $('#vf_indulas_datum') ? $('#vf_indulas_datum').value || null : null, tipus: k() ? 'kulfold' : 'belfold' });
    const d = pd(tmp.datum); $('#vfWarn').innerHTML = d ? `${weekOfDate(d)}. hét · ${wd(d)}` + warnings(tmp).map(x => '<br>⚠ ' + esc(x)).join('') : '';
  };
  $('#vf_datum').addEventListener('change', () => { const di = $('#vf_indulas_datum'); if (di && !indManual && $('#vf_datum').value) di.value = iso(addD(pd($('#vf_datum').value), -1)); upd(); });
  if ($('#vf_indulas_datum')) $('#vf_indulas_datum').addEventListener('change', () => { indManual = true; upd(); });
  if ($('#vf_tipus')) $('#vf_tipus').addEventListener('change', () => { const nv = Object.assign({}, v, readForm(v), { tipus: $('#vf_tipus').value, program: template($('#vf_tipus').value === 'kulfold') }); if (nv.tipus === 'kulfold' && !nv.indulas_datum && nv.datum) nv.indulas_datum = iso(addD(pd(nv.datum), -1)); $('#dBody').innerHTML = visitForm(nv); bindVisitForm(nv); });
  $('#vf_hely').addEventListener('change', e => { const [a, b] = e.target.value.split(','); if (a) { $('#vf_lat').value = a; $('#vf_lon').value = b; } });
  $('#pAdd').addEventListener('click', () => { const pl = $('#progList'); pl.insertAdjacentHTML('beforeend', progRow({ nap: 1, ido: '', cim: '', helyszin: '', resztvevok: '' }, pl.children.length, k())); });
  if ($('#pTpl')) $('#pTpl').addEventListener('click', () => { $('#progList').innerHTML = template(k()).map((p, i) => progRow(p, i, k())).join(''); });
  $('#progList').addEventListener('click', e => {
    const r = e.target.closest('.prow'); if (!r) return;
    if (e.target.closest('[data-pdel]')) { r.remove(); return; }
    const m = e.target.closest('[data-pmove]'); if (m) { const d = +m.dataset.pmove; if (d < 0 && r.previousElementSibling) r.parentNode.insertBefore(r, r.previousElementSibling); if (d > 0 && r.nextElementSibling) r.parentNode.insertBefore(r.nextElementSibling, r); }
  });
  $('#vCancel').addEventListener('click', () => { if (v.id) openVisit(v.id, 'view'); else closeDrawer(); });
  if ($('#vDel2')) $('#vDel2').addEventListener('click', () => confirmDeleteVisit(v));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const data = readForm(v);
    if (!data.cim) { toast('A helyszín / ország neve kötelező.'); $('#vf_cim').focus(); return; }
    if (!data.datum) { toast('A dátum kötelező.'); $('#vf_datum').focus(); return; }
    if (data.tipus === 'kulfold' && data.indulas_datum && data.indulas_datum > data.datum) { toast('Az indulás nem lehet a programnap után.'); return; }
    let r;
    if (!v.id) r = await insertRow('visits', data, 'Új látogatás létrehozva.');
    else r = await saveRow('visits', v, data, 'Látogatás elmentve.');
    if (r) openVisit(r.id, 'view');
  });
  upd();
}
function readForm(v) {
  const g = n => { const el = $('#vf_' + n); return el ? el.value.trim() : undefined; };
  const tipus = v.id ? v.tipus : (g('tipus') || v.tipus), k = tipus === 'kulfold';
  const num = n => { const x = g(n); return x === '' || x == null ? null : +x; };
  const out = { tipus, datum: g('datum'), cim: g('cim'), varos: g('varos') || '', rovid_cimke: (g('rovid_cimke') || '').slice(0, 12), lat: num('lat'), lon: num('lon'),
    cel: g('cel') || '', intezmenyek: g('intezmenyek') || '', cegek: g('cegek') || '', felelos: g('felelos') || '', statusz: g('statusz') || 'tervezett', megjegyzes: g('megjegyzes') || '',
    program: readProg(k), forrasok: (g('forrasok') || '').split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x[0]).map(x => [x[0], x.slice(1).join('|')]) };
  if (k) Object.assign(out, { indulas_datum: g('indulas_datum') || null, orszag_id: g('orszag_id') || null, sorszam: num('sorszam'), miniszterium: g('miniszterium') || '', miniszter: g('miniszter') || '', miniszter_forras: g('miniszter_forras') || '', logisztika: g('logisztika') || '', regio: '', pont_kulcs: null });
  else Object.assign(out, { indulas_datum: null, orszag_id: null, sorszam: null, regio: g('regio') || '', pont_kulcs: g('pont_kulcs') || null });
  if (!v.id) out.terkep = {};
  return out;
}
function newVisit() {
  const w = selW || Math.min(Math.max(TODAY_W(), 1), NW);
  const d = addD(monday(w), 1);
  const v = { id: null, tipus: 'belfold', datum: iso(d), indulas_datum: null, cim: '', varos: '', statusz: 'tervezett', program: template(false), forrasok: [], terkep: {} };
  if (!$('#drawer').classList.contains('on')) lastFocus = document.activeElement;
  curId = null; curMode = 'edit';
  $('#dHead').className = 'dh week';
  $('#dHead').innerHTML = '<div style="flex:1"><div class="k">Új látogatás</div><h2 id="dTitle">Látogatás létrehozása</h2></div><button type="button" id="dClose" aria-label="Bezárás">✕</button>';
  $('#dBody').innerHTML = visitForm(v); bindVisitForm(v); $('#dNav').innerHTML = ''; showDrawer();
}
async function confirmDeleteVisit(v) {
  if (!confirm(`Biztosan törlöd ezt a látogatást?\n\n${vTitle(v)} (${dayRange(v)})\n\nA vállalásai és kapcsolattartói is törlődnek. Az audit-napló megőrzi.`)) return;
  if (await deleteRow('visits', v, 'Látogatás törölve.')) closeDrawer();
}
function openWeek(w) {
  if (!$('#drawer').classList.contains('on')) lastFocus = document.activeElement;
  curId = null; const m = monday(w), [, sz] = szorg(w), list = DB.visits.filter(v => weekOf(v) === w).sort(sortV);
  $('#dHead').className = 'dh week';
  $('#dHead').innerHTML = `<div style="flex:1"><div class="k">Heti összefoglaló</div><h2 id="dTitle">${w}. hét · ${fd(m)} – ${fd(addD(m, 4))}</h2><div class="k">${sz}</div></div><button type="button" id="dClose" aria-label="Bezárás">✕</button>`;
  const fl = calFlags(w);
  $('#dBody').innerHTML = `<dl>${dlRow('Naptári megjegyzés', eb((SET.naptar.megjegyzesek || {})[w] || 'nincs külön megjegyzés'))}${fl.length ? dlRow('Korlátok', fl.map(([c, l, t]) => `<span class="cc ${c}">${l}</span> ${esc(t)}`).join('<br>')) : ''}</dl>` +
    (list.map(v => vcard(v, (isK(v) ? 'Külföld · ' : 'Belföld · ') + dayRange(v))).join('<div style="height:8px"></div>') || '<p class="mut">Ezen a héten nincs látogatás.</p>');
  $('#dNav').innerHTML = `<button type="button" class="btn" ${w > 1 ? `data-weekinfo="${w - 1}"` : 'disabled'}>‹ Előző hét</button><button type="button" class="btn" ${w < NW ? `data-weekinfo="${w + 1}"` : 'disabled'}>Következő hét ›</button>`;
  showDrawer();
}
function showDrawer() { const d = $('#drawer'); d.classList.add('on'); d.setAttribute('aria-hidden', 'false'); $('#ovl').classList.add('on'); setTimeout(() => { const c = $('#dClose'); if (c) c.focus({ preventScroll: true }); }, 30); }
function closeDrawer() {
  const d = $('#drawer'); if (!d.classList.contains('on')) return;
  d.classList.remove('on'); d.setAttribute('aria-hidden', 'true'); $('#ovl').classList.remove('on'); curId = null; curMode = 'view';
  $$('.mk.sel').forEach(e => e.classList.remove('sel'));
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
}

// ---- általános űrlap a fiókban (ország, kapcsolattartó, tag, pontozási kulcs)
function openForm(o) {
  if (!$('#drawer').classList.contains('on')) lastFocus = document.activeElement;
  const back = o.back;
  $('#dHead').className = 'dh week';
  $('#dHead').innerHTML = `<div style="flex:1"><div class="k">${esc(o.sub || '')}</div><h2 id="dTitle">${esc(o.title)}</h2></div><button type="button" id="dClose" aria-label="Bezárás">✕</button>`;
  let h = '<form class="frm" id="gForm" novalidate>';
  for (const f of o.fields) {
    const v = o.row[f.k] == null ? '' : o.row[f.k];
    if (f.type === 'select') h += `<label class="f" for="gf_${f.k}">${esc(f.label)}</label><select id="gf_${f.k}" name="${f.k}">${f.options.map(([a, b]) => `<option value="${esc(a)}"${String(v) === String(a) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') h += `<label class="f" for="gf_${f.k}">${esc(f.label)}</label><textarea id="gf_${f.k}" name="${f.k}" maxlength="${f.max || 2000}">${esc(v)}</textarea>`;
    else h += `<label class="f" for="gf_${f.k}">${esc(f.label)}</label><input id="gf_${f.k}" name="${f.k}" type="${f.type || 'text'}" value="${esc(v)}" maxlength="${f.max || 300}" ${f.req ? 'required' : ''} ${f.ro ? 'readonly' : ''}>`;
  }
  h += `<div class="actions"><button type="submit" class="btn pri">Mentés</button><button type="button" class="btn" id="gCancel">Mégse</button></div></form>`;
  $('#dBody').innerHTML = h; $('#dNav').innerHTML = ''; showDrawer();
  $('#gCancel').addEventListener('click', () => back ? back() : closeDrawer());
  $('#gForm').addEventListener('submit', async e => {
    e.preventDefault(); const data = {};
    for (const f of o.fields) { if (f.ro) continue; let x = $('#gf_' + f.k).value.trim(); if (f.type === 'number') x = x === '' ? null : +x; data[f.k] = x; if (f.req && !x && x !== 0) { toast('Kötelező mező: ' + f.label); $('#gf_' + f.k).focus(); return; } }
    const ok = await o.onSave(data); if (ok) { back ? back() : closeDrawer(); }
  });
}
const CT_FIELDS = [{ k: 'nev', label: 'Név', req: true, max: 160 }, { k: 'szervezet', label: 'Szervezet', max: 200 }, { k: 'szerep', label: 'Szerep / beosztás', max: 160 }, { k: 'email', label: 'E-mail', type: 'email', max: 254 }, { k: 'telefon', label: 'Telefon', max: 40 }, { k: 'megjegyzes', label: 'Megjegyzés', type: 'textarea', max: 1000 }];
function contactForm(visitId, row) {
  const v = vById(visitId);
  openForm({ title: row ? 'Kapcsolattartó szerkesztése' : 'Új kapcsolattartó', sub: vTitle(v), fields: CT_FIELDS, row: row || {}, back: () => openVisit(visitId),
    onSave: async d => row ? !!(await saveRow('contacts', row, d, 'Kapcsolattartó elmentve.')) : !!(await insertRow('contacts', Object.assign({ visit_id: visitId }, d), 'Kapcsolattartó hozzáadva.')) });
}
const COUNTRY_FIELDS = () => [{ k: 'nev', label: 'Ország', req: true, max: 120 }, { k: 'kod', label: 'Rövid kód (pl. NL)', max: 8 }, { k: 'csoport', label: 'Besorolás', type: 'select', options: GRP_KEYS.map(k => [k, GRL(k)]) },
  { k: 'nyilatkozat_2025', label: '2025-ös nyilatkozat', max: 300 }, { k: 'c769', label: 'C-769/22 per', max: 300 }, { k: 'egyeb_jel', label: 'Egyéb nyilvános jel', type: 'textarea', max: 1000 }, { k: 'megjegyzes', label: 'Megjegyzés', type: 'textarea', max: 2000 }];
function countryForm(row) {
  openForm({ title: row ? 'Ország szerkesztése' : 'Új ország', sub: 'Besorolás', fields: COUNTRY_FIELDS(), row: row || { csoport: 'egyeb' },
    onSave: async d => {
      if (row) return !!(await saveRow('countries', row, d, 'Ország elmentve.'));
      d.id = norm(d.nev).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      if (!d.id) { toast('Adj meg országnevet.'); return false; }
      return !!(await insertRow('countries', d, 'Ország hozzáadva.'));
    } });
}

// ---------------------------------------------------------------- export
function download(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime }); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function events() {
  const rows = [];
  for (const v of DB.visits.filter(visible)) {
    const ds = vDays(v);
    if (isK(v) && ds.length > 1) rows.push({ d: ds[0], v, kind: 'indulas' });
    rows.push({ d: ds[ds.length - 1], v, kind: isK(v) ? 'program' : 'belfold' });
  }
  rows.sort((a, b) => a.d - b.d || (a.v.tipus > b.v.tipus ? 1 : -1));
  return rows;
}
const KIND_L = { indulas: 'Kiutazás (0. nap, este)', program: 'Programnap (1. nap) + esti hazaút', belfold: 'Belföldi nap' };
const progTxt = (v, n) => (v.program || []).filter(p => n == null || (+p.nap === 0 ? 0 : 1) === n).map(p => `${p.ido} ${p.cim}${p.helyszin ? ' (' + p.helyszin + ')' : ''}`).join('\n');
function tableRows() {
  const head = ['Dátum', 'Nap', 'Hét', 'Típus', 'Esemény', 'Helyszín', 'Ország', 'Besorolás', 'Intézmények', 'Vállalatok', 'Minisztérium', 'Felelős', 'Státusz', 'Program'];
  const rows = events().map(({ d, v, kind }) => [iso(d), wd(d), weekOf(v), isK(v) ? 'Külföld' : 'Belföld', KIND_L[kind], isK(v) ? v.varos : v.cim, isK(v) ? v.cim : 'Magyarország', isK(v) ? GRL(grpOf(v)) : '',
    v.intezmenyek, v.cegek, v.miniszterium || '', v.felelos || '', STL(v.statusz), progTxt(v, kind === 'indulas' ? 0 : kind === 'program' ? 1 : null).replace(/\n/g, ' · ')]);
  return [head].concat(rows);
}
function csvCell(s) { s = String(s == null ? '' : s); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function exportCSV() { download('latogatasi_terv_2027_utemterv.csv', '\ufeff' + tableRows().map(r => r.map(csvCell).join(';')).join('\r\n') + '\r\n', 'text/csv;charset=utf-8'); toast('Ütemterv exportálva (CSV).'); }
// --- minimális XLSX (tömörítetlen ZIP, inline szövegek)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], cent = []; let off = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  for (const [name, text] of files) {
    const nb = enc.encode(name), db = enc.encode(text), c = crc32(db);
    const lh = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0)]);
    parts.push(lh, nb, db);
    cent.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nb);
    off += lh.length + nb.length + db.length;
  }
  const csize = cent.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...cent, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function exportXLSX() {
  const x = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const rows = tableRows();
  const sd = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c, ci) => typeof c === 'number' ? `<c r="${col(ci)}${ri + 1}"${ri ? '' : ' s="1"'}><v>${c}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="inlineStr"${ri ? '' : ' s="1"'}><is><t xml:space="preserve">${x(c)}</t></is></c>`).join('') + '</row>').join('');
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ütemterv" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf fontId="1" applyFont="1" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="5" max="7" width="28" customWidth="1"/><col min="9" max="10" width="40" customWidth="1"/><col min="14" max="14" width="80" customWidth="1"/></cols><sheetData>${sd}</sheetData><autoFilter ref="A1:${col(rows[0].length - 1)}${rows.length}"/></worksheet>`]
  ];
  download('latogatasi_terv_2027_utemterv.xlsx', zip(files)); toast('Ütemterv exportálva (Excel).');
}
function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function fold(line) { const enc = new TextEncoder(); const out = []; let cur = '', len = 0; for (const ch of line) { const l = enc.encode(ch).length; if (len + l > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; } cur += ch; len += l; } out.push(cur); return out.join('\r\n '); }
function exportICS() {
  const ymd = d => iso(d).replace(/-/g, ''), stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Latogatasi portal 2027//HU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Látogatási terv 2027 I. félév', 'X-WR-TIMEZONE:Europe/Budapest',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Budapest', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
  for (const { d, v, kind } of events()) {
    const [t0, t1] = kind === 'indulas' ? ['180000', '230000'] : kind === 'program' ? ['080000', '220000'] : ['073000', '190000'];
    const sum = (kind === 'indulas' ? 'Kiutazás: ' + v.cim + ' – ' + v.varos + ' (esti indulás)' : kind === 'program' ? 'Külföld: ' + v.cim + ' – ' + v.varos + ' (programnap, este hazaút)' : 'Belföld: ' + v.cim) + (v.statusz === 'elmaradt' ? ' (elmaradt)' : '');
    const desc = [(isK(v) ? 'Indoklás: ' : 'Cél: ') + v.cel, 'Intézmények: ' + v.intezmenyek, 'Vállalatok: ' + v.cegek, v.miniszterium ? 'Minisztérium: ' + v.miniszterium : '', 'Státusz: ' + STL(v.statusz), v.felelos ? 'Felelős: ' + v.felelos : '', '', 'Program:', progTxt(v, kind === 'indulas' ? 0 : kind === 'program' ? 1 : null)].filter(x => x !== null).join('\n');
    L.push('BEGIN:VEVENT', `UID:${v.id}-${kind}@latogatasi-portal`, 'DTSTAMP:' + stamp, `DTSTART;TZID=Europe/Budapest:${ymd(d)}T${t0}`, `DTEND;TZID=Europe/Budapest:${ymd(d)}T${t1}`,
      'SUMMARY:' + icsText(sum), 'LOCATION:' + icsText(isK(v) ? v.varos + ', ' + v.cim : v.cim + ', Magyarország'), 'DESCRIPTION:' + icsText(desc),
      'STATUS:' + (v.statusz === 'elmaradt' ? 'CANCELLED' : v.statusz === 'visszaigazolt' || v.statusz === 'megtortent' ? 'CONFIRMED' : 'TENTATIVE'), 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  download('latogatasi_terv_2027.ics', L.map(fold).join('\r\n') + '\r\n', 'text/calendar;charset=utf-8'); toast('Naptár exportálva (ICS).');
}

// ---------------------------------------------------------------- módszertan, ellenőrizendő
const STEPS = [[-56, 'T–8 hét', 'Célok és fogadó intézmények rögzítése; külföldön a minisztériumi találkozó kérése diplomáciai úton', 'kabinet, KKM, nagykövetség'],
  [-42, 'T–6 hét', 'Programtervezet; cégek megkeresése', 'kabinet; HIPA, HUNIT, TéT-attasé'], [-21, 'T–3 hét', 'Végleges program, logisztika, biztonság; sajtóterv', 'kabinet, kommunikáció'],
  [-7, 'T–1 hét', 'Eligazító csomag: 1 oldalas összefoglaló, résztvevők, kulcsszámok, 3 üzenet, 3 kérés, kényes kérdések', 'szakmai főosztály, NKFIH'],
  [2, 'T+2 nap', 'Köszönőlevél és vállaláslista a partnereknek', 'kabinet'], [30, 'T+30 nap', 'Vállalások állapota a KPI-táblában', 'roadshow-sejt']];
function renderSteps() {
  const v = vById($('#cycSel').value), ds = v ? vDays(v) : null;
  $('#steps').innerHTML = STEPS.map(([off, t, p, who]) => { let dt = ''; if (ds) { const x = addD(off < 0 ? ds[0] : ds[ds.length - 1], off); dt = fdy(x) + (+x < TODAY ? ' · lejárt' : ''); } return `<div class="step${off > 0 ? ' post' : ''}"><span class="t">${t}</span><div class="dt">${dt}</div><p>${p}</p><div class="who">${who}</div></div>`; }).join('');
}
function renderMethod() {
  const list = DB.visits.slice().sort(sortV), cur = $('#cycSel').value || (list[0] && list[0].id);
  $('#cycSel').innerHTML = list.map(v => `<option value="${v.id}"${v.id === cur ? ' selected' : ''}>${weekOf(v)}. hét · ${esc(vTitle(v))}</option>`).join('');
  renderSteps();
  const ms = Array.isArray(SET.modszertan) ? SET.modszertan : [];
  $('#methodCards').innerHTML = ms.map(s => `<div class="card"><b>${esc(s.cim)}</b><ul class="tight">${(s.elemek || []).map(e => `<li>${eb(e)}</li>`).join('')}</ul></div>`).join('') || '<p class="mut">Nincs módszertani tartalom (Beállítások → modszertan).</p>';
}
const EFIELDS = [['cel', 'Cél / indoklás'], ['intezmenyek', 'Intézmények'], ['cegek', 'Vállalatok'], ['megjegyzes', 'Megjegyzés'], ['logisztika', 'Logisztika'], ['miniszterium', 'Minisztérium'], ['miniszter', 'Miniszter']];
function renderVerify() {
  $('#ellList').innerHTML = (SET.ellenorizendo || []).map(x => `<li>${esc(x)}</li>`).join('');
  let h = '<thead><tr><th>Látogatás</th><th>Mező</th><th>Szöveg</th></tr></thead><tbody>', n = 0;
  for (const v of DB.visits.slice().sort(sortV)) for (const [f, l] of EFIELDS) if (v[f] && ERE.test(v[f])) { n++; h += `<tr class="click" data-open="${v.id}"><td style="min-width:150px"><b>${esc(vTitle(v))}</b></td><td>${l}</td><td style="min-width:240px">${eb(v[f])}</td></tr>`; }
  $('#eTable').innerHTML = h + '</tbody>'; $('#eCount').textContent = `(${n} tétel)`;
  $('#feltTable').innerHTML = '<thead><tr><th>Tétel</th><th>Feltevés vagy tény</th><th>Forrás</th></tr></thead><tbody>' + (SET.feltevesek || []).map(r => `<tr><td><b>${esc(r[0])}</b></td><td style="min-width:240px">${eb(r[1])}</td><td>${linkA(r[3], r[2])}</td></tr>`).join('') + '</tbody>';
  $('#srcList').innerHTML = (SET.forrasok || []).map(srcLi).join('');
}

// ---------------------------------------------------------------- beállítások
function renderSettings() {
  const ed = canWrite(), adm = isAdmin(), K = SET.kategoriak;
  let h = '<div class="card frm"><b>Besorolási kategóriák</b><p class="hint">A külföldi célországok csoportjainak megnevezése. A színek rögzítettek: piros, zöld, szürke (a tartalék barna).</p><div class="secrow">' +
    GRP_KEYS.map(k => `<div><label class="f" for="cat_${k}"><span class="dot d-${k}"></span> ${k === 'krit' ? 'piros' : k === 'part' ? 'zöld' : k === 'egyeb' ? 'szürke' : 'tartalék'}</label><input type="text" id="cat_${k}" maxlength="60" value="${esc((K[k] || {}).nev || '')}" ${ed ? '' : 'disabled'}></div>`).join('') +
    `</div><div class="row w-only" style="margin-top:8px"><button type="button" class="btn pri sm" id="catSave">Kategóriák mentése</button></div></div>`;
  h += '<div class="card frm" style="margin-top:12px"><b>Státuszok megnevezése</b><div class="secrow">' + STATUS_KEYS.map(k => `<div><label class="f" for="stl_${k}">${k}</label><input type="text" id="stl_${k}" maxlength="40" value="${esc(STL(k))}" ${ed ? '' : 'disabled'}></div>`).join('') +
    '</div><div class="row w-only" style="margin-top:8px"><button type="button" class="btn pri sm" id="stlSave">Státuszok mentése</button></div></div>';
  h += '<div class="card frm" style="margin-top:12px"><b>Pontozási szempontok</b><div class="secrow">' + SET.pontozas.szempontok.map((c, i) => `<div><label class="f" for="crit_${i}">${i + 1}. szempont</label><input type="text" id="crit_${i}" maxlength="60" value="${esc(c)}" ${ed ? '' : 'disabled'}></div>`).join('') +
    '</div><p class="hint">A súlyokat a Belföld fülön, csúszkával állíthatod.</p><div class="row w-only"><button type="button" class="btn pri sm" id="critSave">Szempontok mentése</button></div></div>';
  h += `<div class="card frm" style="margin-top:12px"><b>Biztonság</b><label class="f" for="inakt">Automatikus kiléptetés tétlenség után (óra)</label><input type="number" id="inakt" min="1" max="72" step="1" value="${esc(SET.biztonsag.inaktivitas_ora)}" ${adm ? '' : 'disabled'} style="max-width:120px">
    <p class="hint">Csak admin módosíthatja. A munkamenet a böngésző bezárásakor is megszűnik${CFG.kilepesBongeszoBezarasakor === false ? ' (ez most ki van kapcsolva a config.js-ben)' : ''}.</p>${adm ? '<div class="row"><button type="button" class="btn pri sm" id="secSave">Mentés</button></div>' : ''}</div>`;
  const keys = DB.settings.map(r => r.id).sort();
  h += `<div class="card frm w-only" style="margin-top:12px"><b>Haladó: beállítás szerkesztése JSON-ként</b><p class="hint">Itt szerkeszthető a naptár (ünnepek, EU-csúcsok, vizsgahetek, heti megjegyzések), a módszertan, az ellenőrizendő lista, a feltevések és a források. Mentés előtt ellenőrzi, hogy érvényes JSON-e.</p>
    <label class="f" for="jsKey">Beállítás</label><select id="jsKey">${keys.map(k => `<option value="${esc(k)}">${esc(k)}${(setRow(k) || {}).csak_admin ? ' (csak admin)' : ''}</option>`).join('')}</select>
    <textarea id="jsVal" class="json" spellcheck="false" aria-label="Beállítás JSON-értéke"></textarea><div class="row"><button type="button" class="btn pri sm" id="jsSave">JSON mentése</button><span class="mut" id="jsInfo" style="font-size:12.5px"></span></div></div>`;
  $('#setBody').innerHTML = h;
  if ($('#jsKey')) { $('#jsKey').value = jsKeySel && keys.includes(jsKeySel) ? jsKeySel : keys[0] || ''; fillJs(); }
}
let jsKeySel = '';
function fillJs() { const r = setRow($('#jsKey').value); jsKeySel = $('#jsKey').value; $('#jsVal').value = r ? JSON.stringify(r.ertek, null, 2) : ''; $('#jsInfo').textContent = r ? 'utoljára módosítva: ' + new Date(r.updated_at).toLocaleString('hu-HU') : ''; }
async function saveSetting(id, val, msg) {
  const r = setRow(id);
  if (r) return saveRow('settings', r, { ertek: val }, msg);
  return insertRow('settings', { id, ertek: val, csak_admin: id === 'biztonsag' }, msg);
}

// ---------------------------------------------------------------- admin
let ADM = { members: [], audit: [], logins: [], f: { tabla: '', muvelet: '', email: '', tol: '', ig: '', q: '' } };
async function loadAdmin() {
  if (!isAdmin()) return;
  try { ADM.members = await API.list('members'); ADM.audit = await API.list('audit_log', Object.assign({ limit: 500 }, ADM.f)); ADM.logins = await API.list('audit_log', { muvelet: 'LOGIN', limit: 15 }); }
  catch (e) { toast('Admin-adatok betöltése nem sikerült: ' + API.huErr(e)); }
  renderAdmin();
}
function diffTxt(a) {
  if (a.muvelet === 'LOGIN') return 'belépés' + (a.uj && a.uj.szerep ? ' (' + esc(ROLE_L[a.uj.szerep] || a.uj.szerep) + ')' : '');
  const o = a.regi || {}, n = a.uj || {}, name = (n.cim || o.cim || n.nev || o.nev || n.szoveg || o.szoveg || n.email || o.email || n.id || o.id || '');
  if (a.muvelet !== 'UPDATE') return `<b>${esc(String(name).slice(0, 80))}</b>`;
  const stab = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, kk) => (a[kk] = v[kk], a), {}) : v);
  const ch = Object.keys(n).filter(k => !['updated_at', 'updated_by', 'created_at'].includes(k) && stab(n[k]) !== stab(o[k]));
  return `<b>${esc(String(name).slice(0, 60))}</b>: ` + ch.map(k => { const s = x => typeof x === 'object' && x !== null ? '[…]' : String(x == null ? '–' : x).slice(0, 40); return `${esc(k)}: ${esc(s(o[k]))} → ${esc(s(n[k]))}`; }).join('; ');
}
function renderAdmin() {
  if (!isAdmin()) { $('#admBody').innerHTML = '<p class="mut">Ez a fül csak adminoknak látható.</p>'; return; }
  const M = ADM.members.slice().sort((a, b) => a.email.localeCompare(b.email));
  let h = `<div class="card"><b>Tagok</b> <span class="cnt">(${M.length} fő, ebből aktív: ${M.filter(m => m.aktiv).length})</span>
   <form class="tbar" id="mAdd" novalidate><input type="email" id="mEmail" placeholder="e-mail-cím" maxlength="254" aria-label="Új tag e-mail-címe" style="flex:1 1 200px"><input type="text" id="mNev" placeholder="név" maxlength="120" aria-label="Új tag neve" style="flex:1 1 140px">
   <select id="mRole" aria-label="Szerep"><option value="szerkeszto">szerkesztő</option><option value="olvaso">olvasó</option><option value="admin">admin</option></select><button type="submit" class="btn pri sm">Tag felvétele</button></form>
   <p class="hint mut" style="font-size:12.5px;margin:0 0 6px">A felvett kolléga a portál „Regisztráció” linkjén hoz létre fiókot ugyanezzel az e-mail-címmel; más cím nem tud regisztrálni. Első belépéskor kötelezően beállítja a hitelesítő alkalmazást.</p>
   <div class="tscroll"><table><thead><tr><th>E-mail</th><th>Név</th><th>Szerep</th><th>Aktív</th><th>Utolsó belépés</th></tr></thead><tbody>` +
    M.map(m => `<tr><td>${esc(m.email)}${ME && m.email === ME.email ? ' <small class="mut">(te)</small>' : ''}</td><td>${esc(m.nev)}</td><td><select class="inl" name="szerep-${m.id}" data-mrole="${m.id}" aria-label="Szerep: ${esc(m.email)}">${['admin', 'szerkeszto', 'olvaso'].map(r => `<option value="${r}"${m.szerep === r ? ' selected' : ''}>${ROLE_L[r]}</option>`).join('')}</select></td>` +
      `<td><label><input type="checkbox" name="aktiv-${m.id}" data-mact="${m.id}"${m.aktiv ? ' checked' : ''}> aktív</label></td><td>${m.utolso_belepes ? new Date(m.utolso_belepes).toLocaleString('hu-HU') : '<span class="mut">még nem lépett be</span>'}</td></tr>`).join('') + '</tbody></table></div></div>';
  const logins = (ADM.logins || []).slice(0, 15);
  h += `<div class="card" style="margin-top:12px"><b>Legutóbbi belépések</b><ul class="tight">${logins.map(a => `<li>${new Date(a.ido).toLocaleString('hu-HU')} · ${esc(a.email || '–')}</li>`).join('') || '<li class="mut">Még nincs rögzített belépés.</li>'}</ul></div>`;
  const f = ADM.f, q = norm(f.q);
  const rows = ADM.audit.filter(a => !q || norm(JSON.stringify(a)).includes(q));
  h += `<div class="card" style="margin-top:12px"><b>Audit-napló</b> <span class="cnt">(${rows.length} sor látszik a betöltött ${ADM.audit.length}-ból; legfeljebb 500 legfrissebb sor töltődik be a szűrők szerint)</span>
   <form class="tbar" id="aFilt"><select id="aT" aria-label="Tábla"><option value="">minden tábla</option>${['visits', 'commitments', 'contacts', 'countries', 'scoring', 'settings', 'members'].map(t => `<option value="${t}"${f.tabla === t ? ' selected' : ''}>${TBL_HU[t]}</option>`).join('')}</select>
   <select id="aM" aria-label="Művelet"><option value="">minden művelet</option>${['INSERT', 'UPDATE', 'DELETE', 'LOGIN'].map(m => `<option value="${m}"${f.muvelet === m ? ' selected' : ''}>${{ INSERT: 'létrehozás', UPDATE: 'módosítás', DELETE: 'törlés', LOGIN: 'belépés' }[m]}</option>`).join('')}</select>
   <input type="text" id="aE" placeholder="e-mail" value="${esc(f.email)}" aria-label="E-mail szűrő" style="width:150px"><input type="date" id="aTol" value="${esc(f.tol)}" aria-label="Ettől"><input type="date" id="aIg" value="${esc(f.ig)}" aria-label="Eddig">
   <button type="submit" class="btn sm">Szűrés</button><input type="search" id="aQ" placeholder="keresés a betöltöttben" value="${esc(f.q)}" aria-label="Keresés az audit-naplóban" style="width:180px"></form>
   <div class="tscroll" style="max-height:520px"><table><thead><tr><th>Idő</th><th>Ki</th><th>Tábla</th><th>Művelet</th><th>Mi változott</th></tr></thead><tbody>` +
    rows.slice(0, 500).map(a => `<tr><td style="white-space:nowrap">${new Date(a.ido).toLocaleString('hu-HU')}</td><td>${esc(a.email || 'rendszer')}</td><td>${esc(TBL_HU[a.tabla] || a.tabla)}</td><td>${esc({ INSERT: 'létrehozás', UPDATE: 'módosítás', DELETE: 'törlés', LOGIN: 'belépés' }[a.muvelet] || a.muvelet)}</td><td class="diff">${diffTxt(a)}</td></tr>`).join('') + '</tbody></table></div></div>';
  h += `<div class="card" style="margin-top:12px"><b>Mentés</b><p style="font-size:13.5px;margin:4px 0 8px">A teljes adatbázis (látogatások, vállalások, kapcsolattartók, országok, pontozás, beállítások, tagok, audit-napló) letöltése egy JSON-fájlba. Rendszeresen, például hetente érdemes menteni, és biztonságos helyen tárolni: a fájl bizalmas.</p><button type="button" class="btn pri" id="backupBtn">Teljes mentés letöltése (JSON)</button>
   ${API.mode === 'demo' ? '<button type="button" class="btn danger" id="demoReset" style="margin-left:8px">DEMO-adatok visszaállítása</button>' : ''}</div>`;
  $('#admBody').innerHTML = h;
}
async function backup() {
  try { const d = await API.exportAll(); download('latogatasi_portal_mentes_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(d, null, 1), 'application/json'); toast('Mentés letöltve. Bizalmas fájl: biztonságos helyen tárold.'); }
  catch (e) { toast('A mentés nem sikerült: ' + API.huErr(e)); }
}

// ---------------------------------------------------------------- egyéb UI
let toastT = null;
function toast(msg, act, fn) {
  const el = $('#toast'); el.innerHTML = `<span>${esc(msg)}</span>` + (act ? `<button type="button" id="toastAct">${esc(act)}</button>` : '');
  el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), act ? 9000 : 3500);
  if (act) $('#toastAct').onclick = () => { el.classList.remove('on'); fn(); };
}
function setTab(name, push) {
  if (!$('#t-' + name) || (name === 'admin' && !isAdmin())) name = 'attekintes';
  $$('section.tab').forEach(s => s.classList.toggle('on', s.id === 't-' + name));
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false'));
  if (push) { try { history.replaceState(null, '', '#' + name); } catch (e) {} const nv = $('nav.tabs'); if (window.scrollY > nv.offsetTop) window.scrollTo(0, nv.offsetTop); }
  if (name === 'admin') loadAdmin();
}
const THEMES = [['', 'automatikus'], ['light', 'világos'], ['dark', 'sötét']];
let themeIx = 0;
function setTheme(i) {
  themeIx = i; const t = THEMES[i][0];
  if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
  $('#themeBtn').textContent = 'Téma: ' + THEMES[i][1];
  try { localStorage.setItem('latogatasi-portal-tema', t); } catch (e) {}
}
function renderGrpChips() {
  $('#fGrp').innerHTML = ['krit', 'part', 'egyeb'].map(k => `<button type="button" class="chip" data-v="${k}" aria-pressed="${F.grp.has(k)}"><span class="dot d-${k}"></span>${esc(GRL(k))}</button>`).join('');
  $('#legEU').innerHTML = ['krit', 'part', 'egyeb'].map(k => `<span><span class="dot d-${k}"></span>${esc(GRL(k))}</span>`).join('');
  const cur = $('#fSt').value;
  $('#fSt').innerHTML = '<option value="">minden státusz</option>' + STATUS_KEYS.map(k => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(STL(k))}</option>`).join('');
}
function applySettings() {
  buildSettings();
  START = pd(SET.naptar.kezdet) || pd(DEFAULTS.naptar.kezdet); NW = Math.max(1, Math.min(60, +SET.naptar.hetek || 24));
  W = SET.pontozas.sulyok.slice();
}
function rerenderAll() {
  document.body.classList.toggle('ro', !canWrite()); document.body.classList.toggle('isadmin', isAdmin());
  renderGrpChips(); renderMaps(); renderGantts(); renderWeekTable(); renderSliders(); renderScore(); renderKulf(); renderKPI(); renderTrack(); renderMethod(); renderVerify(); renderWeekInfo(); applyFilters();
  $('#leg1').innerHTML = legendHTML(); $('#leg2').innerHTML = legendHTML();
  const tw = TODAY_W();
  $('#todayNote').innerHTML = tw >= 1 && tw <= NW ? `A „ma” jelölés a ${tw}. hét fejlécén látszik.` : tw < 1 ? `Ma ${fdy(new Date(TODAY))} van; a tervidőszak ${Math.ceil((START - TODAY) / (7 * DAY))} hét múlva, ${fdy(START)} kezdődik. A kijelölt hetet sárga oszlop mutatja.` : 'A tervidőszak lezárult.';
  if (document.activeElement && document.activeElement.closest && !document.activeElement.closest('#setBody')) renderSettings();
  else if (!$('#setBody').innerHTML) renderSettings();
  if (curId && curMode === 'view' && vById(curId) && $('#drawer').classList.contains('on')) { renderCommits(); renderContacts(); }
}

// ---------------------------------------------------------------- belépés
const AUTH = { mode: 'login', msg: '', err: '', enroll: null, st: null };
function authCard(html) { $('#authCard').innerHTML = html; const f = $('#authCard input'); if (f) setTimeout(() => f.focus(), 30); }
function showAuth() {
  $('#appView').classList.add('hide'); $('#authView').classList.remove('hide');
  const demo = API.mode === 'demo', st = AUTH.st || { stage: 'out' };
  const msg = (AUTH.err ? `<p class="err" role="alert">${esc(AUTH.err)}</p>` : '') + (AUTH.msg ? `<p class="okmsg">${esc(AUTH.msg)}</p>` : '');
  const hdr = `<h1>Látogatási portál</h1><p class="mut" style="margin-top:0">Belső tervezési felület · csak meghívott tagoknak${demo ? ' · <b style="color:var(--warn)">DEMO</b>' : ''}</p>`;
  if (st.stage === 'enroll') {
    const e = AUTH.enroll;
    authCard(hdr + `<h2 style="font-size:16px">Kétlépcsős azonosítás beállítása</h2><p>A belépéshez kötelező egy hitelesítő alkalmazás (pl. Microsoft Authenticator, Google Authenticator, 1Password). Olvasd be a QR-kódot az alkalmazással, majd írd be a 6 jegyű kódot.</p>
      ${e ? `<div class="qr"><img src="${esc(e.qr)}" alt="QR-kód a hitelesítő alkalmazáshoz"></div><p class="mut" style="font-size:12.5px;margin:0">Ha nem tudod beolvasni, írd be kézzel ezt a kulcsot:</p><div class="secret">${esc(e.secret)}</div>` : '<p class="mut">QR-kód készítése…</p>'}
      ${msg}<form id="fEnroll" novalidate><label for="aCode">6 jegyű kód</label><input id="aCode" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>
      <button type="submit" class="btn pri">Megerősítés és belépés</button></form>${demo ? '<p class="mut" style="font-size:12.5px">DEMO: a kód 000000.</p>' : ''}<div class="links"><button type="button" class="linkbtn" id="aOut">Kilépés</button></div>`);
    if (!e) API.auth.enroll().then(r => { AUTH.enroll = r; showAuth(); }).catch(er => { AUTH.err = API.huErr(er); AUTH.enroll = null; showAuthErrOnly(); });
    return;
  }
  if (st.stage === 'verify') {
    authCard(hdr + `<h2 style="font-size:16px">Kétlépcsős azonosítás</h2><p>Írd be a hitelesítő alkalmazásban látható 6 jegyű kódot (${esc(st.email || '')}).</p>${msg}
      <form id="fVerify" novalidate><label for="aCode">6 jegyű kód</label><input id="aCode" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required><button type="submit" class="btn pri">Belépés</button></form>
      ${demo ? '<p class="mut" style="font-size:12.5px">DEMO: a kód 000000.</p>' : ''}<div class="links"><button type="button" class="linkbtn" id="aOut">Másik fiók / kilépés</button></div>`);
    return;
  }
  if (st.stage === 'newpw') {
    authCard(hdr + `<h2 style="font-size:16px">Új jelszó megadása</h2>${msg}<form id="fNewPw" novalidate><label for="aPw">Új jelszó (legalább 12 karakter)</label><input id="aPw" type="password" autocomplete="new-password" minlength="12" required><label for="aPw2">Új jelszó még egyszer</label><input id="aPw2" type="password" autocomplete="new-password" minlength="12" required><button type="submit" class="btn pri">Jelszó mentése</button></form>`);
    return;
  }
  if (AUTH.mode === 'signup') {
    authCard(hdr + `<h2 style="font-size:16px">Regisztráció meghívott tagként</h2><p style="font-size:13.5px">Csak az az e-mail-cím regisztrálhat, amelyet az admin előzetesen tagként felvett.</p>${msg}
      <form id="fSignup" novalidate><label for="aEmail">E-mail-cím</label><input id="aEmail" type="email" autocomplete="email" required><label for="aPw">Jelszó (legalább 12 karakter)</label><input id="aPw" type="password" autocomplete="new-password" minlength="12" required><label for="aPw2">Jelszó még egyszer</label><input id="aPw2" type="password" autocomplete="new-password" minlength="12" required>
      <button type="submit" class="btn pri">Regisztráció</button></form><div class="links"><button type="button" class="linkbtn" data-amode="login">Vissza a belépéshez</button></div>`);
    return;
  }
  if (AUTH.mode === 'reset') {
    authCard(hdr + `<h2 style="font-size:16px">Elfelejtett jelszó</h2>${msg}<form id="fReset" novalidate><label for="aEmail">E-mail-cím</label><input id="aEmail" type="email" autocomplete="email" required><button type="submit" class="btn pri">Visszaállító levél küldése</button></form><div class="links"><button type="button" class="linkbtn" data-amode="login">Vissza a belépéshez</button></div>`);
    return;
  }
  authCard(hdr + msg + `<form id="fLogin" novalidate><label for="aEmail">E-mail-cím</label><input id="aEmail" type="email" autocomplete="username" required><label for="aPw">Jelszó</label><input id="aPw" type="password" autocomplete="current-password" required>
    ${demo ? '<label for="aRole">DEMO: szerep a kipróbáláshoz</label><select id="aRole"><option value="admin">admin</option><option value="szerkeszto">szerkesztő</option><option value="olvaso">olvasó</option></select>' : ''}
    <button type="submit" class="btn pri">Belépés</button></form><div class="links"><button type="button" class="linkbtn" data-amode="signup">Regisztráció (meghívott tagoknak)</button><button type="button" class="linkbtn" data-amode="reset">Elfelejtett jelszó</button></div>
    <p class="mut" style="font-size:12px;margin-bottom:0">A belépéshez jelszó és hitelesítő alkalmazás (kétlépcsős azonosítás) kell. ${CFG.kilepesBongeszoBezarasakor === false ? '' : 'A munkamenet a böngésző bezárásakor megszűnik.'} Tétlenség után ${esc(inactHours())} órával automatikusan kiléptetünk.</p>`);
}
function showAuthErrOnly() { const c = $('#authCard'); const p = document.createElement('p'); p.className = 'err'; p.setAttribute('role', 'alert'); p.textContent = AUTH.err; c.prepend(p); }
async function authStep(fn) {
  AUTH.err = ''; AUTH.msg = '';
  const b = $('#authCard button[type=submit]'); if (b) { b.disabled = true; b.textContent = 'Kérlek, várj…'; }
  try { await fn(); } catch (e) { AUTH.err = API.huErr(e); }
  await route();
}
async function route() {
  let st;
  try { st = await API.auth.state(); } catch (e) { AUTH.err = API.huErr(e); st = { stage: 'out' }; }
  if (st.stage === 'in' && st.recovery) st = Object.assign({}, st, { stage: 'newpw' });
  AUTH.st = st;
  if (st.stage !== 'enroll') AUTH.enroll = null;
  if (st.stage === 'in') { await enterApp(); return; }
  showAuth();
}
function setupAuthEvents() {
  $('#authCard').addEventListener('click', e => {
    const m = e.target.closest('[data-amode]'); if (m) { AUTH.mode = m.dataset.amode; AUTH.err = ''; AUTH.msg = ''; showAuth(); return; }
    if (e.target.id === 'aOut') authStep(() => API.auth.signOut());
  });
  $('#authCard').addEventListener('submit', e => {
    e.preventDefault(); const id = e.target.id, v = s => ($('#' + s) || {}).value || '';
    if (id === 'fLogin') authStep(() => API.auth.signIn(v('aEmail'), v('aPw'), { szerep: v('aRole') }));
    if (id === 'fSignup') {
      if (v('aPw').length < 12) { AUTH.err = 'A jelszó legalább 12 karakter legyen.'; showAuth(); return; }
      if (v('aPw') !== v('aPw2')) { AUTH.err = 'A két jelszó nem egyezik.'; showAuth(); return; }
      authStep(async () => { AUTH.msgNext = await API.auth.signUp(v('aEmail'), v('aPw')); }).then(() => { if (AUTH.msgNext) { AUTH.msg = AUTH.msgNext; AUTH.msgNext = ''; AUTH.mode = 'login'; showAuth(); } });
    }
    if (id === 'fReset') authStep(async () => { AUTH.msgNext = await API.auth.resetPassword(v('aEmail')); }).then(() => { if (AUTH.msgNext) { AUTH.msg = AUTH.msgNext; AUTH.msgNext = ''; AUTH.mode = 'login'; showAuth(); } });
    if (id === 'fEnroll' || id === 'fVerify') {
      const code = v('aCode').replace(/\s/g, '');
      if (!/^\d{6}$/.test(code)) { AUTH.err = 'A kód 6 számjegy.'; showAuth(); return; }
      authStep(() => id === 'fEnroll' ? API.auth.verifyEnroll(AUTH.enroll && AUTH.enroll.factorId, code) : API.auth.verify(AUTH.st.factorId, code));
    }
    if (id === 'fNewPw') {
      if (v('aPw').length < 12 || v('aPw') !== v('aPw2')) { AUTH.err = 'A jelszó legalább 12 karakter legyen, és a két mező egyezzen.'; showAuth(); return; }
      authStep(async () => { await API.auth.updatePassword(v('aPw')); AUTH.msgNext = 'Az új jelszó elmentve.'; });
    }
  });
}

// ---------------------------------------------------------------- tétlenségi kiléptetés
const AKT = 'latogatasi-portal-aktivitas';
const inactHours = () => +((SET.biztonsag || {}).inaktivitas_ora || CFG.inaktivitasOra || 8);
let actT = 0, inactTimer = null;
function touchAct() { const t = Date.now(); if (t - actT < 30000) return; actT = t; try { localStorage.setItem(AKT, String(t)); } catch (e) {} }
function lastAct() { let t = actT; try { t = Math.max(t, +localStorage.getItem(AKT) || 0); } catch (e) {} return t; }
async function checkInact() {
  if (!ME) return;
  const la = lastAct();
  if (la && Date.now() - la > inactHours() * 3600e3) await logout('Tétlenség miatt (' + inactHours() + ' óra) automatikusan kiléptettünk. Lépj be újra.');
}
async function logout(msg) {
  ME = null; clearInterval(inactTimer); play(false); closeDrawer();
  try { await API.auth.signOut(); } catch (e) {}
  for (const k of Object.keys(DB)) DB[k] = [];
  AUTH.mode = 'login'; AUTH.msg = msg || 'Kiléptél.'; AUTH.err = ''; AUTH.st = { stage: 'out' };
  showAuth();
}

// ---------------------------------------------------------------- adatbetöltés és belépés
async function loadAll() {
  const [settings, countries, scoring, visits, commitments, contacts] = await Promise.all(['settings', 'countries', 'scoring', 'visits', 'commitments', 'contacts'].map(t => API.list(t)));
  Object.assign(DB, { settings, countries, scoring, visits, commitments, contacts });
  applySettings();
}
async function enterApp() {
  // a régi munkamenet tétlenségi ellenőrzése (pl. a lapot napokkal korábban hagyták nyitva)
  const la = lastAct();
  if (la && Date.now() - la > (+CFG.inaktivitasOra || 8) * 3600e3 && !ME) { try { localStorage.removeItem(AKT); } catch (e) {} await API.auth.signOut(); AUTH.msg = 'A korábbi munkamenet tétlenség miatt lejárt. Lépj be újra.'; AUTH.st = { stage: 'out' }; showAuth(); return; }
  try { ME = await API.login(); }
  catch (e) { AUTH.err = API.huErr(e) + ' Ha szerinted ez hiba, keresd az adminisztrátort.'; await API.auth.signOut(); AUTH.st = { stage: 'out' }; showAuth(); return; }
  if (AUTH.msgNext) { AUTH.msgNext = ''; }
  actT = 0; touchAct();
  try {
    if (!GEO) GEO = window.PORTAL_GEO || null;
    await loadAll();
  } catch (e) { toast('Az adatok betöltése nem sikerült: ' + API.huErr(e)); }
  $('#authView').classList.add('hide'); $('#appView').classList.remove('hide');
  $('#whoTxt').textContent = ME.nev ? ME.nev + ' · ' + ME.email : ME.email; $('#whoRole').textContent = ROLE_L[ME.szerep] || ME.szerep;
  $('#modeTxt').textContent = API.mode === 'demo' ? 'DEMO mód (helyi adatok)' : 'kapcsolódva a szerverhez';
  rerenderAll(); renderSettings();
  setTab((location.hash || '#attekintes').slice(1), false);
  if (API.mode === 'demo' && !API.hasDemoData()) toast('DEMO: nincs helyi próbaadat (demo-data.js). Futtasd: python3 tools/gen_seed.py');
  clearInterval(inactTimer); inactTimer = setInterval(checkInact, 60000);
}

// ---------------------------------------------------------------- események
function setupEvents() {
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, touchAct, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkInact(); });
  document.addEventListener('click', async e => {
    if (!ME) return;
    const t = e.target;
    const tb = t.closest('#tabs button'); if (tb) { setTab(tb.dataset.tab, true); return; }
    if (t.id === 'dClose' || t.id === 'ovl') { closeDrawer(); return; }
    if (t.id === 'cfReload') { reloadAfterConflict(); return; }
    if (t.id === 'dSim') { const v = vById(curId); if (v && await API.demoSimulate('visits', v.id)) toast('DEMO: egy kolléga a háttérben módosította ezt a látogatást. A következő mentésed ütközni fog.'); return; }
    if (t.id === 'vEdit') { openVisit(curId, 'edit'); return; }
    if (t.id === 'vDel') { const v = vById(curId); if (v) confirmDeleteVisit(v); return; }
    if (t.id === 'cmAdd') { const i = $('#fCm'), s = i.value.trim(); if (!s) { i.focus(); return; } const r = await insertRow('commitments', { visit_id: curId, szoveg: s }, 'Vállalás hozzáadva.'); if (r) { i.value = ''; renderCommits(); } return; }
    if (t.id === 'ctAdd') { contactForm(curId, null); return; }
    const cd = t.closest('[data-cmdel]'); if (cd) { const c = DB.commitments.find(x => x.id === cd.dataset.cmdel); if (c && confirm('Törlöd ezt a vállalást?\n\n' + c.szoveg)) { await deleteRow('commitments', c, 'Vállalás törölve.'); renderCommits(); } return; }
    const ce = t.closest('[data-ctedit]'); if (ce) { contactForm(curId, DB.contacts.find(x => x.id === ce.dataset.ctedit)); return; }
    const cdl = t.closest('[data-ctdel]'); if (cdl) { const c = DB.contacts.find(x => x.id === cdl.dataset.ctdel); if (c && confirm('Törlöd ezt a kapcsolattartót?\n\n' + c.nev)) { await deleteRow('contacts', c, 'Kapcsolattartó törölve.'); renderContacts(); } return; }
    if (t.id === 'newVisit') { newVisit(); return; }
    if (t.id === 'addCountry') { countryForm(null); return; }
    const ec = t.closest('[data-editcountry]'); if (ec) { countryForm(DB.countries.find(c => c.id === ec.dataset.editcountry)); return; }
    if (t.id === 'addKey') { const n = (prompt('Az új pontozási kulcs (város vagy klaszter) neve:') || '').trim(); if (n) await insertRow('scoring', { id: n.slice(0, 120), kutatas: 3, hunren: 3, vallalati: 3, strategiai: 3, sorrend: DB.scoring.length + 1 }, 'Pontozási kulcs hozzáadva.'); return; }
    const ds = t.closest('[data-delscore]'); if (ds) { const r = DB.scoring.find(x => x.id === ds.dataset.delscore); if (r && confirm('Törlöd ezt a pontozási kulcsot?\n\n' + r.id)) await deleteRow('scoring', r, 'Pontozási kulcs törölve.'); return; }
    if (t.id === 'wReset') { W = SET.pontozas.sulyok.slice(); renderSliders(); renderScore(); applyFilters(); return; }
    if (t.id === 'wOrig') { W = (SET.pontozas.eredeti_sulyok || SET.pontozas.sulyok).slice(); renderSliders(); renderScore(); applyFilters(); return; }
    if (t.id === 'wSave') { await saveSetting('pontozas', Object.assign({}, SET.pontozas, { sulyok: W.slice() }), 'Súlyok elmentve.'); return; }
    if (t.id === 'catSave') { const v = JSON.parse(JSON.stringify(SET.kategoriak)); for (const k of GRP_KEYS) { const s = $('#cat_' + k).value.trim(); if (!s) { toast('A kategória neve nem lehet üres.'); return; } v[k] = Object.assign({}, v[k], { nev: s }); } await saveSetting('kategoriak', v, 'Kategóriák elmentve.'); return; }
    if (t.id === 'stlSave') { const v = {}; for (const k of STATUS_KEYS) v[k] = $('#stl_' + k).value.trim() || k; await saveSetting('statuszok', v, 'Státuszok elmentve.'); return; }
    if (t.id === 'critSave') { const v = Object.assign({}, SET.pontozas, { szempontok: [0, 1, 2, 3].map(i => $('#crit_' + i).value.trim() || SET.pontozas.szempontok[i]) }); await saveSetting('pontozas', v, 'Szempontok elmentve.'); return; }
    if (t.id === 'secSave') { const h = Math.round(+$('#inakt').value); if (!(h >= 1 && h <= 72)) { toast('1 és 72 óra között adj meg értéket.'); return; } await saveSetting('biztonsag', Object.assign({}, SET.biztonsag, { inaktivitas_ora: h }), 'Biztonsági beállítás elmentve.'); return; }
    if (t.id === 'jsSave') { let val; try { val = JSON.parse($('#jsVal').value); } catch (er) { toast('Érvénytelen JSON: ' + er.message); return; } const r = await saveSetting($('#jsKey').value, val, 'Beállítás elmentve.'); if (r) { renderSettings(); } return; }
    if (t.id === 'backupBtn') { backup(); return; }
    if (t.id === 'demoReset') { if (confirm('Visszaállítod a DEMO-adatokat a kezdőállapotra? A helyi módosítások elvesznek.')) { API.demoReset(); await API.login(); await loadAll(); rerenderAll(); loadAdmin(); toast('DEMO-adatok visszaállítva.'); } return; }
    if (t.id === 'expCsv') { exportCSV(); return; } if (t.id === 'expXlsx') { exportXLSX(); return; } if (t.id === 'expIcs') { exportICS(); return; } if (t.id === 'expPrint') { window.print(); return; }
    if (t.id === 'logoutBtn') { logout('Kiléptél.'); return; }
    if (t.id === 'themeBtn') { setTheme((themeIx + 1) % 3); return; }
    if (t.id === 'jumpMaps') { setTab('attekintes', false); try { history.replaceState(null, '', '#attekintes'); } catch (er) {} const y = $('#terkepek').getBoundingClientRect().top + window.scrollY - $('nav.tabs').offsetHeight - 8; window.scrollTo({ top: y, behavior: 'auto' }); return; }
    if (t.closest('select, input, textarea, label, a, form')) return;
    const wk = t.closest('[data-week]'); if (wk) { selectWeek(+wk.dataset.week); return; }
    const wi = t.closest('[data-weekinfo]'); if (wi) { const w = +wi.dataset.weekinfo; selectWeek(w); openWeek(w); return; }
    const op = t.closest('[data-open]'); if (op) { openVisit(op.dataset.open); return; }
    const so = t.closest('th[data-sort]'); if (so) { const c = so.dataset.sort; sortS = { col: c, dir: sortS.col === c ? -sortS.dir : 1 }; renderScore(); applyFilters(); return; }
    const fb = t.closest('#fType button'); if (fb) { F.type = fb.dataset.v; $$('#fType button').forEach(x => x.setAttribute('aria-pressed', x === fb ? 'true' : 'false')); renderBiz(); applyFilters(); return; }
    const gc = t.closest('#fGrp button'); if (gc) { const v = gc.dataset.v; F.grp.has(v) ? F.grp.delete(v) : F.grp.add(v); gc.setAttribute('aria-pressed', F.grp.has(v)); renderBiz(); applyFilters(); return; }
  });
  document.addEventListener('change', async e => {
    if (!ME) return; const t = e.target;
    if (t.matches('[data-st-for]')) { const v = vById(t.dataset.stFor); if (v) await saveRow('visits', v, { statusz: t.value }, 'Státusz: ' + STL(t.value)); return; }
    if (t.id === 'vSt') { const v = vById(curId); if (v && await saveRow('visits', v, { statusz: t.value }, 'Státusz: ' + STL(t.value))) openVisit(v.id); return; }
    if (t.matches('[data-cmf]')) { const c = DB.commitments.find(x => x.id === t.dataset.cmf); if (!c) return; const f = t.dataset.f; const val = t.type === 'checkbox' ? t.checked : (t.value.trim() || (f === 'hatarido' ? null : '')); await saveRow('commitments', c, { [f]: val }); renderCommits(); return; }
    if (t.matches('[data-score]')) { const r = DB.scoring.find(x => x.id === t.dataset.score); const n = Math.round(+t.value); if (!r) return; if (!(n >= 1 && n <= 5)) { toast('1 és 5 közötti egész számot adj meg.'); t.value = r[t.dataset.k]; return; } await saveRow('scoring', r, { [t.dataset.k]: n }, 'Pontszám elmentve.'); return; }
    if (t.matches('[data-cgrp]')) { const c = DB.countries.find(x => x.id === t.dataset.cgrp); if (c) await saveRow('countries', c, { csoport: t.value }, c.nev + ': ' + GRL(t.value)); return; }
    if (t.matches('[data-mrole]') || t.matches('[data-mact]')) {
      const m = ADM.members.find(x => x.id === (t.dataset.mrole || t.dataset.mact)); if (!m) return;
      const patch = t.dataset.mrole ? { szerep: t.value } : { aktiv: t.checked };
      try { const r = await API.update('members', m.id, patch, m.updated_at); Object.assign(m, r); toast('Tag módosítva: ' + m.email); if (ME && m.email === ME.email && (patch.szerep && patch.szerep !== 'admin' || patch.aktiv === false)) { toast('A saját jogosultságodat módosítottad; lépj be újra.'); } }
      catch (er) { toast(er instanceof API.ConflictError ? er.message + ' Újratöltöm a tagokat.' : 'Nem sikerült: ' + API.huErr(er)); }
      loadAdmin(); return;
    }
    if (t.id === 'jsKey') { fillJs(); return; }
    if (t.id === 'bizF') { renderBiz(); return; }
    if (t.id === 'cycSel') { renderSteps(); return; }
    if (t.id === 'fSt') { F.st = t.value; applyFilters(); return; }
    if (t.id === 'aQ') { ADM.f.q = t.value; renderAdmin(); }
  });
  document.addEventListener('submit', async e => {
    if (!ME) return;
    if (e.target.id === 'mAdd') {
      e.preventDefault(); const email = $('#mEmail').value.trim().toLowerCase(), nev = $('#mNev').value.trim(), szerep = $('#mRole').value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Érvénytelen e-mail-cím.'); return; }
      try { await API.insert('members', { email, nev, szerep, aktiv: true }); toast('Tag felvéve: ' + email + '. Most már regisztrálhat a portálon.'); } catch (er) { toast('Nem sikerült: ' + API.huErr(er)); }
      loadAdmin();
    }
    if (e.target.id === 'aFilt') { e.preventDefault(); Object.assign(ADM.f, { tabla: $('#aT').value, muvelet: $('#aM').value, email: $('#aE').value.trim(), tol: $('#aTol').value, ig: $('#aIg').value }); loadAdmin(); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { F.q = t.value; renderBiz(); applyFilters(); }
    if (t.matches('#sliders input')) { W[+t.dataset.i] = +t.value; updSliderLabels(); renderScore(); applyFilters(); }
    if (t.id === 'wk') { play(false); selectWeek(+t.value); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#drawer').classList.contains('on')) { closeDrawer(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('svg [data-open]')) { e.preventDefault(); openVisit(e.target.dataset.open); }
  });
  let hlId = null;
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest('[data-open]');
    const id = el && !el.closest('#drawer') ? el.dataset.open : null; if (id === hlId) return; hlId = id;
    $$('.hl').forEach(x => x.classList.remove('hl'));
    if (!id) return; const ids = el.dataset.ids ? el.dataset.ids.split(' ') : [id];
    ids.forEach(i => $$(`[data-open="${i}"]`).forEach(x => { if (!x.closest('#drawer')) x.classList.add('hl'); }));
  });
  $('#play').addEventListener('click', () => play());
  $('#wPrev').addEventListener('click', () => { play(false); selectWeek(Math.max(0, selW - 1)); });
  $('#wNext').addEventListener('click', () => { play(false); selectWeek(Math.min(NW, selW + 1)); });
  window.addEventListener('hashchange', () => { if (ME) setTab(location.hash.slice(1), false); });
  setupDnD(); setupAuthEvents(); setupZoom();
}

async function boot() {
  try { const t = localStorage.getItem('latogatasi-portal-tema'); const i = THEMES.findIndex(x => x[0] === t); if (i > 0) setTheme(i); } catch (e) {}
  if (API.mode === 'demo') $('#demoBar').classList.remove('hide');
  setupEvents();
  try { await API.ready(); } catch (e) {
    $('#demoBar').classList.add('hide'); $('#authView').classList.remove('hide');
    if (e && e.code === 'NINCS_KONFIG') authCard('<h1>Látogatási portál</h1><p><b>A portál még nincs összekötve az adatbázissal.</b></p><p style="font-size:14px">A <code>config.js</code> fájlban még nincs kitöltve a Supabase-projekt címe (Project URL) és az anon kulcsa. Töltsd ki a TELEPITES.md 8. lépése szerint, töltsd fel a repóba, és várd meg, amíg a GitHub Pages újraépül (1–2 perc). Utána frissítsd ezt az oldalt.</p><p class="mut" style="font-size:12.5px">Ez az oldal nem tartalmaz és nem is tárol tervadatot.</p>');
    else authCard('<h1>Látogatási portál</h1><p class="err">A portál nem tudott elindulni: ' + esc(API.huErr(e)) + '</p>');
    return; }
  await route();
}
boot();
})();
