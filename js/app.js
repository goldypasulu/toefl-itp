/* Latihan TOEFL ITP - aplikasi statis, tanpa server.
   Data: data/bank-soal.json (atau CSV / Google Sheets via config.js). Progres disimpan di localStorage. */
{
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const CFG = window.TOEFL_CONFIG || { dataUrl: 'data/bank-soal.json' };

/* ---------- penyimpanan lokal ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('toefl.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('toefl.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem('toefl.' + k); } catch (e) { } }
};

/* ---------- struktur tes ---------- */
const PARTS = {
  LA: { sec: 'L', name: 'Listening Part A', desc: 'Percakapan pendek, satu soal per percakapan', grouped: false },
  LB: { sec: 'L', name: 'Listening Part B', desc: 'Percakapan panjang, beberapa soal per percakapan', grouped: true },
  LC: { sec: 'L', name: 'Listening Part C', desc: 'Talk dan kuliah singkat', grouped: true },
  S: { sec: 'S', name: 'Structure', desc: 'Melengkapi kalimat yang rumpang', grouped: false },
  W: { sec: 'S', name: 'Written Expression', desc: 'Menemukan bagian kalimat yang salah', grouped: false },
  R: { sec: 'R', name: 'Reading Comprehension', desc: 'Bacaan akademik dan pertanyaannya', grouped: true }
};
const PORDER = ['LA', 'LB', 'LC', 'S', 'W', 'R'];
const SECS = {
  L: { name: 'Listening Comprehension', short: 'Listening', parts: ['LA', 'LB', 'LC'], n: 50, min: 35, max: 68 },
  S: { name: 'Structure & Written Expression', short: 'Structure', parts: ['S', 'W'], n: 40, min: 25, max: 68 },
  R: { name: 'Reading Comprehension', short: 'Reading', parts: ['R'], n: 50, min: 55, max: 67 }
};
const PART_ALIAS = { LISTENINGA: 'LA', PARTA: 'LA', LISTENINGB: 'LB', PARTB: 'LB', LISTENINGC: 'LC', PARTC: 'LC', STRUCTURE: 'S', WRITTEN: 'W', WRITTENEXPRESSION: 'W', WE: 'W', READING: 'R', READINGCOMPREHENSION: 'R' };
/* Tabel konversi perkiraan (raw benar -> skor section), mengikuti tabel yang umum dipakai buku persiapan ITP. */
const CONV = {
  L: [24, 25, 26, 27, 28, 29, 30, 31, 32, 32, 33, 35, 37, 38, 39, 41, 41, 42, 43, 44, 45, 45, 46, 47, 47, 48, 48, 49, 49, 50, 51, 51, 52, 52, 53, 54, 54, 55, 56, 57, 57, 58, 59, 60, 61, 62, 63, 65, 66, 67, 68],
  S: [20, 20, 21, 22, 23, 25, 26, 27, 29, 31, 33, 35, 36, 37, 38, 40, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 60, 61, 63, 65, 67, 68],
  R: [21, 22, 23, 23, 24, 25, 26, 27, 28, 28, 29, 30, 31, 32, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 43, 44, 45, 46, 46, 47, 48, 48, 49, 50, 51, 52, 52, 53, 54, 54, 55, 56, 57, 58, 59, 60, 61, 63, 65, 66, 67]
};
const conv = (sec, c, t) => t ? CONV[sec][Math.round(c / t * SECS[sec].n)] : null;
const totalOf = (l, s, r) => Math.min(677, Math.max(310, Math.round((l + s + r) * 10 / 3)));
const FIELDS = ['type', 'id', 'paket', 'part', 'group', 'title', 'content', 'question', 'a', 'b', 'c', 'd', 'answer', 'explanation', 'fix', 'concept', 'why_a', 'why_b', 'why_c', 'why_d'];
const ROLE = { M: 'Man', W: 'Woman', N: 'Narrator' };

/* ---------- bank soal ---------- */
let BANK = { groups: {}, qs: [], order: [], warnings: [], source: '', at: 0, raw: [] };

function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const d = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === d) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  return rows.filter(r => r.some(c => c.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
function parseData(text) {
  const t = text.replace(/^﻿/, '').trim();
  if (t.startsWith('{') || t.startsWith('[')) { const j = JSON.parse(t); return Array.isArray(j) ? j : (j.items || []); }
  if (/^\s*<(!doctype|html)/i.test(t)) throw new Error('yang dimuat halaman HTML, bukan CSV/JSON (cek link publikasi CSV)');
  return parseCSV(text);
}
function normalize(rows) {
  const warnings = [], groups = {}, qs = [], order = [], ids = new Set(); let auto = 0;
  rows.forEach((r0, i) => {
    const r = {};
    for (const k in r0) r[k.trim().toLowerCase()] = typeof r0[k] === 'string' ? r0[k].trim() : (r0[k] ?? '');
    if (Array.isArray(r.options)) [r.a, r.b, r.c, r.d] = r.options;
    const raw = String(r.part || '').toUpperCase().replace(/[^A-Z]/g, '');
    const p = PARTS[raw] ? raw : PART_ALIAS[raw];
    const where = r.id ? `ID ${r.id}` : `Baris ${i + 2}`;
    if (!p) { warnings.push(`${where}: kolom part "${r.part}" tidak dikenal (pakai LA, LB, LC, S, W, R)`); return; }
    const type = String(r.type || (r.question ? 'question' : 'group')).toLowerCase();
    let id = String(r.id || '').trim() || `AUTO-${++auto}`;
    if (ids.has(id)) { warnings.push(`ID ganda: ${id}`); id += '-' + (++auto); }
    ids.add(id);
    const paket = String(r.paket || 'Umum').trim() || 'Umum';
    if (type === 'group') { groups[id] = { id, part: p, paket, title: String(r.title || ''), content: String(r.content || ''), modul: String(r.modul || '') }; order.push(['g', id]); return; }
    const ans = String(r.answer || '').trim().toUpperCase().charAt(0);
    let opts = [r.a, r.b, r.c, r.d].map(x => String(x ?? ''));
    const question = String(r.question || '');
    if (p === 'W') {
      const m = [...question.matchAll(/\{([A-D])\|([^}]*)\}/g)];
      if (m.length !== 4) warnings.push(`${where}: Written Expression perlu 4 penanda {A|..} sampai {D|..}`);
      else if (opts.every(o => !o)) opts = m.map(x => x[2]);
    }
    if (!ans || !'ABCD'.includes(ans)) { warnings.push(`${where}: kunci jawaban kosong atau bukan A-D, soal dilewati`); return; }
    if (opts.filter(Boolean).length < 2) { warnings.push(`${where}: pilihan jawaban kurang dari 2, soal dilewati`); return; }
    qs.push({ id, part: p, paket, modul: String(r.modul || ''), group: String(r.group || ''), content: String(r.content || ''), question, opts, answer: ans, expl: String(r.explanation || ''), fix: String(r.fix || ''), concept: String(r.concept || ''), why: ['a', 'b', 'c', 'd'].map(k => String(r['why_' + k] || '')) });
    order.push(['q', id]);
  });
  qs.forEach(q => { if (q.group && !groups[q.group]) { warnings.push(`${q.id}: grup "${q.group}" tidak ditemukan`); q.group = ''; } });
  return { groups, qs, order, warnings };
}
function setBank(rows, source, at, errs = []) {
  const n = normalize(rows);
  BANK = { ...n, raw: rows, source, at, warnings: [...errs, ...n.warnings] };
  attachModules();
}

/* ---------- modul belajar (data/modul.json, terpisah dari paket tryout) ---------- */
let MOD = { list: [], groups: {}, qs: [], gq: {}, sec: {} };
async function loadModules() {
  const u = CFG.modulUrl === undefined ? 'data/modul.json' : CFG.modulUrl;
  if (!u) return;
  try {
    const j = JSON.parse(await fetchText(u));
    const n = normalize((j.items || []).map(r => ({ ...r, paket: r.paket || 'Modul' })));
    n.qs.forEach(q => { if (!q.modul) q.modul = '?'; });
    MOD = { list: j.modules || [], sec: j.sections || {}, groups: n.groups, qs: n.qs };
    if (n.warnings.length) console.warn('Modul:', n.warnings);
  } catch (e) { console.warn('Gagal memuat modul:', e.message); }
  attachModules();
}
function attachModules() {
  BANK.qs = BANK.qs.filter(q => !q.modul).concat(MOD.qs);
  Object.assign(BANK.groups, MOD.groups);
}
const bankQs = () => BANK.qs.filter(q => !q.modul);
const modQs = id => BANK.qs.filter(q => q.modul === id);
const modById = id => MOD.list.find(m => m.id === id);
const modLabel = m => `${({ S: 'Modul', L: 'Unit', R: 'Bacaan' })[m.sec]} ${m.no}`;
const modProg = () => store.get('mod', {});
function modStatus(m, pr) {
  const n = modQs(m.id).length, x = pr[m.id] || {};
  if (!n) return { key: 'soon', text: 'Segera', n: m.n || 0 };
  if (x.best) return { key: 'done', text: `Skor ${x.best[0]}/${x.best[1]}`, n };
  if (x.read) return { key: 'read', text: 'Materi dibaca', n };
  return { key: 'new', text: 'Belum', n };
}
// Materi ditulis dengan Markdown sederhana: ## judul, - daftar, > contoh, **tebal**, *miring*, `kode`, tabel | a | b |.
function md(text) {
  const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
  return String(text || '').split(/\n\s*\n/).map(b => {
    const lines = b.trim().split('\n');
    if (/^##\s/.test(lines[0])) return `<h3>${inline(lines[0].replace(/^##\s*/, ''))}</h3>` + (lines.length > 1 ? md(lines.slice(1).join('\n')) : '');
    if (lines.every(l => /^\s*-\s/.test(l))) return `<ul>${lines.map(l => `<li>${inline(l.replace(/^\s*-\s*/, ''))}</li>`).join('')}</ul>`;
    if (lines.every(l => /^>/.test(l))) return `<div class="ex">${lines.map(l => `<p>${inline(l.replace(/^>\s?/, ''))}</p>`).join('')}</div>`;
    if (lines.every(l => /^\|/.test(l))) {
      const rows = lines.filter(l => !/^\|[\s-|]+\|$/.test(l)).map(l => l.replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim())));
      return `<div class="scroll"><table class="stack"><thead><tr>${rows[0].map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}
async function fetchText(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function loadDefault() {
  const urls = [].concat(CFG.dataUrl || 'data/bank-soal.json');
  let all = []; const errs = [];
  for (const u of urls) {
    try { all = all.concat(parseData(await fetchText(u))); }
    catch (e) { errs.push(`Gagal memuat ${u}: ${e.message}${location.protocol === 'file:' ? ' (buka lewat server/hosting, bukan langsung dari file)' : ''}`); }
  }
  setBank(all, 'Bawaan aplikasi (' + urls.join(', ') + ')', Date.now(), errs);
}
async function loadBank() {
  const c = store.get('bank', null);
  if (c && Array.isArray(c.rows)) setBank(c.rows, c.source, c.at);
  else await loadDefault();
}
const pakets = () => [...new Set(bankQs().map(q => q.paket))];
const qsOf = (part, paket) => BANK.qs.filter(q => !q.modul && q.part === part && (!paket || q.paket === paket));
function unitsOf(part, paket) {
  const list = qsOf(part, paket);
  if (!PARTS[part].grouped) return list.map(q => [q]);
  const m = new Map();
  list.forEach(q => { const k = q.group || q.id; if (!m.has(k)) m.set(k, []); m.get(k).push(q); });
  return [...m.values()];
}
function rowsFromBank() {
  const g = BANK.groups, qm = new Map(BANK.qs.map(q => [q.id, q]));
  return BANK.order.map(([k, id]) => {
    if (k === 'g') { const x = g[id]; return x && { type: 'group', id, paket: x.paket, part: x.part, group: '', title: x.title, content: x.content, question: '', a: '', b: '', c: '', d: '', answer: '', explanation: '', fix: '', concept: '', why_a: '', why_b: '', why_c: '', why_d: '' }; }
    const q = qm.get(id); if (!q) return null;
    const we = q.part === 'W';
    return { type: 'question', id, paket: q.paket, part: q.part, group: q.group, title: '', content: q.content, question: q.question, a: we ? '' : q.opts[0], b: we ? '' : q.opts[1], c: we ? '' : q.opts[2], d: we ? '' : q.opts[3], answer: q.answer, explanation: q.expl, fix: q.fix, concept: q.concept, why_a: q.why[0], why_b: q.why[1], why_c: q.why[2], why_d: q.why[3] };
  }).filter(Boolean);
}
const toCSV = rows => [FIELDS.join(',')].concat(rows.map(r => FIELDS.map(f => { const v = String(r[f] ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','))).join('\r\n');

/* ---------- audio natural (MP3 hasil tools/generate_audio.py) ---------- */
// Satu klip = satu baris naskah. Nama file = hash FNV-1a 64-bit dari "peran|teks" (sama dengan clip_key() di Python).
function clipKey(role, text) {
  const bytes = new TextEncoder().encode(role + '|' + String(text).replace(/\s+/g, ' ').trim());
  let h = 0xcbf29ce484222325n;
  for (const b of bytes) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, '0');
}
const AUDIO = {
  base: String(CFG.audioUrl || 'audio/').replace(/([^/])$/, '$1/'), clips: {}, n: 0, voices: null,
  async init() {
    if (!CFG.audioUrl && CFG.audioUrl !== undefined) return;
    try {
      const r = await fetch(this.base + 'manifest.json', { cache: 'no-cache' });
      if (!r.ok) return;
      const m = await r.json();
      this.clips = m.clips || {}; this.n = Object.keys(this.clips).length; this.voices = m.voices || null;
    } catch (e) { }
  },
  url(role, text) {
    if (!this.n || typeof BigInt === 'undefined') return null;
    const k = clipKey(role, text), c = this.clips[k];
    if (!c) return null;
    let v = 0; for (const ch of String(c.v || '')) v = (v * 31 + ch.charCodeAt(0)) >>> 0;
    return `${this.base}${k}.mp3?v=${v.toString(36)}`;
  },
  label(spec) { const [e, v] = String(spec || '').split(':'); return v ? `${v} (${({ kokoro: 'Kokoro', edge: 'Microsoft Neural', google: 'Google Cloud' })[e] || e})` : '–'; }
};
const canAudio = () => AUDIO.n > 0;
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- pemutar audio (hanya rekaman natural, tanpa suara browser) ---------- */
const TTS = {
  token: 0, el: null,
  cfg() { return Object.assign({ rate: 1, gap: 12 }, store.get('voice', {})); },
  // Satu elemen <audio> dipakai ulang agar tetap "terbuka" di iOS/Safari setelah sentuhan pertama.
  audioEl() {
    if (!this.el) { this.el = new Audio(); this.el.preload = 'auto'; }
    return this.el;
  },
  unlock() {
    const a = this.audioEl();
    if (a.dataset.unlocked) return;
    a.dataset.unlocked = '1';
    a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    a.play().catch(() => { });
  },
  playClip(url, rate, tok) {
    return new Promise(res => {
      const a = this.audioEl();
      let done = false, guard = setTimeout(() => fin(false), 20000);
      const fin = ok => { if (done) return; done = true; clearTimeout(guard); a.onended = a.onerror = a.onloadedmetadata = null; res(ok); };
      a.onended = () => fin(true);
      a.onerror = () => fin(false);
      a.onloadedmetadata = () => { clearTimeout(guard); if (isFinite(a.duration)) guard = setTimeout(() => fin(true), (a.duration / rate + 8) * 1000); };
      a.src = url;
      a.playbackRate = rate; a.defaultPlaybackRate = rate;
      if ('preservesPitch' in a) a.preservesPitch = true;
      a.play().then(() => { if (tok !== this.token) { a.pause(); fin(true); } }).catch(e => fin(e && e.name === 'NotAllowedError' ? 'blocked' : false));
    });
  },
  // Memutar baris naskah berurutan. Hasil: true (semua terputar), false (belum direkam / gagal), 'blocked' (browser butuh klik dulu), 'stop'.
  // Baris bertanda optional (kalimat pembuka) dilewati jika belum direkam.
  async speak(segs) {
    this.stop();
    const tok = ++this.token, c = this.cfg();
    const list = segs.map((s, i) => ({ ...s, url: AUDIO.url(s.role, s.text), gap: i ? (s.pause || 550) : (s.pause || 0) })).filter(s => s.url || !s.optional);
    if (!list.length || list.some(s => !s.url)) return false;
    list.slice(0, 12).forEach(s => fetch(s.url).catch(() => { }));
    await wait(60);
    for (const s of list) {
      if (tok !== this.token) return 'stop';
      if (s.gap) await wait(s.gap);
      if (tok !== this.token) return 'stop';
      const ok = await this.playClip(s.url, c.rate, tok);
      if (tok !== this.token) return 'stop';
      if (ok !== true) return ok === 'blocked' ? 'blocked' : false;
    }
    return true;
  },
  stop() { this.token++; if (this.el) try { this.el.pause(); } catch (e) { } }
};
function parseScript(text) {
  const out = []; let role = 'N';
  String(text).split(/\r?\n/).forEach(line => {
    const m = line.match(/^\s*(M|W|N|MAN|WOMAN|NARRATOR|PRIA|WANITA)\s*[:：]\s*(.*)$/i);
    if (m) { const k = m[1].toUpperCase(); role = /^(M|MAN|PRIA)$/.test(k) ? 'M' : /^(W|WOMAN|WANITA)$/.test(k) ? 'W' : 'N'; if (m[2].trim()) out.push({ role, text: m[2].trim() }); }
    else if (line.trim()) out.push({ role, text: line.trim() });
  });
  return out;
}
// Bacaan: paragraf dipisah baris kosong. Jika satu paragraf berisi beberapa baris, tiap baris diberi
// nomor yang berlanjut antar paragraf (untuk soal "line 3" / "Lines 14-15"); jika tidak, nomor paragraf.
function passageHTML(content) {
  const paras = String(content).trim().split(/\n\s*\n/).map(p => p.trim().split(/\r?\n/));
  const lined = paras.some(p => p.length > 1);
  let n = 0;
  return paras.map((p, i) => lined
    ? `<p class="lined">${p.map(l => `<span data-n="${++n}">${esc(l)} </span>`).join('')}</p>`
    : `<p data-n="${i + 1}">${esc(p[0])}</p>`).join('');
}
const transcriptHTML = text => parseScript(text).map(s => `<b>${ROLE[s.role]}:</b> ${esc(s.text)}`).join('\n');

/* ---------- modal & util ---------- */
function ask(text, btns) {
  return new Promise(res => {
    const m = $('#modal');
    $('#modal-text').textContent = text;
    $('#modal-btns').innerHTML = btns.map((b, i) => `<button class="btn ${b.cls || 'ghost'}" data-i="${i}">${esc(b.label)}</button>`).join('');
    m.hidden = false;
    $$('#modal-btns button').forEach(b => b.onclick = () => { m.hidden = true; res(btns[+b.dataset.i].val); });
    $('#modal-btns button:last-child').focus();
  });
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmtTime = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const fmtDate = ts => new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const pct = (c, t) => t ? Math.round(c / t * 100) : 0;
function download(name, text, mime) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  } catch (e) { }
}

/* ---------- riwayat & prediksi ---------- */
const hist = () => store.get('hist', []);
function prediction() {
  const h = hist(), out = { basis: {} };
  ['L', 'S', 'R'].forEach(sec => {
    const es = h.filter(e => e.scaled && e.scaled[sec] != null).slice(0, 3);
    if (!es.length) return;
    let w = 0, sum = 0;
    es.forEach(e => { const n = (e.secN && e.secN[sec]) || 1; w += n; sum += e.scaled[sec] * n; });
    out[sec] = Math.round(sum / w); out.basis[sec] = es.length;
  });
  if (out.L != null && out.S != null && out.R != null) out.total = totalOf(out.L, out.S, out.R);
  return out;
}

/* ---------- router ---------- */
let S = null; // sesi aktif
let timerId = null;
const VIEWS = { modul: vModule, beranda: vHome, latihan: vPractice, tryout: vTryout, riwayat: vHistory, bank: vBank, suara: vVoice, sesi: vSession, hasil: vResult };
async function route() {
  let v = (location.hash || '#beranda').slice(1), arg = '';
  const mm = v.match(/^modul-(.+)$/); if (mm) { v = 'modul'; arg = decodeURIComponent(mm[1]); }
  if (S && v !== 'sesi') {
    const ok = await ask('Keluar dari sesi ini? Jawaban yang belum dikirim akan hilang.', [{ label: 'Lanjutkan sesi', val: false, cls: 'ghost' }, { label: 'Keluar', val: true, cls: 'danger' }]);
    if (!ok) { history.replaceState(null, '', '#sesi'); return; }
    endSession();
  }
  if (!VIEWS[v] || (v === 'sesi' && !S) || (v === 'hasil' && !LAST)) v = 'beranda';
  if (v === 'modul' && !modById(arg)) v = 'latihan';
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === (v === 'modul' ? 'latihan' : v)));
  $('.top').classList.toggle('session', v === 'sesi');
  VIEWS[v](arg);
  if (v !== 'sesi') window.scrollTo(0, 0);
}
function go(v) { if (location.hash === '#' + v) route(); else location.hash = v; }

/* ---------- Beranda ---------- */
function vHome() {
  const p = prediction(), target = store.get('target', 500), h = hist();
  const tries = h.filter(e => e.mode === 'tryout');
  const secRow = k => {
    const v = p[k], mn = k === 'S' ? 20 : k === 'L' ? 24 : 21, mx = SECS[k].max;
    return `<div class="secrow"><div class="lbl"><span>${SECS[k].name}</span><span>${v ?? '–'}</span></div>
      <div class="meter"><i style="width:${v ? Math.round((v - mn) / (mx - mn) * 100) : 0}%"></i></div>
      <div class="small muted">${v ? `Dari ${p.basis[k]} sesi terakhir` : 'Belum ada latihan di section ini'}</div></div>`;
  };
  const missing = ['L', 'S', 'R'].filter(k => p[k] == null).map(k => SECS[k].short);
  const gap = p.total != null ? target - p.total : null;
  app.innerHTML = `
  <section class="report">
    <div class="big">
      <h1>Prediksi skor TOEFL ITP</h1>
      <div class="score">${p.total ?? '–'}<small> / 677</small></div>
      <p class="sub">${p.total != null
      ? (gap > 0 ? `Kurang ${gap} poin lagi dari target ${target}.` : `Sudah melewati target ${target}. Pertahankan dengan tryout berkala.`)
      : `Lengkapi latihan ${missing.join(', ')} atau ikuti satu tryout penuh agar prediksi skor total muncul.`}</p>
      <div class="target"><label for="tg">Target skor</label><input id="tg" type="number" min="310" max="677" step="1" value="${target}"></div>
      <svg class="deco" viewBox="0 0 100 100" aria-hidden="true">${[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => `<circle cx="${14 + c * 24}" cy="${14 + r * 24}" r="9" fill="${(r + c) % 3 ? 'none' : '#fff'}" stroke="#fff" stroke-width="3"/>`).join('')).join('')}</svg>
    </div>
    <div class="sheet">${secRow('L')}${secRow('S')}${secRow('R')}
      <p class="small muted" style="margin:0">Perkiraan dari rata-rata tiga hasil terakhir tiap section, dikonversi dengan tabel skor ITP yang umum dipakai. Bukan skor resmi.</p></div>
  </section>
  <section style="margin-top:28px">
    <div class="grid">
      <button class="tile" data-go="tryout"><b>Full tryout</b><span>${SECS.L.n + SECS.S.n + SECS.R.n} soal, 3 section berwaktu seperti ujian asli, lalu skor dan pembahasan.</span></button>
      <button class="tile" data-go="latihan"><b>Latihan per section</b><span>Pilih Listening, Structure, atau Reading. Pembahasan langsung muncul setiap menjawab.</span></button>
      <button class="tile" data-go="riwayat"><b>Riwayat</b><span>${h.length ? `${h.length} sesi tercatat, ${tries.length} tryout.` : 'Belum ada sesi.'}</span></button>
    </div>
  </section>
  ${bankQs().length ? '' : `<p class="msg err">Bank soal kosong atau gagal dimuat. Buka menu Bank soal.</p>`}
  ${BANK.warnings.some(w => w.startsWith('Gagal')) ? `<p class="msg err">${esc(BANK.warnings.find(w => w.startsWith('Gagal')))}</p>` : ''}
  ${canAudio() ? '' : `<p class="note" style="margin-top:20px">Rekaman audio listening belum tersedia. Listening tetap bisa dikerjakan dengan membaca transkrip.</p>`}`;
  $('#tg').onchange = e => { const v = Math.min(677, Math.max(310, +e.target.value || 500)); store.set('target', v); vHome(); };
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
}

/* ---------- Latihan ---------- */
function vPractice() {
  const tab = store.get('ltab', 'S'), pr = modProg();
  const secs = [['L', 'Listening'], ['S', 'Structure'], ['R', 'Reading']];
  const ofSec = k => MOD.list.filter(m => m.sec === k);
  const done = m => !!(pr[m.id] && pr[m.id].best);
  const total = MOD.list.length, nDone = MOD.list.filter(done).length;
  const last = modById(store.get('modLast', ''));
  const next = (last && modQs(last.id).length && !done(last) ? last : null) || MOD.list.find(m => modQs(m.id).length && !done(m)) || last;
  const tabs = `<div class="seg mtabs" role="tablist">${secs.map(([k, l]) => `<button role="tab" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l} <span class="cnt">${ofSec(k).length}</span></button>`).join('')}<button role="tab" data-tab="bebas" class="${tab === 'bebas' ? 'on' : ''}">Latihan bebas</button></div>`;
  const head = `
  <section class="learn">
    <div><h1>Belajar dulu sebelum tes</h1><p class="lead">Pelajari materinya, lalu kerjakan latihan. Setiap soal langsung dibahas.</p></div>
    ${total ? `<div class="card lsum">
      <div class="lbig"><b>${nDone}</b><span>dari ${total} topik dilatih</span></div>
      <div class="lsecs">${secs.map(([k, l]) => { const a = ofSec(k), d = a.filter(done).length; return `<div><div class="row between small"><span>${l}</span><b>${d}/${a.length}</b></div><div class="meter"><i style="width:${a.length ? Math.round(d / a.length * 100) : 0}%"></i></div></div>`; }).join('')}</div>
      ${next ? `<button class="btn pri lnext" data-mod="${esc(next.id)}"><span>Lanjutkan</span><small>${esc(modLabel(next))} · ${esc(next.title)}</small></button>` : ''}
    </div>` : ''}
  </section>
  ${weakHTML()}
  ${total ? tabs : ''}`;
  if (tab !== 'bebas' && total) {
    const list = ofSec(tab), groups = (MOD.sec[tab] && MOD.sec[tab].groups) || {};
    let lastG = null, rows = '';
    list.forEach(m => {
      if (m.group && m.group !== lastG) { rows += `<div class="mgroup"><span class="gl">${esc(m.group)}</span>${esc(groups[m.group] || '')}</div>`; lastG = m.group; }
      const st = modStatus(m, pr);
      rows += `<button class="mrow ${st.key}" data-mod="${esc(m.id)}" ${st.key === 'soon' ? 'disabled' : ''}>
        <span class="mno">${String(m.no).padStart(2, '0')}</span>
        <span class="mtxt"><b>${esc(m.title)}</b><span class="small muted">${esc(modLabel(m))} · ${esc(m.desc || '')} · ${st.n} soal</span></span>
        <span class="mst">${st.text}</span></button>`;
    });
    app.innerHTML = `${head}<p class="small muted" style="margin:14px 0 6px">${esc((MOD.sec[tab] && MOD.sec[tab].title) || '')} · ${list.length} ${tab === 'S' ? 'modul' : tab === 'L' ? 'unit' : 'bacaan'}</p><div class="mlist">${rows}</div>`;
    bindLearn();
    return;
  }
  vFree(head);
}
// Pintasan latihan untuk tiga bagian yang paling perlu diasah; soal diambil dari paket "Fokus".
const WEAK = [['LB', 'Listening Part B'], ['S', 'Structure'], ['W', 'Written Expression']];
const weakUnits = part => pakets().filter(p => /^fokus/i.test(p)).flatMap(p => unitsOf(part, p));
function weakHTML() {
  const tiles = WEAK.map(([p, name]) => {
    const n = weakUnits(p).flat().length;
    return n ? `<button class="tile" data-weak="${p}"><b>${name}</b><span>${p === 'LB' ? '2 percakapan acak' : '10 soal acak'}, langsung dibahas.</span><span class="tag">${n} soal</span></button>` : '';
  }).join('');
  return tiles ? `<h2 style="margin-top:22px">Latih titik lemah</h2><div class="grid" style="margin-bottom:22px">${tiles}</div>` : '';
}
function startWeak(part) {
  const pick = []; let c = 0;
  for (const u of shuffle(weakUnits(part))) { if (c >= (part === 'LB' ? 8 : 10)) break; pick.push(u); c += u.length; }
  startSession({ mode: 'latihan', title: 'Titik lemah · ' + PARTS[part].name, items: pick.flat(), reveal: 'instant', paket: 'Fokus' });
}
function bindLearn() {
  $$('[data-weak]').forEach(b => b.onclick = () => startWeak(b.dataset.weak));
  $$('[data-tab]').forEach(b => b.onclick = () => { store.set('ltab', b.dataset.tab); vPractice(); });
  $$('[data-mod]').forEach(b => b.onclick = () => go('modul-' + b.dataset.mod));
}
const SEC_SHORT = { S: 'Structure', L: 'Listening', R: 'Reading' };
const TAGS = { S: ['SUBJ', 'subject'], V: ['VERB', 'verb'], C: ['CONN', 'connector'], X: ['BUKAN', 'bukan S/V'] };
const inlineMd = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>');
// Contoh kalimat beranotasi: kata diawali S: (subject), V: (verb), C: (connector), X: (bukan S/V). Kata tanpa awalan diberi titik.
function sentenceHTML(src) {
  const toks = String(src).trim().split(/\s+/).map(w => { const m = w.match(/^([SVCX]):(.+)$/); return m ? [m[1], m[2]] : ['', w]; });
  return `<div class="sent" aria-label="${esc(toks.map(t => t[1]).join(' '))}">${toks.map(([k, w]) => `<span class="tk ${k ? 't' + k : ''}"><small>${k ? TAGS[k][0] : '·'}</small><span>${esc(w)}</span></span>`).join('')}</div>
    <div class="legend">${Object.entries(TAGS).map(([k, [a, b]]) => `<span><i class="t${k}">${a}</i>${b}</span>`).join('')}</div>`;
}
function vModule(id) {
  const m = modById(id), qs = modQs(id), pr = modProg();
  pr[id] = Object.assign({}, pr[id], { read: true }); store.set('mod', pr); store.set('modLast', id);
  const x = pr[id], lessons = m.lessons || [], strat = m.strategies || [], vocab = m.vocab || [];
  const nMat = lessons.length + strat.length;
  const mins = Math.round(qs.length * (m.sec === 'R' ? 1.4 : 1) + nMat * 1.6);
  let k = 0;
  const card = (inner, cls = '') => `<section class="lcard ${cls}"><div class="lnum">${++k}</div><div class="lbody">${inner}</div></section>`;
  const cards = [
    ...lessons.map(l => card(`<h3>${esc(l.title)}</h3>${md(l.body)}${l.sentence ? sentenceHTML(l.sentence) : ''}${l.examples ? `<div class="ex">${l.examples.map(e => `<p>${inlineMd(e)}</p>`).join('')}</div>` : ''}${l.tips ? `<p class="tip"><b>Tips:</b> ${inlineMd(l.tips)}</p>` : ''}`)),
    ...strat.map(t => card(`<p class="ask-k">Ketika soalnya bertanya…</p><h3 class="ask">${esc(t.ask)}</h3>${md(t.tip)}`)),
    vocab.length ? card(`<h3>Kosakata penting</h3><dl class="vocab">${vocab.map(([w, d]) => `<div><dt>${esc(w)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>`) : ''
  ].join('');
  const qn = m.sec === 'R' ? qs.filter(q => q.part === 'R').length : qs.length;
  app.innerHTML = `
  <p style="margin:0"><a href="#latihan" class="back">‹ Semua topik</a></p>
  <div class="mhead">
    <div>
      <p class="kicker">${SEC_SHORT[m.sec]} · ${esc(modLabel(m))}</p>
      <h1>${esc(m.title)}</h1>
      ${m.sub ? `<p class="msub">${esc(m.sub)}</p>` : ''}
    </div>
    ${x.best ? `<div class="best"><span>Skor terbaik</span><b>${x.best[0]}/${x.best[1]}</b></div>` : ''}
  </div>
  <p class="lead mgoal">${esc(m.goal || m.desc || '')}</p>
  <div class="mstats">${nMat ? `<span><b>${nMat}</b> ${m.sec === 'R' ? 'strategi' : 'materi'}</span>` : ''}<span><b>${qn}</b> soal</span><span><b>±${mins}</b> menit</span></div>
  <ol class="steps"><li class="on"><button data-jump="mat"><i>1</i>Pelajari materi</button></li><li class="${x.best ? 'done' : ''}"><button data-jump="go"><i>2</i>Kerjakan latihan</button></li></ol>
  <div id="mat">${cards || (m.materi ? `<article class="card materi">${md(m.materi)}</article>` : '<p class="muted">Materi untuk topik ini belum tersedia.</p>')}</div>
  <div class="card ready" id="mgobox">
    <div><h3>Siap berlatih?</h3><p class="muted" style="margin:0">${qn} soal, langsung dibahas setelah kamu menjawab.${x.lastScore ? ` Skor terakhir ${x.lastScore[0]}/${x.lastScore[1]}.` : ''}</p></div>
    <button class="btn pri" id="mgo" ${qs.length ? '' : 'disabled'}>${x.best ? 'Ulangi latihan' : 'Mulai latihan'}</button>
  </div>`;
  $$('[data-jump]').forEach(b => b.onclick = () => $(b.dataset.jump === 'go' ? '#mgobox' : '#mat').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const b = $('#mgo'); if (b) b.onclick = () => startSession({ mode: 'latihan', title: `${modLabel(m)} · ${m.title}`, items: qs.filter(q => true), reveal: 'instant', paket: 'Modul', modul: id });
}
function vFree(head) {
  const st = Object.assign({ sel: 'LA', n: 10, paket: '', reveal: 'instant', order: 'acak' }, store.get('pset', {}));
  const avail = k => (k === 'L' ? SECS.L.parts : k === 'SW' ? SECS.S.parts : [k]).reduce((a, p) => a + qsOf(p, st.paket).length, 0);
  const tile = (k, name, desc) => `<button class="tile ${st.sel === k ? 'sel' : ''}" data-sel="${k}"><b>${name}</b><span>${desc}</span><span class="tag">${avail(k)} soal</span></button>`;
  const pk = pakets();
  app.innerHTML = `${head || ''}
  <h2 style="margin-top:22px">Latihan bebas per section</h2>
  <p class="lead">Soal dari paket tryout. Hasilnya ikut dihitung ke prediksi skor.</p>
  <h3 style="margin-top:22px">Listening Comprehension</h3>
  <div class="grid">${tile('LA', 'Part A', PARTS.LA.desc)}${tile('LB', 'Part B', PARTS.LB.desc)}${tile('LC', 'Part C', PARTS.LC.desc)}${tile('L', 'Semua Listening', 'Campuran Part A, B, dan C')}</div>
  <h3 style="margin-top:22px">Structure & Written Expression</h3>
  <div class="grid">${tile('S', 'Structure', PARTS.S.desc)}${tile('W', 'Written Expression', PARTS.W.desc)}${tile('SW', 'Semua Structure', 'Campuran Structure dan Written Expression')}</div>
  <h3 style="margin-top:22px">Reading Comprehension</h3>
  <div class="grid">${tile('R', 'Reading', PARTS.R.desc)}</div>
  <div class="card" style="margin-top:24px">
    <div class="grid">
      <div class="field"><label class="f" for="pn">Jumlah soal</label><select id="pn">${[5, 10, 15, 20, 30, 50, 0].map(n => `<option value="${n}" ${+st.n === n ? 'selected' : ''}>${n || 'Semua'}</option>`).join('')}</select></div>
      <div class="field"><label class="f" for="pp">Paket soal</label><select id="pp"><option value="">Semua paket</option>${pk.map(p => `<option ${st.paket === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label class="f" for="pr">Pembahasan</label><select id="pr"><option value="instant" ${st.reveal === 'instant' ? 'selected' : ''}>Langsung setelah menjawab</option><option value="end" ${st.reveal === 'end' ? 'selected' : ''}>Di akhir latihan</option></select></div>
      <div class="field"><label class="f" for="po">Urutan</label><select id="po"><option value="acak" ${st.order === 'acak' ? 'selected' : ''}>Acak</option><option value="urut" ${st.order === 'urut' ? 'selected' : ''}>Sesuai bank soal</option></select></div>
    </div>
    <p class="small muted">Untuk Part B, Part C, dan Reading, soal diambil per percakapan atau bacaan utuh, jadi jumlahnya bisa sedikit lebih banyak.</p>
    <button class="btn pri" id="go">Mulai latihan</button>
  </div>`;
  const save = () => store.set('pset', st);
  bindLearn();
  $$('[data-sel]').forEach(b => b.onclick = () => { st.sel = b.dataset.sel; save(); vPractice(); });
  $('#pn').onchange = e => { st.n = +e.target.value; save(); };
  $('#pp').onchange = e => { st.paket = e.target.value; save(); vPractice(); };
  $('#pr').onchange = e => { st.reveal = e.target.value; save(); };
  $('#po').onchange = e => { st.order = e.target.value; save(); };
  $('#go').onclick = () => {
    const parts = st.sel === 'L' ? SECS.L.parts : st.sel === 'SW' ? SECS.S.parts : [st.sel];
    let units = [];
    parts.forEach(p => units = units.concat(unitsOf(p, st.paket)));
    if (!units.length) { ask('Belum ada soal untuk pilihan ini. Tambahkan lewat menu Bank soal.', [{ label: 'OK', val: 1, cls: 'pri' }]); return; }
    if (st.order === 'acak') units = shuffle(units);
    const pick = []; let c = 0;
    for (const u of units) { if (st.n && c >= st.n) break; pick.push(u); c += u.length; }
    if (st.order === 'acak') pick.sort((a, b) => PORDER.indexOf(a[0].part) - PORDER.indexOf(b[0].part));
    const title = st.sel === 'L' ? 'Latihan Listening' : st.sel === 'SW' ? 'Latihan Structure & Written Expression' : 'Latihan ' + PARTS[st.sel].name;
    startSession({ mode: 'latihan', title, items: pick.flat(), reveal: st.reveal, paket: st.paket || 'Semua paket' });
  };
}

/* ---------- Tryout ---------- */
function vTryout() {
  const pk = pakets().filter(p => !/^fokus/i.test(p)); // paket Fokus khusus latihan, bukan simulasi ujian
  const st = Object.assign({ paket: pk[0] || '', realistic: true }, store.get('tset', {}));
  if (!pk.includes(st.paket)) st.paket = pk[0] || '';
  const count = (p, sec) => SECS[sec].parts.reduce((a, x) => a + qsOf(x, p).length, 0);
  app.innerHTML = `
  <h1>Full tryout TOEFL ITP</h1>
  <p class="lead">Simulasi penuh tiga section berurutan dengan batas waktu, lalu skor per section, skor total, dan pembahasan semua soal.</p>
  <div class="grid" style="margin-top:20px">${pk.map(p => {
    const n = { L: count(p, 'L'), S: count(p, 'S'), R: count(p, 'R') }, full = n.L >= 50 && n.S >= 40 && n.R >= 50;
    return `<button class="tile ${st.paket === p ? 'sel' : ''}" data-p="${esc(p)}"><b>${esc(p)}</b><span>Listening ${n.L} · Structure ${n.S} · Reading ${n.R}</span>${full ? '<span class="tag">Lengkap 140 soal</span>' : '<span class="tag">Belum lengkap, skor diskalakan</span>'}</button>`;
  }).join('') || '<p class="muted">Belum ada paket soal.</p>'}</div>
  <div class="card" style="margin-top:22px">
    <h3>Aturan tryout</h3>
    <div class="scroll"><table class="stack"><thead><tr><th>Section</th><th class="num">Soal</th><th class="num">Waktu</th><th>Catatan</th></tr></thead><tbody>
      <tr><td>1. Listening Comprehension</td><td class="num">${count(st.paket, 'L')}</td><td class="num">± 35 mnt</td><td>Audio diputar sekali. Pertanyaan dibacakan, tidak ditulis.</td></tr>
      <tr><td>2. Structure & Written Expression</td><td class="num">${count(st.paket, 'S')}</td><td class="num">${secMinutes(st.paket, 'S')} mnt</td><td>Bebas pindah soal di dalam section.</td></tr>
      <tr><td>3. Reading Comprehension</td><td class="num">${count(st.paket, 'R')}</td><td class="num">${secMinutes(st.paket, 'R')} mnt</td><td>Section otomatis selesai saat waktu habis.</td></tr>
    </tbody></table></div>
    <label class="row" style="margin:14px 0"><input type="checkbox" id="rl" ${st.realistic ? 'checked' : ''} style="width:22px;height:22px"> <span>Mode realistis Listening: lanjut otomatis ${TTS.cfg().gap} detik setelah pertanyaan dibacakan</span></label>
    <p class="small muted">Siapkan headphone dan tempat yang tenang. Atur suara dan kecepatan bicara di menu Suara.</p>
    <button class="btn pri" id="go" ${st.paket ? '' : 'disabled'}>Mulai tryout</button>
  </div>`;
  $$('[data-p]').forEach(b => b.onclick = () => { st.paket = b.dataset.p; store.set('tset', st); vTryout(); });
  $('#rl').onchange = e => { st.realistic = e.target.checked; store.set('tset', st); };
  $('#go').onclick = () => {
    const secs = ['L', 'S', 'R'].filter(s => count(st.paket, s));
    if (!secs.length) return;
    S = null;
    startTryoutSection({ paket: st.paket, realistic: st.realistic, secs, si: 0, done: {} });
  };
}
function secMinutes(paket, sec) {
  const n = SECS[sec].parts.reduce((a, x) => a + qsOf(x, paket).length, 0);
  return n >= SECS[sec].n ? SECS[sec].min : Math.max(3, Math.round(SECS[sec].min * n / SECS[sec].n));
}
function startTryoutSection(T) {
  const sec = T.secs[T.si];
  const items = SECS[sec].parts.flatMap(p => qsOf(p, T.paket));
  app.innerHTML = `
  <div class="card" style="max-width:640px;margin:auto">
    <p class="tag">Section ${T.si + 1} dari ${T.secs.length}</p>
    <h1 style="margin-top:10px">${SECS[sec].name}</h1>
    <p>${items.length} soal. ${sec === 'L' ? 'Audio diputar satu kali saja. Dengarkan percakapan lalu pertanyaannya, kemudian pilih jawaban.' : `Waktu ${secMinutes(T.paket, sec)} menit. Kamu bisa berpindah soal dan menandai soal yang ragu-ragu.`}</p>
    ${sec === 'S' ? '<p class="small muted">Soal 1-15 melengkapi kalimat. Soal berikutnya memilih bagian bergaris yang salah.</p>' : ''}
    <button class="btn pri" id="st">Mulai section ${T.si + 1}</button>
  </div>`;
  $('.top').classList.add('session');
  $('#st').onclick = () => startSession({ mode: 'tryout', title: `Tryout ${T.paket} · ${SECS[sec].short}`, items, reveal: 'end', paket: T.paket, T, sec });
}

/* ---------- sesi (mesin soal) ---------- */
function startSession(o) {
  TTS.stop();
  S = Object.assign({ i: 0, ans: {}, flag: {}, shown: {}, played: {}, fail: {}, busy: false, start: Date.now(), cd: null, _focusTop: true }, o);
  if (o.mode === 'tryout' && o.sec !== 'L') S.deadline = Date.now() + secMinutes(o.paket, o.sec) * 60000;
  S.listenLock = o.mode === 'tryout' && o.sec === 'L';
  clearInterval(timerId);
  timerId = setInterval(tick, 500);
  if (location.hash === '#sesi') vSession(); else location.hash = 'sesi';
}
function endSession() { TTS.stop(); clearInterval(timerId); clearInterval(S && S.cdId); S = null; $('.top').classList.remove('session'); }
function tick() {
  if (!S) return;
  const el = $('#tmr'); if (!el) return;
  if (S.deadline) {
    const left = (S.deadline - Date.now()) / 1000;
    el.textContent = fmtTime(left); el.classList.toggle('low', left < 120);
    if (left <= 0) finishSession(true);
  } else el.textContent = fmtTime((Date.now() - S.start) / 1000);
}
const isL = q => PARTS[q.part].sec === 'L';
function groupRange(q) {
  const idx = S.items.map((x, i) => x.group === q.group ? i : -1).filter(i => i >= 0);
  return [idx[0] + 1, idx[idx.length - 1] + 1];
}
// Part B/C bergrup: percakapan diputar sekali tanpa soal tampil, lalu tiap pertanyaan dibacakan dan pilihan muncul.
const seqQ = q => isL(q) && q.part !== 'LA' && !!q.group;
const kindOf = q => q.part === 'LB' ? 'a conversation' : 'a talk';
async function runListening(stage) {
  const q = S.items[S.i], me = S;
  const alive = () => S === me && S.items[S.i] === q && $('#aud');
  const box = $('#aud'), stat = $('#astat');
  if (!box || S.busy) return;
  S.busy = true; box.classList.add('on');
  let r;
  if (stage === 'talk') {
    const g = BANK.groups[q.group], [a, b] = groupRange(q), kind = kindOf(q);
    // Teks pembuka harus sama dengan collect_lines() di tools/generate_audio.py agar klipnya ditemukan.
    r = await TTS.speak([{ role: 'N', text: S.mode === 'tryout' ? `Questions ${a} through ${b}. Listen to ${kind}.` : `Listen to ${kind}.`, optional: true }, ...parseScript(g.content)]);
    if (S === me) S.busy = false;
    if (r === 'stop' || !alive()) return;
    if (r === 'blocked') return askToStart(stage);
    S.played['g:' + q.group] = true;
    if (r !== true) S.fail['g:' + q.group] = true;
    vSession(); // lanjut ke pertanyaan
    return;
  }
  S.played[q.id] = true;
  const pl = $('#pl'); if (pl && S.listenLock) pl.disabled = true;
  r = await TTS.speak(stage === 'ask' ? [{ role: 'N', text: q.question, pause: 700 }]
    : [...parseScript(q.content), { role: 'N', text: q.question, pause: 900 }]);
  if (S === me) S.busy = false;
  if (r === 'stop' || !alive()) return;
  if (r === 'blocked') { S.played[q.id] = false; return askToStart(stage); }
  box.classList.remove('on');
  if (r !== true) { S.fail[q.id] = true; vSession(); return; }
  stat.textContent = S.listenLock || stage === 'ask' ? 'Pilih jawabanmu.' : 'Audio selesai. Putar ulang jika perlu.';
  if (S.listenLock && S.T.realistic) startCountdown();
}
// Browser menolak memutar suara sebelum ada klik dari pengguna: tampilkan tombol mulai (audio belum terdengar sama sekali).
function askToStart(stage) {
  const box = $('#aud'), stat = $('#astat'); if (!box) return;
  box.classList.remove('on');
  const pl = $('#pl'); if (pl) pl.disabled = false;
  stat.innerHTML = '<button class="btn pri" id="unblk">Mulai audio</button> Browser butuh satu klik sebelum memutar suara.';
  $('#unblk').onclick = () => { TTS.unlock(); stat.textContent = ''; runListening(stage); };
}
function startCountdown() {
  const gap = TTS.cfg().gap, bar = $('#cdbar');
  if (!bar) return;
  let left = gap; S.cd = left;
  bar.parentElement.hidden = false;
  const draw = () => { bar.style.width = (left / gap * 100) + '%'; const t = $('#cdt'); if (t) t.textContent = left + ' detik'; };
  draw();
  clearInterval(S.cdId);
  const id = S.cdId = setInterval(() => { left--; if (!S || !$('#cdbar') || S.cdId !== id) { clearInterval(id); return; } draw(); if (left <= 0) { clearInterval(id); nextQ(); } }, 1000);
}
function qBodyHTML(q, reveal, userAns) {
  const L = isL(q);
  let html = '';
  if (q.part === 'S') html += `<div class="qtext">${esc(q.question).replace(/_{2,}/g, '<span style="display:inline-block;min-width:4em;border-bottom:2px solid currentColor"></span>')}</div>`;
  else if (q.part === 'W') html += `<div class="qtext we">${esc(q.question).replace(/\{([A-D])\|([^}]*)\}/g, '<u>$2</u><sup>$1</sup>')}</div><p class="small muted qhint">Pilih bagian bergaris bawah yang salah.</p>`;
  else if (!L) html += `<div class="qtext">${esc(q.question)}</div>`;
  html += `<ul class="opts" role="list">${q.opts.map((o, i) => {
    const k = 'ABCD'[i]; if (!o && q.part !== 'W') return '';
    let cls = '';
    if (reveal) { if (k === q.answer) cls = 'right'; else if (k === userAns) cls = 'wrong'; }
    else if (k === userAns) cls = 'pick';
    return `<li><button class="opt ${cls}" data-k="${k}" ${reveal ? 'disabled' : ''} aria-pressed="${k === userAns}"><span class="bub">${k}</span><span>${esc(o)}</span></button></li>`;
  }).join('')}</ul>`;
  return html;
}
// Pembahasan: vonis, alasan jawaban benar, perbaikan (Written Expression), mengapa jawabanmu salah, pilihan lain, konsep.
function explHTML(q, userAns) {
  const ai = 'ABCD'.indexOf(q.answer), right = userAns === q.answer;
  const optTxt = k => { const o = q.opts['ABCD'.indexOf(k)]; return o ? ` <span class="muted">(${esc(o)})</span>` : ''; };
  const why = k => (q.why || [])['ABCD'.indexOf(k)] || '';
  const others = 'ABCD'.split('').filter(k => k !== q.answer && k !== userAns && why(k));
  return `<div class="expl">
    <p class="vline">${right ? '<span class="verdict-ok">Benar</span>' : userAns ? '<span class="verdict-bad">Belum tepat</span>' : '<span class="verdict-bad">Tidak dijawab</span>'} — jawabannya <b>${q.answer}</b>${q.part === 'W' ? '' : optTxt(q.answer)}</p>
    ${q.expl ? md(q.expl) : '<p class="muted">Belum ada pembahasan untuk soal ini.</p>'}
    ${q.fix ? `<p><b>Perbaikan:</b> ${esc(q.fix)}</p>` : ''}
    ${userAns && !right && why(userAns) ? `<p class="whybad"><b>Mengapa ${userAns} salah:</b> ${inlineMd(why(userAns))}</p>` : ''}
    ${others.length ? `<details class="others"><summary>${userAns && !right ? 'Mengapa pilihan lain juga salah' : 'Mengapa pilihan lain salah'}</summary>${others.map(k => `<p><b>${k}</b>${q.part === 'W' ? optTxt(k) : ''}: ${inlineMd(why(k))}</p>`).join('')}</details>` : ''}
    ${q.concept ? `<p class="concept"><b>Konsep:</b> ${inlineMd(q.concept)}</p>` : ''}
  </div>`;
}
function vSession() {
  if (!S) { go('beranda'); return; }
  const q = S.items[S.i], n = S.items.length, L = isL(q), g = q.group ? BANK.groups[q.group] : null;
  const userAns = S.ans[q.id], reveal = S.reveal === 'instant' && S.shown[q.id];
  const answered = Object.keys(S.ans).length;
  const last = S.i === n - 1;
  const noAud = !canAudio();
  let left = '', stage = null, hideBody = false;
  if (L) {
    const gk = q.group ? 'g:' + q.group : '';
    const failed = S.fail[q.id] || (gk && S.fail[gk]);
    const tr = (q.part === 'LA' || !q.group) ? q.content : g.content;
    let stat, play = '';
    if (noAud) stat = 'Audio belum tersedia untuk bank soal ini. Baca transkrip di bawah.';
    else if (failed) stat = 'Audio untuk soal ini belum direkam atau gagal dimuat. Baca transkrip di bawah.';
    else if (seqQ(q)) {
      if (reveal || S.played[q.id]) stat = 'Audio sudah diputar dan tidak bisa diulang.';
      else if (!S.played[gk]) { stage = 'talk'; hideBody = true; stat = `Dengarkan ${q.part === 'LB' ? 'percakapan' : 'talk'} ini. Soal dan pilihan jawaban muncul setelah audio selesai.`; }
      else { stage = 'ask'; stat = 'Dengarkan pertanyaannya.'; }
    } else {
      if (!S.played[q.id] && !reveal) stage = 'la';
      play = `<button class="play" id="pl" aria-label="Putar audio" ${S.listenLock && S.played[q.id] ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg></button>`;
      stat = S.listenLock ? 'Audio diputar sekali.' : 'Tekan putar untuk mendengarkan lagi.';
    }
    // Seperti ujian asli: pertanyaan listening hanya dibacakan. Teksnya muncul di pembahasan atau jika audio tidak ada.
    const showQ = (noAud || failed || reveal) && !hideBody;
    left = `
    ${g ? `<p class="qlabel">${esc(g.title)}</p>` : ''}
    <div class="audio" id="aud">
      ${noAud ? '' : `${play}<div class="wave" aria-hidden="true">${'<i></i>'.repeat(14)}</div>`}
      <span class="astat" id="astat">${stat}</span>
      ${play && !S.listenLock ? `<button class="btn ghost" id="stp">Stop</button>` : ''}
    </div>
    <div hidden><div class="row between small"><span>Waktu menjawab</span><span id="cdt"></span></div><div class="countdown" id="cdbar"></div></div>
    ${showQ ? `<div class="qtext">${esc(q.question)}</div>` : ''}
    ${(noAud || failed || reveal) ? `<div class="transcript">${transcriptHTML(tr)}</div>` : ''}`;
  }
  S.navLock = hideBody;
  const canPrev = !S.listenLock && S.i > 0 && !hideBody;
  const body = hideBody ? '' : qBodyHTML(q, reveal, userAns) + (reveal ? explHTML(q, userAns) : '');
  const palette = !hideBody && ((S.mode === 'tryout' && !S.listenLock) || (S.mode === 'latihan' && S.reveal === 'end'))
    ? `<div class="palette" aria-label="Nomor soal">${S.items.map((x, i) => `<button data-j="${i}" class="${S.ans[x.id] ? 'done' : ''} ${i === S.i ? 'cur' : ''} ${S.flag[x.id] ? 'flag' : ''}" aria-label="Soal ${i + 1}">${i + 1}</button>`).join('')}</div>` : '';
  const passage = q.part === 'R' && g ? `<div class="passage" aria-label="Bacaan"><p class="qlabel">${esc(g.title)}</p>${passageHTML(g.content)}</div>` : '';
  app.innerHTML = `
  <div class="bar">
    <b>${esc(S.title)}</b>
    <span class="small">Soal ${S.i + 1}/${n} · dijawab ${answered}</span>
    <div class="prog"><i style="width:${pct(S.i + 1, n)}%"></i></div>
    <span class="timer" id="tmr">${S.deadline ? fmtTime((S.deadline - Date.now()) / 1000) : fmtTime((Date.now() - S.start) / 1000)}</span>
    <button class="btn ghost" id="quit">${S.mode === 'tryout' ? 'Akhiri section' : 'Selesai'}</button>
  </div>
  <div class="split ${passage ? 'two' : ''}">
    ${passage}
    <div>
      <p class="qlabel">Soal ${S.i + 1} · ${PARTS[q.part].name}</p>
      ${left}${body}
      ${S.mode === 'tryout' && !S.listenLock ? `<label class="row small" style="margin-top:12px"><input type="checkbox" id="fl" ${S.flag[q.id] ? 'checked' : ''} style="width:20px;height:20px"> Tandai ragu-ragu</label>` : ''}
      <div class="navq">
        <button class="btn ghost" id="prev" ${canPrev ? '' : 'disabled'}>Sebelumnya</button>
        <button class="btn pri" id="next" ${hideBody ? 'disabled' : ''}>${last ? (S.mode === 'tryout' ? 'Selesai section' : 'Lihat hasil') : 'Berikutnya'}</button>
      </div>
      ${palette}
    </div>
  </div>`;
  $$('.opt').forEach(b => b.onclick = () => choose(b.dataset.k));
  $('#prev').onclick = () => { if (canPrev) { TTS.stop(); S.busy = false; S.i--; vSession(); } };
  $('#next').onclick = nextQ;
  $('#quit').onclick = async () => {
    const un = n - Object.keys(S.ans).length;
    const ok = await ask(`${S.mode === 'tryout' ? 'Akhiri section ini sekarang?' : 'Selesaikan latihan sekarang?'}${un ? ` Masih ada ${un} soal belum dijawab.` : ''}`, [{ label: 'Kembali', val: false }, { label: 'Ya, selesai', val: true, cls: 'pri' }]);
    if (ok) finishSession(false);
  };
  $$('.palette button').forEach(b => b.onclick = () => { TTS.stop(); S.busy = false; S.i = +b.dataset.j; vSession(); });
  const fl = $('#fl'); if (fl) fl.onchange = e => { S.flag[q.id] = e.target.checked; vSession(); };
  if (L && !noAud) {
    const pl = $('#pl'); if (pl) pl.onclick = () => { if (S.listenLock && S.played[q.id]) return; S.busy = false; runListening('la'); };
    const stp = $('#stp'); if (stp) stp.onclick = () => { TTS.stop(); S.busy = false; $('#aud').classList.remove('on'); $('#astat').textContent = 'Audio dihentikan.'; };
    if (stage) runListening(stage);
  }
  if (S._focusTop) { window.scrollTo(0, 0); S._focusTop = false; }
}
function choose(k) {
  const q = S.items[S.i];
  if (S.reveal === 'instant' && S.shown[q.id]) return;
  S.ans[q.id] = k;
  if (S.reveal === 'instant' && S.mode === 'latihan') { S.shown[q.id] = true; TTS.stop(); S.busy = false; vSession(); return; }
  $$('.opt').forEach(b => { const on = b.dataset.k === k; b.classList.toggle('pick', on); b.setAttribute('aria-pressed', on); });
  const p = $(`.palette button[data-j="${S.i}"]`); if (p) p.classList.add('done');
}
async function nextQ() {
  if (!S) return;
  clearInterval(S.cdId);
  if (S.navLock) return;
  if (S.i < S.items.length - 1) { TTS.stop(); S.busy = false; S.i++; S._focusTop = true; vSession(); return; }
  if (S.mode === 'latihan' || S.listenLock) { finishSession(false); return; }
  const un = S.items.length - Object.keys(S.ans).length;
  const ok = un ? await ask(`Masih ada ${un} soal belum dijawab. Selesaikan section sekarang?`, [{ label: 'Periksa lagi', val: false }, { label: 'Selesai', val: true, cls: 'pri' }]) : true;
  if (ok) finishSession(false);
}
function grade(items, ans) {
  const perPart = {}, perSec = {};
  items.forEach(q => {
    const ok = ans[q.id] === q.answer ? 1 : 0, sec = PARTS[q.part].sec;
    (perPart[q.part] = perPart[q.part] || [0, 0]); perPart[q.part][0] += ok; perPart[q.part][1]++;
    (perSec[sec] = perSec[sec] || [0, 0]); perSec[sec][0] += ok; perSec[sec][1]++;
  });
  return { perPart, perSec };
}
let LAST = null;
function finishSession(timeUp) {
  if (!S) return;
  const s = S; endSession();
  if (s.mode === 'tryout') {
    const T = s.T;
    T.done[s.sec] = { items: s.items, ans: s.ans, flag: s.flag, timeUp, dur: Date.now() - s.start };
    if (T.si < T.secs.length - 1) { T.si++; history.replaceState(null, '', '#tryout'); startTryoutSection(T); if (timeUp) ask('Waktu section habis. Jawabanmu sudah tersimpan.', [{ label: 'OK', val: 1, cls: 'pri' }]); return; }
    const items = T.secs.flatMap(k => T.done[k].items), ans = Object.assign({}, ...T.secs.map(k => T.done[k].ans));
    const r = grade(items, ans), scaled = {}, secN = {};
    T.secs.forEach(k => { const [c, t] = r.perSec[k]; scaled[k] = conv(k, c, t); secN[k] = t; });
    const total = T.secs.length === 3 ? totalOf(scaled.L, scaled.S, scaled.R) : null;
    const correct = items.filter(q => ans[q.id] === q.answer).length;
    const dur = T.secs.reduce((a, k) => a + T.done[k].dur, 0);
    const e = { ts: Date.now(), mode: 'tryout', title: `Tryout ${T.paket}`, paket: T.paket, n: items.length, correct, perPart: r.perPart, secN, scaled, total, dur, ids: items.map(q => q.id), ans };
    saveHist(e);
    LAST = { e, items, ans };
  } else {
    const r = grade(s.items, s.ans), scaled = {}, secN = {};
    if (!s.modul) Object.entries(r.perSec).forEach(([k, [c, t]]) => { if (t >= 5) { scaled[k] = conv(k, c, t); secN[k] = t; } });
    const correct = s.items.filter(q => s.ans[q.id] === q.answer).length;
    const e = { ts: Date.now(), mode: 'latihan', title: s.title, paket: s.paket, n: s.items.length, correct, perPart: r.perPart, secN, scaled, dur: Date.now() - s.start, ids: s.items.map(q => q.id), ans: s.ans, modul: s.modul || undefined };
    if (s.modul) {
      const pr = modProg(), x = Object.assign({ read: true }, pr[s.modul]), sc = [correct, s.items.length];
      x.lastScore = sc; if (!x.best || sc[0] / sc[1] >= x.best[0] / x.best[1]) x.best = sc;
      pr[s.modul] = x; store.set('mod', pr);
    }
    saveHist(e);
    LAST = { e, items: s.items, ans: s.ans };
  }
  if (timeUp) ask('Waktu habis. Hasil tryout sudah dihitung.', [{ label: 'Lihat hasil', val: 1, cls: 'pri' }]);
  history.replaceState(null, '', '#hasil'); route();
}
function saveHist(e) { const h = hist(); h.unshift(e); store.set('hist', h.slice(0, 200)); }

/* ---------- hasil & pembahasan ---------- */
let RFILTER = 'semua';
function vResult() {
  const { e, items, ans, fromHist, missing } = LAST;
  const parts = PORDER.filter(p => e.perPart[p]);
  const stats = e.mode === 'tryout'
    ? `${e.total != null ? `<div class="stat main"><div class="small">Skor total (perkiraan)</div><div class="n">${e.total}</div><div class="small">rentang 310-677</div></div>` : ''}
       ${['L', 'S', 'R'].filter(k => e.scaled[k] != null).map(k => `<div class="stat"><div class="small muted">${SECS[k].short}</div><div class="n">${e.scaled[k]}</div><div class="small muted">${e.perPart && SECS[k].parts.reduce((a, p) => a + (e.perPart[p] ? e.perPart[p][0] : 0), 0)} dari ${e.secN[k]} benar</div></div>`).join('')}`
    : `<div class="stat main"><div class="small">Benar</div><div class="n">${e.correct}/${e.n}</div><div class="small">${pct(e.correct, e.n)}%</div></div>
       ${Object.keys(e.scaled).map(k => `<div class="stat"><div class="small muted">Perkiraan skor ${SECS[k].short}</div><div class="n">${e.scaled[k]}</div><div class="small muted">skala ${k === 'L' ? '24' : k === 'S' ? '20' : '21'}-${SECS[k].max}</div></div>`).join('')}
       <div class="stat"><div class="small muted">Waktu</div><div class="n">${fmtTime(e.dur / 1000)}</div></div>`;
  const wrong = items.filter(q => ans[q.id] !== q.answer).length;
  app.innerHTML = `
  <h1>${esc(e.title)}: hasil</h1>
  <p class="lead">${fmtDate(e.ts)} · ${e.correct} dari ${e.n} benar.${e.mode === 'tryout' && e.total == null ? ' Skor total muncul jika ketiga section dikerjakan.' : ''}</p>
  ${missing ? `<p class="note">${missing} soal dari sesi ini sudah tidak ada di bank soal, jadi tidak ditampilkan di pembahasan.</p>` : ''}
  <div class="res-top">${stats}</div>
  <div class="card"><h3>Ketepatan per bagian</h3>
    ${parts.map(p => { const [c, t] = e.perPart[p]; return `<div class="hbar"><span>${PARTS[p].name.replace('Listening ', 'L. ').replace(' Comprehension', '')}</span><div class="t"><i style="width:${pct(c, t)}%"></i></div><span class="num" style="text-align:right">${pct(c, t)}%</span></div>`; }).join('')}
    ${weakest(e)}
  </div>
  <div class="row between" style="margin-top:26px"><h2 style="margin:0">Pembahasan</h2>
    <div class="seg" role="group">${[['semua', `Semua (${items.length})`], ['salah', `Salah/kosong (${wrong})`], ['benar', `Benar (${items.length - wrong})`]].map(([k, l]) => `<button data-f="${k}" class="${RFILTER === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div id="rv" style="margin-top:14px"></div>
  <div class="row" style="margin-top:20px">${e.modul && modById(e.modul) ? `<button class="btn pri" data-go="modul-${esc(e.modul)}">Kembali ke materi</button><button class="btn ghost" data-go="latihan">Semua modul</button>` : `<button class="btn pri" data-go="${e.mode === 'tryout' ? 'tryout' : 'latihan'}">${e.mode === 'tryout' ? 'Tryout lagi' : 'Latihan lagi'}</button>`}${fromHist ? '<button class="btn ghost" data-go="riwayat">Kembali ke riwayat</button>' : ''}<button class="btn ghost" data-go="beranda">Lihat prediksi skor</button></div>`;
  $$('[data-f]').forEach(b => b.onclick = () => { RFILTER = b.dataset.f; vResult(); });
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  renderReview(items, ans);
}
function weakest(e) {
  const ps = PORDER.filter(p => e.perPart[p] && e.perPart[p][1] >= 3).sort((a, b) => e.perPart[a][0] / e.perPart[a][1] - e.perPart[b][0] / e.perPart[b][1]);
  if (ps.length < 2) return '';
  return `<p class="small muted" style="margin:10px 0 0">Bagian terlemah: <b>${PARTS[ps[0]].name}</b>. Latih bagian ini di menu Latihan.</p>`;
}
function renderReview(items, ans) {
  let html = '', lastG = null;
  items.forEach((q, i) => {
    const ok = ans[q.id] === q.answer;
    if (RFILTER === 'salah' && ok) return;
    if (RFILTER === 'benar' && !ok) return;
    const g = q.group ? BANK.groups[q.group] : null;
    if (g && g.id !== lastG) {
      html += `<details class="rv"><summary>${esc(g.title)} · ${q.part === 'R' ? 'lihat bacaan' : 'lihat transkrip'}</summary>${q.part === 'R' ? `<div class="passage">${passageHTML(g.content)}</div>` : `${canAudio() ? `<button class="btn ghost" data-play-g="${esc(g.id)}" style="margin:8px 0">Putar audio</button>` : ''}<div class="transcript">${transcriptHTML(g.content)}</div>`}</details>`;
    }
    lastG = g ? g.id : null;
    const qtext = q.part === 'W' ? `<div class="we">${esc(q.question).replace(/\{([A-D])\|([^}]*)\}/g, '<u>$2</u><sup>$1</sup>')}</div>` : `<div>${esc(q.question).replace(/_{2,}/g, '_____')}</div>`;
    html += `<div class="rv"><div class="head"><span>${i + 1}. ${PARTS[q.part].name}</span><span class="${ok ? 'verdict-ok' : 'verdict-bad'}">${ok ? 'Benar' : ans[q.id] ? 'Salah' : 'Kosong'}</span></div>
      ${q.part === 'LA' ? `<details><summary>Transkrip</summary>${canAudio() ? `<button class="btn ghost" data-play-q="${esc(q.id)}" style="margin:8px 0">Putar audio</button>` : ''}<div class="transcript">${transcriptHTML(q.content)}</div></details>` : ''}
      ${qtext}
      <ol>${q.opts.map((o, j) => { const k = 'ABCD'[j]; return `<li class="${k === q.answer ? 'k' : k === ans[q.id] ? 'x' : ''}">${k}. ${esc(o)}${k === q.answer ? ' (kunci)' : ''}${k === ans[q.id] ? ' ← jawabanmu' : ''}</li>`; }).join('')}</ol>
      ${explHTML(q, ans[q.id])}</div>`;
  });
  $('#rv').innerHTML = html || '<p class="muted">Tidak ada soal di filter ini.</p>';
  $$('[data-play-g]').forEach(b => b.onclick = () => TTS.speak(parseScript(BANK.groups[b.dataset.playG].content)));
  $$('[data-play-q]').forEach(b => b.onclick = () => { const q = BANK.qs.find(x => x.id === b.dataset.playQ); TTS.speak([...parseScript(q.content), { role: 'N', text: q.question, pause: 900 }]); });
}

/* ---------- Riwayat ---------- */
function vHistory() {
  const h = hist(), tr = h.filter(e => e.mode === 'tryout' && e.total != null).slice(0, 10).reverse();
  app.innerHTML = `
  <h1>Riwayat</h1>
  <p class="lead">Semua sesi tersimpan di browser ini saja. Klik sebuah sesi untuk melihat jawaban dan pembahasannya.</p>
  ${tr.length ? `<div class="card" style="margin:18px 0"><h3>Skor tryout</h3>${tr.map(e => `<div class="hbar"><span>${new Date(e.ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span><div class="t"><i style="width:${Math.round((e.total - 310) / 367 * 100)}%"></i></div><span style="text-align:right"><b>${e.total}</b></span></div>`).join('')}</div>` : ''}
  ${h.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Waktu</th><th>Sesi</th><th class="num">Benar</th><th class="num">Skor</th><th></th></tr></thead><tbody>
    ${h.map((e, i) => `<tr class="${e.ids ? 'click' : ''}" data-h="${i}" ${e.ids ? 'tabindex="0"' : ''}><td>${fmtDate(e.ts)}</td><td>${esc(e.title)}</td><td class="num">${e.correct}/${e.n}</td><td class="num">${e.total != null ? `<b>${e.total}</b>` : Object.entries(e.scaled || {}).map(([k, v]) => `${SECS[k].short} ${v}`).join(', ') || '–'}</td><td>${e.ids ? '<span class="link">Pembahasan</span>' : '<span class="small muted">–</span>'}</td></tr>`).join('')}
  </tbody></table></div>
  <button class="btn danger" id="clr" style="margin-top:18px">Hapus riwayat</button>` : `<p class="muted" style="margin-top:20px">Belum ada sesi. Mulai dari menu Latihan atau Tryout.</p>`}`;
  const open = i => {
    const e = h[i]; if (!e || !e.ids) return;
    const qm = new Map(BANK.qs.map(q => [q.id, q])), items = e.ids.map(id => qm.get(id)).filter(Boolean);
    if (!items.length) { ask('Soal dari sesi ini sudah tidak ada di bank soal yang aktif.', [{ label: 'OK', val: 1, cls: 'pri' }]); return; }
    RFILTER = 'semua';
    LAST = { e, items, ans: e.ans || {}, fromHist: true, missing: e.ids.length - items.length };
    go('hasil');
  };
  $$('tr[data-h]').forEach(r => { r.onclick = () => open(+r.dataset.h); r.onkeydown = ev => { if (ev.key === 'Enter') open(+r.dataset.h); }; });
  const c = $('#clr');
  if (c) c.onclick = async () => { if (await ask('Hapus semua riwayat dan prediksi skor? Ini tidak bisa dibatalkan.', [{ label: 'Batal', val: false }, { label: 'Hapus', val: true, cls: 'danger' }])) { store.del('hist'); vHistory(); } };
}

/* ---------- Bank soal ---------- */
let BROWSE = { part: '', q: '', lim: 30 };
function vBank() {
  const pk = pakets(), custom = !!store.get('bank', null);
  const cnt = (p, part) => qsOf(part, p).length;
  const list = bankQs().filter(q => (!BROWSE.part || q.part === BROWSE.part) && (!BROWSE.q || (q.question + ' ' + q.id + ' ' + q.content).toLowerCase().includes(BROWSE.q.toLowerCase())));
  app.innerHTML = `
  <h1>Bank soal</h1>
  <p class="lead">Soal bisa diganti kapan saja tanpa mengubah kode: lewat Google Sheets, file CSV/JSON, atau file di repo GitHub.</p>
  <div class="card" style="margin-top:18px">
    <div class="row between"><div><b>Bank soal aktif</b><div class="small muted">${BANK.at ? 'Dimuat ' + fmtDate(BANK.at) : ''} · ${bankQs().length} soal, ${Object.keys(BANK.groups).filter(k => !BANK.groups[k].modul).length} percakapan/bacaan</div></div>
    ${custom ? '<button class="btn ghost" id="rst">Kembali ke bank bawaan</button>' : ''}</div>
    <div class="scroll" style="margin-top:12px"><table class="stack"><thead><tr><th>Paket</th>${PORDER.map(p => `<th class="num">${p}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
      ${pk.map(p => `<tr><td>${esc(p)}</td>${PORDER.map(x => `<td class="num">${cnt(p, x)}</td>`).join('')}<td class="num"><b>${BANK.qs.filter(q => q.paket === p).length}</b></td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">LA/LB/LC = Listening Part A/B/C, S = Structure, W = Written Expression, R = Reading. Satu tryout penuh butuh 30/8/12/15/25/50 soal.</p>
    ${BANK.warnings.length ? `<details><summary>${BANK.warnings.length} peringatan data</summary><ul class="small">${BANK.warnings.slice(0, 100).map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
  </div>
  <div class="grid" style="margin-top:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">
    <div class="card"><h3>Muat dari link</h3>
      <p class="small muted">Link Google Sheets yang dipublikasikan sebagai CSV, atau link file JSON/CSV.</p>
      <div class="field"><input type="url" id="url" placeholder="https://docs.google.com/spreadsheets/d/e/.../pub?output=csv" value="${esc(store.get('lastUrl', ''))}"></div>
      <div class="row"><select id="umode" style="width:auto"><option value="replace">Ganti semua soal</option><option value="merge">Tambahkan ke bank sekarang</option></select><button class="btn pri" id="ul">Muat</button></div>
      <div id="umsg"></div></div>
    <div class="card"><h3>Impor file</h3>
      <p class="small muted">File .csv (dari Excel/Sheets) atau .json dengan kolom yang sama.</p>
      <div class="field"><input type="file" id="file" accept=".csv,.json,text/csv,application/json" style="min-height:44px"></div>
      <div class="row"><select id="fmode" style="width:auto"><option value="replace">Ganti semua soal</option><option value="merge">Tambahkan ke bank sekarang</option></select></div>
      <div id="fmsg"></div></div>
    <div class="card"><h3>Ekspor & template</h3>
      <p class="small muted">Unduh bank sekarang sebagai template untuk diedit di Google Sheets atau Excel.</p>
      <div class="row"><button class="btn" id="dcsv">Unduh CSV</button><button class="btn" id="djson">Unduh JSON</button><button class="btn ghost" id="cp">Salin CSV</button></div>
      <textarea id="cpt" hidden readonly aria-label="Teks CSV" style="margin-top:10px"></textarea><div id="emsg"></div></div>
  </div>
  <details><summary>Panduan format kolom</summary>${GUIDE}</details>
  <h2 style="margin-top:28px">Daftar soal</h2>
  <div class="row filter"><select id="bp" style="width:auto"><option value="">Semua bagian</option>${PORDER.map(p => `<option value="${p}" ${BROWSE.part === p ? 'selected' : ''}>${PARTS[p].name}</option>`).join('')}</select><input type="text" id="bq" placeholder="Cari teks atau ID" value="${esc(BROWSE.q)}" style="flex:1 1 200px;width:auto"></div>
  <div class="scroll"><table class="stack"><thead><tr><th>ID</th><th>Bagian</th><th>Soal</th><th class="num">Kunci</th></tr></thead><tbody>
    ${list.slice(0, BROWSE.lim).map(q => `<tr><td>${esc(q.id)}</td><td>${q.part}</td><td>${esc((q.question || '').replace(/\{[A-D]\|([^}]*)\}/g, '$1').slice(0, 140))}</td><td class="num">${q.answer}</td></tr>`).join('')}
  </tbody></table></div>
  ${list.length > BROWSE.lim ? `<button class="btn ghost" id="more" style="margin-top:12px">Tampilkan lebih banyak (${list.length - BROWSE.lim} lagi)</button>` : ''}`;
  const apply = (rows, mode, source) => {
    let all = rows;
    if (mode === 'merge') { const m = new Map(rowsFromBank().map(r => [r.id, r])); rows.forEach((r, i) => m.set(String(r.id || 'NEW-' + Date.now() + '-' + i), r)); all = [...m.values()]; source = 'Gabungan: ' + source; }
    const n = normalize(all);
    if (!n.qs.length) throw new Error('tidak ada soal valid yang terbaca' + (n.warnings[0] ? ': ' + n.warnings[0] : ''));
    setBank(all, source, Date.now());
    const saved = store.set('bank', { rows: all, source, at: BANK.at });
    return `${n.qs.length} soal dimuat${n.warnings.length ? `, ${n.warnings.length} peringatan` : ''}.${saved ? '' : ' (Tidak bisa disimpan permanen di browser ini; akan hilang saat halaman ditutup.)'}`;
  };
  $('#ul').onclick = async () => {
    const u = $('#url').value.trim(), m = $('#umsg');
    if (!u) return;
    store.set('lastUrl', u);
    m.innerHTML = '<p class="msg">Memuat...</p>';
    try { const t = await fetchText(u); const msg = apply(parseData(t), $('#umode').value, u); vBank(); $('#umsg').innerHTML = `<p class="msg ok">${esc(msg)}</p>`; }
    catch (e) { m.innerHTML = `<p class="msg err">Gagal memuat: ${esc(e.message)}. Pastikan link bisa dibuka publik (Sheets: Publikasikan ke web, format CSV). Jika aplikasi dibuka di pratinjau Claude, akses ke situs lain diblokir; jalankan dari GitHub Pages atau Netlify.</p>`; }
  };
  $('#file').onchange = async e => {
    const f = e.target.files[0], m = $('#fmsg'); if (!f) return;
    try { const msg = apply(parseData(await f.text()), $('#fmode').value, 'File: ' + f.name); vBank(); $('#fmsg').innerHTML = `<p class="msg ok">${esc(msg)}</p>`; }
    catch (err) { m.innerHTML = `<p class="msg err">Gagal membaca file: ${esc(err.message)}</p>`; }
  };
  $('#dcsv').onclick = () => { download('bank-soal-toefl.csv', '﻿' + toCSV(rowsFromBank()), 'text/csv'); $('#emsg').innerHTML = '<p class="small muted">Jika unduhan tidak berjalan, pakai tombol Salin CSV.</p>'; };
  $('#djson').onclick = () => { download('bank-soal.json', JSON.stringify({ meta: { title: 'Bank Soal TOEFL ITP', exported: new Date().toISOString() }, items: rowsFromBank() }, null, 1), 'application/json'); $('#emsg').innerHTML = '<p class="small muted">Jika unduhan tidak berjalan, pakai tombol Salin CSV.</p>'; };
  $('#cp').onclick = async () => {
    const t = $('#cpt'); t.hidden = false; t.value = toCSV(rowsFromBank()); t.select();
    try { await navigator.clipboard.writeText(t.value); $('#emsg').innerHTML = '<p class="msg ok">CSV tersalin. Tempel di sel A1 Google Sheets.</p>'; }
    catch (e) { $('#emsg').innerHTML = '<p class="small muted">Teks sudah dipilih, tekan Ctrl+C / Cmd+C.</p>'; }
  };
  const r = $('#rst'); if (r) r.onclick = async () => { if (await ask('Hapus bank soal kustom dan kembali ke bank bawaan?', [{ label: 'Batal', val: false }, { label: 'Kembalikan', val: true, cls: 'danger' }])) { store.del('bank'); await loadDefault(); vBank(); } };
  $('#bp').onchange = e => { BROWSE.part = e.target.value; BROWSE.lim = 30; vBank(); };
  $('#bq').onchange = e => { BROWSE.q = e.target.value; BROWSE.lim = 30; vBank(); };
  const mo = $('#more'); if (mo) mo.onclick = () => { BROWSE.lim += 60; vBank(); };
}
const GUIDE = `
<p>Satu baris = satu soal atau satu percakapan/bacaan. Kolom:</p>
<div class="scroll"><table class="stack"><thead><tr><th>Kolom</th><th>Isi</th></tr></thead><tbody>
<tr><td><code>type</code></td><td><code>question</code> untuk soal, <code>group</code> untuk percakapan panjang (Part B), talk (Part C), atau bacaan (Reading).</td></tr>
<tr><td><code>id</code></td><td>ID unik, misalnya <code>P2-LA-01</code>.</td></tr>
<tr><td><code>paket</code></td><td>Nama paket tryout, misalnya <code>Paket 2</code>. Tiap paket muncul sebagai pilihan tryout.</td></tr>
<tr><td><code>part</code></td><td><code>LA</code>, <code>LB</code>, <code>LC</code>, <code>S</code>, <code>W</code>, atau <code>R</code>.</td></tr>
<tr><td><code>group</code></td><td>Untuk soal Part B/C/Reading: ID baris <code>group</code> yang menjadi induknya.</td></tr>
<tr><td><code>title</code></td><td>Judul percakapan/bacaan (baris group).</td></tr>
<tr><td><code>content</code></td><td>Naskah audio atau teks bacaan. Naskah audio ditulis per baris dengan awalan <code>M:</code> (pria), <code>W:</code> (wanita), atau <code>N:</code> (narator). Pisahkan paragraf bacaan dengan baris kosong. Jika soal merujuk nomor baris, tulis bacaan per baris (satu enter per baris) dan nomor baris muncul otomatis. Untuk Part A, naskah ditaruh di baris soal.</td></tr>
<tr><td><code>question</code></td><td>Pertanyaan. Structure: tulis rumpang sebagai <code>____</code>. Written Expression: tandai 4 bagian bergaris dengan <code>{A|teks}</code> sampai <code>{D|teks}</code>; kolom a-d boleh kosong.</td></tr>
<tr><td><code>a</code> <code>b</code> <code>c</code> <code>d</code></td><td>Pilihan jawaban.</td></tr>
<tr><td><code>answer</code></td><td>Kunci: A, B, C, atau D.</td></tr>
<tr><td><code>explanation</code></td><td>Pembahasan: mengapa kunci jawaban benar. Mendukung Markdown sederhana: <code>**tebal**</code>, <code>*miring*</code>, daftar <code>- </code>, kutipan <code>&gt; </code>.</td></tr>
<tr><td><code>fix</code></td><td>Opsional. Perbaikan bagian yang salah (Written Expression), misalnya <code>student</code>.</td></tr>
<tr><td><code>why_a</code> … <code>why_d</code></td><td>Opsional. Mengapa pilihan itu salah. Yang muncul adalah alasan untuk jawaban yang dipilih pengguna. Kolom untuk kunci jawaban dikosongkan.</td></tr>
<tr><td><code>concept</code></td><td>Opsional. Konsep atau pola yang diuji, misalnya <code>Determiner + noun tunggal</code>.</td></tr>
</tbody></table></div>
<p class="small">Contoh Written Expression: <code>The {A|scientists} who {B|studies} volcanoes {C|are called} {D|volcanologists}.</code> dengan answer <code>B</code>.</p>`;

/* ---------- Suara ---------- */
function listeningLines() {
  const m = new Map(), add = (r, t) => { t = String(t).replace(/\s+/g, ' ').trim(); if (t) m.set(r + '|' + t, [r, t]); };
  const gs = new Set();
  BANK.qs.filter(isL).forEach(q => {
    if (q.part === 'LA' || !q.group) parseScript(q.content).forEach(s => add(s.role, s.text)); else gs.add(q.group);
    add('N', q.question);
  });
  gs.forEach(id => parseScript(BANK.groups[id].content).forEach(s => add(s.role, s.text)));
  return [...m.values()];
}
function vVoice() {
  const c = TTS.cfg(), lines = listeningLines(), have = AUDIO.n ? lines.filter(([r, t]) => AUDIO.url(r, t)).length : 0, vs = AUDIO.voices || {};
  app.innerHTML = `
  <h1>Suara listening</h1>
  <p class="lead">Listening memakai rekaman suara neural yang natural, dibuat sebelumnya dengan <code>tools/generate_audio.py</code>.</p>
  <div class="card" style="margin-top:18px;max-width:720px">
    ${AUDIO.n ? `<p style="margin-top:0"><b>${have} dari ${lines.length}</b> kalimat listening di bank soal ini sudah direkam.
      Pria: <b>${esc(AUDIO.label(vs.M))}</b>, wanita: <b>${esc(AUDIO.label(vs.W))}</b>, narator: <b>${esc(AUDIO.label(vs.N))}</b>.</p>
      ${have < lines.length ? `<p class="small muted">${lines.length - have} kalimat belum direkam (biasanya soal baru dari Google Sheets atau impor). Soal itu menampilkan transkrip sampai audionya dibuat lewat GitHub Actions atau <code>tools/generate_audio.py</code>.</p>` : ''}`
    : `<p class="msg err" style="margin-top:0">Belum ada rekaman audio. Listening hanya menampilkan transkrip. Buat audio dengan <code>python tools/generate_audio.py</code> atau GitHub Actions (lihat README).</p>`}
    <div class="field"><label class="f" for="rt">Kecepatan bicara: <span id="rtv">${c.rate.toFixed(2)}x</span></label><input type="range" id="rt" min="0.7" max="1.3" step="0.05" value="${c.rate}"><div class="small muted">Tes asli memakai kecepatan normal (1.0x). Turunkan ke 0.85x jika masih sulit.</div></div>
    <div class="field"><label class="f" for="gp">Waktu menjawab di mode realistis (detik)</label><input type="number" id="gp" min="5" max="30" value="${c.gap}" style="max-width:120px"></div>
    ${AUDIO.n ? `<div class="row"><button class="btn" id="demo">Putar contoh percakapan</button>${['W', 'M', 'N'].map(r => `<button class="btn ghost" data-t="${r}">Tes ${({ W: 'wanita', M: 'pria', N: 'narator' })[r]}</button>`).join('')}</div><p id="vmsg" class="small muted"></p>` : ''}
  </div>`;
  const set = (k, v) => { const x = TTS.cfg(); x[k] = v; store.set('voice', x); };
  $('#rt').oninput = e => { set('rate', +e.target.value); $('#rtv').textContent = (+e.target.value).toFixed(2) + 'x'; };
  $('#gp').onchange = e => set('gap', Math.min(30, Math.max(5, +e.target.value || 12)));
  const say = async segs => { const r = await TTS.speak(segs); const m = $('#vmsg'); if (m) m.textContent = r === false ? 'Rekaman contoh ini belum tersedia.' : ''; };
  // Teks contoh ini juga dibuat klipnya oleh tools/generate_audio.py (FIXED).
  const lines2 = { W: 'Hi, this is the woman\'s voice for the listening section.', M: 'Hello, this is the man\'s voice for the listening section.', N: 'What does the man mean?' };
  $$('[data-t]').forEach(b => b.onclick = () => say([{ role: b.dataset.t, text: lines2[b.dataset.t] }]));
  const d = $('#demo'); if (d) d.onclick = () => say([...parseScript("W: Would you mind turning down the music? I'm trying to study.\nM: Not at all."), { role: 'N', text: 'What will the man probably do?', pause: 900 }]);
}

/* ---------- keyboard ---------- */
document.addEventListener('keydown', e => {
  if (!S || location.hash !== '#sesi' || !$('#modal').hidden) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  const k = e.key.toUpperCase(), map = { 1: 'A', 2: 'B', 3: 'C', 4: 'D' };
  const opt = 'ABCD'.includes(k) && k.length === 1 ? k : map[k];
  if (opt && !e.ctrlKey && !e.metaKey) { const b = $(`.opt[data-k="${opt}"]`); if (b && !b.disabled) { choose(opt); e.preventDefault(); } }
  else if (e.key === 'ArrowRight') { nextQ(); }
  else if (e.key === 'ArrowLeft' && !S.listenLock && !S.navLock && S.i > 0) { TTS.stop(); S.busy = false; S.i--; vSession(); }
});
window.addEventListener('beforeunload', e => { if (S) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('hashchange', route);
document.addEventListener('pointerdown', () => TTS.unlock(), { once: true, capture: true });
document.addEventListener('keydown', () => TTS.unlock(), { once: true, capture: true });

(async () => {
  try { await Promise.all([loadBank(), AUDIO.init()]); await loadModules(); } catch (e) { BANK.warnings.push('Gagal memuat bank soal: ' + e.message); }
  if (location.hash === '#sesi' || location.hash === '#hasil') history.replaceState(null, '', '#beranda');
  route();
})();
}
