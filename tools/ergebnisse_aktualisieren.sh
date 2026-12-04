#!/bin/sh
# Holt neue Turnierergebnisse von der alten Seite und baut die Ergebnis-Daten neu.
# Aufruf aus dem Website-Ordner:  sh tools/ergebnisse_aktualisieren.sh
set -e
BASE=http://www.acol-bridgeclub.de
mkdir -p ergebnisse-raw
curl -sf "$BASE/cgi-bin/ergebnisse.php" | grep -oE '/ergebnisse/[0-9-]+/main.htm' | cut -d/ -f3 > ergebnisse-raw/dates.txt
for d in $(cat ergebnisse-raw/dates.txt); do
  [ -f "ergebnisse-raw/$d/Ergebnis.html" ] && continue   # schon vorhanden
  echo "neu: $d"
  mkdir -p "ergebnisse-raw/$d"
  for f in Ergebnis Boardzettel Privatscores Verteilungen; do
    curl -sf -o "ergebnisse-raw/$d/$f.html" "$BASE/ergebnisse/$d/$f.html" || true
  done
done
python3 tools/ergebnisse_konvertieren.py
