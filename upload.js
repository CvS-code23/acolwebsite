// Hochladen direkt auf der Website: „Turnier hochladen“ (Ergebnisse) und „Fotos hinzufügen“ (Bilder).
// Gespeichert wird über admin/api.php (PHP); Passwort einmal pro Sitzung.
(function () {
  const API = 'admin/api.php';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = d => d.split('-').reverse().join('.');
  let csrf = '', status = null;

  // Merkt sich (nur in diesem Browser-Tab), ob jemand zum Hochladen angemeldet ist – dann gibt es „Foto löschen“
  const merken = an => { try { an ? sessionStorage.setItem('acol-upload', '1') : sessionStorage.removeItem('acol-upload'); } catch {} };
  const gemerkt = () => { try { return sessionStorage.getItem('acol-upload') === '1'; } catch { return false; } };

  // ---------- Server ----------
  async function api(aktion, daten) {
    const opt = { credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf } };
    if (daten) {
      const fd = daten instanceof FormData ? daten : Object.entries(daten).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
      Object.assign(opt, { method: 'POST', body: fd });
    }
    let res;
    try { res = await fetch(API + '?aktion=' + aktion, opt); }
    catch { throw new Error('Keine Verbindung zum Server.'); }
    let json;
    try { json = await res.json(); }
    catch { throw new Error('Hochladen geht nur, wenn die Website über einen Server mit PHP läuft.'); }
    if (json.abgemeldet) { status = null; merken(false); }
    return json;
  }
  async function statusHolen() {
    status = await api('status');
    csrf = status.csrf;
    merken(status.angemeldet);
    return status;
  }
  function meldung(el, text, art) { el.className = 'up-msg ' + (art || ''); el.innerHTML = text; el.hidden = !text; }

  // Öffnet einen Dialog und zeigt das Passwortfeld nur, wenn noch nicht angemeldet
  async function oeffnen(dlg) {
    const msg = $('.up-msg', dlg), feld = $('.up-field', dlg);
    meldung(msg, ''); feld.hidden = true;
    dlg.showModal();
    try {
      const s = await statusHolen();
      if (!s.verbindung_ok) return meldung(msg, 'Hochladen geht nur über eine verschlüsselte Verbindung (https://).', 'err');
      if (!s.eingerichtet) return meldung(msg, 'Es ist noch kein Upload-Passwort eingerichtet (admin/config.php).', 'err');
      feld.hidden = s.angemeldet;
    } catch (err) { meldung(msg, esc(err.message), 'err'); }
  }
  // Meldet an, falls nötig. Gibt false zurück, wenn es nicht geklappt hat.
  async function anmelden(dlg) {
    if (status && status.angemeldet) return true;
    const pw = $('.up-field input', dlg), msg = $('.up-msg', dlg);
    if (!status) await statusHolen();
    if (status.angemeldet) return true;
    if (!pw.value) { $('.up-field', dlg).hidden = false; meldung(msg, 'Bitte das Upload-Passwort eingeben.', 'err'); pw.focus(); return false; }
    const r = await api('login', { passwort: pw.value });
    if (!r.ok) { meldung(msg, esc(r.fehler), 'err'); pw.select(); return false; }
    csrf = r.csrf; status.angemeldet = true; merken(true); pw.value = ''; $('.up-field', dlg).hidden = true;
    return true;
  }
  function ablage(dlg, fn) {
    const zone = $('.up-drop', dlg);
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); fn([...e.dataTransfer.files]); });
    dlg.querySelectorAll('.up-drop input').forEach(i => i.addEventListener('change', () => { const f = [...i.files]; i.value = ''; fn(f); }));
  }
  function schliessbar(dlg) {
    $('.up-close', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  }
  // Neu laden, damit die Seite die frischen Daten zeigt
  function neuLaden(hash) { location.hash = hash; location.reload(); }

  // ================= Turnier =================
  const dT = $('#dlg-turnier');
  let auswahl = null;
  function turnierLeeren() { auswahl = null; $('.up-preview', dT).hidden = true; $('.up-send', dT).disabled = true; }

  async function turnierWaehlen(files) {
    turnierLeeren(); meldung($('.up-msg', dT), '');
    if (!files.length) return;
    try {
      auswahl = await window.RuderSyv.sammeln(files);
      const e = auswahl.eintrag;
      const sieger = e.sections.map(s => { const i = Math.max(s.columns.indexOf('Paar'), s.columns.indexOf('Team')); return s.rows[0] && s.rows[0][i]; }).filter(Boolean);
      const paare = e.sections.reduce((n, s) => n + s.rows.length, 0);
      const vorhanden = (window.ERGEBNISSE || []).some(t => t.date === e.date);
      const p = $('.up-preview', dT);
      p.innerHTML = `
        <div class="up-date">${fmt(e.date)}</div><div class="up-title">${esc(e.title)}</div>
        <div class="muted">${paare} Paare · Sieger: ${esc(sieger.join(' · ') || '–')}</div>
        <div class="up-pages">${['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'].map(s => `<span class="${auswahl.dateien[s] ? '' : 'no'}">${auswahl.dateien[s] ? '✓' : '–'} ${s}</span>`).join('')}</div>
        ${vorhanden ? '<p class="up-warn">Für dieses Datum gibt es schon ein Ergebnis. Beim Hochladen wird nachgefragt, ob es ersetzt werden soll.</p>' : ''}`;
      p.hidden = false; $('.up-send', dT).disabled = false;
    } catch (err) { meldung($('.up-msg', dT), esc(err.message), 'err'); }
  }
  async function turnierSenden(ersetzen) {
    const knopf = $('.up-send', dT), msg = $('.up-msg', dT);
    knopf.disabled = true;
    try {
      if (!await anmelden(dT)) return;
      const fd = new FormData();
      fd.append('eintrag', JSON.stringify(auswahl.eintrag));
      if (ersetzen) fd.append('ueberschreiben', '1');
      for (const [s, f] of Object.entries(auswahl.dateien)) fd.append(s, f, s + '.html');
      meldung(msg, 'Wird hochgeladen …');
      const r = await api('turnier_hochladen', fd);
      if (r.konflikt && !ersetzen) {
        if (confirm(`${r.fehler}\n\nSoll es durch die neue Datei ersetzt werden (z. B. nach einer Korrektur)?`)) return turnierSenden(true);
        return meldung(msg, 'Nicht hochgeladen – das vorhandene Ergebnis bleibt.');
      }
      if (!r.ok) throw new Error(r.fehler);
      meldung(msg, r.unveraendert ? 'Dieses Turnier ist schon genau so online.' : `${r.ersetzt ? 'Ersetzt' : 'Hochgeladen'}: ${esc(r.titel)}, ${fmt(r.datum)}.`, 'ok');
      setTimeout(() => neuLaden('#ergebnisse/' + r.datum), 900);
    } catch (err) { meldung(msg, esc(err.message), 'err'); }
    finally { knopf.disabled = !auswahl; }
  }
  $('#b-turnier').addEventListener('click', () => { turnierLeeren(); oeffnen(dT); });
  ablage(dT, turnierWaehlen);
  $('.up-send', dT).addEventListener('click', () => auswahl && turnierSenden(false));
  schliessbar(dT);

  // ================= Fotos =================
  const dB = $('#dlg-bilder');
  let fotos = [];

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
  function fotosZeigen() {
    $('.up-fotos', dB).innerHTML = fotos.map((f, i) => `
      <div class="up-foto"><img src="${f.url}" alt=""><input type="text" placeholder="Bildunterschrift (optional)" maxlength="200" data-i="${i}" value="${esc(f.titel)}"><button type="button" class="up-weg" data-weg="${i}" aria-label="Entfernen">×</button></div>`).join('');
    $('.up-send', dB).disabled = !fotos.length;
    $('.up-send', dB).textContent = fotos.length > 1 ? `${fotos.length} Fotos hochladen` : 'Foto hochladen';
  }
  function fotosLeeren() { fotos.forEach(f => URL.revokeObjectURL(f.url)); fotos = []; fotosZeigen(); }
  function fotosWaehlen(files) {
    meldung($('.up-msg', dB), '');
    const neu = files.filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!neu.length) return meldung($('.up-msg', dB), 'Keine Fotos gefunden.', 'err');
    fotos.push(...neu.map(file => ({ file, titel: '', url: URL.createObjectURL(file) })));
    fotosZeigen();
  }
  $('.up-fotos', dB).addEventListener('input', e => { if (e.target.dataset.i) fotos[+e.target.dataset.i].titel = e.target.value; });
  $('.up-fotos', dB).addEventListener('click', e => {
    const i = e.target.dataset.weg; if (i === undefined) return;
    URL.revokeObjectURL(fotos[+i].url); fotos.splice(+i, 1); fotosZeigen();
  });
  async function fotosSenden() {
    const knopf = $('.up-send', dB), msg = $('.up-msg', dB);
    knopf.disabled = true;
    let fertig = 0; const fehler = [];
    try {
      if (!await anmelden(dB)) return;
      for (const f of fotos) {
        meldung(msg, `Lade Foto ${fertig + fehler.length + 1} von ${fotos.length} hoch …`);
        try {
          const fd = new FormData();
          fd.append('bild', await verkleinern(f.file, 1600, 0.85), 'bild.jpg');
          fd.append('klein', await verkleinern(f.file, 800, 0.8), 'klein.jpg');
          fd.append('titel', f.titel.trim());
          const r = await api('bild_hochladen', fd);
          if (!r.ok) throw new Error(r.fehler);
          fertig++;
        } catch (err) { fehler.push(err.message); }
      }
      if (fehler.length) {
        meldung(msg, `${fertig} von ${fotos.length} Fotos hochgeladen.` + fehler.map(t => `<br>${esc(t)}`).join(''), 'err');
        if (fertig) setTimeout(() => neuLaden('#bilder'), 2500);
      } else {
        meldung(msg, `${fertig} Foto${fertig === 1 ? '' : 's'} hochgeladen.`, 'ok');
        setTimeout(() => neuLaden('#bilder'), 900);
      }
    } catch (err) { meldung(msg, esc(err.message), 'err'); }
    finally { knopf.disabled = !fotos.length; }
  }
  $('#b-bilder').addEventListener('click', () => { fotosLeeren(); oeffnen(dB); });
  ablage(dB, fotosWaehlen);
  $('.up-send', dB).addEventListener('click', () => fotos.length && fotosSenden());
  schliessbar(dB);

  // ================= Foto löschen (in der Vergrößerung) =================
  const lb = $('#lightbox'), weg = $('.lb-weg', lb);
  $('#gallery').addEventListener('click', e => { if (e.target.closest('button[data-i]')) weg.hidden = !gemerkt(); });
  weg.addEventListener('click', async e => {
    e.stopPropagation();
    const titel = lb.querySelector('p').textContent;
    if (!confirm(`Dieses Foto${titel ? ` („${titel}“)` : ''} wirklich löschen?\n\nEs verschwindet sofort von der Website.`)) return;
    weg.disabled = true;
    try {
      if (!status) await statusHolen();
      const r = await api('bild_loeschen', { id: lb.dataset.id });
      if (r.abgemeldet) throw new Error('Die Anmeldung ist abgelaufen. Bitte über „Fotos hinzufügen“ neu anmelden.');
      if (!r.ok) throw new Error(r.fehler);
      lb.close(); neuLaden('#bilder');
    } catch (err) { alert(err.message); weg.hidden = !gemerkt(); }
    finally { weg.disabled = false; }
  });
  // Beim Arbeiten am eigenen Rechner gleich nachsehen, ob man angemeldet ist (z. B. ohne Passwort)
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) statusHolen().catch(() => {});

  // Enter im Passwortfeld = Hochladen
  document.querySelectorAll('dialog.up .up-field input').forEach(i => i.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('.up-send', i.closest('dialog')).click(); }
  }));
})();
