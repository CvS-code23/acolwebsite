"""Importiert ein Turnier aus dem RuderSyv-HTML-Export in die Website.

Aufruf (aus dem Website-Ordner):
    python3 tools/turnier_importieren.py <Export>  [<Export> ...]  [--ueberschreiben]

<Export> darf sein:
  - der Ordner, in den RuderSyv die HTML-Seiten geschrieben hat
  - eine ZIP-Datei mit diesen Seiten
  - die einzelnen Dateien (Ergebnis.html, Boardzettel.html, Privatscores.html, Verteilungen.html)

Das Turnierdatum wird aus Ergebnis.html gelesen. Die Seiten werden nach
ergebnisse-raw/<datum>/ kopiert, danach wird die Ergebnisseite neu gebaut
(tools/ergebnisse_konvertieren.py). Die Bridgemate-Datei (.bws) wird nicht gebraucht.
"""
import os, re, shutil, subprocess, sys, tempfile, zipfile

ROOT = os.getcwd()
RAW = os.path.join(ROOT, "ergebnisse-raw")
SEITEN = ["Ergebnis", "Boardzettel", "Privatscores", "Verteilungen"]


def fehler(text):
    print("FEHLER: " + text, file=sys.stderr)
    sys.exit(1)


def lesen(pfad):
    with open(pfad, "rb") as f:
        return f.read().decode("windows-1252", errors="replace")


def dateien_sammeln(pfade, tmp):
    """Liefert {Seitenname: Pfad} aus Ordnern, ZIP-Dateien und Einzeldateien."""
    gefunden = {}
    def nimm(pfad):
        name = os.path.splitext(os.path.basename(pfad))[0]
        for s in SEITEN:
            if name.lower() == s.lower() and pfad.lower().endswith((".html", ".htm")):
                if s in gefunden and os.path.abspath(gefunden[s]) != os.path.abspath(pfad):
                    fehler(f"{s}.html kommt mehrfach vor – bitte nur ein Turnier pro Aufruf importieren.")
                gefunden[s] = pfad
    for p in pfade:
        if not os.path.exists(p):
            fehler(f"„{p}“ gibt es nicht.")
        if p.lower().endswith(".bws"):
            fehler(f"„{p}“ ist die Bridgemate-Datei. Bitte zuerst in RuderSyv auswerten und die HTML-Seiten exportieren.")
        if os.path.isdir(p):
            for wurzel, _, namen in os.walk(p):
                for n in namen:
                    nimm(os.path.join(wurzel, n))
        elif zipfile.is_zipfile(p):
            ziel = tempfile.mkdtemp(dir=tmp)
            with zipfile.ZipFile(p) as z:
                for info in z.infolist():
                    n = os.path.basename(info.filename)
                    if not n or info.is_dir():
                        continue
                    pfad = os.path.join(ziel, n)   # nur der Dateiname, keine Pfade aus dem ZIP
                    with z.open(info) as quelle, open(pfad, "wb") as out:
                        shutil.copyfileobj(quelle, out)
                    nimm(pfad)
        else:
            nimm(p)
    return gefunden


def turnier_pruefen(ergebnis_pfad):
    html = lesen(ergebnis_pfad)
    if "RuderSyv" not in html:
        fehler("Ergebnis.html stammt nicht aus RuderSyv (Kennung fehlt).")
    titel = re.search(r"<title>(.*?)</title>", html, re.S | re.I)
    titel = re.sub(r"\s+", " ", titel.group(1)).strip() if titel else ""
    titel = re.sub(r"^Ergebnis\s*-\s*", "", titel)
    m = re.search(r"(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$", titel)
    if not m:
        fehler(f"Kein Datum im Titel gefunden: „{titel}“")
    tag, monat, jahr = m.groups()
    return f"{jahr}-{int(monat):02d}-{int(tag):02d}", titel


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    ueberschreiben = "--ueberschreiben" in sys.argv
    if not args:
        print(__doc__)
        sys.exit(1)
    if not os.path.isdir(RAW) or not os.path.exists(os.path.join(ROOT, "tools", "ergebnisse_konvertieren.py")):
        fehler("Bitte im Website-Ordner aufrufen (dort, wo index.html liegt).")

    with tempfile.TemporaryDirectory() as tmp:
        dateien = dateien_sammeln(args, tmp)
        if "Ergebnis" not in dateien:
            fehler("Keine Ergebnis.html gefunden.")
        datum, titel = turnier_pruefen(dateien["Ergebnis"])
        ziel = os.path.join(RAW, datum)

        if os.path.exists(os.path.join(ziel, "Ergebnis.html")):
            alt = lesen(os.path.join(ziel, "Ergebnis.html"))
            if alt == lesen(dateien["Ergebnis"]) and not ueberschreiben:
                print(f"Turnier vom {datum} ist schon importiert (unverändert). Nichts zu tun.")
                return
            if not ueberschreiben:
                fehler(f"Für den {datum} gibt es schon ein anderes Ergebnis. "
                       "Mit --ueberschreiben ersetzen (z. B. nach einer Korrektur).")
            shutil.rmtree(ziel)

        os.makedirs(ziel, exist_ok=True)
        for seite, pfad in dateien.items():
            shutil.copyfile(pfad, os.path.join(ziel, seite + ".html"))

    # Datum in die Turnierliste eintragen (neueste zuerst)
    liste = os.path.join(RAW, "dates.txt")
    daten = set(d.strip() for d in open(liste) if d.strip()) if os.path.exists(liste) else set()
    daten.add(datum)
    with open(liste, "w") as f:
        f.write("\n".join(sorted(daten, reverse=True)) + "\n")

    fehlend = [s for s in SEITEN if s not in dateien]
    print(f"Importiert: {titel}")
    print(f"  Seiten: {', '.join(s for s in SEITEN if s in dateien)}" + (f"  (fehlt: {', '.join(fehlend)})" if fehlend else ""), flush=True)
    subprocess.run([sys.executable, os.path.join("tools", "ergebnisse_konvertieren.py")], check=True)
    print(f"Fertig. Neue Unterseite: index.html#ergebnisse/{datum}")


main()
