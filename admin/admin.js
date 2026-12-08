// Admin-Bereich: Login, Turniere, Bilder, Sicherung. Spricht mit api.php.
(function () {
  const $ = s => document.querySelector(s);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = d => d.split('-').reverse().join('.');
  let csrf = '';

  // ---------- Server ----------
  async function api(aktion, daten) {
    const opt = { credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf } };
    if (daten) {
      const fd = daten instanceof FormData ? daten : Object.entries(daten).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
      Object.assign(opt, { method: 'POST', body: fd });
    }
    let res;
    try { res = await fetch('api.php?aktion=' + aktion, opt); }
    catch { throw new Error('Keine Verbindung zum Server.'); }
    let json;
    try { json = await res.json(); }
    catch { throw new Error(res.status === 404 || res.status === 501 ? 'Der Admin-Bereich braucht PHP auf dem Server.' : 'Der Server hat nicht wie erwartet geantwortet.'); }
    if (json.abgemeldet) { zeigeLogin(); throw new Error('Bitte neu anmelden.'); }
    return json;
  }
  function meldung(el, text, art) { el.className = 'msg ' + (art || ''); el.innerHTML = text; el.hidden = !text; }

  // ---------- Start / Login ----------
  async function start() {
    let s;
    try { s = await api('status'); } catch (e) { zeigeLogin(); meldung($('#m-login'), esc(e.message), 'err'); return; }
    csrf = s.csrf;
    $('#w-setup').hidden = s.eingerichtet;
    $('#w-https').hidden = s.verbindung_ok;
    $('#w-http').hidden = s.https || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    $('#f-login').hidden = !s.eingerichtet || !s.verbindung_ok;
    $('#b-logout').hidden = !!s.ohne_passwort;
    $('#w-lokal').hidden = !s.ohne_passwort;
    s.angemeldet ? zeigeApp() : zeigeLogin();
  }
  function zeigeLogin() { $('#v-app').hidden = true; $('#v-login').hidden = false; $('#pw').focus(); }
  function zeigeApp() { $('#v-login').hidden = true; $('#v-app').hidden = false; ladeTurniere(); ladeBilder(); }

  $('#f-login').addEventListener('submit', async e => {
    e.preventDefault();
    const knopf = e.target.querySelector('button'); knopf.disabled = true;
    try {
      const r = await api('login', { passwort: $('#pw').value });
      if (!r.ok) { meldung($('#m-login'), esc(r.fehler), 'err'); return; }
      csrf = r.csrf; $('#pw').value = ''; meldung($('#m-login'), ''); zeigeApp();
    } catch (err) { meldung($('#m-login'), esc(err.message), 'err'); }
    finally { knopf.disabled = false; }
  });
  $('#b-logout').addEventListener('click', async () => { await api('logout', {}).catch(() => {}); location.reload(); });

  // ---------- Reiter ----------
  document.querySelectorAll('header nav button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('header nav button').forEach(x => x.classList.toggle('on', x === b));
    ['turniere', 'bilder', 'sicherung'].forEach(t => $('#t-' + t).hidden = t !== b.dataset.tab);
  }));

  function ablage(zone, input, fn) {
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); fn([...e.dataTransfer.files]); });
    [].concat(input).forEach(i => i.addEventListener('change', () => { const f = [...i.files]; i.value = ''; fn(f); }));
  }

  // ================= Turniere =================
  let turniere = [], zeigeAnzahl = 30, neuDatum = null, auswahl = null;

  async function ladeTurniere() {
    const r = await api('turniere');
    if (r.ok) { turniere = r.turniere; zeigeTurniere(); }
  }
  function zeigeTurniere() {
    const q = $('#s-turniere').value.trim().toLowerCase();
    const liste = turniere.filter(t => !q || (fmt(t.date) + ' ' + t.title).toLowerCase().includes(q));
    $('#n-turniere').textContent = `(${turniere.length})`;
    $('#l-turniere').innerHTML = liste.slice(0, zeigeAnzahl).map(t => `
      <tr class="${t.date === neuDatum ? 'neu' : ''}">
        <td class="dt">${fmt(t.date)}</td><td>${esc(t.title)}</td><td class="num">${t.paare}</td>
        <td class="knopf"><a class="btn ghost klein" href="../#ergebnisse/${t.date}" target="_blank" rel="noopener">Ansehen</a><button class="btn ghost klein rot" data-loeschen="${t.date}">Löschen</button></td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">Keine Turniere gefunden.</td></tr>';
    $('#b-mehr').hidden = liste.length <= zeigeAnzahl;
  }
  $('#s-turniere').addEventListener('input', () => { zeigeAnzahl = 30; zeigeTurniere(); });
  $('#b-mehr').addEventListener('click', () => { zeigeAnzahl += 60; zeigeTurniere(); });
  $('#l-turniere').addEventListener('click', async e => {
    const d = e.target.dataset.loeschen; if (!d) return;
    const t = turniere.find(x => x.date === d);
    if (!confirm(`Turnier vom ${fmt(d)} („${t.title}“) wirklich löschen?\n\nEs verschwindet sofort von der Website. Das lässt sich nur durch erneutes Hochladen rückgängig machen.`)) return;
    try {
      const r = await api('turnier_loeschen', { datum: d });
      if (!r.ok) throw new Error(r.fehler);
      turniere = turniere.filter(x => x.date !== d); zeigeTurniere();
      meldung($('#m-turnier'), `Turnier vom ${fmt(d)} gelöscht.`, 'ok');
    } catch (err) { meldung($('#m-turnier'), esc(err.message), 'err'); }
  });

  function turnierZuruecksetzen() {
    auswahl = null; $('#p-turnier').hidden = true; $('#b-turnier').disabled = true; $('#b-turnier-weg').hidden = true;
  }
  async function turnierWaehlen(files) {
    turnierZuruecksetzen(); meldung($('#m-turnier'), '');
    if (!files.length) return;
    try {
      auswahl = await window.RuderSyv.sammeln(files);
      const e = auswahl.eintrag;
      const sieger = e.sections.map(s => { const i = Math.max(s.columns.indexOf('Paar'), s.columns.indexOf('Team')); return s.rows[0] && s.rows[0][i]; }).filter(Boolean);
      const paare = e.sections.reduce((n, s) => n + s.rows.length, 0);
      const vorhanden = turniere.some(t => t.date === e.date);
      $('#p-turnier').innerHTML = `
        <div class="d">${fmt(e.date)}</div><div class="t">${esc(e.title)}</div>
        <div class="muted">${paare} Paare · Sieger: ${esc(sieger.join(' · ') || '–')}</div>
        <div class="pages">${['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'].map(s => `<span class="${auswahl.dateien[s] ? '' : 'no'}">${auswahl.dateien[s] ? '✓' : '–'} ${s}</span>`).join('')}</div>
        ${vorhanden ? '<p class="hinweis">Für dieses Datum gibt es schon ein Ergebnis. Beim Hochladen wird nachgefragt, ob es ersetzt werden soll.</p>' : ''}`;
      $('#p-turnier').hidden = false; $('#b-turnier').disabled = false; $('#b-turnier-weg').hidden = false;
    } catch (err) { meldung($('#m-turnier'), esc(err.message), 'err'); }
  }
  async function turnierSenden(ersetzen) {
    const fd = new FormData();
    fd.append('eintrag', JSON.stringify(auswahl.eintrag));
    if (ersetzen) fd.append('ueberschreiben', '1');
    for (const [s, f] of Object.entries(auswahl.dateien)) fd.append(s, f, s + '.html');
    $('#b-turnier').disabled = true; meldung($('#m-turnier'), 'Wird hochgeladen …');
    try {
      const r = await api('turnier_hochladen', fd);
      if (r.konflikt && !ersetzen) {
        if (confirm(`${r.fehler}\n\nSoll es durch die neue Datei ersetzt werden (z. B. nach einer Korrektur)?`)) return turnierSenden(true);
        $('#b-turnier').disabled = false; meldung($('#m-turnier'), 'Nicht hochgeladen – das vorhandene Ergebnis bleibt.'); return;
      }
      if (!r.ok) throw new Error(r.fehler);
      const link = `<a href="../#ergebnisse/${r.datum}" target="_blank" rel="noopener">Auf der Website ansehen ↗</a>`;
      meldung($('#m-turnier'), r.unveraendert
        ? `Dieses Turnier ist schon genau so online. ${link}`
        : `${r.ersetzt ? 'Ersetzt' : 'Hochgeladen'}: ${esc(r.titel)}, ${fmt(r.datum)}. ${link}`, 'ok');
      neuDatum = r.datum; turnierZuruecksetzen(); ladeTurniere();
    } catch (err) { $('#b-turnier').disabled = false; meldung($('#m-turnier'), esc(err.message), 'err'); }
  }
  ablage($('#d-turnier'), [$('#i-turnier'), $('#i-turnier-ordner')], turnierWaehlen);
  $('#b-turnier').addEventListener('click', () => auswahl && turnierSenden(false));
  $('#b-turnier-weg').addEventListener('click', () => { turnierZuruecksetzen(); meldung($('#m-turnier'), ''); });

  // ================= Bilder =================
  let bilder = [];
  async function ladeBilder() {
    const r = await api('bilder');
    if (r.ok) { bilder = r.bilder; zeigeBilder(); }
  }
  function zeigeBilder() {
    $('#leer-bilder').hidden = bilder.length > 0;
    $('#l-bilder').innerHTML = bilder.map((b, i) => `
      <div class="bild" data-id="${esc(b.id)}">
        <img src="../${esc(b.klein || b.datei)}" alt="">
        <div class="unten">
          <input type="text" value="${esc(b.titel)}" placeholder="Bildunterschrift …" maxlength="200" data-titel>
          <div class="zeile">
            <button class="btn ghost klein" data-schieben="-1" ${i === 0 ? 'disabled' : ''} title="Nach vorne">←</button>
            <button class="btn ghost klein" data-schieben="1" ${i === bilder.length - 1 ? 'disabled' : ''} title="Nach hinten">→</button>
            <button class="btn ghost klein rot" data-weg>Löschen</button>
          </div>
          <div class="status"></div>
        </div>
      </div>`).join('');
  }
  async function bildAktion(aktion, daten, karte) {
    try {
      const r = await api(aktion, daten);
      if (!r.ok) throw new Error(r.fehler);
      bilder = r.bilder; return true;
    } catch (err) { alert(err.message); return false; }
  }
  $('#l-bilder').addEventListener('change', async e => {
    if (!e.target.matches('[data-titel]')) return;
    const karte = e.target.closest('.bild');
    if (await bildAktion('bild_aendern', { id: karte.dataset.id, titel: e.target.value })) {
      const s = karte.querySelector('.status'); s.textContent = 'Gespeichert ✓'; setTimeout(() => s.textContent = '', 2000);
    }
  });
  $('#l-bilder').addEventListener('click', async e => {
    const karte = e.target.closest('.bild'); if (!karte) return;
    const id = karte.dataset.id, i = bilder.findIndex(b => b.id === id);
    if (e.target.dataset.schieben) {
      const ids = bilder.map(b => b.id), j = i + +e.target.dataset.schieben;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      if (await bildAktion('bilder_reihenfolge', { ids: JSON.stringify(ids) })) zeigeBilder();
    } else if (e.target.hasAttribute('data-weg')) {
      if (!confirm('Dieses Bild wirklich löschen? Es verschwindet sofort von der Website.')) return;
      if (await bildAktion('bild_loeschen', { id })) zeigeBilder();
    }
  });

  // Verkleinert ein Foto im Browser und erzeugt ein neues JPEG (ohne GPS-/Kameradaten).
  async function verkleinern(file, max, qualitaet) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { throw new Error(`„${file.name}“ kann nicht gelesen werden${/\.heic$/i.test(file.name) ? ' (HEIC bitte am iPhone als JPEG exportieren oder in Safari hochladen)' : ''}.`); }
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', qualitaet));
  }
  async function bilderHochladen(files) {
    const fotos = files.filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    const m = $('#m-bilder');
    if (!fotos.length) { m.hidden = false; m.textContent = 'Keine Fotos gefunden.'; return; }
    let fertig = 0; const fehler = [];
    m.hidden = false;
    for (const f of fotos) {
      m.textContent = `Lade Foto ${fertig + fehler.length + 1} von ${fotos.length} hoch …`;
      try {
        const fd = new FormData();
        fd.append('bild', await verkleinern(f, 1600, 0.85), 'bild.jpg');
        fd.append('klein', await verkleinern(f, 800, 0.8), 'klein.jpg');
        fd.append('titel', '');
        const r = await api('bild_hochladen', fd);
        if (!r.ok) throw new Error(r.fehler);
        bilder = r.bilder; fertig++; zeigeBilder();
      } catch (err) { fehler.push(err.message); }
    }
    m.innerHTML = `${fertig} Foto${fertig === 1 ? '' : 's'} hochgeladen.` + (fertig ? ' Jetzt noch die Bildunterschriften eintragen.' : '')
      + fehler.map(t => `<br><span style="color:var(--red)">${esc(t)}</span>`).join('');
  }
  ablage($('#d-bilder'), $('#i-bilder'), bilderHochladen);

  start();
})();
