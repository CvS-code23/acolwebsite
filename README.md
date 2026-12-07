# ACOL Bridgeclub – Website

Neue Website des ACOL Bridgeclub e.V. München: eine statische Seite (`index.html`) mit Seitenleiste und allen Tabs der alten Seite, dazu die Turnierergebnisse als eigene Unterseite und ein kleiner Admin-Bereich für Turniere und Bilder.

## Aufbau

| Pfad | Inhalt | Art |
|---|---|---|
| `index.html`, `assets/` | Website | Code |
| `admin/` | Admin-Bereich (`index.html`, `admin.js`, `api.php`, `lib.php`) | Code |
| `ergebnisse/detail.css` | Stil der Turnier-Detailseiten | Code |
| `tools/` | Python-Werkzeuge für Ergebnisse | Code |
| `ergebnisse/daten.js`, `ergebnisse/<datum>/` | Turnierergebnisse | **Inhalt** |
| `ergebnisse-raw/` | RuderSyv-Originale + `dates.txt` | **Inhalt** |
| `bilder/` | Galerie-Fotos + `galerie.js` | **Inhalt** |

**Inhalte** werden auf dem Server über den Admin-Bereich verwaltet. Der Stand im Repository ist nur der Startbestand.

## Admin-Bereich

Erreichbar unter `/admin/` (nirgends auf der Website verlinkt, von Suchmaschinen ausgeschlossen).

- **Turniere:** RuderSyv-Export hochladen (Ordner, ZIP oder Einzeldateien), korrigierte Fassung ersetzen, Turnier löschen
- **Bilder:** Fotos hochladen (werden im Browser auf 1600 px verkleinert, GPS-/Kameradaten fallen weg), Bildunterschrift, Reihenfolge, löschen
- **Sicherung:** alle Inhalte als ZIP herunterladen

Schutz: ein gemeinsames Passwort, Sitzung mit `HttpOnly`/`SameSite=Strict`-Cookie, CSRF-Token bei jeder Änderung, IP-Sperre nach 5 Fehlversuchen für 15 Minuten, Abmeldung nach 2 Stunden Inaktivität.

### Einrichten

1. Passwort-Hash erzeugen und Konfiguration anlegen:
   ```bash
   cp admin/config.example.php admin/config.php
   php -r 'echo password_hash("EUER-PASSWORT", PASSWORD_DEFAULT), "\n";'
   ```
   Den Hash in `admin/config.php` eintragen. Die Datei ist in `.gitignore` und gehört nur auf den Server.
2. **HTTPS einrichten** (SSL-Zertifikat beim Webhoster). Ohne HTTPS verweigert der Admin-Bereich die Anmeldung, außer bei Aufruf von `localhost`. Notfalls lässt sich das mit `$HTTP_ERLAUBT = true;` in `config.php` abschalten – dann geht das Passwort aber unverschlüsselt über die Leitung.
3. Der Webserver muss in `ergebnisse/`, `ergebnisse-raw/`, `bilder/` und `admin/` schreiben dürfen.

Voraussetzungen auf dem Server: PHP 8.1+ mit `gd` (Bilder neu speichern), `zip` (Sicherung) und `mbstring`.

## Website aktualisieren (wichtig!)

Beim erneuten Hochladen der Website **nur Code-Dateien** übertragen. Die Inhaltsordner `ergebnisse/` (außer `detail.css`), `ergebnisse-raw/` und `bilder/` auf dem Server **nicht überschreiben** – sonst gehen über den Admin-Bereich hochgeladene Turniere und Fotos verloren. Vorher im Admin-Bereich eine Sicherung herunterladen.

## Lokal ansehen und testen

```bash
php -S localhost:8766
```

Dann http://localhost:8766 (Website) bzw. http://localhost:8766/admin/ öffnen. Ohne PHP geht auch `python3 -m http.server 8765` – dann aber ohne Admin-Bereich.

## Ergebnisse ohne Admin-Bereich

- **Lokal importieren:** `python3 tools/turnier_importieren.py <Ordner|ZIP>` (braucht `beautifulsoup4`)
- **Von der alten Seite holen:** `sh tools/ergebnisse_aktualisieren.sh`

Die Bridgemate-Datei (`.bws`) wird nicht direkt importiert – zuerst in RuderSyv auswerten und die HTML-Seiten exportieren.
