# ACOL Bridgeclub – Website

Neue Website des ACOL Bridgeclub e.V. München: eine statische Seite (`index.html`) mit Seitenleiste und allen Tabs der alten Seite, dazu die Turnierergebnisse als eigene Unterseite.

## Lokal ansehen

```bash
python3 -m http.server 8765
```

Dann http://localhost:8765 öffnen.

## Ergebnisse

- `ergebnisse-raw/<datum>/` – HTML-Export aus RuderSyv (Ergebnis, Boardzettel, Privatscores, Verteilungen)
- `ergebnisse/daten.js` – alle Gesamtergebnisse für die Ergebnisliste
- `ergebnisse/<datum>/` – Detailseiten im neuen Stil

Neues Turnier eintragen – drei Wege:

1. **Auf der Website:** Ergebnisse → „Turnier hochladen“ (braucht PHP auf dem Server und ein Upload-Passwort, siehe unten).
2. **Lokal:** `python3 tools/turnier_importieren.py <Ordner|ZIP>` (braucht `beautifulsoup4`).
3. **Von der alten Seite holen:** `sh tools/ergebnisse_aktualisieren.sh`

Die Bridgemate-Datei (`.bws`) wird nicht direkt importiert – zuerst in RuderSyv auswerten und die HTML-Seiten exportieren.

## Upload-Passwort einrichten

```bash
cp admin/config.example.php admin/config.php
php -r 'echo password_hash("EUER-PASSWORT", PASSWORD_DEFAULT), "\n";'
```

Den ausgegebenen Hash in `admin/config.php` eintragen. Die Datei ist in `.gitignore` und gehört nur auf den Server. Der Webserver muss in `ergebnisse/` und `ergebnisse-raw/` schreiben dürfen.
