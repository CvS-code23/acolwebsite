# ACOL Bridgeclub – Website

Neue Website des ACOL Bridgeclub e.V. München: eine statische Seite (`index.html`) mit Seitenleiste und allen Tabs der alten Seite, dazu die Turnierergebnisse als eigene Unterseite, Upload-Knöpfe für Turniere und Fotos und eine bearbeitbare Seite „Aktuelles“.

## Aufbau

| Pfad | Inhalt | Art |
|---|---|---|
| `index.html`, `assets/` | Website | Code |
| `upload.js`, `admin/` | Upload-/Bearbeiten-Knöpfe und Server-Schnittstelle (`api.php`, `lib.php`, `rudersyv.js`) | Code |
| `ergebnisse/detail.css` | Stil der Turnier-Detailseiten | Code |
| `tools/` | Python-Werkzeuge für Ergebnisse | Code |
| `ergebnisse/daten.js`, `ergebnisse/<datum>/` | Turnierergebnisse | **Inhalt** |
| `ergebnisse-raw/` | RuderSyv-Originale + `dates.txt` | **Inhalt** |
| `bilder/` | Galerie-Fotos + `galerie.js` | **Inhalt** |
| `aktuelles/` | Beiträge und Termine (`daten.js`) + Beitragsfotos | **Inhalt** |

**Inhalte** kommen auf dem Server über die Upload- und Bearbeiten-Knöpfe dazu. Der Stand im Repository ist nur der Startbestand.

## Hochladen auf der Website

Direkt auf der Website, geschützt durch ein Upload-Passwort (einmal pro Sitzung):

- **Ergebnisse → „＋ Turnier hochladen“:** RuderSyv-Export hochladen (Ordner, ZIP oder Einzeldateien). Gibt es das Datum schon, wird gefragt, ob ersetzt werden soll.
- **Bilder → „＋ Fotos hinzufügen“:** Fotos mit optionaler Bildunterschrift. Sie werden im Browser auf 1600 px verkleinert, GPS-/Kameradaten fallen weg. Löschen über „Foto löschen“ in der Vergrößerung.
- **Aktuelles → „✎ Bearbeiten“:** Beiträge (Überschrift, Datum, Text, optional ein Foto) und Termine (Datum, Uhrzeit, Titel, kurze Zeile, Link) anlegen, ändern und löschen. Im Text: Leerzeile = Absatz, `**fett**`, `[Linktext](https://…)`. Die Kärtchen auf der Startseite (neuester Beitrag + nächste Termine) entstehen automatisch daraus; vorbeigegangene Termine verschwinden und werden nach 30 Tagen gelöscht.

Gespeichert wird über `admin/api.php` (PHP). Löschen, Bildreihenfolge und Sicherung kann die Schnittstelle bereits, eine Oberfläche dafür (Admin-Seite) kommt später.

Schutz: Sitzung mit `HttpOnly`/`SameSite=Strict`-Cookie, CSRF-Token bei jeder Änderung, IP-Sperre nach 5 Fehlversuchen für 15 Minuten, Abmeldung nach 2 Stunden Inaktivität.

### Einrichten

1. Passwort setzen (im Website-Ordner ausführen):
   ```bash
   php tools/admin_passwort.php
   ```
   Fragt das Passwort verdeckt ab und schreibt den Hash in `admin/config.php` (wird bei Bedarf aus `config.example.php` angelegt). Die Datei ist in `.gitignore` und gehört nur auf den Server.
2. **HTTPS einrichten** (SSL-Zertifikat beim Webhoster). Ohne HTTPS verweigert der Server das Hochladen, außer bei Aufruf von `localhost`. Notfalls lässt sich das mit `$HTTP_ERLAUBT = true;` in `config.php` abschalten – dann geht das Passwort aber unverschlüsselt über die Leitung.
3. Der Webserver muss in `ergebnisse/`, `ergebnisse-raw/`, `bilder/`, `aktuelles/` und `admin/` schreiben dürfen.

Voraussetzungen auf dem Server: PHP 8.1+ mit `gd` (Bilder neu speichern), `zip` (Sicherung) und `mbstring`.

## Website aktualisieren (wichtig!)

Beim erneuten Hochladen der Website **nur Code-Dateien** übertragen. Die Inhaltsordner `ergebnisse/` (außer `detail.css`), `ergebnisse-raw/`, `bilder/` und `aktuelles/` auf dem Server **nicht überschreiben** – sonst gehen über die Website hochgeladene Turniere, Fotos und Beiträge verloren. Vorher die Inhaltsordner vom Server sichern.

## Lokal ansehen und testen

```bash
php -S localhost:8766
```

Dann http://localhost:8766 öffnen.

Zum Arbeiten ohne Passwort in `admin/config.php` `$LOKAL_OHNE_PASSWORT = true;` setzen. Das wirkt nur bei Zugriff vom eigenen Rechner (127.0.0.1/::1) – auf dem Webserver trotzdem nie einschalten. Ohne PHP geht auch `python3 -m http.server 8765` – dann aber ohne Hochladen.

## Ergebnisse ohne Website-Upload

- **Lokal importieren:** `python3 tools/turnier_importieren.py <Ordner|ZIP>` (braucht `beautifulsoup4`)
- **Von der alten Seite holen:** `sh tools/ergebnisse_aktualisieren.sh`

Die Bridgemate-Datei (`.bws`) wird nicht direkt importiert – zuerst in RuderSyv auswerten und die HTML-Seiten exportieren.
