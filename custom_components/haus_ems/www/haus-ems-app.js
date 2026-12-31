/* Seite in Home Assistant: verbindet die EMS-Oberfläche mit der Integration. */
const Q = new URL(import.meta.url).search;
// Jede Version bekommt eigene Namen, sonst zeigt der Browser nach einem Update die alte Seite weiter
const V = Q.replace(/\D/g, '');
const ready = import(`./ems-panel.js${Q}`);

class HausEmsApp extends HTMLElement {
  constructor() {
    super();
    const r = this.attachShadow({ mode: 'open' });
    r.innerHTML = `<style>
:host{display:block;min-height:100%;background:light-dark(#eef2f8,#0f141b);color:light-dark(#121a2b,#f2f5fa);font:16px/1.45 Roboto,system-ui,sans-serif}
header{display:flex;align-items:center;gap:8px;min-height:56px;padding:0 16px;padding-left:4px}
header b{font-size:20px;font-weight:600;padding-left:12px}
header button{width:48px;height:48px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}
header button:focus-visible{outline:3px solid light-dark(#0a5cff,#6b9dff)}
.note{padding:10px max(16px,3vw);background:light-dark(#fff1cc,#3a2f12);color:light-dark(#3d2c00,#ffe7a8);font-size:15px;overflow-wrap:anywhere}
.note:empty{display:none}.err{background:light-dark(#ffe0de,#4a1b19);color:light-dark(#5c0f0b,#ffd9d6)}
</style><header><button aria-label="Menü" hidden><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M3 6h18v2H3V6m0 5h18v2H3v-2m0 5h18v2H3v-2Z"/></svg></button><b>EMS</b></header>
<div class="note" id="dry"></div><div class="note err" id="err" role="status"></div><div id="box"></div>`;
    this.menu = r.querySelector('button');
    this.menu.onclick = () => this.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }));
    this.days = []; this.s = Array(288).fill(null); this.want = new Set(); this.queue = Promise.resolve();
  }
  set hass(h) {
    const first = !this._h; this._h = h;
    const dark = !!h.themes?.darkMode; if (dark !== this._d) { this._d = dark; this.style.colorScheme = dark ? 'dark' : 'light'; }
    if (first) this.start();
  }
  set narrow(v) { this._n = v; this.side(); }
  set route(v) {} set panel(v) {}
  side() { this.menu.hidden = !(this._n || this._h?.dockedSidebar === 'always_hidden'); }
  connectedCallback() { if (this._h) this.start(); }
  disconnectedCallback() { this.gen = (this.gen || 0) + 1; this.unsub?.then(f => f?.()).catch(() => {}); this.unsub = null; }
  say(id, t) { const e = this.shadowRoot.getElementById(id); if (e.textContent !== t) e.textContent = t; }
  async start() {
    if (this.unsub || !this.isConnected) return; this.side();
    const gen = this.gen = (this.gen || 0) + 1, conn = this._h.connection;
    this.unsub = (async () => {
      try {
        await ready; if (!this.p) { this.p = document.createElement('haus-ems-panel' + V); this.p.addEventListener('ems-set', e => this.set(e.detail)); this.shadowRoot.getElementById('box').append(this.p); }
        await this.load(); if (gen !== this.gen) return null;
        const f = await conn.subscribeMessage(e => this.event(e), { type: 'haus_ems/subscribe' });
        if (gen !== this.gen) { f(); return null; }
        return f;
      } catch (e) { this.say('err', e?.code === 'not_loaded' ? 'Das EMS ist gerade nicht geladen. Lade die Seite in einer Minute neu.' : 'Keine Verbindung zum EMS: ' + (e?.message || e)); return null; }
    })();
  }
  // Gespeicherte Tage; der genaue Verlauf wird erst beim Ansehen geholt
  async load() {
    const r = await this._h.connection.sendMessagePromise({ type: 'haus_ems/days' });
    this.admin = r.admin; this.s = r.s; this.date = r.today;
    this.days = r.days.map(d => { d.q ||= Array(96).fill(0); d.fine = () => { this.detail(d); return Array(288).fill(null); }; return d; });
  }
  async detail(d) {
    if (this.want.has(d.date)) return; this.want.add(d.date);
    try { const r = await this._h.connection.sendMessagePromise({ type: 'haus_ems/fine', date: d.date }); if (r) { d.q = r.q; d.s = r.s; this.show(); } else d.s = Array(288).fill(null); } catch { this.want.delete(d.date); }
  }
  event(e) {
    if (e.kind === 'day') { this.load().then(() => this.show()).catch(() => {}); return; }
    const S = e.state; if (S.today.date !== this.date) { this.date = S.today.date; this.s = Array(288).fill(null); }
    this.s[S.slot[0]] = S.slot[1]; this.S = S; this.show();
  }
  show() {
    const S = this.S; if (!S || !this.p) return;
    S.stats = this.days; S.today.s = this.s; S.today.fine = () => this.s; this.p.state = S;
    const on = S.cfg.devices.filter(d => S.ctl[d.id]?.on).map(d => d.name); this.say('dry', (S.test ? 'Probe: Die Netzleistung kommt von einem Schieberegler. Minus heißt Einspeisung und gilt als Überschuss. ' : S.sign.length ? `Vorzeichen verkehrt eingestellt: ${S.sign.join(' und ')}. Das EMS rechnet es selbst um. ` : '') + (on.length || !S.cfg.devices.some(d => d.type !== 'battery') ? '' : 'Alle Geräte stehen auf „Aus“. Unter „Geräte“ schaltest du sie auf Automatik.') + (this.admin ? '' : ' Einstellungen ändern kann nur ein Administrator.'));
    this.say('err', S.problems.length ? 'Kein Messwert von: ' + S.problems.join(', ') : '');
  }
  // Änderungen der Reihe nach schicken, dann warten auf den neuen Zustand
  set(d) {
    const m = d.path ? { path: d.path, value: d.value } : { move: d.id, step: +d.value };
    this.queue = this.queue.then(() => this._h.connection.sendMessagePromise({ type: 'haus_ems/set', ...m })).catch(e => {
      this.say('err', e?.code === 'unauthorized' ? 'Einstellungen ändern kann nur ein Administrator.' : 'Nicht gespeichert: ' + (e?.message || e)); if (this.p) { this.p.key = ''; this.p.state = this.S; } });
  }
}
if (!customElements.get('haus-ems-app' + V)) customElements.define('haus-ems-app' + V, HausEmsApp);
