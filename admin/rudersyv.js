// Liest den HTML-Export aus RuderSyv im Browser (gleiche Logik wie tools/ergebnisse_konvertieren.py).
// Wird vom Admin-Bereich benutzt: window.RuderSyv.sammeln(files) -> { dateien, eintrag }
(function () {
  const SEITEN = ['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'];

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
  window.RuderSyv = { parseErgebnis, splitTitle, eintragAus, zipDateien, sammeln };

})();
