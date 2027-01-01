/* Die EMS-Seite: Energiefluss, Geräte, Statistik, Einrichtung.
   Eingang: element.state = {...}   Ausgang: Ereignis "ems-set" mit { path, value } oder { action, ... } */
{
const TABS = [['home', 'Übersicht', 'M3 11 12 4l9 7v9h-6v-6H9v6H3z'], ['dev', 'Geräte', 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01'], ['stat', 'Statistik', 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6'], ['cfg', 'Einrichtung', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6']];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = x => x.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const W = w => { const a = Math.abs(w); return a < 1000 ? Math.round(a) + ' W' : n1(a / 1000) + ' kW'; };
const clock = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
const CSS = `
:host{display:block;color-scheme:inherit;--bg:light-dark(#eef2f8,#0f141b);--card:light-dark(#fafbfe,#1a212b);--warm:light-dark(#fffaf4,#262420);--soft:light-dark(#edf0f5,#242d39);--line:light-dark(#d9dee7,#323c4a);--ink:light-dark(#121a2b,#f2f5fa);--dim:light-dark(#546072,#a8b3c3);--ok:light-dark(#c9f3c3,#1f4a24);--okt:light-dark(#12351a,#c9f3c3);--buy:light-dark(#d5e4ff,#1f3a68);--buyt:light-dark(#0f2c5c,#d5e4ff);--sh:light-dark(#2b3a5524,#0006);--sun:#ffb400;--grid:light-dark(#0a5cff,#6b9dff);--bat:light-dark(#2f9e25,#4cc93f);--red:light-dark(#d81f1a,#ff6b63);background:var(--bg);color:var(--ink);font:16px/1.45 Figtree,Roboto,system-ui,sans-serif}
:host([theme=dark]){color-scheme:dark}
:host([theme=light]){color-scheme:light}
*{box-sizing:border-box;min-width:0}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(25px,4.6vw,38px);line-height:1.08;font-weight:800;letter-spacing:-.015em;text-wrap:balance}
h2{font-size:20px;font-weight:800;line-height:1.2}
.in{max-width:1240px;margin:auto;padding:0 max(16px,3vw)}
nav{border-bottom:1px solid var(--line)}
nav .in{display:flex;padding-inline:max(4px,2.4vw)}
nav button{flex:1 1 auto;max-width:150px;border:0;background:none;color:var(--dim);padding:9px 2px 8px;font-size:13px;font-weight:600;line-height:1.2;display:grid;justify-items:center;gap:3px;cursor:pointer;border-bottom:3px solid transparent}
nav button[aria-current=page]{color:var(--ink);border-color:var(--bat)}
svg.i{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
button,input,select{font:inherit;color:inherit}
:focus-visible{outline:3px solid var(--grid);outline-offset:2px}
.head{padding-block:22px 16px}
.dim{color:var(--dim)}
.num{font-variant-numeric:tabular-nums}
.home{display:grid;padding-bottom:36px}
svg.ef{display:block;width:100%}
.card{background:var(--card);border:1px solid var(--line);border-radius:24px;padding:20px;box-shadow:0 6px 18px var(--sh)}
.card.ef0{padding:0;overflow:hidden}
.only{max-width:900px;margin:auto;padding-block:20px 36px}
.home>div{display:grid;gap:20px;align-content:start}
@media(max-width:859px){.home>div{display:contents}.day{order:1}}
.home{gap:20px}
.rows>:first-child{border-top:0}
.rows>:last-child{border-bottom:0!important}
.box{fill:var(--card);stroke:var(--line);stroke-width:2.5;filter:drop-shadow(0 7px 8px var(--sh))}
.go{animation:go 1.4s ease-in-out infinite}
.neu{animation:neu .5s ease-out}
@keyframes neu{from{opacity:0}}
@keyframes go{0%{transform:translateY(-9px);opacity:.35}50%{opacity:1}100%{transform:translateY(9px);opacity:.35}}
@media(min-width:860px){.home{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start}}
.rows>*{border-top:1px solid var(--line);padding:12px 0}
.rows>:last-child{border-bottom:1px solid var(--line)}
.r{display:flex;gap:12px;justify-content:space-between;align-items:center}
.r>:first-child{flex:1}
.r b{font-weight:700}
.big{font-size:19px;font-weight:800;white-space:nowrap}
.seg{display:flex;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.seg button{flex:1;border:0;background:none;min-height:44px;padding:0 14px;cursor:pointer;font-weight:600}
.seg button+button{border-left:1px solid var(--line)}
.seg button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.btn{border:1px solid var(--line);background:none;border-radius:12px;min-height:44px;min-width:44px;padding:0 16px;font-weight:600;cursor:pointer}
.btn:disabled{opacity:.3;cursor:default}
.btn.pri{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.r1{grid-column:1/-1;margin:0;padding-top:10px;border-top:1px solid var(--line);font-weight:600}
.r1.bad{color:var(--red)}
.lge{overflow-wrap:anywhere;min-width:0}
.list{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.dev{display:grid;grid-template-columns:auto 52px minmax(0,1fr) auto;gap:12px 14px;align-items:center;padding:14px 16px;transition:transform .16s}
.dev.up{position:relative;z-index:2;transition:none;box-shadow:0 12px 30px var(--sh);border-color:var(--bat)}
.no{width:34px;height:34px;border-radius:50%;background:var(--ok);color:var(--okt);display:grid;place-items:center;font-weight:800}
.di{width:52px;height:52px}
.nm{display:grid}
.nm b{font-size:18px;overflow-wrap:anywhere}
.nm span{color:var(--dim);font-weight:600}
.nm .kw{font-weight:400}
.bl{display:flex;width:100%;justify-content:space-between;align-items:center;gap:12px;border:0;border-top:1px solid var(--line);background:none;padding:12px 0;text-align:start;cursor:pointer}
.bl>span{display:grid}
.bl .num{text-align:right;white-space:nowrap}
.bl .dim{font-size:15px}
.f input[type=date]{-webkit-appearance:none;appearance:none;min-width:0;max-width:100%}
.bfm{padding:4px 0}
.bfm .two{align-items:end}
.f .two label{align-self:end}
.er{color:var(--red);font-weight:600}
.er:empty{display:none}
#pv{flex:none!important}
#pt{flex:1}
.ic{padding:0;width:44px;font-size:20px;flex:none}
svg.ln{display:block;width:100%;margin-top:8px;touch-action:pan-y;cursor:crosshair;border-radius:8px}
svg.ln text{font-size:13px;fill:var(--dim);font-variant-numeric:tabular-nums}
svg.ln *{pointer-events:none}
svg.ln .nc path{fill:none}
.ch>p{margin-top:2px;min-height:23px}
.tl{display:grid;grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:8px;margin-top:10px}
.tl button{display:grid;gap:1px;text-align:start;padding:8px 10px;border:1px solid var(--line);border-radius:14px;background:none;cursor:pointer;min-height:58px}
.tl span{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tl span::before{content:'';display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--c);margin-right:6px}
@media(max-width:480px){.tl button{padding:8px 7px}.tl span{font-size:13px}.tl span::before{width:8px!important;height:8px!important;margin-right:4px!important}}
.tl b{font-size:16px;white-space:nowrap}
.tl button[aria-pressed=false]{opacity:.45;border-style:dashed}
.pan{margin-top:12px}
.pan[hidden]{display:none}
.zb{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}
.ch.max{position:fixed;inset:0;z-index:20;border-radius:0;border:0;display:flex;flex-direction:column;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));overflow:auto}
.ch.max svg.ln{flex:1;min-height:180px}
#st{display:grid;gap:16px}
.kp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.kp .card{display:grid;padding:16px}
.kp b{font-size:clamp(34px,9vw,46px);line-height:1.15;font-weight:800}
.kp .dim{font-size:15px}
.zl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;align-items:center;margin-top:16px}
.zl .r{grid-column:1/-1}
.zl output{min-width:58px;text-align:right;font-weight:700}
.grip{border:0;background:none;color:var(--dim);width:44px;height:52px;display:grid;place-items:center;cursor:grab;touch-action:none;border-radius:12px}
.dev.up .grip{cursor:grabbing}
.ctl{grid-column:1/-1;display:flex;gap:4px}
.ctl .seg{flex:1;margin-right:4px}
.ctl .seg button{padding:0 8px;flex:1 1 auto}
.ar{border:0;background:none;color:var(--dim);width:40px;height:44px;font-size:20px;cursor:pointer;border-radius:12px}
.ar:disabled{opacity:.25;cursor:default}
.bar{height:14px;border-radius:7px;background:var(--soft);position:relative;margin-top:8px}
.bar i{position:absolute;inset:0 auto 0 0;border-radius:7px;background:var(--grid);max-width:100%}
.bar u{position:absolute;top:-5px;bottom:-5px;width:3px;background:var(--red);border-radius:2px}
.pb{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:2px;height:210px;align-items:end;position:relative}
.pb i{background:var(--line);border-radius:3px 3px 0 0}
.pb i.ok{background:var(--bat)}
input[type=number]{appearance:textfield;-moz-appearance:textfield}
input[type=number]::-webkit-inner-spin-button{display:none}
h3{font-size:17px;font-weight:700;margin-top:22px}
nav [hidden]{display:none}
.pb i.now{box-shadow:0 0 0 2px var(--ink)}
.pb hr{position:absolute;left:0;right:0;border:0;border-top:2px dashed var(--ink);margin:0;pointer-events:none}
.key{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;margin-top:10px}
.key span::before{content:"";display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--c);margin-right:7px;vertical-align:-1px}
.f{display:grid;gap:14px;margin-top:12px}
.f label{display:grid;gap:4px;font-weight:600}
.f small{font-weight:400;font-size:14px;color:var(--dim)}
.f input:not(.sw):not([type=range]),.f select{width:100%;min-height:44px;font-size:16px;border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:0 12px}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end}
input[type=range]{width:100%;accent-color:var(--ink);height:32px;margin:0}
section{scroll-margin-top:12px}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
const ICON = {
      wallbox: `<rect x="14" y="4" width="58" height="82" rx="13" fill="url(#gi)" stroke="#a9b2c3" stroke-width="4"/><path d="M47 18 32 42H42L38 60 56 35H46Z" fill="#35a82a" stroke="#35a82a" stroke-width="2" stroke-linejoin="round"/><rect x="30" y="69" width="26" height="8" rx="4" fill="#333c49"/><path d="M72 64H80Q90 64 90 54V38" fill="none" stroke="light-dark(#3a4350,#aab4c2)" stroke-width="6" stroke-linecap="round"/><path d="M81 20H99V32Q99 40 90 40 81 40 81 32ZM86 12v9M94 12v9" fill="light-dark(#3a4350,#aab4c2)" stroke="light-dark(#3a4350,#aab4c2)" stroke-width="4" stroke-linecap="round"/>`,
      switch: `<rect x="8" y="8" width="84" height="84" rx="20" fill="url(#gi)" stroke="#a9b2c3" stroke-width="4"/><circle cx="50" cy="50" r="29" fill="#dfe4ed" stroke="#a9b2c3" stroke-width="3"/><circle cx="38" cy="50" r="5" fill="#333c49"/><circle cx="62" cy="50" r="5" fill="#333c49"/>`,
      rest: `<path d="M50 4A33 33 0 0 1 69 64Q65 68 65 74H35Q35 68 31 64A33 33 0 0 1 50 4Z" fill="url(#gs)"/><path d="M41 74V52L34 42M59 74V52L66 42M41 52H59" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M37 82H63M42 92H58" stroke="light-dark(#3a4350,#aab4c2)" stroke-width="7" stroke-linecap="round"/>` };
const MIN = m => m <= 1 ? 'gleich' : `in ${Math.ceil(m)} Minuten`;
const BAT = (seg, low) => `<rect x="29" y="0" width="30" height="14" rx="5" fill="light-dark(#3a4350,#aab4c2)"/><rect x="4" y="10" width="80" height="130" rx="15" fill="var(--card)" stroke="light-dark(#262e3a,#aab4c2)" stroke-width="8"/>${[0, 1, 2, 3, 4].map(i => i < seg ? `<rect x="14" y="${110 - i * 22}" width="60" height="19" rx="3" fill="${low ? '#f08a1d' : 'url(#gg)'}"/>` : '').join('')}`;
const lg = (id, a, b) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const GRAD = `<defs>${lg('gg', '#5fcb39', '#3fae24')}${lg('gb', '#5c97ff', '#2f6fe4')}${lg('gp', '#2f8fe0', '#1558b0')}${lg('gs', '#ffcf3a', '#f9ab10')}${lg('gw', '#fffdf8', '#f3e8d8')}${lg('gi', '#ffffff', '#e6eaf2')}${lg('gh', '#ff8a4c', '#e2452c')}</defs>`;
const HUE = ['light-dark(#d4501e,#ff8a5c)', 'light-dark(#1f6fe5,#6ba5ff)', 'light-dark(#8b3fd9,#b98bff)', 'light-dark(#0b8f9c,#3fd0dc)', 'light-dark(#b3187a,#ff7ac6)', 'light-dark(#6b7a00,#c2d13a)'];
const CH = ['e', 'b', 'v', 'q'];
// Summen über mehrere Tage in kWh und Euro
const totals = days => {
  const t = { pv: 0, use: 0, sun: 0, bat: 0, imp: 0, feed: 0, dev: {}, buy: 0, sell: 0, without: 0 };
  for (const d of days) for (const x of d.h) { for (const k of ['pv', 'use', 'sun', 'bat', 'imp', 'feed']) t[k] += x[k]; for (const k in x.dev) t.dev[k] = (t.dev[k] || 0) + x.dev[k]; t.buy += x.b || 0; t.sell += x.s || 0; t.without += x.w || 0; }
  t.self = t.use > .05 ? Math.max(0, 1 - t.imp / t.use) : null; t.own = t.pv > .05 ? Math.max(0, 1 - t.feed / t.pv) : null; t.saved = t.without - t.buy + t.sell; return t;
};
// Eingetragene Rechnungen eines Jahres, tageweise aufgeteilt, wenn sie über den Jahreswechsel gehen
const yearCosts = (bills, year, all) => {
  const day = x => Date.parse(x) / 864e5, a = `${year}-01-01`, z = `${year}-12-31`, t = { list: [] };
  for (const k of ['buy', 'sell']) {
    const u = t[k] = { eur: 0, kwh: 0, days: 0, n: 0 }, hit = new Set();
    for (const b of bills) { const f = b.from < a ? a : b.from, e = b.to > z ? z : b.to; if (b.kind !== k || f > e) continue; const n = day(e) - day(f) + 1, q = n / (day(b.to) - day(b.from) + 1); u.n++; u.days += n; u.eur += b.eur * q; u.kwh += (b.kwh || 0) * q; t.list.push({ ...b, part: q }); for (const d of all) if (d.date >= f && d.date <= e) hit.add(d); }
    u.calc = totals([...hit])[k]; u.seen = hit.size;
  }
  t.list.sort((x, y) => x.from < y.from ? 1 : x.from > y.from ? -1 : x.kind < y.kind ? -1 : 1); return t;
};
// Verluste: vom Sensor, sonst errechnet. Das geht nur, wenn der Hausverbrauch selbst gemessen wird
const lossMode = s => { const day = s.stat === 'calc' ? {} : s.day; return { power: s.loss ? 'sensor' : s.house ? 'calc' : '', sum: s.loss || day.loss ? 'sensor' : s.house || day.use ? 'calc' : '' }; };
class EMSPanel extends HTMLElement {
  constructor() {
    super(); this.view = 'home'; this.per = 'day'; this.bf = ''; this.yr = 0; this.zm = {}; this.hid = new Set(); this.cur = null; this.big = ''; this.off = 0; this.bar = -1; this.key = '';
    const r = this.attachShadow({ mode: 'open' });
    r.innerHTML = `<style>${CSS}</style><nav aria-label="EMS"><div class="in">${TABS.map(([k, t, p]) => `<button data-v="${k}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>${t}</button>`).join('')}</div></nav><main class="in"></main>`;
    this.main = r.querySelector('main');
    r.addEventListener('click', e => this.click(e));
    r.addEventListener('change', e => this.change(e));
    r.addEventListener('toggle', e => { const i = e.target.dataset?.d; if (i) { this.op ||= new Set(); e.target.open ? this.op.add(i) : this.op.delete(i); } }, true);
    r.addEventListener('submit', e => { e.preventDefault(); this.saveBill(e.target); });
    r.addEventListener('pointerdown', e => { this.drag(e); this.touch(e); });
    r.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.big) { this.big = ''; this.render(); return; }
      const ch = e.target.closest?.('[data-ch]'), m = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (ch && m) { e.preventDefault(); const q = this.per === 'day' ? m * (ch.dataset.ch === 'q' ? 3 : 1) : m / 5; this.cur = Math.min(this.dom - .001, Math.max(0, (this.cur ?? this.dom / 2) + q)); this.lines(); return; }
      const h = e.target.closest?.('[data-grip]'), v = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (h && v) { e.preventDefault(); this.send({ action: 'move', id: h.closest('li').dataset.id, value: v }); } });
    r.addEventListener('input', e => { const pk = e.target.dataset.pan; if (pk) { const [a, b] = this.zm[pk] || [0, this.dom]; this.view2(pk, e.target.value / 1000 * (this.dom - (b - a)), b - a); this.line(pk); return; } const o = e.target.nextElementSibling; if (e.target.type === 'range' && o?.tagName === 'OUTPUT') o.textContent = e.target.value + e.target.dataset.u; });
    this.ro = new ResizeObserver(() => this.S && (this.view === 'home' ? this.flow() : this.view === 'stat' && this.u_stat(this.S))); this.ro.observe(this.main);
  }
  set state(s) { this.S = s; this.render(); }
  $(q) { return this.shadowRoot.querySelector(q); }
  t(q, v) { const e = this.$(q); if (e && e.textContent !== v) e.textContent = v; }
  send(d) { this.dispatchEvent(new CustomEvent('ems-set', { detail: d, bubbles: true, composed: true })); }
  click(e) {
    const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
    if (D.v) { this.view = D.v; this.big = ''; this.render(); }
    else if ('bill' in D) { this.bf = D.bill; this.render(); this.$('.bfm select')?.focus({ preventScroll: true }); this.$('.bfm')?.scrollIntoView({ block: 'nearest' }); }
    else if (D.yr) { this.yr = (this.yr || +this.S.today.date.slice(0, 4)) + +D.yr; this.bf = ''; this.render(); }
    else if (D.bdel) { this.bf = ''; this.send({ path: 'bills', value: this.S.cfg.bills.filter(x => x.id !== D.bdel) }); }
    else if (D.zoom) { const [k, m] = D.zoom.split(':'); this.zoom(k, m); }
    else if (D.hide) { this.hid.has(D.hide) ? this.hid.delete(D.hide) : this.hid.add(D.hide); this.line(D.hide[0]); }
    else if (D.big) { this.big = this.big === D.big ? '' : D.big; this.render(); this.$(`[data-big="${D.big}"]`)?.focus({ preventScroll: true }); }
    else if (D.per) { this.per = D.per; this.off = 0; this.bar = -1; this.cur = null; this.zm = {}; this.big = ''; this.render(); }
    else if (D.off) { this.off += +D.off; this.bar = -1; this.cur = null; this.zm = {}; this.render(); }
    else if (D.b) { this.bar = this.bar === +D.b ? -1 : +D.b; this.render(); this.$(`[data-b="${D.b}"]`)?.focus({ preventScroll: true }); }
    else if (D.act) this.send({ action: D.act, id: D.id, value: D.val });
    else if (D.path) this.send({ path: D.path, value: isNaN(D.val) ? D.val : +D.val });
  }
  change(e) {
    const i = e.target; if (i.name === 'month' && i.value) { const o = i.selectedOptions[0].dataset; i.form.elements.from.value = o.a; i.form.elements.to.value = o.z; } else if (i.form && (i.name === 'from' || i.name === 'to')) i.form.elements.month.value = [...i.form.elements.month.options].find(o => o.dataset.a === i.form.elements.from.value && o.dataset.z === i.form.elements.to.value)?.value || '';
    if (!i.dataset.path) return;
    let v = i.type === 'checkbox' ? i.checked : i.type === 'number' || i.type === 'range' || i.dataset.n ? +i.value : i.value.trim();
    if (i.type === 'number') { v = Math.min(+i.max, Math.max(+i.min, Number.isFinite(v) && i.value !== '' ? v : Math.max(0, +i.min))); i.value = v; }
    if (v === '') return; this.send({ path: i.dataset.path, value: v });
  }
  render() {
    const S = this.S; if (!S) return;
    // Aufbau nur bei geänderter Einstellung, sonst nur Werte tauschen
    const key = this.view + '|' + this.per + this.off + this.bf + '|' + this.yr + '|' + JSON.stringify(S.cfg);
    if (key !== this.key) {
      const a = this.shadowRoot.activeElement, f = a?.dataset.f || a?.dataset.path && `${a.dataset.path}|${a.dataset.val || ''}`;
      this.key = key; this.main.innerHTML = this['v_' + this.view](S);
      this.shadowRoot.querySelectorAll('nav button').forEach(b => b.dataset.v === this.view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
      if (f) [...this.main.querySelectorAll('[data-path],[data-f]')].find(x => (x.dataset.f || `${x.dataset.path}|${x.dataset.val || ''}`) === f)?.focus({ preventScroll: true });
    }
    this['u_' + this.view]?.(S);
  }

  // Übersicht: nur der Energiefluss
  v_home() { return `<div class="only"><div class="card ef0"><svg class="ef" role="img" aria-label="Energiefluss von den Quellen zu den Verbrauchern"></svg></div></div>`; }
  u_home() { this.flow(); }
  // Energiefluss: Aufbau nur bei geändertem Zustand, sonst nur Zahlen tauschen (Animation läuft durch)
  flow() {
    const S = this.S, s = this.$('svg.ef'), { out, rt, cfg: c, own } = S, w = s?.clientWidth; if (!w) return;
    const no = !S.valid, bat = c.devices.find(x => x.type === 'battery'), pb = bat ? out[bat.id].power : 0, soc = bat ? rt[bat.id].soc : 0;
    const dev = c.devices.reduce((q, x) => q + (x === bat ? 0 : out[x.id].power), 0), all = Math.max(S.house, dev), on = p => !no && Math.abs(p) > 20;
    const kw = p => no ? '–' : (Math.abs(p) / 1000).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' kW';
    const st = { small: w < 520, pv: on(S.pv), grid: on(S.grid) ? Math.sign(S.grid) : 0, bat: on(pb) ? Math.sign(pb) : 0, has: !!bat, sun: c.sensors.pv.length > 0, no, seg: Math.ceil(soc / 20), low: soc < 20, kids: [] };
    // Laufende geregelte Geräte zweigen nach dem Hausverbrauch ab, die Differenz sind andere Verbraucher
    if (!no) st.kids = c.devices.filter(x => x !== bat && out[x.id].power > 20).map(x => [x.id, x.type, x.name]);
    if (!no) st.kids.push(...c.loads.filter(x => x.meter && own[x.id] > 20).map(x => [x.id, 'switch', x.name]));
    if (st.kids.length) st.kids.push(['rest', 'rest', 'Andere Verbraucher']);
    const sig = JSON.stringify(st); if (s._sig !== sig) { s._sig = sig; this.build(s, st); }
    const V = { pv: kw(S.pv), grid: kw(S.grid), bat: kw(pb), soc: Math.round(soc) + ' %', house: kw(all), rest: kw(all - dev - c.loads.reduce((q, x) => q + (x.meter && own[x.id] > 20 ? own[x.id] : 0), 0)) };
    for (const [id] of st.kids) if (id !== 'rest') V[id] = kw(own[id] ?? out[id].power);
    s.querySelectorAll('[data-k]').forEach(e => { if (e.textContent !== V[e.dataset.k]) e.textContent = V[e.dataset.k]; });
  }
  build(s, st) {
    const S = st.small, box = (x, y, w, h, f) => `<rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="${S ? 34 : 44}" ${f ? 'style="fill:var(--warm)"' : ''}/>`;
    const T = (x, y, z, k, t, o = '') => `<text x="${x}" y="${y}" font-size="${z}" font-weight="${k === 1 ? 600 : 800}" fill="var(--ink)" ${k !== 1 ? `class="num" data-k="${k}"` : ''} ${o}>${t}</text>`;
    const bar = (x, y, h) => `<path d="M${x} ${y}v${h}" stroke="var(--line)" stroke-width="4" stroke-linecap="round"/>`;
    const pill = (cx, y, t, blue) => { const z = S ? 26 : 30, W = t.length * z * .56 + (S ? 26 : 44), h = S ? 42 : 52; return `<rect x="${cx - W / 2}" y="${y}" width="${W}" height="${h}" rx="${h / 2}" fill="var(--${blue ? 'buy' : 'ok'})"/><text x="${cx}" y="${y + h * .69}" font-size="${z}" font-weight="600" text-anchor="middle" fill="var(--${blue ? 'buyt' : 'okt'})">${t}</text>`; };
    const at = (x, y, k, g) => `<g transform="translate(${x} ${y}) scale(${k})">${g}</g>`;
    const col = (a, blue) => a ? `url(#${blue ? 'gb' : 'gg'})` : 'var(--line)';
    const chev = (x, y, rot, a) => a ? `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${S ? .85 : 1})"><path class="go" d="M-14-14Q-14-17-11-16L0-10 11-16Q14-17 14-14L3 11Q0 16-3 11Z" fill="#fff"/></g>` : '';
    const cv = (x, y1, y2, a) => { const h = S ? 17 : 21; return `<path d="M${x - h} ${y1}H${x + h}V${y2 - 16}q0 4-4 7l-${h - 9} 7q-5 4-10 0l-${h - 9}-7q-4-3-4-7Z" fill="${col(a)}"/>` + chev(x, (y1 + y2) / 2 - 4, 0, a); };
    const ch = (xc, xw, y, a, rot, blue) => { const q = Math.sign(xw - xc), h = S ? 16 : 20, f = S ? 22 : 30; return `<path d="M${xc} ${y - h * 2}Q${xc + q * 5} ${y - h} ${xc + q * f} ${y - h}H${xw}V${y + h}H${xc + q * f}Q${xc + q * 5} ${y + h} ${xc} ${y + h * 2}Z" fill="${col(a, blue)}"/>` + chev((xc + xw) / 2 + q * (S ? 4 : 10), y, rot, a); };
    const lx = (y, i) => 23 - (y - 64) * .38 + i * (92 + (y - 64) * .76) / 3, cell = (y1, y2, i) => `<path d="M${lx(y1, i) + 2} ${y1}L${lx(y1, i + 1) - 2} ${y1} ${lx(y2, i + 1) - 2} ${y2} ${lx(y2, i) + 2} ${y2}Z" fill="url(#gp)" stroke="url(#gp)" stroke-width="3" stroke-linejoin="round"/>`;
    const I = {
      pv: `<g stroke="#fbb90f" stroke-width="8" stroke-linecap="round">${[-180, -135, -90, -45, 0].map(a => { const c = Math.cos(a * Math.PI / 180), n = Math.sin(a * Math.PI / 180); return `<path d="M${93 + c * 35} ${46 + n * 35}L${93 + c * 43} ${46 + n * 43}"/>`; }).join('')}</g><circle cx="93" cy="46" r="25" fill="url(#gs)"/><path d="M21 59H117L144 128H-6Z" fill="var(--warm)"/>${[0, 1, 2].map(i => cell(66, 89, i) + cell(97, 121, i)).join('')}`,
      net: `<path d="M44 3 30 62 13 125M44 3 58 62 75 125M6 42 44 18 82 42ZM2 76 32 56H56L86 76ZM33 46 62 76M55 46 26 76M26 76 70 108M62 76 18 108M6 42v8M82 42v8M2 76v8M86 76v8" fill="none" stroke="light-dark(#59626f,#aab4c2)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
      bat: BAT(st.seg, st.low),
      home: `<g fill="url(#gg)"><circle cx="30" cy="92" r="16"/><rect y="94" width="60" height="23" rx="11"/><circle cx="162" cy="92" r="16"/><rect x="126" y="94" width="60" height="23" rx="11"/></g><rect x="127" y="7" width="21" height="40" rx="3" fill="#3d4654"/><path d="M39 52 96 10 152 52V117H39Z" fill="url(#gw)"/><path d="M34 54 96 9 157 54" fill="none" stroke="#3d4654" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><g fill="#fcb90c"><rect x="76" y="54" width="18" height="18" rx="2"/><rect x="98" y="54" width="18" height="18" rx="2"/><rect x="76" y="76" width="18" height="18" rx="2"/><rect x="98" y="76" width="18" height="18" rx="2"/></g>`,
      inv: `<g fill="#3a4350"><rect x="31" y="176" width="40" height="16" rx="5"/><rect x="117" y="176" width="40" height="16" rx="5"/></g><rect x="2" y="2" width="184" height="178" rx="24" fill="url(#gi)" stroke="#a9b2c3" stroke-width="4"/><g fill="#a9b2c3"><circle cx="22" cy="25" r="4.5"/><circle cx="166" cy="25" r="4.5"/><circle cx="22" cy="157" r="4.5"/><circle cx="166" cy="157" r="4.5"/></g><path d="M100 41 77 75H92L87 99 111 65H96Z" fill="#35a82a" stroke="#35a82a" stroke-width="3" stroke-linejoin="round"/><rect x="54" y="128" width="80" height="27" rx="7" fill="#333c49"/><g fill="${st.no ? '#ff6b5e' : '#6fe052'}"><circle cx="76" cy="141" r="5"/><circle cx="94" cy="141" r="5"/><circle cx="112" cy="141" r="5"/></g>` };
    Object.assign(I, ICON);
    // Abzweige: Stamm in der Mitte, Karten links und rechts, eine ungerade letzte Karte mittig
    const K = st.kids, n = K.length, G = '#4dbb2d', g0 = S ? { cx: 380, top: 804, y: 836, h: 124, p: 148, l: 16, r: 424, w: 320, t: 17 } : { cx: 724, top: 1028, y: 1072, h: 150, p: 180, l: 47, r: 804, w: 598, t: 21 };
    const lines = t => { const mx = S ? 14 : 20, L = ['']; for (const q of t.split(' ')) { const u = L.at(-1); if (u && (u + ' ' + q).length > mx) L.push(q); else L[L.length - 1] = u ? u + ' ' + q : q; } return (S ? L.slice(0, 2) : [t]).map(u => esc(u.length > mx ? u.slice(0, mx - 1) + '…' : u)); };
    let tree = '', cards = '', bottom = S ? 822 : 1058;
    K.forEach(([id, type, name], i) => {
      const y = g0.y + (i >> 1) * g0.p, my = y + g0.h / 2, alone = i === n - 1 && n % 2, left = !(i % 2), x = alone ? g0.cx - g0.w / 2 : left ? g0.l : g0.r, L = lines(name);
      cards += `<g class="${(s._ids || []).includes(id) ? '' : 'neu'}">` + box(x, y, g0.w, g0.h) + (S ? at(x + 16, y + 26, .72, I[type]) : at(x + 48, y + 25, 1, I[type]) + bar(x + 180, y + 26, 98))
        + (S ? L.map((t, j) => T(x + 102, y + (L.length > 1 ? 38 + j * 28 : 52), 26, 1, t)).join('') + T(x + 102, y + (L.length > 1 ? 104 : 94), 35, id, '') : T(x + 212, y + 62, 38, 1, L[0]) + T(x + 212, y + 118, 47, id, '')) + '</g>';
      if (!alone) { const e = left ? x + g0.w : x, q = left ? 1 : -1, h = S ? 13 : 17, f = S ? 15 : 24; tree += `<path d="M${e} ${my - h * 2}Q${e + q * 4} ${my - h} ${e + q * f} ${my - h}H${g0.cx}V${my + h}H${e + q * f}Q${e + q * 4} ${my + h} ${e} ${my + h * 2}Z" fill="${G}"/>` + chev((e + g0.cx - q * g0.t) / 2, my, left ? 90 : -90, 1); }
      bottom = y + g0.h + (S ? 18 : 30);
    });
    if (n) { const lr = (n - 1) >> 1, y = g0.y + lr * g0.p, h = g0.t;
      tree = (n % 2 ? `<path d="M${g0.cx - h} ${g0.top}H${g0.cx + h}V${y + 3}q0 4-4 7l-${h - 9} 7q-5 4-10 0l-${h - 9}-7q-4-3-4-7Z" fill="${G}"/>` : `<path d="M${g0.cx - h} ${g0.top}H${g0.cx + h}V${y + g0.h / 2 + (S ? 13 : 17)}H${g0.cx - h}Z" fill="${G}"/>`) + tree; }
    s._ids = K.map(k => k[0]);
    const nt = st.grid > 0 ? 'Bezug' : st.grid < 0 ? 'Einspeisung' : st.no ? 'Kein Wert' : 'Ruht', bt = st.bat > 0 ? 'Lädt' : st.bat < 0 ? 'Entlädt' : st.no ? 'Kein Wert' : 'Ruht', buy = st.grid > 0;
    const head = (x, y, z) => `<rect x="${x}" y="${y}" width="${z}" height="${z * .9}" rx="${z * .25}" fill="var(--ok)"/><g transform="translate(${x + z / 2 - 94 * z / 90} ${y + z * .45 - 70 * z / 90}) scale(${z / 90})"><path d="M100 41 77 75H92L87 99 111 65H96Z" fill="#2f9e25" stroke="#2f9e25" stroke-width="3" stroke-linejoin="round"/></g>`;
    const mid = 'text-anchor="middle"';
    const dy = st.sun ? 0 : S ? 224 : 270; // ohne PV rückt alles nach oben
    s.setAttribute('viewBox', S ? `0 ${dy} 760 ${bottom - dy}` : `20 ${28 + dy} 1408 ${bottom - 28 - dy}`);
    s.innerHTML = GRAD + cards + tree + (S ?
      head(24, 24 + dy, 62) + T(104, 66 + dy, 38, 1, 'Energiefluss') +
      (st.sun ? box(150, 112, 460, 144, 1) + at(182, 132, .82, I.pv) + bar(322, 138, 92) + T(346, 170, 28, 1, 'Photovoltaik') + T(346, 218, 42, 'pv', '') : '') +
      box(16, 336, 206, 262) + at(80, 350, .72, I.net) + T(119, 478, 28, 1, 'Netz', mid) + T(119, 520, 37, 'grid', '', mid) + pill(119, 540, nt, buy) +
      box(274, 336, 212, 262) + at(310, 358, .75, I.inv) + T(380, 556, 27, 1, 'Wechselrichter', mid) +
      (st.has ? box(538, 336, 206, 262) + at(560, 352, .66, I.bat) + T(630, 412, 34, 'soc', '') + T(641, 478, 28, 1, 'Batterie', mid) + T(641, 520, 37, 'bat', '', mid) + pill(641, 540, bt) : '') +
      box(150, 660, 460, 144) + at(172, 682, .78, I.home) + bar(334, 686, 92) + T(356, 718, 28, 1, 'Hausverbrauch') + T(356, 766, 42, 'house', '') +
      (st.sun ? cv(380, 256, 350, st.pv) : '') + cv(380, 598, 676, !st.no) + ch(222, 274, 467, st.grid, st.grid > 0 ? -90 : 90, buy) + (st.has ? ch(538, 486, 467, st.bat, st.bat < 0 ? 90 : -90) : '')
      :
      head(65, 58 + dy, 87) + T(187, 113 + dy, 52, 1, 'Energiefluss') +
      (st.sun ? box(440, 160, 567, 185, 1) + at(490, 180, 1, I.pv) + bar(665, 195, 107) + T(698, 223, 39, 1, 'Photovoltaik') + T(698, 292, 57, 'pv', '') : '') +
      box(47, 459, 391, 270) + at(86, 497, 1, I.net) + bar(200, 504, 101) + T(228, 531, 38, 1, 'Netz') + T(228, 592, 42, 'grid', '') + pill(297, 634, nt, buy) +
      box(536, 435, 376, 315) + at(630, 467, 1, I.inv) + T(724, 708, 40, 1, 'Wechselrichter', mid) +
      (st.has ? box(1011, 459, 391, 270) + at(1058, 504, 1, I.bat) + bar(1181, 498, 142) + T(1211, 520, 38, 1, 'Batterie') + T(1211, 576, 47, 'soc', '') + T(1211, 631, 45, 'bat', '') + pill(1284, 652, bt) : '') +
      box(441, 838, 566, 190) + at(474, 873, 1, I.home) + bar(677, 875, 115) + T(705, 907, 38, 1, 'Hausverbrauch') + T(705, 976, 57, 'house', '') +
      (st.sun ? cv(724, 345, 465, st.pv) : '') + cv(724, 750, 859, !st.no) + ch(438, 536, 592, st.grid, st.grid > 0 ? -90 : 90, buy) + (st.has ? ch(1011, 912, 592, st.bat, st.bat < 0 ? 90 : -90) : ''));
  }
  // Geräte: Reihenfolge und Betriebsart, sonst nichts
  v_dev({ cfg: c }) {
    const D = c.devices.filter(d => d.type !== 'battery'), N = D.length, K = c.devices.filter(d => d.type === 'battery');
    return `<div class="only"><h1>Geräte</h1><p class="dim" style="margin:6px 0 18px">${N ? 'Wird eingespeist, geht zuerst Nummer 1 ein, dann das nächste. Kommt Strom aus Netz oder Akku, geht das unterste zuerst aus.' : 'Noch keine Geräte. Du legst sie unter „Einstellungen“, „Geräte und Dienste“, „EMS“ an.'}</p>${N ? '<div class="card r" style="margin-bottom:14px"><span><b>Überschuss jetzt</b><br><span class="dim">Einspeisung ins Netz</span></span><b class="num" id="su"></b></div>' : ''}${N && c.sensors.forecast && c.akku ? '<div class="card" style="margin-bottom:14px"><b id="ah"></b><br><span class="dim" id="an"></span></div>' : ''}<ol class="list">${D.map((d, i) => `<li class="card dev" data-id="${d.id}"><b class="no num">${i + 1}</b><svg class="di" viewBox="-2 -2 104 104" aria-hidden="true">${GRAD}${ICON[d.type]}</svg><div class="nm"><b>${esc(d.name)}</b><span class="num" id="p-${d.id}"></span><span class="num kw" id="k-${d.id}"></span></div><button class="grip" data-grip aria-label="${esc(d.name)} verschieben, auch mit Pfeiltasten" data-f="g${d.id}"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg></button><p class="r1" id="r-${d.id}"></p>
<div class="ctl"><div class="seg" role="group" aria-label="Betriebsart ${esc(d.name)}">${[['auto', 'Automatik'], ['on', 'Ein'], ['off', 'Aus']].map(([k, t]) => `<button data-path="devices.${d.id}.mode" data-val="${k}" aria-pressed="${d.mode === k}">${t}</button>`).join('')}</div><button class="ar" data-act="move" data-id="${d.id}" data-val="-1" data-f="u${d.id}" aria-label="${esc(d.name)} nach oben" ${i ? '' : 'disabled'}>↑</button><button class="ar" data-act="move" data-id="${d.id}" data-val="1" data-f="n${d.id}" aria-label="${esc(d.name)} nach unten" ${i < N - 1 ? '' : 'disabled'}>↓</button></div></li>`).join('')}</ol>${K.length + c.loads.length ? `<h2 style="margin-top:28px">Nur Anzeige</h2><p class="dim" style="margin:4px 0 12px">Steuert das EMS nicht. ${c.sensors.forecast && c.akku ? 'Der Akku lädt vor den Geräten, außer er wird heute sicher voll.' : 'Der Akku lädt immer vor den Geräten.'}</p><div class="card rows">${K.map(l => `<div class="r"><b>${esc(l.name)}</b><span class="num" id="p-${l.id}"></span></div>`).join('')}${c.loads.map(l => `<div class="r"><b>${esc(l.name)}</b><span class="num" style="text-align:end"><span id="p-${l.id}"></span><br><span class="dim" id="k-${l.id}"></span></span></div>`).join('')}</div>` : ''}<div id="lg"></div></div>`;
  }
  u_dev({ cfg: c, out, rt, own, today, valid, surplus, free = surplus, ahead, ctl, log = [] }) {
    const E = totals([today]).dev, kwh = id => 'Heute ' + n1(E[id] || 0) + ' kWh'; if (this.$('#su')) this.t('#su', valid ? W(surplus) : 'keine Messwerte');
    if (this.$('#ah')) { const a = ahead; this.t('#ah', !a ? 'Vorhersage liefert gerade nichts' : a.rest < .1 ? 'Heute kommt keine Sonne mehr' : !a.sure ? 'Der Akku geht vor, bis die Sonne da ist' : a.on ? 'Der Akku wird heute voll, Geräte dürfen vorher laufen' : 'Heute geht der Akku vor'); this.t('#an', !a ? 'Solange geht der Akku vor.' : a.rest < .1 ? 'Der Akku geht vor.' : `Vorhersage ${n1(a.rest)} kWh, ${a.sure ? `davon zählen ${Math.round(a.part * 100)} %` : 'noch nicht geprüft'}. Der Akku braucht noch ${n1(a.need)}, das Haus etwa ${n1(a.use)} kWh.`); }
    for (const l of c.loads) { this.t('#p-' + l.id, !l.meter ? 'Keine Leistungsanzeige' : !valid ? 'Kein Wert' : own[l.id] > 20 ? W(own[l.id]) : 'Aus'); this.t('#k-' + l.id, kwh(l.id)); }
    for (const x of c.devices) {
      const i = x.id, o = out[i], q = ctl[i], run = Math.abs(o.power) > 20, wb = x.type === 'wallbox';
      if (x.type === 'battery') { this.t('#p-' + i, `${run ? (o.power > 0 ? 'Lädt ' : 'Entlädt ') + W(o.power) : 'Ruht'} · ${Math.round(rt[i].soc)} %`); continue; }
      const on = wb ? 'Freigegeben' : 'Eingeschaltet', bad = q?.why || (x.mode !== 'off' && q?.msg) || '';
      this.t('#p-' + i, run ? W(o.power) : !wb ? 'Aus' : o.known ? 'Lädt nicht' : ''); this.t('#k-' + i, kwh(i));
      this.t('#r-' + i, bad || (!q ? 'Wartet auf Messwerte'
        : x.mode === 'off' ? (run ? 'Steht auf Aus, läuft aber gerade' : wb ? 'Gesperrt' : 'Ausgeschaltet')
        : x.mode === 'on' ? on + ', von Hand'
        : !valid ? 'Wartet auf Messwerte'
        : wb && !rt[i].connected ? 'Kein Auto angesteckt'
        : o.src === 'full' ? 'Nimmt gerade nichts ab, die anderen sind dran'
        : o.src === 'hold' ? `${on}, der Überschuss fehlt, geht ${q.wait != null ? MIN(q.wait) : 'bald'} aus`
        : o.plan > 0 ? on + ', mit Überschuss'
        : !wb && x.hours < 24 && rt[i].run >= x.hours * 60 ? `Fertig für heute, ${x.hours} h gelaufen`
        : q.wait != null ? `Überschuss reicht, geht ${MIN(q.wait)} ein`
        : free >= q.need ? 'Wartet, die Geräte darüber sind zuerst dran' : `Wartet, braucht ${W(q.need)} ${ahead?.on ? 'Sonnenstrom übrig' : 'Einspeisung'}`));
      this.$('#r-' + i).classList.toggle('bad', !!bad);
    }
    this.put('lg', !log.length ? '' : `<h2 style="margin-top:28px">Zuletzt geschaltet</h2><div class="card rows" style="margin-top:12px">${[...log].reverse().map(([t, e, v]) => `<div class="r"><span class="lge"><span class="dim num">${new Date(t * 1000).toLocaleTimeString('de-AT')}</span><br>${esc(e)}</span><b class="num">${esc(v)}</b></div>`).join('')}</div>`);
  }
  drag(e) {
    const h = e.target.closest?.('[data-grip]'); if (!h || e.button) return; e.preventDefault(); h.focus({ preventScroll: true });
    const li = h.closest('li'), A = [...li.parentNode.children], i = A.indexOf(li), R = A.map(x => x.getBoundingClientRect()), y0 = e.clientY, sc = () => this.getBoundingClientRect().top, s0 = sc(), step = R[i].height + (A.length > 1 ? R[1].top - R[0].bottom : 0);
    let to = i; li.classList.add('up'); h.setPointerCapture(e.pointerId);
    const mv = v => { const dy = v.clientY - y0 - (sc() - s0), mid = R[i].top + R[i].height / 2 + dy; to = R.filter((q, j) => j !== i && q.top + q.height / 2 < mid).length;
      A.forEach((x, j) => x.style.transform = j === i ? `translateY(${dy}px)` : j > i && j <= to ? `translateY(${-step}px)` : j < i && j >= to ? `translateY(${step}px)` : ''); };
    const end = v => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', end); h.removeEventListener('pointercancel', end); li.classList.remove('up'); A.forEach(x => x.style.transform = ''); if (v.type === 'pointerup' && to !== i) this.send({ action: 'move', id: li.dataset.id, value: to - i }); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }

  // Statistik: Tag, Woche, Monat, Jahr; off zählt Zeiträume zurück
  span(S) {
    const [y, m, d] = S.today.date.split('-').map(Number), o = this.off, D = (a, b, c) => new Date(a, b, c), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, f = (x, q) => x.toLocaleDateString('de-AT', q), wd = (D(y, m - 1, d).getDay() + 6) % 7;
    const [a, b] = this.per === 'day' ? [D(y, m - 1, d + o), D(y, m - 1, d + o)] : this.per === 'week' ? [D(y, m - 1, d - wd + o * 7), D(y, m - 1, d - wd + o * 7 + 6)] : this.per === 'month' ? [D(y, m - 1 + o, 1), D(y, m + o, 0)] : [D(y + o, 0, 1), D(y + o, 11, 31)];
    const all = [...S.stats, S.today], from = iso(a), to = iso(b), days = all.filter(x => x.date >= from && x.date <= to), sh = { day: 'numeric', month: 'short' };
    const t = this.per === 'day' ? (o === 0 ? 'Heute' : o === -1 ? 'Gestern' : f(a, { weekday: 'long', day: 'numeric', month: 'long' })) : this.per === 'week' ? `${f(a, sh)} bis ${f(b, sh)}` : this.per === 'month' ? f(a, { month: 'long', year: 'numeric' }) : String(a.getFullYear());
    // Balken: [Beschriftung, Titel, Tage oder Stunde]
    const by = new Map(all.map(x => [x.date, x])), one = x => by.get(iso(x)), n = Math.round((b - a) / 864e5) + 1;
    const bars = this.per === 'day' ? Array.from({ length: 24 }, (_, h) => [h % 6 ? '' : String(h), `${h} bis ${h + 1} Uhr`, days[0]?.h.length === 24 ? [{ ...days[0], peak: 0, h: days[0].h.map((q, i) => i === h ? q : { pv: 0, use: 0, sun: 0, bat: 0, imp: 0, feed: 0, dev: {} }) }] : []])
      : this.per === 'year' ? Array.from({ length: 12 }, (_, i) => { const x = D(a.getFullYear(), i, 1); return [f(x, { month: 'narrow' }), f(x, { month: 'long' }), days.filter(q => +q.date.slice(5, 7) === i + 1)]; })
      : Array.from({ length: n }, (_, i) => { const x = D(a.getFullYear(), a.getMonth(), a.getDate() + i), q = one(x); return [this.per === 'week' ? f(x, { weekday: 'short' }) : (i + 1) % 5 ? '' : String(i + 1), f(x, { weekday: 'short', ...sh }), q ? [q] : []]; });
    return { t, days, bars, more: S.stats[0]?.date < from, part: days.length && this.per !== 'day' && days[0].date > from };
  }
  // Tagesansicht mit Verläufen. Der Aufbau bleibt stehen, pro Sekunde werden nur Linien und Zahlen getauscht.
  chart(k, t) {
    return `<div class="card ch ${this.big === k ? 'max' : ''}"><div class="r"><h2>${t}</h2><button class="btn ic" data-big="${k}" data-f="g${k}" aria-label="${this.big === k ? 'Verkleinern' : t + ' vergrößern'}">${this.big === k ? '✕' : '↗'}</button></div><p class="dim num" id="h-${k}"></p><svg class="ln" data-ch="${k}" tabindex="0" role="img" aria-label="${t}, mit Pfeiltasten ablesen"></svg>${k === 'e' || k === 'v' ? `<div class="tl">${this.ser[k].map(x => `<button data-hide="${k}:${x[0]}" data-f="t${k}${x[0]}"><span style="--c:${x[2]}">${esc(x[1])}</span><b class="num" id="t-${k}-${x[0]}"></b></button>`).join('')}</div>` : ''}<input type="range" class="pan" data-pan="${k}" min="0" max="1000" aria-label="${t}: Ausschnitt verschieben" hidden><div class="zb"><button class="btn" data-zoom="${k}:-" aria-label="Verkleinern">−</button><button class="btn" data-zoom="${k}:0">Gesamt</button><button class="btn" data-zoom="${k}:+" aria-label="Vergrößern">+</button></div></div>`;
  }
  // Kacheln, Schieberegler und Zoomknöpfe unter einem Diagramm
  foot(k, a, b, val) {
    const n2 = v => v.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), day = this.per === 'day', sum = v => (v >= 100 ? Math.round(v).toLocaleString('de-AT') : n1(v)) + ' kWh', W = b - a;
    if (k === 'e' || k === 'v') for (const x of this.ser[k]) { const v = val && val(x); this.t(`#t-${k}-${x[0]}`, this.cur === null ? sum(x[4]) : v == null ? '–' : n2(Math.abs(v)) + (day ? ' kW' : ' kWh')); this.$(`[data-hide="${k}:${x[0]}"]`)?.setAttribute('aria-pressed', !this.hid.has(k + ':' + x[0])); }
    const full = W >= this.dom, p = this.$(`[data-pan="${k}"]`); p.hidden = full; if (!full) p.value = a / (this.dom - W) * 1000;
    this.$(`[data-zoom="${k}:-"]`).disabled = full; this.$(`[data-zoom="${k}:0"]`).disabled = full && this.cur === null; this.$(`[data-zoom="${k}:+"]`).disabled = W <= this.minw;
  }
  lines() { for (const q of CH) if (this.$(`[data-ch=${q}]`)) this.line(q); }
  // Woche, Monat, Jahr: Balken nebeneinander je Tag oder Monat
  multi(S, s, T, e, H) {
    const c = S.cfg, bat = c.devices.some(d => d.type === 'battery'), add = (D, k) => D.reduce((a, d) => a + (d[k] || 0), 0), ext = (D, k, f) => { const L = D.map(d => d[k]).filter(v => v != null); return L.length ? f(...L) : null; };
    this.G = s.bars.map(([l, t, D]) => { if (!D.length) return { l, t, none: true }; const q = totals(D), pk = D.reduce((a, b) => b.peak > a.peak ? b : a); return { l, t, ...q, chg: add(D, 'chg'), dis: add(D, 'dis'), loss: add(D, 'loss'), lo: ext(D, 'lo', Math.min), hi: ext(D, 'hi', Math.max), pk, peak: pk.peak }; });
    const G = this.G, dv = [...c.devices.filter(d => d.type !== 'battery'), ...c.loads], rest = q => Math.max(0, q.use - Object.values(q.dev).reduce((a, b) => a + b, 0));
    this.ser = { e: [c.sensors.pv.length && ['pv', 'PV', 'var(--sun)', x => x.pv, T.pv], ['use', 'Haus', 'var(--ink)', x => x.use, T.use], ['imp', 'Bezug', 'var(--grid)', x => x.imp, T.imp], c.sensors.pv.length && ['feed', 'Einspeisung', HUE[2], x => -x.feed, T.feed], bat && ['chg', 'Laden', 'var(--bat)', x => x.chg, add(s.days, 'chg')], bat && ['dis', 'Entladen', HUE[3], x => x.dis, add(s.days, 'dis')], lossMode(c.sensors).sum && ['loss', 'Verluste', HUE[4], x => x.loss, add(s.days, 'loss')]].filter(Boolean), b: [], q: [],
      v: [...dv.map((d, i) => [d.id, d.name, HUE[i % 6], x => x.dev[d.id] || 0, T.dev[d.id] || 0]), ['rest', 'Andere', 'var(--dim)', rest, rest(T)]] };
    this.dom = G.length; this.minw = 2; const zk = this.per + this.off;
    // Am Handy zeigt der Monat zuerst die letzten 8 Tage, sonst wären die Balken zu dünn
    if (this.zk !== zk) { this.zk = zk; this.zm = {}; if (this.per === 'month' && this.main.clientWidth < 700) { const n = G.findLastIndex(g => !g.none) + 1; this.view2('e', n - 8, 8); this.view2('v', n - 8, 8); } }
    const one = this.per === 'year' ? 'je Monat' : 'je Tag', sig = [zk, this.big, one, G.length, JSON.stringify([c.devices.map(d => [d.id, d.name]), c.loads, c.sensors])].join('|'), tmp = document.createElement('template'); tmp.innerHTML = H;
    if (e._h !== sig) { e._h = sig; e.innerHTML = `<div id="d-kp"></div>${this.chart('e', 'Energieverlauf · kWh')}${bat ? this.chart('b', 'Batterie-Ladezustand · %') : ''}${this.chart('v', 'Verbraucher · kWh')}<div class="card"><h2>Netzbezug</h2><p class="dim" style="margin-top:4px">Höchste mittlere Leistung über 15 Minuten</p><div class="rows" id="d-pk"></div></div>${this.chart('q', `Höchste Viertelstunde ${one} · kW`)}<div id="d-co"></div><p class="dim" style="margin:0 4px">${s.part ? 'Der Zeitraum ist nicht vollständig, die Aufzeichnung beginnt später. ' : ''}${c.sensors.stat === 'calc' ? 'Die Tageswerte errechnet das EMS selbst. ' : 'Tageswerte kommen aus den Sensoren, fehlende errechnet das EMS. '}${lossMode(c.sensors).sum === 'calc' && c.sensors.stat !== 'calc' ? 'Verluste sind errechnet: was hineinfließt minus was herauskommt. ' : ''}</p>`; }
    this.put('d-kp', tmp.content.querySelector('.kp').outerHTML); this.put('d-co', tmp.content.querySelector('.kos').outerHTML);
    const yr = s.days[0].date.slice(0, 4), y = this.per === 'year' ? '' : this.peak(`Jahrespeak ${yr}`, [...S.stats, S.today].filter(x => x.date.startsWith(yr))); this.put('d-pk', this.peak({ week: 'Wochenpeak', month: 'Monatspeak ' + s.t, year: 'Jahrespeak ' + s.t }[this.per], s.days) + y); this.lines();
  }
  peak(l, A) { const m = A.reduce((a, b) => b.peak > a.peak ? b : a, A[0]); return `<div class="r"><span>${l}<br><span class="dim num" style="font-size:15px">${m.peak ? `${m.date.split('-').reverse().join('.')} · ${clock(m.pq * 15)}–${clock(m.pq * 15 + 15)}` : 'kein Bezug'}</span></span><b class="big num">${(m.peak / 1000).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kW</b></div>`; }
  put(id, h) { const x = this.$('#' + id); if (x._h !== h) { x._h = h; x.innerHTML = h; } }
  group(k) {
    const s = this.$(`[data-ch=${k}]`), w = s.clientWidth, big = this.big === k, h = big ? Math.max(180, s.clientHeight) : k === 'b' ? 170 : 230; if (!w) return;
    const [a, b] = this.zm[k] || [0, this.dom], l = this.per === 'year' ? 54 : 40, rr = 8, t = 12, bt = h - 24, gw = (w - l - rr) / (b - a), X = i => l + (i - a) * gw, G = this.G, vis = this.ser[k].filter(x => !this.hid.has(k + ':' + x[0])), ci = this.cur === null ? -1 : Math.floor(this.cur), at = G[ci];
    let lo = 0, hi = k === 'b' ? 100 : 1; if (k !== 'b') G.forEach((g, i) => { if (g.none || i + 1 <= a || i >= b) return; for (const v of k === 'q' ? [g.peak / 1000] : vis.map(x => x[3](g))) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    const st = k === 'b' ? 50 : [.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(q => (hi - lo) / q <= (this.per === 'year' ? 7 : 5)) || 5000; hi = Math.ceil(hi / st - 1e-9) * st; lo = Math.floor(lo / st + 1e-9) * st; const Y = v => bt - (v - lo) / (hi - lo) * (bt - t);
    let g = at && ci + 1 > a && ci < b ? `<rect x="${X(ci)}" y="${t - 6}" width="${gw}" height="${bt - t + 6}" fill="var(--soft)" stroke="var(--ink)" stroke-width="1.5" rx="4"/>` : ''; for (let v = lo; v <= hi + 1e-9; v += st) g += `<path d="M${l} ${Y(v)}H${w - rr}" stroke="${v ? 'var(--line)' : 'var(--dim)'}"/>`;
    const step = Math.max(1, Math.ceil(26 / gw)); let tx = ''; for (let v = lo; v <= hi + 1e-9; v += st) tx += `<text x="${l - 7}" y="${Y(v) + 4.5}" text-anchor="end">${v.toLocaleString('de-AT')}</text>`;
    G.forEach((q, i) => { if (i + 1 <= a || i >= b) return; const m = X(i + .5); if (!((this.per === 'month' ? i + 1 : i) % step) && m > l + 4 && m < w - rr - 4) tx += `<text x="${m}" y="${h - 5}" text-anchor="middle">${this.per === 'month' ? i + 1 : q.l}</text>`; if (q.none) return;
      const box = (x, y0, y1, W, c) => `<rect x="${x.toFixed(2)}" y="${Math.min(y0, y1).toFixed(1)}" width="${W.toFixed(2)}" height="${Math.max(.6, Math.abs(y1 - y0)).toFixed(1)}" fill="${c}"/>`;
      if (k === 'b') { if (q.lo != null) g += box(X(i) + gw * .2, Y(q.lo), Y(Math.max(q.hi, q.lo + 1)), gw * .6, 'var(--bat)'); } else if (k === 'q') g += box(X(i) + gw * .2, Y(0), Y(q.peak / 1000), gw * .6, 'var(--grid)');
      else { const bw = gw * .84 / Math.max(1, vis.length); vis.forEach((x, j) => { const v = x[3](q); if (Math.abs(v) > .005) g += box(X(i) + gw * .08 + j * bw, Y(0), Y(v), Math.max(.8, bw - (bw > 4 ? 1 : 0)), x[2]); }); } });
    s.style.height = big ? '' : h + 'px'; s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = `<defs><clipPath id="cl-${k}"><rect x="${l}" y="0" width="${w - l - rr}" height="${h}"/></clipPath></defs><g clip-path="url(#cl-${k})">${g}</g>${tx}`;
    const kw = v => (v / 1000).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' kW', no = at?.none;
    this.t('#h-' + k, !at ? { e: 'Summe im Zeitraum. Antippen für Werte.', v: 'Summe im Zeitraum. Antippen für Werte.', b: 'Tiefster bis höchster Stand. Antippen für Werte.', q: 'Antippen für Werte.' }[k] : no ? `${at.t}: keine Daten` : k === 'b' ? `${at.t}: ${at.lo == null ? 'keine Daten' : `${Math.round(at.lo)} bis ${Math.round(at.hi)} %`}` : k === 'q' ? `${at.t}: ${kw(at.peak)}${this.per === 'year' ? ` am ${at.pk.date.split('-').reverse().map(Number).slice(0, 2).join('.')}.` : ''}, ${clock(at.pk.pq * 15)}–${clock(at.pk.pq * 15 + 15)}` : at.t);
    this.foot(k, a, b, at && !no ? x => x[3](at) : null);
  }
  day(S, D, T, e, H) {
    const c = S.cfg, bat = c.devices.some(d => d.type === 'battery'), V = HUE;
    if (this.fk !== D.date || !D.s) { if (this.fk !== D.date) { this.fk = D.date; this.fd = D.fine(); } } if (D.s) this.fd = D.s;
    const dv = [...c.devices.filter(d => d.type !== 'battery'), ...c.loads], sum = dv.reduce((a, d) => a + (T.dev[d.id] || 0), 0), L = this.fd, tot = k => L.reduce((a, x) => a + (x?.[k] || 0), 0) / 12;
    this.ser = {
      e: [c.sensors.pv.length && ['pv', 'PV', 'var(--sun)', x => x.pv, T.pv], ['use', 'Haus', 'var(--ink)', x => x.use, T.use], ['imp', 'Bezug', 'var(--grid)', x => x.imp, T.imp], c.sensors.pv.length && ['feed', 'Einspeisung', V[2], x => -x.feed, T.feed], bat && ['chg', 'Laden', 'var(--bat)', x => x.chg, tot('chg')], bat && ['dis', 'Entladen', V[3], x => x.dis, tot('dis')], lossMode(c.sensors).sum && ['loss', 'Verluste', V[4], x => lossMode(c.sensors).power ? x.loss : null, tot('loss')]].filter(Boolean),
      b: [['soc', 'Ladezustand', 'var(--bat)', x => x.soc]],
      v: [...dv.map((d, i) => [d.id, d.name, V[i % 6], x => d.type === 'load' && !d.meter ? null : x.dev[d.id] || 0, T.dev[d.id] || 0]), ['rest', 'Andere', 'var(--dim)', x => Math.max(0, x.use - Object.values(x.dev).reduce((a, b) => a + b, 0)), Math.max(0, T.use - sum)]], q: [] };
    this.dom = 1440; this.minw = 90; const card = (k, t) => this.chart(k, t);
    const sig = 'day|' + this.big + '|' + JSON.stringify([c.devices.map(d => [d.id, d.name]), c.loads, c.sensors.pv.length, c.sensors]);
    // Kennzahlen und Kosten kommen aus der gemeinsamen Ansicht
    const tmp = document.createElement('template'); tmp.innerHTML = H; const kp = tmp.content.querySelector('.kp').outerHTML, co = tmp.content.querySelector('.kos').outerHTML;
    if (e._h !== sig) { e._h = sig; e.innerHTML = `<div id="d-kp"></div>${card('e', 'Energieverlauf · kW')}${bat ? card('b', 'Batterie-Ladezustand · %') : ''}${card('v', 'Verbraucher · kW')}<div class="card"><h2>Netzbezug</h2><p class="dim" style="margin-top:4px">Höchste mittlere Leistung über 15 Minuten</p><div class="rows" id="d-pk"></div></div>${card('q', 'Viertelstundenwerte · kW')}<div id="d-co"></div><p class="dim" style="margin:0 4px">${(z => c.sensors.stat === 'calc' ? 'Die Tageswerte errechnet das EMS selbst. ' : z.length ? `Tagessummen von Zählern: ${z.join(', ')}. Der Rest ist aus der Leistung gerechnet. ` : 'Tagessummen aus der Leistung gerechnet. ')([['pv', 'PV'], ['use', 'Haus'], ['imp', 'Bezug'], ['feed', 'Einspeisung'], ['chg', 'Laden'], ['dis', 'Entladen'], ['loss', 'Verluste']].filter(([k]) => c.sensors.day[k]).map(x => x[1]))}${lossMode(c.sensors).sum === 'calc' && c.sensors.stat !== 'calc' ? 'Verluste sind errechnet: was hineinfließt minus was herauskommt. ' : ''}</p>`; }
    this.put('d-kp', kp); this.put('d-co', co); const all = [...S.stats, S.today];
    this.put('d-pk', this.peak('Tagespeak', [D]) + this.peak(`Monatspeak ${D.date.slice(5, 7)}.${D.date.slice(0, 4)}`, all.filter(x => x.date.slice(0, 7) === D.date.slice(0, 7))) + this.peak(`Jahrespeak ${D.date.slice(0, 4)}`, all.filter(x => x.date.slice(0, 4) === D.date.slice(0, 4))));
    this.D = D; this.lines();
  }
  line(k) {
    if (this.per !== 'day') return this.group(k);
    const s = this.$(`[data-ch=${k}]`), w = s.clientWidth, big = this.big === k, h = big ? Math.max(180, s.clientHeight) : k === 'b' ? 170 : 230; if (!w) return;
    const [a, b] = this.zm[k] || [0, 1440], l = 36, rr = 10, t = 12, bt = h - 24, X = m => l + (m - a) / (b - a) * (w - l - rr), L = this.fd, hid = x => this.hid.has(k + ':' + x[0]), cur = this.cur, n2 = v => v.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const vis = this.ser[k].filter(x => !hid(x)), i0 = Math.floor(a / 5), i1 = Math.ceil(b / 5); let lo = 0, hi = k === 'b' ? 100 : 1;
    if (k === 'q') hi = Math.max(1, ...this.D.q); else if (k !== 'b') for (const x of vis) for (let i = i0; i < i1; i++) if (L[i]) { const v = x[3](L[i]); if (v < lo) lo = v; if (v > hi) hi = v; }
    const st = k === 'b' ? 50 : [.5, 1, 2, 5, 10, 20, 50].find(q => (hi - lo) / q <= 5) || 100; hi = Math.ceil(hi / st - 1e-9) * st; lo = Math.floor(lo / st + 1e-9) * st; const Y = v => bt - (v - lo) / (hi - lo) * (bt - t);
    let g = ''; for (let v = lo; v <= hi + 1e-9; v += st) g += `<path d="M${l} ${Y(v)}H${w - rr}" stroke="${v ? 'var(--line)' : 'var(--dim)'}"/><text x="${l - 7}" y="${Y(v) + 4.5}" text-anchor="end">${v.toLocaleString('de-AT')}</text>`;
    const ts = [360, 180, 60, 30, 15].find(q => (b - a) / q >= 4) || 15; for (let m = Math.ceil(a / ts) * ts; m <= b; m += ts) g += `<text x="${Math.min(w - rr - 14, Math.max(l + 4, X(m)))}" y="${h - 5}" text-anchor="middle">${m === 1440 ? '24:00' : clock(m)}</text>`;
    if (k === 'q') { const bw = Math.max(1.5, (w - l - rr) / (b - a) * 15 - 1); this.D.q.forEach((v, i) => { if (v > .004 && i * 15 + 15 > a && i * 15 < b) g += `<rect x="${X(i * 15) + .5}" y="${Y(v)}" width="${bw}" height="${Y(0) - Y(v)}" fill="var(--grid)"/>`; }); }
    for (const x of vis) { let d = '', pen = 0; for (let i = Math.max(0, i0 - 1); i <= Math.min(287, i1); i++) { if (!L[i] || x[3](L[i]) == null) { pen = 0; continue; } d += (pen ? 'L' : 'M') + X(i * 5 + 2.5).toFixed(1) + ' ' + Y(x[3](L[i])).toFixed(1); pen = 1; } g += `<path d="${d}" fill="none" stroke="${x[2]}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`; }
    const ci = cur === null ? -1 : Math.floor(cur / 5), at = L[ci], qi = Math.floor(cur / 15); let mark = '';
    if (cur !== null && cur >= a && cur <= b) { const x = k === 'q' ? X(qi * 15 + 7.5) : X(ci * 5 + 2.5); mark = `<path d="M${x} ${t - 6}V${bt}" stroke="var(--ink)" stroke-width="1.5"/>`; if (k === 'q') mark += `<circle cx="${x}" cy="${Y(this.D.q[qi])}" r="5" fill="var(--grid)" stroke="var(--card)" stroke-width="2"/>`; else if (at) for (const q of vis) if (q[3](at) != null) mark += `<circle cx="${x}" cy="${Y(q[3](at))}" r="4.5" fill="${q[2]}" stroke="var(--card)" stroke-width="2"/>`; }
    s.style.height = big ? '' : h + 'px'; s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = `<defs><clipPath id="cl-${k}"><rect x="${l}" y="0" width="${w - l - rr}" height="${h}"/></clipPath></defs><g class="nc">${g.replace(/<path d="M[^"]*" fill="none"/g, q => q.replace('<path', `<path clip-path="url(#cl-${k})"`))}</g>${mark}`;
    const none = cur !== null && !at, tm = `${clock(ci * 5)} Uhr`;
    this.t('#h-' + k, k === 'q' ? (cur === null ? 'Je 15 Minuten. Antippen für Werte.' : `${clock(qi * 15)}–${clock(qi * 15 + 15)}: Mittelwert ${n2(this.D.q[qi])} kW, Bezug ${n2(this.D.q[qi] / 4)} kWh`) : k === 'b' ? (cur === null ? 'Je 5 Minuten. Antippen für Werte.' : none ? `${tm}: kein Wert` : `${tm}: ${Math.round(at.soc)} %`) : cur === null ? 'Tagessumme. Antippen für Werte.' : none ? `${tm}: noch keine Werte` : `Leistung um ${tm}`);
    this.foot(k, a, b, at ? x => x[3](at) : null);
  }
  zoom(k, m) {
    const N = this.dom, [a, b] = this.zm[k] || [0, N], w = b - a;
    if (m === '0') { this.zm[k] = null; this.cur = null; } else { const n = m === '+' ? Math.max(this.minw, w / 2) : Math.min(N, w * 2), end = this.per !== 'day' ? this.G.findLastIndex(g => !g.none) + 1 : this.D.s ? this.S.min : N, c = this.cur ?? (w >= N ? end - n / 2 : (a + b) / 2); this.view2(k, c - n / 2, n); }
    this.lines();
  }
  view2(k, a, n) { const N = this.dom; a = Math.min(N - n, Math.max(0, a)); this.zm[k] = n >= N ? null : [a, a + n]; }
  // Tippen liest ab, Ziehen verschiebt den gezoomten Ausschnitt oder die Ablesemarke
  touch(e) {
    const s = e.target.closest?.('[data-ch]'); if (!s || e.button) return; const k = s.dataset.ch, R = s.getBoundingClientRect(), v = this.zm[k], [a, b] = v || [0, this.dom], L0 = { day: 36, year: 54 }[this.per] || 40, per = (b - a) / (R.width - L0 - (this.per === 'day' ? 10 : 8)), x0 = e.clientX; let moved = false;
    const at = x => Math.min(this.dom - .001, Math.max(0, a + (x - R.left - L0) * per)), all = () => this.lines(); s.setPointerCapture(e.pointerId);
    const mv = m => { if (Math.abs(m.clientX - x0) > 6) moved = true; if (!moved) return; if (v) { this.view2(k, a - (m.clientX - x0) * per, b - a); this.line(k); } else { this.cur = at(m.clientX); all(); } };
    const end = m => { s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', end); s.removeEventListener('pointercancel', end); if (m.type === 'pointerup' && !moved) { this.cur = at(m.clientX); all(); } };
    s.addEventListener('pointermove', mv); s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
  }

  // Stromkosten: eigene Einträge je Jahr; die Summe kommt nur daraus, das EMS rechnet zum Vergleich mit
  bills(S) {
    const c = S.cfg, year = this.yr || +S.today.date.slice(0, 4), T = yearCosts(c.bills, year, [...S.stats, S.today]), eur = v => v.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €', kwh = v => Math.round(v).toLocaleString('de-AT') + ' kWh', P = x => x.split('-').map(Number), last = (y, m) => new Date(y, m, 0).getDate(), p2 = v => String(v).padStart(2, '0'), mon = (y, m) => new Date(y, m - 1, 1).toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });
    const name = b => { const [y, m, d] = P(b.from), [y2, m2, d2] = P(b.to); return d === 1 && y === y2 && m === m2 && d2 === last(y, m) ? mon(y, m) : `${d}.${m}.${y === y2 ? '' : y} bis ${d2}.${m2}.${y2}`; }, num = v => v == null || v === '' ? '' : String(v).replace('.', ',');
    const row = (l, v, k, x = '') => `<div class="r"><span>${l}${k ? `<br><span class="dim num" style="font-size:15px">${kwh(k)}</span>` : ''}</span><b class="big num" ${x}>${eur(v)}</b></div>`, net = T.buy.eur - T.sell.eur, N = { buy: 'Bezug', sell: 'Vergütung' };
    let form = '<div class="two"><button class="btn" style="min-height:50px" data-bill="new-buy" data-f="bn">+ Bezug</button><button class="btn" style="min-height:50px" data-bill="new-sell" data-f="bs">+ Vergütung</button></div>';
    if (this.bf) {
      const [ty, tm] = P(S.today.date), M = Array.from({ length: 36 }, (_, i) => { const d = new Date(ty, tm - 1 - i, 1), y = d.getFullYear(), m = d.getMonth() + 1; return { v: `${y}-${p2(m)}`, from: `${y}-${p2(m)}-01`, to: `${y}-${p2(m)}-${last(y, m)}`, t: mon(y, m) }; });
      const kd = c.bills.find(b => b.id === this.bf)?.kind || this.bf.slice(4), free = M.slice(1).find(m => !c.bills.some(b => b.kind === kd && b.from <= m.to && b.to >= m.from)) || M[1], e = c.bills.find(b => b.id === this.bf) || { from: free.from, to: free.to }, ms = M.find(m => m.from === e.from && m.to === e.to)?.v || '', fi = (l, n, v, o = '') => `<label>${l}<input name="${n}" value="${esc(v)}" ${o}></label>`, dc = 'inputmode="decimal" autocomplete="off"';
      form = `<form class="f bfm" novalidate><h3 style="margin:0">${N[kd]} ${e.id ? 'ändern' : 'eintragen'}</h3><label>Monat (füllt Von und Bis)<select name="month"><option value="">eigener Zeitraum</option>${M.map(m => `<option value="${m.v}" data-a="${m.from}" data-z="${m.to}" ${m.v === ms ? 'selected' : ''}>${m.t}</option>`).join('')}</select></label><div class="two">${fi('Von', 'from', e.from, 'type="date"')}${fi('Bis', 'to', e.to, 'type="date"')}${fi('Betrag (€)', 'eur', num(e.eur), dc)}${fi('kWh (optional)', 'kwh', num(e.kwh), dc)}</div>${fi('Notiz (optional)', 'note', e.note || '', 'maxlength="120"')}<p class="er" aria-live="polite"></p><div class="two"><button class="btn pri" type="submit">Speichern</button><button class="btn" type="button" data-bill="">Abbrechen</button></div>${e.id ? `<button class="btn" type="button" data-bdel="${e.id}">Eintrag löschen</button>` : ''}</form>`;
    }
    return `<div class="card" style="margin-top:16px"><h2>Stromkosten</h2><div class="r" style="margin:10px 0 2px"><button class="btn ic" style="flex:none" data-yr="-1" data-f="y-" aria-label="Jahr zurück">‹</button><b class="num" style="flex:1;text-align:center;font-size:18px">${year}</b><button class="btn ic" data-yr="1" data-f="y+" aria-label="Jahr vor" ${year >= +S.today.date.slice(0, 4) ? 'disabled' : ''}>›</button></div>
<div class="rows">${row('Bezug', T.buy.eur, T.buy.kwh)}${row('Vergütung', T.sell.eur, T.sell.kwh)}${row(net < 0 ? 'Guthaben im Jahr' : 'Kosten im Jahr', Math.abs(net), 0, net < 0 ? 'style="color:var(--bat)"' : '')}</div>
<p class="dim" style="font-size:15px;margin:10px 0 14px">${T.list.length ? `Zum Vergleich vom EMS für dieselben Tage berechnet: ${['buy', 'sell'].filter(k => T[k].n).map(k => `${N[k]} ${eur(T[k].calc)}${T[k].seen < T[k].days ? ` (${T[k].seen} von ${T[k].days} Tagen aufgezeichnet)` : ''}`).join(', ')}. Zählt nicht zur Summe.` : 'Für dieses Jahr ist noch nichts eingetragen.'}</p>${form}
<div class="rows" style="margin-top:8px">${T.list.map(b => `<button class="bl" data-bill="${b.id}" data-f="b${b.id}" aria-label="${N[b.kind]} ${name(b)} ändern"><span>${N[b.kind]}<span class="dim">${name(b)}</span>${b.note ? `<span class="dim">${esc(b.note)}</span>` : ''}${b.part < 1 ? `<span class="dim">${year} zählt zu ${Math.round(b.part * 100)} %</span>` : ''}</span><span class="num"><b ${b.kind === 'sell' ? 'style="color:var(--bat)"' : ''}>${b.kind === 'sell' ? '+ ' : ''}${eur(b.eur)}</b>${b.kwh ? `<span class="dim">${kwh(b.kwh)}</span>` : ''}</span></button>`).join('')}</div></div>`;
  }
  saveBill(fm) {
    const v = k => fm.elements[k].value.trim(), n = s => Number(s.replace(/[\s€]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')), L = this.S.cfg.bills, bad = (k, t) => { fm.querySelector('.er').textContent = t; fm.elements[k].focus(); };
    const nw = this.bf.startsWith('new-'), b = { id: nw ? 'b' + Date.now() : this.bf, kind: nw ? this.bf.slice(4) : L.find(x => x.id === this.bf).kind, from: v('from'), to: v('to') };
    if (!b.from) return bad('from', 'Bitte den Beginn eintragen'); if (!b.to || b.to < b.from) return bad('to', 'Das Ende darf nicht vor dem Beginn liegen');
    if (!v('eur') || !(n(v('eur')) >= 0)) return bad('eur', 'Bitte den Betrag in Euro eintragen'); b.eur = n(v('eur'));
    if (v('kwh')) { b.kwh = n(v('kwh')); if (!(b.kwh >= 0)) return bad('kwh', 'kWh: Bitte eine Zahl eintragen'); }
    if (v('note')) b.note = v('note'); const o = L.find(x => x.id !== b.id && x.kind === b.kind && x.from <= b.to && x.to >= b.from), de = x => x.split('-').reverse().map(Number).join('.'); if (o) return bad('from', `Überschneidet sich mit ${b.kind === 'buy' ? 'dem Bezug' : 'der Vergütung'} von ${de(o.from)} bis ${de(o.to)}`);
    this.bf = ''; this.yr = +b.to.slice(0, 4); this.send({ path: 'bills', value: [...L.filter(x => x.id !== b.id), b] });
  }
  v_stat(S) {
    return `<div class="only"><h1>Statistik</h1><div class="seg" role="group" aria-label="Zeitraum" style="margin-top:16px">${[['day', 'Tag'], ['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']].map(([k, t]) => `<button data-per="${k}" data-f="p${k}" aria-pressed="${this.per === k}">${t}</button>`).join('')}</div>
<div class="r" style="margin:10px 0"><button class="btn" id="pv" data-off="-1" data-f="ob" aria-label="Zurück">‹</button><b id="pt" style="text-align:center;font-size:18px"></b><button class="btn" id="nx" data-off="1" data-f="of" aria-label="Weiter" ${this.off ? '' : 'disabled'}>›</button></div><div id="st"></div>${this.bills(S)}</div>`;
  }
  u_stat(S) {
    const c = S.cfg, s = this.span(S), T = totals(s.days), eur = v => v.toLocaleString('de-AT', { style: 'currency', currency: 'EUR' }), pc = v => v == null ? '–' : Math.round(v * 100) + ' %';
    this.t('#pt', s.t); this.$('#pv').disabled = !s.more;
    const row = (l, v, sub) => `<div class="r"><span>${l}${sub ? `<br><span class="dim" style="font-size:15px">${sub}</span>` : ''}</span><b class="num big">${v}</b></div>`;
    const H = !s.days.length ? '<div class="card">Für diesen Zeitraum gibt es keine Daten.</div>' : `<div class="kp"><div class="card"><span class="dim">Autarkie</span><b class="num">${pc(T.self)}</b><span class="dim">vom Verbrauch selbst gedeckt</span></div><div class="card"><span class="dim">Eigenverbrauch</span><b class="num">${pc(T.own)}</b><span class="dim">vom PV-Strom selbst genutzt</span></div></div>
<div class="card kos"><h2>Kosten, vom EMS gerechnet</h2><div class="rows">${row('Netzbezug', eur(T.buy))}${T.sell || c.price.feed || c.price.feedSensor ? row('Einspeisung', eur(T.sell)) : ''}${row('Gespart durch PV und Akku', eur(T.saved))}</div><p class="dim" style="font-size:15px;margin-top:8px">Mit dem Preis gerechnet, der jeweils eingestellt war, ohne feste Beträge und Leistungspreis.</p></div>`;
    const e = this.$('#st');
    if (this.per === 'day' && s.days.length) return this.day(S, s.days[0], T, e, H);
    if (s.days.length) return this.multi(S, s, T, e, H);
    if (e._h !== H) { const a = this.shadowRoot.activeElement?.dataset.b; e._h = H; e.innerHTML = H; if (a) this.$(`[data-b="${a}"]`)?.focus({ preventScroll: true }); }
  }

  // Einrichtung: nur, was man öfter ändert. Sensoren und Geräte liegen in „Geräte und Dienste“.
  v_cfg({ cfg: c }) {
    const D = c.devices.filter(d => d.type === 'switch'), p = c.price;
    const sl = (l, k, v, a, b, u, st = 1) => `<label class="zl"><span class="r"><b>${l}</b></span><input type="range" min="${a}" max="${b}" step="${st}" value="${v}" data-path="${k}" data-u="${u}"><output class="num">${v}${u}</output></label>`;
    const eur = (l, k) => p[k + 'Sensor'] ? `<div class="r"><span><b>${l}</b><br><span class="dim lge">Kommt von ${esc(p[k + 'Sensor'])}</span></span></div>` : `<label>${l} (ct/kWh)<input type="number" inputmode="decimal" step="0.01" min="0" max="200" value="${p[k]}" data-path="price.${k}"></label>`;
    return `<div class="only"><h1>Einrichtung</h1><div class="card" style="margin-top:18px"><h2>Ein- und Ausschalten</h2><p class="dim" style="margin-top:4px">Mit echten Sensoren mindestens 1 Minute, weil sie nachhinken.</p>${sl('Ein, wenn die Einspeisung so lange reicht', 'delayOn', c.delayOn, 0, 30, ' min')}${sl('Aus, wenn sie so lange fehlt', 'delayOff', c.delayOff, 0, 30, ' min')}${c.devices.some(d => d.type === 'battery') ? sl('So viel darf beim Start fehlen, solange der Akku lädt', 'slack', c.slack, 0, 2000, ' W', 50) + '<p class="dim" style="margin-top:4px">Der Akku lädt dann eben mit weniger Leistung. Bei 0 W wartet das Gerät, bis genug eingespeist wird.</p>' : ''}</div>
${D.length ? `<div class="card" style="margin-top:20px"><h2>Laufzeit pro Tag höchstens</h2><p class="dim" style="margin-top:4px">24 h heißt ohne Grenze.</p>${D.map(d => sl(esc(d.name), `devices.${d.id}.hours`, d.hours, 1, 24, ' h')).join('')}</div>` : ''}
<div class="card" style="margin-top:20px"><h2>Strompreis</h2><p class="dim" style="margin-top:4px">Nur für die Kosten in der Statistik, Gebühren und Steuer mit eingerechnet.</p><div class="f">${eur('Bezug', 'buy')}${eur('Einspeisung', 'feed')}</div></div>
<p class="dim" style="margin:18px 4px 0">Geräte und Sensoren stellst du unter „Einstellungen“, „Geräte und Dienste“, „EMS“ ein.</p></div>`;
  }
}
((n, c) => customElements.get(n) || customElements.define(n, c))('haus-ems-panel' + new URL(import.meta.url).search.replace(/\D/g, ''), EMSPanel);
}
