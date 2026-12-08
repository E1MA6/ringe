'use strict';
{
  // ---------- Grundlagen ----------
  const $ = (s) => document.querySelector(s);
  const app = $('#app');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } },
  };
  const zwei = (n) => String(n).padStart(2, '0');
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
  const jetzt = () => { const d = new Date(); return `${heute()} ${zwei(d.getHours())}:${zwei(d.getMinutes())}:${zwei(d.getSeconds())}`; };
  const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${zwei(s % 60)}`; };
  const datumKurz = (d) => (d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' : 'noch nie');
  const MINUTE = location.hash === '#schnell' ? 4000 : 60000; // #schnell nur zum Testen am PC

  // Beispielziele für den Demo-Modus (ohne Tabelle). Echte Ziele setzt Claude in der Tabelle.
  const MUSTER = [
    ['A', 1, 'Klimmzüge Obergriff', 'emom', 10, '6', '', '', '', 'Beispielzahlen'],
    ['A', 2, 'Ring Dips', 'lernstufe', 3, '', '', '30', '60,90', 'Stufe 1: Stütz oben halten'],
    ['A', 3, 'Chin-ups an Ringen', 'emom', 10, '6', '', '', '', ''],
    ['A', 4, 'Ring-Liegestütze', 'emom', 10, '6', '', '', '', ''],
    ['B', 1, 'Klimmzüge an Ringen', 'schwer', 3, '3', '10', '', '180,300', 'Zusatzgewicht'],
    ['B', 2, 'Klimmzüge an Ringen', 'leicht', 3, '6', '5', '', '180,300', 'Zusatzgewicht'],
    ['B', 3, 'Bankdrücken', 'schwer', 3, '3', '70', '', '180,300', ''],
    ['B', 4, 'Bankdrücken', 'leicht', 3, '6', '60', '', '180,300', ''],
    ['B', 5, 'Ring Dips', 'lernstufe', 3, '', '', '30', '60,90', 'Stufe 1: Stütz oben halten'],
    ['B', 6, 'Ring Rows', 'finisher', 5, '20', '', '', '90,120', ''],
    ['B', 7, 'Ring-Liegestütze', 'finisher', 5, '12', '', '', '90,120', 'nah ans Versagen'],
  ].map(([workout, nr, uebung, art, saetze, ziel_wdh, ziel_kg, ziel_s, pause_s, hinweis]) =>
    ({ workout, nr, uebung, art, saetze, ziel_wdh, ziel_kg, ziel_s, pause_s, hinweis }));

  // Ernährungsplan für den Demo-Modus. Der echte Plan steht im Blatt „Essen“ und wird von Claude gepflegt.
  const ESSEN_MUSTER = [
    ['Mahlzeit 1', 'Eier, fertig gekocht', '5 Stück', '35 Stück', ''],
    ['Mahlzeit 1', 'Sauerkraut oder Kimchi', '200 g', '1,4 kg', ''],
    ['Mahlzeit 2', 'Sardinen', '2 Packungen', '14 Packungen', ''],
    ['Snack', 'Banane', '1 Stück', '7 Stück', ''],
    ['Shake', 'Vollmilch', '500 ml', '3,5 l', 'Alles in den Mixer'],
    ['Summe', 'Gesamt', '≈ 4.200 kcal · 245 g Eiweiß', '', ''],
  ].map(([mahlzeit, lebensmittel, menge_tag, menge_woche, hinweis]) => ({ mahlzeit, lebensmittel, menge_tag, menge_woche, hinweis }));

  const ARTNAME = { emom: 'EMOM', schwer: 'schwer', leicht: 'leicht', finisher: 'Finisher', lernstufe: 'Lernstufe' };
  const GEFUEHL = [['voll', 'Tank voll'], ['1-2', '1–2 übrig'], ['limit', 'am Limit']];

  let cfg = LS.get('cfg', { url: '', key: '' });
  const demo = () => !cfg.url;
  let ziele = LS.get('ziele', []);
  let letzte = LS.get('letzte', {});
  let essen = LS.get('essen', []);
  let queue = LS.get('queue', []);
  let T = LS.get('laufend', null); // laufendes Training
  let ticker = null;
  let seite = 'start'; // welche Seite gerade offen ist, damit das Nachladen nicht wegspringt

  // ---------- Ton und Bildschirm ----------
  let ac = null;
  function tonFrei() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state !== 'running') ac.resume();
    } catch { ac = null; }
  }
  function piep(anzahl = 1, hoch = 880) {
    if (navigator.vibrate) navigator.vibrate(200);
    if (!ac) return;
    const t0 = ac.currentTime + 0.02;
    for (let i = 0; i < anzahl; i++) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = hoch; o.type = 'square';
      g.gain.setValueAtTime(0.0001, t0 + i * 0.3);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.3 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.3 + 0.2);
      o.connect(g).connect(ac.destination);
      o.start(t0 + i * 0.3); o.stop(t0 + i * 0.3 + 0.22);
    }
  }
  let wl = null;
  async function wachHalten() {
    try { if ('wakeLock' in navigator && !wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); } } catch { wl = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && T) { wachHalten(); tonFrei(); } });

  // ---------- Verbindung zur Tabelle ----------
  async function holen() {
    if (demo()) {
      const rows = LS.get('demo_saetze', []);
      const l = {};
      rows.forEach((r) => { const d = r.zeit.slice(0, 10); if (!l[r.workout] || d > l[r.workout]) l[r.workout] = d; });
      return { ok: true, ziele: MUSTER, letzte: l, essen: ESSEN_MUSTER };
    }
    const r = await fetch(cfg.url + '?key=' + encodeURIComponent(cfg.key), { cache: 'no-store' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.fehler || 'Antwort ohne ok');
    return j;
  }
  async function senden(typ, rows) {
    if (demo()) {
      const k = typ === 'gewicht' ? 'demo_gewicht' : 'demo_saetze';
      const alt = LS.get(k, []); const ids = new Set(alt.map((r) => r.id));
      LS.set(k, alt.concat(rows.filter((r) => !ids.has(r.id))));
      return;
    }
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: cfg.key, typ, rows }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.fehler || 'Antwort ohne ok');
  }
  function merken(typ, row) { queue.push({ typ, row }); LS.set('queue', queue); abschicken(); }
  let schicktGerade = false;
  async function abschicken() {
    if (schicktGerade || !queue.length) { statusZeigen(); return; }
    schicktGerade = true;
    try {
      for (const typ of ['saetze', 'gewicht']) {
        const teil = queue.filter((q) => q.typ === typ);
        if (!teil.length) continue;
        await senden(typ, teil.map((q) => q.row));
        const weg = new Set(teil.map((q) => q.row.id));
        queue = queue.filter((q) => !(q.typ === typ && weg.has(q.row.id)));
        LS.set('queue', queue);
      }
    } catch { setTimeout(abschicken, 15000); }
    schicktGerade = false;
    statusZeigen();
  }
  function statusZeigen(text, art) {
    const s = $('#status');
    s.className = 'status' + (art ? ' ' + art : '');
    if (text) { s.textContent = text; return; }
    if (queue.length) { s.textContent = queue.length === 1 ? "1 Eintrag wartet aufs Senden" : `${queue.length} Einträge warten aufs Senden`; s.className = 'status warn'; return; }
    s.textContent = demo() ? 'Demo-Modus (keine Tabelle)' : 'Alles gespeichert';
  }
  setInterval(() => { if (queue.length) abschicken(); }, 30000);

  // ---------- Hilfen ----------
  function liste(v, n) {
    const a = String(v ?? '').split(/[;,\s]+/).filter((x) => x !== '').map(Number).filter((x) => !isNaN(x));
    if (!a.length) return Array(n).fill('');
    if (a.length === 1) return Array(n).fill(a[0]);
    while (a.length < n) a.push(a[a.length - 1]);
    return a.slice(0, n);
  }
  function bloecke(w) {
    return ziele.filter((z) => z.workout === w).sort((a, b) => Number(a.nr) - Number(b.nr)).map((z) => {
      const n = Number(z.saetze) || (z.art === 'emom' ? 10 : 3);
      return {
        uebung: z.uebung, art: z.art, n,
        wdh: liste(z.ziel_wdh, n), kg: z.ziel_kg === '' || z.ziel_kg == null ? '' : Number(z.ziel_kg),
        s: z.ziel_s === '' || z.ziel_s == null ? '' : Number(z.ziel_s),
        pause: String(z.pause_s || '').split(/[;,\s]+/).map(Number).filter((x) => x > 0),
        hinweis: z.hinweis || '',
      };
    });
  }
  function speichern() { LS.set('laufend', T); }
  function satzLog(b, satz, werte) {
    const row = { id: neueId(), zeit: jetzt(), training_id: T.id, workout: T.workout, uebung: b.uebung, art: b.art, satz: String(satz), wdh: werte.wdh ?? '', kg: werte.kg ?? '', s: werte.s ?? '', gefuehl: werte.gefuehl ?? '' };
    T.log.push(row); speichern(); merken('saetze', row);
  }
  function stop() { if (ticker) { clearInterval(ticker); ticker = null; } }
  function stepper(id, wert, schritt) {
    return `<div class="stepper"><button data-step="${id}" data-d="${-schritt}" aria-label="weniger">−</button>
      <input id="${id}" type="number" inputmode="decimal" step="${schritt}" value="${esc(wert)}">
      <button data-step="${id}" data-d="${schritt}" aria-label="mehr">+</button></div>`;
  }
  function stepperBinden() {
    app.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
      const i = $('#' + b.dataset.step); const d = Number(b.dataset.d);
      const v = Math.max(0, Math.round(((Number(i.value) || 0) + d) * 100) / 100); i.value = v;
    }));
  }
  function gefuehlHtml(wahl) {
    return `<div class="gefuehl">${GEFUEHL.map(([k, t]) => `<button data-gef="${k}" class="${wahl === k ? 'an' : ''}">${t}</button>`).join('')}</div>`;
  }
  function gefuehlBinden(fn) {
    app.querySelectorAll('[data-gef]').forEach((b) => b.addEventListener('click', () => {
      app.querySelectorAll('[data-gef]').forEach((x) => x.classList.remove('an')); b.classList.add('an'); fn(b.dataset.gef);
    }));
  }

  // ---------- Startseite ----------
  async function start() {
    stop(); $('#zurueck').hidden = true;
    zeichneStart();
    try {
      statusZeigen('Lade Ziele …');
      const j = await holen();
      ziele = j.ziele || []; letzte = j.letzte || {};
      LS.set('ziele', ziele); LS.set('letzte', letzte);
      if (Array.isArray(j.essen)) { essen = j.essen; LS.set('essen', essen); }
      statusZeigen();
    } catch {
      statusZeigen(ziele.length ? 'Offline: zeige zuletzt geladene Ziele' : 'Ziele konnten nicht geladen werden', 'fehler');
    }
    if (T) return;
    if (seite === 'start') zeichneStart();
    else if (seite === 'essen') essenSeite();
  }
  function zeichneStart() {
    seite = 'start';
    if (T) {
      app.innerHTML = `<h1>Training läuft</h1><p class="klein">Workout ${esc(T.workout)}, begonnen um ${esc(T.beginn || '')} Uhr</p>
        <button class="gross haupt" id="weiter">Weitermachen</button>
        <button class="gross neben" id="beenden">Training beenden</button>`;
      $('#weiter').onclick = () => { tonFrei(); wachHalten(); block(); };
      $('#beenden').onclick = ende;
      return;
    }
    const faellig = !letzte.A ? 'A' : !letzte.B ? 'B' : (letzte.A <= letzte.B ? 'A' : 'B');
    const gw = LS.get('gewicht_heute', null);
    app.innerHTML = `<h1>Oberkörper</h1>
      <p class="klein">Fällig ist Workout ${faellig}.</p>
      <div class="wahl">
        <button id="wA" class="${faellig === 'A' ? 'faellig' : ''}"><b>A</b>EMOM<br><span>zuletzt ${datumKurz(letzte.A)}</span></button>
        <button id="wB" class="${faellig === 'B' ? 'faellig' : ''}"><b>B</b>schwer<br><span>zuletzt ${datumKurz(letzte.B)}</span></button>
      </div>
      ${essenKnopf()}
      <h2>Gewicht heute</h2>
      ${gw && gw.datum === heute() ? `<p>Eingetragen: <b>${esc(gw.kg)} kg</b></p>` : `
      <p class="klein">Morgens nüchtern, nach dem Klo.</p>
      <div class="zeile"><input id="kg" type="number" inputmode="decimal" step="0.1" placeholder="78.4"><button class="neben" id="kgOk" style="min-height:52px;padding:0 18px">Speichern</button></div>
      <p class="fehlertext" id="kgFehler"></p>`}`;
    $('#wA').onclick = () => beginnen('A');
    $('#wB').onclick = () => beginnen('B');
    if ($('#essen')) $('#essen').onclick = essenSeite;
    const ok = $('#kgOk');
    if (ok) ok.onclick = () => {
      const v = Number(String($('#kg').value).replace(',', '.'));
      if (!(v > 30 && v < 250)) { $('#kgFehler').textContent = 'Gib dein Gewicht in kg ein, z. B. 78.4'; return; }
      const row = { id: neueId(), datum: heute(), kg: v };
      LS.set('gewicht_heute', row); merken('gewicht', row); zeichneStart();
    };
  }

  function beginnen(w) {
    const bl = bloecke(w);
    if (!bl.length) { statusZeigen('Für Workout ' + w + ' sind keine Ziele eingetragen', 'fehler'); return; }
    tonFrei(); wachHalten();
    const d = new Date();
    T = { id: `${heute()}-${w}-${neueId().slice(-4)}`, workout: w, beginn: `${zwei(d.getHours())}:${zwei(d.getMinutes())}`, bloecke: bl, bi: 0, si: 0, log: [], emom: null };
    speichern(); block();
  }

  // ---------- Ablauf ----------
  function block() {
    stop(); $('#zurueck').hidden = false;
    const b = T.bloecke[T.bi];
    if (!b) return ende();
    if (b.art === 'emom') return emom(b);
    return satz(b);
  }
  function kopfHtml(b) {
    return `<p class="klein">Übung ${T.bi + 1} von ${T.bloecke.length} · ${esc(ARTNAME[b.art] || b.art)}</p>
      <h1>${esc(b.uebung)}</h1>${b.hinweis ? `<p class="klein">${esc(b.hinweis)}</p>` : ''}`;
  }
  function naechsterBlock() { T.bi++; T.si = 0; T.emom = null; speichern(); block(); }

  // EMOM: jede Minute ein Satz
  function emom(b) {
    const E = T.emom;
    if (!E) {
      app.innerHTML = `${kopfHtml(b)}
        <div class="ziel">10 Minuten, pro Minute: <b>${esc(b.wdh.join(' · '))}</b></div>
        <button class="gross haupt" id="los">Start</button>
        <button class="gross neben" id="skip">Übung überspringen</button>`;
      $('#los').onclick = () => { tonFrei(); wachHalten(); piep(2, 1040); T.emom = { start: Date.now(), fertig: {}, gef: null }; speichern(); emom(b); };
      $('#skip').onclick = naechsterBlock;
      return;
    }
    let letzteMin = -1;
    const zeichne = () => {
      const t = Date.now() - E.start;
      const min = Math.floor(t / MINUTE);
      if (min >= b.n) { stop(); return emomGefuehl(b); }
      const neu = min !== letzteMin;
      if (neu && letzteMin !== -1) piep(2, 1040);
      if (neu) {
        letzteMin = min;
        const erledigt = E.fertig[min] != null;
        app.innerHTML = `${kopfHtml(b)}
          <div class="uhr" id="uhr">${mmss(MINUTE - (t % MINUTE))}</div>
          <div class="unter">Minute ${min + 1} von ${b.n}</div>
          <div class="punkte">${b.wdh.map((_, i) => `<i class="${E.fertig[i] != null ? 'ok' : i < min ? 'fehlt' : i === min ? 'jetzt' : ''}">${E.fertig[i] != null ? E.fertig[i] : i + 1}</i>`).join('')}</div>
          ${erledigt ? `<p class="ziel">Gespeichert: <b>${E.fertig[min]}</b> Wdh. Pause bis zur nächsten Minute.</p>` : `
          <div class="ziel">Ziel: <b>${b.wdh[min]}</b> Wdh</div>
          ${stepper('wdh', b.wdh[min], 1)}
          <button class="gross haupt" id="ok">Geschafft</button>`}
          <button class="leise" id="abbr">Übung abbrechen</button>`;
        stepperBinden();
        const ok = $('#ok');
        if (ok) ok.onclick = () => {
          const w = Number($('#wdh').value) || 0;
          E.fertig[min] = w; speichern();
          satzLog(b, min + 1, { wdh: w });
          letzteMin = -1; zeichne();
        };
        $('#abbr').onclick = () => { stop(); emomGefuehl(b); };
      } else {
        const u = $('#uhr'); if (u) u.textContent = mmss(MINUTE - (t % MINUTE));
        const rest = MINUTE - (t % MINUTE);
        if (rest <= 3000 && !E['p' + min]) { E['p' + min] = 1; piep(1, 660); }
      }
    };
    zeichne();
    ticker = setInterval(zeichne, 250);
  }
  function emomGefuehl(b) {
    let gef = null;
    app.innerHTML = `${kopfHtml(b)}<h2>Wie war der Block?</h2>${gefuehlHtml(null)}
      <p class="fehlertext" id="f"></p>
      <button class="gross haupt" id="ok">Weiter</button>`;
    gefuehlBinden((g) => { gef = g; $('#f').textContent = ''; });
    $('#ok').onclick = () => {
      if (!gef) { $('#f').textContent = 'Wähle zuerst, wie es sich angefühlt hat.'; return; }
      satzLog(b, 'Block', { gefuehl: gef });
      naechsterBlock();
    };
  }

  // Normale Sätze (schwer, leicht, Finisher, Lernstufe)
  function satz(b) {
    if (T.si >= b.n) return pause(b, true);
    const i = T.si;
    const mitS = b.s !== '';
    const mitKg = b.kg !== '';
    const vorher = T.log.filter((r) => r.uebung === b.uebung && r.art === b.art && r.kg !== '').pop();
    const kgStart = vorher ? vorher.kg : b.kg; // geändertes Gewicht gilt für die nächsten Sätze weiter
    let gef = null;
    app.innerHTML = `${kopfHtml(b)}
      <div class="punkte">${Array.from({ length: b.n }, (_, k) => `<i class="${k < i ? 'ok' : k === i ? 'jetzt' : ''}">${k + 1}</i>`).join('')}</div>
      <div class="ziel">Satz ${i + 1} von ${b.n}: <b>${mitS ? b.s + ' s' : esc(b.wdh[i]) + ' Wdh'}</b>${mitKg ? ` mit <b>${esc(b.kg)} kg</b>` : ''}</div>
      <div class="feldname">${mitS ? 'Sekunden' : 'Wiederholungen'}</div>
      ${stepper('wert', mitS ? b.s : b.wdh[i], mitS ? 5 : 1)}
      ${mitKg ? `<div class="feldname">kg</div>${stepper('kg', kgStart, 2.5)}` : ''}
      <div class="feldname">Gefühl${b.art === 'lernstufe' ? ' (freiwillig)' : ''}</div>${gefuehlHtml(null)}
      <p class="fehlertext" id="f"></p>
      <button class="gross haupt" id="ok">Satz speichern</button>
      <button class="leise" id="skip">Übung überspringen</button>`;
    stepperBinden();
    gefuehlBinden((g) => { gef = g; $('#f').textContent = ''; });
    $('#ok').onclick = () => {
      if (!gef && b.art !== 'lernstufe') { $('#f').textContent = 'Wähle zuerst, wie es sich angefühlt hat.'; return; }
      const v = Number($('#wert').value) || 0;
      const werte = mitS ? { s: v } : { wdh: v };
      if (mitKg) werte.kg = Number($('#kg').value) || 0;
      werte.gefuehl = gef || '';
      satzLog(b, i + 1, werte);
      T.si++; speichern();
      pause(b, T.si >= b.n);
    };
    $('#skip').onclick = naechsterBlock;
  }
  function pause(b, blockFertig) {
    stop();
    const t0 = Date.now();
    const marken = b.pause.length ? b.pause : [];
    const gepiept = new Set();
    const naechste = T.bloecke[T.bi + 1];
    app.innerHTML = `${kopfHtml(b)}
      <div class="uhr pause" id="uhr">0:00</div>
      <div class="unter">${marken.length ? 'Piep bei ' + marken.map((s) => mmss(s * 1000)).join(' und ') : 'Pause'}</div>
      ${blockFertig ? `<p class="ziel">Übung fertig.${naechste ? ` Als Nächstes: <b>${esc(naechste.uebung)}</b>` : ''}</p>` : ''}
      <button class="gross haupt" id="weiter">${blockFertig ? (naechste ? 'Nächste Übung' : 'Training beenden') : 'Nächster Satz'}</button>`;
    ticker = setInterval(() => {
      const t = Date.now() - t0;
      $('#uhr').textContent = mmss(t);
      marken.forEach((s, k) => { if (t >= s * 1000 * (MINUTE / 60000) && !gepiept.has(s)) { gepiept.add(s); piep(k === marken.length - 1 ? 3 : 2, 1040); $('#uhr').classList.remove('pause'); } });
    }, 250);
    $('#weiter').onclick = () => { stop(); if (blockFertig) naechsterBlock(); else satz(b); };
  }

  // Ende
  function ende() {
    stop();
    const log = T ? T.log : [];
    const w = T ? T.workout : '';
    const zeilen = log.filter((r) => r.satz !== 'Block');
    const gruppen = {};
    zeilen.forEach((r) => { const k = r.uebung + ' (' + (ARTNAME[r.art] || r.art) + ')'; (gruppen[k] = gruppen[k] || []).push(r); });
    if (T && T.log.length) { letzte[w] = heute(); LS.set('letzte', letzte); }
    T = null; LS.del('laufend');
    $('#zurueck').hidden = true;
    app.innerHTML = `<h1>Training fertig</h1>
      <div class="hinweis">Schreib Claude: <b>„Training fertig“</b></div>
      ${Object.keys(gruppen).length ? `<table><thead><tr><th>Übung</th><th class="zahl">Sätze</th></tr></thead><tbody>
      ${Object.entries(gruppen).map(([k, rs]) => `<tr><td>${esc(k)}</td><td class="zahl">${rs.map((r) => (r.s !== '' ? r.s + 's' : r.wdh) + (r.kg !== '' ? '@' + r.kg : '')).map(esc).join(' · ')}</td></tr>`).join('')}
      </tbody></table>` : '<p class="klein">Keine Sätze eingetragen.</p>'}
      <button class="gross neben" id="home">Zur Startseite</button>`;
    $('#home').onclick = start;
    abschicken();
  }

  // ---------- Essen ----------
  // Haken gelten nur für heute und bleiben auf dem Handy.
  function haken() {
    const h = LS.get('essen_haken', null);
    return h && h.datum === heute() ? h : { datum: heute(), an: {} };
  }
  function mahlzeiten() {
    const g = [];
    essen.filter((r) => r.mahlzeit && r.mahlzeit !== 'Summe').forEach((r) => {
      let m = g.find((x) => x.name === r.mahlzeit);
      if (!m) { m = { name: r.mahlzeit, rows: [] }; g.push(m); }
      m.rows.push(r);
    });
    return g;
  }
  function essenKnopf() {
    const g = mahlzeiten();
    if (!g.length) return '';
    const h = haken();
    const n = g.filter((m) => h.an[m.name]).length;
    return `<button class="gross neben" id="essen">Essen heute <span class="zaehler">${n} von ${g.length}</span></button>`;
  }
  function essenSeite() {
    stop(); seite = 'essen'; $('#zurueck').hidden = false;
    const g = mahlzeiten();
    const h = haken();
    const summe = essen.filter((r) => r.mahlzeit === 'Summe');
    const einkauf = essen.filter((r) => r.menge_woche);
    app.innerHTML = `<h1>Essen</h1>
      <p class="klein">Jeden Tag gleich. Tippe eine Mahlzeit an, wenn du sie gegessen hast. Um Mitternacht ist wieder alles leer.</p>
      ${g.length ? g.map((m, i) => `<button class="mahlzeit${h.an[m.name] ? ' an' : ''}" data-mz="${i}" aria-pressed="${h.an[m.name] ? 'true' : 'false'}">
        <span class="mkopf"><span class="haken" aria-hidden="true">${h.an[m.name] ? '✓' : ''}</span>${esc(m.name)}</span>
        <span class="liste">${m.rows.map((r) => `<span class="posten"><span>${esc(r.lebensmittel)}${r.hinweis ? `<small>${esc(r.hinweis)}</small>` : ''}</span><span class="menge">${esc(r.menge_tag)}</span></span>`).join('')}</span>
      </button>`).join('') : '<p class="klein">Im Blatt „Essen“ steht noch kein Plan.</p>'}
      ${summe.length ? `<h2>Pro Tag</h2><table><tbody>${summe.map((r) => `<tr><td>${esc(r.lebensmittel)}</td><td class="zahl">${esc(r.menge_tag)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${einkauf.length ? `<details><summary>Einkaufsliste für 7 Tage</summary><table><tbody>
        ${einkauf.map((r) => `<tr><td>${esc(r.lebensmittel)}</td><td class="zahl">${esc(r.menge_woche)}</td></tr>`).join('')}</tbody></table></details>` : ''}`;
    app.querySelectorAll('[data-mz]').forEach((b) => b.addEventListener('click', () => {
      const name = g[Number(b.dataset.mz)].name;
      const jetztH = haken();
      if (jetztH.an[name]) delete jetztH.an[name]; else jetztH.an[name] = true;
      LS.set('essen_haken', jetztH);
      const offen = app.querySelector('details') && app.querySelector('details').open;
      essenSeite();
      if (offen) app.querySelector('details').open = true;
    }));
  }

  // ---------- Einstellungen ----------
  function einstellungen() {
    stop(); seite = 'einst'; $('#zurueck').hidden = false;
    app.innerHTML = `<h1>Einstellungen</h1>
      <p class="klein">Ohne Adresse läuft die App im Demo-Modus mit Beispielzahlen. Adresse und Schlüssel bekommst du bei der Einrichtung des Google-Skripts.</p>
      <div class="feldname">Adresse des Google-Skripts</div>
      <input id="url" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cfg.url)}">
      <div class="feldname">Schlüssel</div>
      <input id="key" type="text" autocomplete="off" value="${esc(cfg.key)}">
      <p class="fehlertext" id="f"></p>
      <button class="gross haupt" id="ok">Speichern und testen</button>
      <p class="klein">${queue.length} Einträge warten aufs Senden.</p>`;
    $('#ok').onclick = async () => {
      const url = $('#url').value.trim(), key = $('#key').value.trim();
      if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { $('#f').textContent = 'Die Adresse muss mit https://script.google.com/ beginnen.'; return; }
      if (url && !key) { $('#f').textContent = 'Trag auch den Schlüssel ein.'; return; }
      cfg = { url, key }; LS.set('cfg', cfg);
      $('#f').textContent = 'Teste …';
      try { await holen(); $('#f').textContent = ''; statusZeigen('Verbindung klappt'); start(); }
      catch (e) { $('#f').textContent = 'Verbindung klappt nicht: ' + e.message; statusZeigen('Keine Verbindung zur Tabelle', 'fehler'); }
    };
  }

  $('#einst').onclick = einstellungen;
  $('#zurueck').onclick = () => { stop(); start(); };
  statusZeigen();
  start();
  abschicken();
}
