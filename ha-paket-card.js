/*
 * ha-paket-card
 * Paketverfolgung (DHL, Hermes, Amazon ...) im Stil der BfS-Strahlung- und DWD-Brandgefahr-Karten.
 * Liest die Sensoren "Eingehende Pakete" / "Zugestellte Pakete" (Attribut `parcels`).
 */
const PAKET_CARD_VERSION = '0.5.0';

const PK_STATUS = {
  registered:       { l: 'Angekündigt',   c: '#78909c', t: '#fff',    step: 0, icon: 'mdi:package-variant' },
  in_transit:       { l: 'Unterwegs',     c: '#4a90d9', t: '#fff',    step: 1, icon: 'mdi:truck-fast' },
  out_for_delivery: { l: 'In Zustellung', c: '#e69138', t: '#1b1b1b', step: 2, icon: 'mdi:truck-delivery' },
  at_pickup_point:  { l: 'Abholbereit',   c: '#8e3fd0', t: '#fff',    step: 2, icon: 'mdi:store' },
  delivered:        { l: 'Zugestellt',    c: '#4caf50', t: '#fff',    step: 3, icon: 'mdi:package-variant-closed-check' },
  returning:        { l: 'Rücksendung',   c: '#e0c93a', t: '#1b1b1b', step: 1, icon: 'mdi:keyboard-return' },
  problem:          { l: 'Problem',       c: '#d34a32', t: '#fff',    step: 1, icon: 'mdi:alert-circle' },
  unknown:          { l: 'Unbekannt',     c: '#78909c', t: '#fff',    step: 0, icon: 'mdi:help-circle' },
};
const PK_PRIO = ['problem', 'out_for_delivery', 'at_pickup_point', 'returning', 'in_transit', 'registered', 'unknown'];
const PK_IDLE = '#546e7a';
// Sprachunabhängige Erkennung über den technischen Schlüssel (translation_key) der Entitäten am selben Gerät;
// Namensendungen (de/en) dienen als Rückfall.
const PK_GUESS = {
  incoming: ['eingehende_pakete', 'incoming_parcels'],
  delivered: ['zugestellte_pakete', 'delivered_parcels'],
  updated: ['letzte_erfolgreiche_aktualisierung', 'last_successful_update', 'last_update'],
  refresh: ['aktualisieren', 'refresh'],
};
const PK_SKIP_KEYS = ['delivered_parcels', 'awaiting_pickup', 'en_route_to_pickup_point'];
const PK_SKIP_SUFFIX = ['zugestellte_pakete', 'delivered_parcels', 'abholbereit', 'awaiting_pickup', 'unterwegs_zur_abholstelle', 'en_route_to_pickup_point'];

// Alle Sensoren mit Paketliste (Attribut `parcels`), ohne Zugestellt-/Abholungs-Zähler
function pkCandidates(hass) {
  const ent = hass.entities || {};
  return Object.keys(hass.states).filter((id) => {
    if (!id.startsWith('sensor.') || !Array.isArray(hass.states[id].attributes.parcels)) return false;
    if (PK_SKIP_KEYS.includes((ent[id] || {}).translation_key)) return false;
    return !PK_SKIP_SUFFIX.some((x) => id.endsWith(x));
  });
}

// Standardwerte der Anzeige-Optionen (alles an, Historie eingeklappt)
const PK_DEFAULTS = {
  show_pill: true,
  show_refresh: true,
  show_progress: true,
  show_times: true,
  show_pickup: true,
  show_link: true,
  show_carrier: true,
  show_sender: true,
  show_raw_status: true,
  show_updated: true,
  show_photo: true,
  show_letters: true,             // angekündigte Briefe (DHL Briefankündigung)
  delivered_history: 'collapsed', // show | collapsed | hidden
  delivered_count: 0,             // 0 = alle
};

const pkEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pkTrunc = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const pkDate = (s) => { if (!s) return null; const d = new Date(s); return isNaN(d) ? null : d; };
const pkHM = (d) => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const pkSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function pkDay(d) {
  const now = new Date();
  const tom = new Date(now.getTime() + 86400000);
  const yes = new Date(now.getTime() - 86400000);
  if (pkSameDay(d, now)) return 'heute';
  if (pkSameDay(d, tom)) return 'morgen';
  if (pkSameDay(d, yes)) return 'gestern';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}
const pkWholeDay = (a, b) => a && b && pkHM(a) === '00:00' && pkHM(b) === '23:59';

class HaPaketCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._sig = '';
    this._open = false;
    this._lettersOpen = false;
  }

  static getStubConfig(hass) {
    const e = hass && pkCandidates(hass)[0];
    return { title: 'Pakete', entity: e || 'sensor.dhl_germany_xxxxxx_eingehende_pakete' };
  }

  static getConfigElement() {
    return document.createElement('ha-paket-card-editor');
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error('Bitte "entity" (Sensor "Eingehende Pakete") angeben');
    this._config = { title: 'Pakete', icon: 'mdi:package-variant', ...PK_DEFAULTS, ...config };
    this._sig = '';
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  getCardSize() { return 3 + ((this._parcels || []).length * 2); }
  getGridOptions() { return { columns: 12, rows: 'auto' }; }

  // Zusatz-Sensoren automatisch aus dem Namen des "Eingehende Pakete"-Sensors ableiten
  _resolve() {
    const c = this._config;
    const st = this._hass.states;
    const ent = this._hass.entities || {};
    const me = ent[c.entity];
    // 1) Geschwister am selben Gerät über den translation_key
    const sib = (key, domain) => {
      if (!me || !me.device_id) return null;
      const f = Object.values(ent).find((x) => x.device_id === me.device_id && x.translation_key === key && x.entity_id.startsWith(domain + '.'));
      return f ? f.entity_id : null;
    };
    // 2) Rückfall: Namensendung des Eingangs-Sensors (deutsch/englisch)
    let base = null;
    for (const sfx of PK_GUESS.incoming) if (c.entity.endsWith(sfx)) { base = c.entity.slice(0, -sfx.length); break; }
    const byName = (key, domain) => {
      if (!base) return null;
      for (const sfx of PK_GUESS[key]) {
        const id = domain === 'button' ? 'button.' + base.slice('sensor.'.length) + sfx : base + sfx;
        if (st[id]) return id;
      }
      return null;
    };
    return {
      delivered: c.delivered_entity || sib('delivered_parcels', 'sensor') || byName('delivered', 'sensor'),
      updated: c.updated_entity || sib('last_update', 'sensor') || byName('updated', 'sensor'),
      refresh: c.refresh_entity || sib('refresh', 'button') || byName('refresh', 'button'),
      letters: c.letters_entity || sib('letters', 'sensor'),
    };
  }

  _attr(id) {
    const s = id && this._hass && this._hass.states[id];
    return s ? s.attributes.parcels || [] : [];
  }

  // Angekündigte Briefe samt Umschlagfoto (image-Entität mit derselben Brief-ID)
  _letters(id) {
    const s = this._config.show_letters && id && this._hass.states[id];
    const list = (s && s.attributes.letters) || [];
    if (!list.length) return [];
    const images = Object.values(this._hass.states).filter((x) => x.entity_id.startsWith('image.'));
    return list.map((l) => {
      const img = images.find((x) => x.attributes.id === l.id);
      const ok = img && img.state !== 'unavailable';
      return { ...l, entity_id: ok ? img.entity_id : null, picture: ok ? img.attributes.entity_picture : null };
    });
  }

  _letterSection(letters) {
    const items = letters.map((l) => {
      const d = pkDate(l.date ? l.date + 'T00:00:00' : null);
      const foto = l.picture
        ? `<img class="umschlag" data-entity="${pkEsc(l.entity_id)}" src="${pkEsc(l.picture)}" alt="Umschlagfoto" loading="lazy">`
        : `<div class="sub">Kein Foto verfügbar</div>`;
      return `<div class="kachel done" style="--f:#e0c93a"><div class="name">Brief${d ? ' · angekündigt ' + pkDay(d) : ''}</div>${foto}</div>`;
    }).join('');
    return `<details class="hist briefe" ${this._lettersOpen ? 'open' : ''}><summary><ha-icon icon="mdi:email-outline"></ha-icon>Angekündigte Briefe <span class="cnt">${letters.length}</span></summary>${items}</details>`;
  }

  _name(p) {
    const raw = p.raw || {};
    const it = raw.items || [];
    const base = (this._config.show_sender && p.sender)
      || (p.contents ? pkTrunc(p.contents, 70)
        : (it.length ? pkTrunc(String(it[0]).replace(/, Bestellung aufgegeben.*$/, ''), 70) : `${this._config.title}-Paket`));
    return base + (it.length > 1 ? ` (+${it.length - 1} weitere)` : '');
  }

  _sub(p) {
    return this._config.show_sender && p.sender && p.contents ? pkTrunc(p.contents, 80) : '';
  }

  _metas(p) {
    const c = this._config;
    const m = [];
    const raw = p.raw || {};
    const von = pkDate(p.planned_from);
    const bis = pkDate(p.planned_to);
    if (c.show_times) {
      if (von) {
        const ganz = pkWholeDay(von, bis);
        m.push(['mdi:clock-outline', `${pkDay(von)}${ganz ? '' : ', ' + pkHM(von) + (bis ? '–' + pkHM(bis) : '') + ' Uhr'}`]);
      } else {
        const pm = ((raw.page_state || {}).promise || {}).promiseMessage;
        if (pm && pm !== p.raw_status) m.push(['mdi:clock-outline', pm]);
      }
      // DHL: Live-Tracking
      const lt = (raw.sendungsdetails || {}).liveTracking || {};
      if (lt.state === 'ok') {
        const cm = String(lt.countdownTextKey || '').match(/^CD(\d+)$/i);
        const cn = cm ? parseInt(cm[1], 10) : -1;
        if (cn > 0) m.push(['mdi:truck-outline', cn > 10 ? `noch mehr als ${cn} Stopps bis zu dir` : `noch ${cn} ${cn === 1 ? 'Stopp' : 'Stopps'} bis zu dir`]);
        const tf = lt.timeframe || {};
        const lv = pkDate(tf.from), lb = pkDate(tf.to);
        if (lv && lb && (!von || !bis || pkHM(lv) !== pkHM(von) || pkHM(lb) !== pkHM(bis))) {
          m.push(['mdi:satellite-variant', `Live-Zeitfenster ${pkHM(lv)}–${pkHM(lb)} Uhr`]);
        }
      }
      // Amazon: Stopps
      if (p.status === 'out_for_delivery') {
        const sa = raw.stops_away;
        const co = (((raw.page_state || {}).mapTracking) || {}).calloutMessage;
        if (sa !== undefined && sa !== null) {
          const n = parseInt(sa, 10);
          m.push(['mdi:truck-outline', n === 0 ? 'Du bist der nächste Halt' : `noch ${n} ${n === 1 ? 'Stopp' : 'Stopps'}`]);
        } else if (co) m.push(['mdi:truck-outline', co]);
      }
    }
    if (c.show_pickup && p.pickup) m.push(['mdi:map-marker', (p.pickup_point || 'Abholstelle') + (p.pickup_address ? ', ' + p.pickup_address : '')]);
    return m;
  }

  _progress(p) {
    const st = PK_STATUS[p.status] || PK_STATUS.unknown;
    const labels = ['Angekündigt', 'Unterwegs', p.status === 'at_pickup_point' ? 'Abholbereit' : 'Zustellung', 'Zugestellt'];
    return `<div class="steps" style="--s:${st.c}">${labels.map((l, i) =>
      `<div class="step ${i <= st.step ? 'on' : ''} ${i === st.step ? 'cur' : ''}"><span class="dot"></span><span class="sl">${l}</span></div>`
    ).join('')}</div>`;
  }

  _code(p) {
    if (!this._config.show_link || !p.barcode) return '';
    return p.url
      ? `<a class="code" href="${pkEsc(p.url)}" target="_blank" rel="noopener"><ha-icon icon="mdi:open-in-new"></ha-icon>${pkEsc(p.barcode)}</a>`
      : `<span class="code"><ha-icon icon="mdi:barcode"></ha-icon>${pkEsc(p.barcode)}</span>`;
  }

  _tile(p) {
    const c = this._config;
    const st = PK_STATUS[p.status] || PK_STATUS.unknown;
    const carrier = c.show_carrier && p.carrier && p.carrier !== c.title ? `<span class="car">${pkEsc(p.carrier)}</span>` : '';
    const metas = this._metas(p).map(([i, t]) => `<div class="meta"><ha-icon icon="${i}"></ha-icon><span>${pkEsc(t)}</span></div>`).join('');
    return `<div class="kachel" style="--f:${st.c}">
      <div class="kopf"><div class="kt"><div class="name">${pkEsc(this._name(p))}</div>${this._sub(p) ? `<div class="sub">${pkEsc(this._sub(p))}</div>` : ''}</div>
        <span class="marke" style="background:${st.c};color:${st.t}">${st.l}</span></div>
      ${c.show_progress ? this._progress(p) : ''}
      ${c.show_raw_status && p.raw_status ? `<div class="rs">${pkEsc(p.raw_status)}</div>` : ''}
      ${metas}
      <div class="fuss">${carrier}${this._code(p)}</div>
    </div>`;
  }

  _deliveredKey(p) {
    const raw = p.raw || {};
    const ev = raw.events || [];
    return String(p.delivered_at || (ev[0] && ev[0].timestamp) || raw.delivered_on || '');
  }

  _doneTile(p) {
    const raw = p.raw || {};
    const ev = raw.events || [];
    const d = pkDate(this._deliveredKey(p));
    const uhr = d && pkHM(d) !== '00:00' ? `, ${pkHM(d)} Uhr` : '';
    const ort = (ev[0] && ev[0].message && ev[0].message !== 'Zugestellt') ? ev[0].message : (raw.order_status_note || (p.raw_status || ''));
    const fid = raw.delivery_photo_entity_id;
    const fs = fid && this._hass.states[fid];
    const foto = this._config.show_photo && fs && fs.attributes.entity_picture;
    // Echter Status (z. B. Rücksendung beim Absender angekommen), sonst "Zugestellt"
    const st = PK_STATUS[p.status] || PK_STATUS.delivered;
    return `<div class="kachel done" style="--f:${st.c}">
      <div class="kopf"><div class="kt"><div class="name">${pkEsc(this._name(p))}</div>
        <div class="sub">${d ? pkDay(d) + uhr : st.l}${ort ? ' · ' + pkEsc(String(ort).replace(/\.\s*$/, '')) : ''}</div></div>
        <span class="marke" style="background:${st.c};color:${st.t}">${st.l}</span></div>
      ${foto ? `<img class="foto" src="${pkEsc(foto)}" alt="Zustellfoto" loading="lazy">` : ''}
      <div class="fuss">${this._code(p)}</div>
    </div>`;
  }

  _render() {
    if (!this._hass || !this._config) return;
    const c = this._config;
    const r = this._resolve();
    const parcels = this._attr(c.entity);
    let done = (r.delivered ? this._attr(r.delivered) : [])
      .slice().sort((a, b) => this._deliveredKey(b).localeCompare(this._deliveredKey(a)));
    const total = done.length;
    if (c.delivered_count > 0) done = done.slice(0, c.delivered_count);
    this._parcels = parcels;
    const letters = this._letters(r.letters);
    const upd = r.updated && this._hass.states[r.updated];
    const sig = JSON.stringify([c, r, parcels, done, letters, upd && upd.state,
      done.map((p) => { const f = p.raw && p.raw.delivery_photo_entity_id; const s = f && this._hass.states[f]; return s && s.attributes.entity_picture; })]);
    if (sig === this._sig) return;
    this._sig = sig;
    const hist = this.shadowRoot.querySelector('details.zugestellt');
    if (hist) this._open = hist.open;
    const brief = this.shadowRoot.querySelector('details.briefe');
    if (brief) this._lettersOpen = brief.open;

    const n = parcels.length;
    const top = PK_PRIO.find((s) => parcels.some((p) => p.status === s));
    const st = top ? PK_STATUS[top] : null;
    const col = st ? st.c : PK_IDLE;

    // Untertitel: nächste Zustellung
    let sub = n === 0 ? 'Keine Pakete unterwegs' : `${n} ${n === 1 ? 'Paket' : 'Pakete'} unterwegs`;
    let sub2 = '';
    const next = parcels.map((p) => ({ p, d: pkDate(p.planned_from), b: pkDate(p.planned_to) }))
      .filter((x) => x.d).sort((a, b) => a.d - b.d)[0];
    if (next) {
      const ganz = pkWholeDay(next.d, next.b);
      sub2 = `Nächste Zustellung ${pkDay(next.d)}${ganz ? '' : ', ' + pkHM(next.d) + ' Uhr'}`;
    }
    const lt = letters.length ? `${letters.length} ${letters.length === 1 ? 'Brief' : 'Briefe'} angekündigt` : '';
    // Pille nur, wenn etwas unterwegs ist
    const pill = n > 0 && c.show_pill
      ? `<span class="status" style="background:${col};color:${st.t}">${st.l}${n > 1 ? ' · ' + n : ''}</span>` : '';
    const refresh = r.refresh && c.show_refresh
      ? `<button class="refresh" title="Jetzt aktualisieren"><ha-icon icon="mdi:refresh"></ha-icon></button>` : '';
    const symIcon = st ? st.icon : c.icon;

    let body = '';
    if (n === 0) body += `<div class="leer"><ha-icon icon="mdi:package-variant-closed"></ha-icon><span>Aktuell ist nichts unterwegs.</span></div>`;
    else body += parcels.map((p) => this._tile(p)).join('');

    if (letters.length) body += this._letterSection(letters);

    if (done.length && c.delivered_history !== 'hidden') {
      const open = c.delivered_history === 'show' || this._open;
      body += `<details class="hist zugestellt" ${open ? 'open' : ''}><summary><ha-icon icon="mdi:check-circle-outline"></ha-icon>Zuletzt zugestellt <span class="cnt">${total}</span></summary>${done.map((p) => this._doneTile(p)).join('')}</details>`;
    }
    let foot = '';
    if (c.show_updated && upd && !['unknown', 'unavailable'].includes(upd.state)) {
      const d = pkDate(upd.state);
      if (d) foot = `<div class="foot">Aktualisiert ${pkDay(d)}, ${pkHM(d)} Uhr</div>`;
    }

    this.shadowRoot.innerHTML = `<style>${HaPaketCard.css}</style>
      <ha-card>
        <div class="banner">
          <div class="symbol" style="border-color:${col};color:${col}"><ha-icon icon="${symIcon}"></ha-icon></div>
          <div class="txt"><div class="titel">${pkEsc(c.title)}</div><div class="unter"><div>${pkEsc(sub)}</div>${sub2 ? `<div>${pkEsc(sub2)}</div>` : ''}${lt ? `<div>${pkEsc(lt)}</div>` : ''}</div></div>
          ${pill}${refresh}
        </div>
        <div class="strom" style="--s:${col}"></div>
        <div class="body">${body}${foot}</div>
      </ha-card>`;

    // Antippen eines Umschlags öffnet das Foto groß
    this.shadowRoot.querySelectorAll('.umschlag').forEach((img) => img.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: img.dataset.entity }, bubbles: true, composed: true }));
    }));

    const btn = this.shadowRoot.querySelector('.refresh');
    if (btn) btn.addEventListener('click', () => {
      btn.classList.add('spin');
      this._hass.callService('button', 'press', { entity_id: r.refresh });
      setTimeout(() => btn.classList.remove('spin'), 2500);
    });
  }
}

HaPaketCard.css = `
  :host { display: block; }
  ha-card { overflow: hidden; container-type: inline-size; }
  .banner { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: #101828; color: #fff; }
  .symbol { flex: none; width: 52px; height: 52px; border-radius: 50%; border: 2px solid; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,.06); }
  .symbol ha-icon { --mdc-icon-size: 28px; }
  .txt { flex: 1; min-width: 0; }
  .titel { font-size: 18px; font-weight: 600; }
  .unter { margin-top: 3px; font-size: 12px; color: #b8c2d1; }
  .status { flex: none; padding: 3px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; white-space: nowrap; }
  .refresh { flex: none; width: 34px; height: 34px; border-radius: 50%; border: 0; background: rgba(255,255,255,.1); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; font: inherit; }
  .refresh:hover { background: rgba(255,255,255,.2); }
  .refresh.spin ha-icon { animation: pkspin 1s linear infinite; }
  @keyframes pkspin { to { transform: rotate(360deg); } }
  .strom { height: 3px; background: repeating-linear-gradient(90deg, var(--s) 0 22px, transparent 22px 36px); }
  .body { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .leer { display: flex; align-items: center; gap: 10px; padding: 14px 6px; color: var(--secondary-text-color); font-size: 14px; }
  .kachel { border-radius: 10px; padding: 10px 12px; background: var(--secondary-background-color, rgba(127,127,127,.12)); border-left: 4px solid var(--f); display: flex; flex-direction: column; gap: 6px; }
  .kachel.done { gap: 8px; }
  .kopf { display: flex; align-items: flex-start; gap: 10px; }
  .kt { flex: 1; min-width: 0; }
  .name { font-size: 14px; font-weight: 600; color: var(--primary-text-color); overflow-wrap: anywhere; }
  .sub { font-size: 12px; color: var(--secondary-text-color); margin-top: 2px; overflow-wrap: anywhere; }
  .marke { flex: none; padding: 2px 9px; border-radius: 10px; font-size: 12px; font-weight: 600; white-space: nowrap; }
  .steps { display: flex; margin: 4px 0 2px; }
  .step { flex: 1; display: flex; flex-direction: column; align-items: center; position: relative; font-size: 10px; color: var(--secondary-text-color); }
  .step::before { content: ""; position: absolute; top: 5px; left: -50%; width: 100%; height: 2px; background: var(--divider-color, rgba(127,127,127,.4)); }
  .step:first-child::before { display: none; }
  .step.on::before { background: var(--s); }
  .dot { position: relative; z-index: 1; width: 12px; height: 12px; border-radius: 50%; background: var(--card-background-color, #fff); border: 2px solid var(--divider-color, rgba(127,127,127,.5)); box-sizing: border-box; }
  .step.on .dot { background: var(--s); border-color: var(--s); }
  .step.cur .dot { box-shadow: 0 0 0 3px color-mix(in srgb, var(--s) 30%, transparent); }
  .step.cur .sl { color: var(--primary-text-color); font-weight: 600; }
  .sl { margin-top: 3px; text-align: center; line-height: 1.1; }
  .rs { font-size: 12px; color: var(--secondary-text-color); }
  .meta { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--primary-text-color); }
  .meta ha-icon { --mdc-icon-size: 16px; color: var(--secondary-text-color); flex: none; }
  .fuss { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .fuss:empty { display: none; }
  .car { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 8px; background: rgba(127,127,127,.2); color: var(--secondary-text-color); }
  .code { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--primary-color); text-decoration: none; margin-left: auto; }
  .code ha-icon { --mdc-icon-size: 14px; }
  .foto { width: 100%; max-width: 280px; border-radius: 8px; }
  .hist { margin-top: 2px; }
  .hist summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--primary-text-color); display: flex; align-items: center; gap: 6px; padding: 6px 2px; list-style: none; }
  .hist summary::-webkit-details-marker { display: none; }
  .hist summary ha-icon { --mdc-icon-size: 18px; color: #4caf50; }
  .hist[open] summary { margin-bottom: 6px; }
  .hist .kachel { margin-bottom: 8px; }
  .cnt { font-size: 11px; padding: 0 7px; border-radius: 9px; background: rgba(127,127,127,.2); font-weight: 600; }
  .umschlag { width: 100%; max-width: 320px; border-radius: 8px; cursor: pointer; }
  .hist.briefe summary ha-icon { color: #e0c93a; }
  .foot { font-size: 11px; color: var(--secondary-text-color); text-align: right; }
  /* Schmale Karten (Handy): Pille unter den Untertitel, Button bleibt oben rechts */
  @container (max-width: 420px) {
    .banner { display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; grid-template-areas: "sym txt ref" "sym pill pill"; column-gap: 12px; align-items: center; }
    .symbol { grid-area: sym; }
    .txt { grid-area: txt; }
    .refresh { grid-area: ref; align-self: start; }
    .status { grid-area: pill; justify-self: start; margin-top: 6px; }
  }
`;

/* ---------- Visueller Editor ---------- */
const PK_LABELS = {
  title: 'Titel',
  entity: 'Paketdienst (Sensor „Eingehende Pakete“)',
  show_pill: 'Statuspille',
  show_refresh: 'Aktualisieren-Button',
  show_progress: 'Fortschrittsband',
  show_times: 'Zeitfenster und Stopps',
  show_pickup: 'Abholstelle',
  show_link: 'Tracking-Link und -Nummer',
  show_carrier: 'Versanddienst-Marke (z. B. DPD)',
  show_sender: 'Absender/Verkäufer als Titel',
  show_raw_status: 'Original-Statustext des Dienstes',
  show_updated: 'Zeile „Aktualisiert“',
  show_photo: 'Zustellfoto',
  show_letters: 'Angekündigte Briefe (DHL)',
  letters_entity: 'Sensor „Angekündigte Briefe“',
  delivered_history: 'Zuletzt zugestellt',
  delivered_count: 'Anzahl zugestellter Pakete (0 = alle)',
  delivered_entity: 'Sensor „Zugestellte Pakete“',
  refresh_entity: 'Aktualisieren-Button (Entität)',
  updated_entity: 'Sensor „Letzte Aktualisierung“',
};

class HaPaketCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  _schema() {
    const incoming = pkCandidates(this._hass);
    const entitySel = { entity: { domain: 'sensor', ...(incoming.length ? { include_entities: incoming } : {}) } };
    const bool = (name) => ({ name, selector: { boolean: {} } });
    return [
      { name: 'title', selector: { text: {} } },
      { name: 'entity', required: true, selector: entitySel },
      {
        type: 'expandable', name: '', title: 'Anzeige', icon: 'mdi:eye-settings', expanded: true,
        schema: [
          bool('show_pill'), bool('show_refresh'), bool('show_progress'), bool('show_times'),
          bool('show_pickup'), bool('show_link'), bool('show_carrier'), bool('show_sender'), bool('show_raw_status'), bool('show_updated'), bool('show_letters'),
        ],
      },
      {
        type: 'expandable', name: '', title: 'Zuletzt zugestellt', icon: 'mdi:check-circle-outline',
        schema: [
          {
            name: 'delivered_history',
            selector: { select: { mode: 'dropdown', options: [
              { value: 'show', label: 'Angezeigt' },
              { value: 'collapsed', label: 'Eingeklappt' },
              { value: 'hidden', label: 'Versteckt' },
            ] } },
          },
          { name: 'delivered_count', selector: { number: { min: 0, max: 20, mode: 'box' } } },
          bool('show_photo'),
        ],
      },
      {
        type: 'expandable', name: '', title: 'Erweitert (wird automatisch erkannt)', icon: 'mdi:tune',
        schema: [
          { name: 'delivered_entity', selector: { entity: { domain: 'sensor' } } },
          { name: 'updated_entity', selector: { entity: { domain: 'sensor' } } },
          { name: 'refresh_entity', selector: { entity: { domain: 'button' } } },
          { name: 'letters_entity', selector: { entity: { domain: 'sensor' } } },
        ],
      },
    ];
  }

  _update() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement('ha-form');
      this._form.computeLabel = (s) => PK_LABELS[s.name] || s.name;
      this._form.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        const v = { ...ev.detail.value };
        // Standardwerte und leere Felder nicht in die YAML schreiben
        Object.keys(v).forEach((k) => {
          if (v[k] === '' || v[k] === undefined || v[k] === null) delete v[k];
          else if (k in PK_DEFAULTS && v[k] === PK_DEFAULTS[k]) delete v[k];
        });
        v.type = this._config.type;
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: v }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = { title: 'Pakete', ...PK_DEFAULTS, ...this._config };
  }
}

if (!customElements.get('ha-paket-card')) customElements.define('ha-paket-card', HaPaketCard);
if (!customElements.get('ha-paket-card-editor')) customElements.define('ha-paket-card-editor', HaPaketCardEditor);
window.customCards = window.customCards || [];
window.customCards.push({
  type: 'ha-paket-card',
  name: 'Paket Card',
  description: 'Paketverfolgung (DHL, Hermes, Amazon ...) mit Banner, Fortschrittsband und visuellem Editor',
  preview: false,
});
console.info(`%c HA-PAKET-CARD %c v${PAKET_CARD_VERSION} `, 'background:#101828;color:#fff', 'background:#4a90d9;color:#fff');
