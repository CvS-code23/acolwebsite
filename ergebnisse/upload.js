// Upload eines Turniers (RuderSyv-HTML-Export) direkt aus der Website.
// Liest die Seiten im Browser, zeigt eine Vorschau und schickt sie an admin/upload.php.
(function () {
  const SEITEN = ['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'];
  const UPLOAD_URL = 'admin/upload.php';

  // ---------- Ergebnis.html lesen (gleiche Logik wie tools/ergebnisse_konvertieren.py) ----------
  const clean = t => t.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const kids = (tr, tag) => [...tr.children].filter(e => e.tagName === tag);

  function parseErgebnis(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const t = doc.querySelector('title');
    const full = clean(t ? t.textContent : '').replace(/^Ergebnis\s*-\s*/, '');
    const sections = []; let cur = null;
    for (const tr of doc.querySelectorAll('tr')) {
      const ths = kids(tr, 'TH'), tds = kids(tr, 'TD');
      if (ths.length) {
        const heading = ths.filter(th => [...th.classList].some(c => c.startsWith('ueberschrift')));
        if (heading.length) {
          heading.forEach(h => sections.push({ heading: clean(h.textContent), columns: [], rows: [] }));
          cur = sections.slice(-heading.length);
        } else {
          const cols = ths.map(th => clean(th.textContent));
          if (!cur) { sections.push({ heading: 'Ergebnis', columns: [], rows: [] }); cur = sections.slice(-1); }
          const n = Math.floor(cols.length / cur.length);
          cur.forEach((s, i) => s.columns = cols.slice(i * n, (i + 1) * n));
        }
      } else if (tds.length && cur) {
        const cells = tds.map(td => clean(td.textContent).replace(/−/g, '-'));
        const n = cur[0].columns.length || cells.length;
        cur.forEach((s, i) => { const part = cells.slice(i * n, (i + 1) * n); if (part.some(Boolean)) s.rows.push(part); });
      }
    }
    const notes = [...doc.querySelectorAll('.turnierleitung, .korrektur')].map(e => clean(e.textContent)).filter(Boolean);
    return { full, sections, notes };
  }

  function splitTitle(full) {
    const parts = full.split(' - ').map(p => p.trim()).filter(p => p && p !== 'Acol Bridgeclub' && !/^\d\d\.\d\d\.\d{4}$/.test(p));
    return parts.join(' – ') || full;
  }

  function eintragAus(html) {
    if (!html.includes('RuderSyv')) throw new Error('Ergebnis.html stammt nicht aus RuderSyv.');
    const { full, sections, notes } = parseErgebnis(html);
    const m = full.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/);
    if (!m) throw new Error(`Kein Datum im Titel gefunden: „${full}“`);
    const date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (!sections.some(s => s.rows.length)) throw new Error('In Ergebnis.html wurde keine Ergebnistabelle gefunden.');
    return { date, title: splitTitle(full), sections, notes };
  }

  // ---------- ZIP lesen (ohne Bibliothek) ----------
  async function zipDateien(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error(`„${file.name}“ ist keine gültige ZIP-Datei.`);
    const anzahl = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = [];
    for (let k = 0; k < anzahl; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const methode = dv.getUint16(p + 10, true), gross = dv.getUint32(p + 20, true);
      const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true);
      const lokal = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nLen));
      p += 46 + nLen + xLen + cLen;
      const basis = name.split(/[\\/]/).pop();
      if (!basis || !/\.html?$/i.test(basis)) continue;
      const start = lokal + 30 + dv.getUint16(lokal + 26, true) + dv.getUint16(lokal + 28, true);
      const daten = buf.subarray(start, start + gross);
      let bytes;
      if (methode === 0) bytes = daten;
      else if (methode === 8) bytes = new Uint8Array(await new Response(new Blob([daten]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else throw new Error(`„${basis}“ in der ZIP-Datei ist mit einem unbekannten Verfahren gepackt.`);
      out.push(new File([bytes], basis, { type: 'text/html' }));
    }
    return out;
  }

  // ---------- Dateien einsammeln ----------
  async function sammeln(files) {
    const gefunden = {};
    for (const f of files) {
      if (/\.bws$/i.test(f.name)) throw new Error(`„${f.name}“ ist die Bridgemate-Datei. Bitte zuerst in RuderSyv auswerten und die HTML-Seiten exportieren.`);
      const liste = /\.zip$/i.test(f.name) ? await zipDateien(f) : [f];
      for (const d of liste) {
        const basis = d.name.replace(/\.html?$/i, '');
        const seite = SEITEN.find(s => s.toLowerCase() === basis.toLowerCase());
        if (!seite || !/\.html?$/i.test(d.name)) continue;
        if (gefunden[seite]) throw new Error(`${seite}.html kommt mehrfach vor – bitte nur ein Turnier auf einmal hochladen.`);
        gefunden[seite] = d;
      }
    }
    if (!gefunden.Ergebnis) throw new Error('Keine Ergebnis.html gefunden. Bitte den Ordner oder die ZIP-Datei aus RuderSyv wählen.');
    const html = new TextDecoder('windows-1252').decode(await gefunden.Ergebnis.arrayBuffer());
    return { dateien: gefunden, eintrag: eintragAus(html) };
  }

  // Für Tests von außen erreichbar
  window.TurnierUpload = { parseErgebnis, splitTitle, eintragAus, zipDateien, sammeln };

  // ---------- Dialog ----------
  const dlg = document.getElementById('upload-dialog');
  if (!dlg) return;
  const $ = s => dlg.querySelector(s);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = d => d.split('-').reverse().join('.');
  let auswahl = null;

  function meldung(text, art) { const m = $('.up-msg'); m.className = 'up-msg ' + (art || ''); m.innerHTML = text; m.hidden = !text; }
  function zuruecksetzen() {
    auswahl = null; $('.up-preview').hidden = true; $('#up-send').disabled = true; meldung('');
    $('#up-files').value = ''; $('#up-folder').value = '';
  }

  async function waehlen(liste) {
    const files = [...liste];   // vor dem Zurücksetzen kopieren – die FileList des Feldes wird sonst mit geleert
    zuruecksetzen();
    if (!files.length) return;
    try {
      auswahl = await sammeln(files);
      const e = auswahl.eintrag;
      const vorhanden = (window.ERGEBNISSE || []).some(t => t.date === e.date);
      const sieger = e.sections.map(s => { const i = Math.max(s.columns.indexOf('Paar'), s.columns.indexOf('Team')); return s.rows[0] && s.rows[0][i]; }).filter(Boolean);
      const paare = e.sections.reduce((n, s) => n + s.rows.length, 0);
      $('.up-preview').innerHTML = `
        <div class="up-date">${fmt(e.date)}</div>
        <div class="up-title">${esc(e.title)}</div>
        <div class="muted">${paare} Paare · Sieger: ${esc(sieger.join(' · ') || '–')}</div>
        <div class="up-pages">${SEITEN.map(s => `<span class="${auswahl.dateien[s] ? 'ok' : 'no'}">${auswahl.dateien[s] ? '✓' : '–'} ${s}</span>`).join('')}</div>
        ${vorhanden ? '<p class="up-warn">Für dieses Datum gibt es schon ein Ergebnis. Beim Hochladen wird nachgefragt, ob es ersetzt werden soll.</p>' : ''}`;
      $('.up-preview').hidden = false;
      $('#up-send').disabled = false;
    } catch (err) { meldung(esc(err.message), 'err'); }
  }

  async function senden(ueberschreiben) {
    const pw = $('#up-pw').value;
    if (!pw) { meldung('Bitte das Upload-Passwort eingeben.', 'err'); $('#up-pw').focus(); return; }
    const fd = new FormData();
    fd.append('passwort', pw);
    fd.append('eintrag', JSON.stringify(auswahl.eintrag));
    if (ueberschreiben) fd.append('ueberschreiben', '1');
    for (const [s, f] of Object.entries(auswahl.dateien)) fd.append(s, f, s + '.html');
    $('#up-send').disabled = true; meldung('Wird hochgeladen …');
    let res, data;
    try {
      res = await fetch(UPLOAD_URL, { method: 'POST', body: fd });
      data = await res.json();
    } catch (err) {
      $('#up-send').disabled = false;
      meldung(location.protocol === 'file:' || (res && res.status === 404) || (res && res.status === 501)
        ? 'Der Upload funktioniert nur auf dem Webserver (mit PHP), nicht in der lokalen Vorschau.'
        : 'Der Server hat nicht wie erwartet geantwortet. Bitte später noch einmal versuchen.', 'err');
      return;
    }
    if (data.konflikt && !ueberschreiben) {
      if (confirm(`${data.fehler}\n\nSoll es durch die neue Datei ersetzt werden (z. B. nach einer Korrektur)?`)) return senden(true);
      $('#up-send').disabled = false; meldung('Nicht hochgeladen – das vorhandene Ergebnis bleibt.', ''); return;
    }
    if (!data.ok) { $('#up-send').disabled = false; meldung(esc(data.fehler || 'Unbekannter Fehler.'), 'err'); return; }
    const ziel = `#ergebnisse/${data.datum}`;
    meldung(data.unveraendert
      ? `Dieses Turnier ist schon genau so online. <a href="${ziel}">Ansehen</a>`
      : `Hochgeladen: ${esc(data.titel)}, ${fmt(data.datum)}. Die Seite wird neu geladen …`, 'ok');
    if (!data.unveraendert) setTimeout(() => { location.hash = ziel; location.reload(); }, 1200);
  }

  document.getElementById('upload-open').addEventListener('click', () => { zuruecksetzen(); dlg.showModal(); });
  $('.up-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  $('#up-files').addEventListener('change', e => waehlen(e.target.files));
  $('#up-folder').addEventListener('change', e => waehlen(e.target.files));
  const zone = $('.up-drop');
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); waehlen(e.dataTransfer.files); });
  $('#up-send').addEventListener('click', () => auswahl && senden(false));
})();
