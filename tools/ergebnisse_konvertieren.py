"""Wandelt die heruntergeladenen RuderSyv-Ergebnisse in Daten für die neue Website um.

Aufruf (aus dem Website-Ordner):  python3 tools/ergebnisse_konvertieren.py

Liest   ergebnisse-raw/<datum>/{Ergebnis,Boardzettel,Privatscores,Verteilungen}.html
Schreibt ergebnisse/daten.js                    (alle Gesamtergebnisse als JS-Daten)
         ergebnisse/<datum>/<Seite>.html        (Detailseiten im neuen Stil)
"""
import json, os, re, sys
from bs4 import BeautifulSoup

ROOT = os.getcwd()
RAW = os.path.join(ROOT, "ergebnisse-raw")
OUT = os.path.join(ROOT, "ergebnisse")
DETAILS = ["Boardzettel", "Privatscores", "Verteilungen"]
STYLE_LINK = '<link rel="stylesheet" href="../detail.css">'


def read(path):
    with open(path, "rb") as f:
        return f.read().decode("windows-1252", errors="replace")


def clean(text):
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()


def parse_ergebnis(html):
    soup = BeautifulSoup(html, "html.parser")
    full = re.sub(r"^Ergebnis\s*-\s*", "", clean(soup.title.get_text()))
    sections, cur = [], None
    for tr in soup.find_all("tr"):
        ths, tds = tr.find_all("th", recursive=False), tr.find_all("td", recursive=False)
        if ths:
            heading = [th for th in ths if th.get("class") and any(c.startswith("ueberschrift") for c in th["class"])]
            if heading:
                # Zwei Gruppen nebeneinander (z. B. Nord-Süd | Ost-West) -> mehrere Abschnitte
                cur = None
                for h in heading:
                    sections.append({"heading": clean(h.get_text()), "columns": [], "rows": []})
                cur = sections[-len(heading):]
            else:
                cols = [clean(th.get_text()) for th in ths]
                if cur is None:
                    sections.append({"heading": "Ergebnis", "columns": [], "rows": []})
                    cur = sections[-1:]
                n = len(cols) // len(cur)
                for i, s in enumerate(cur):
                    s["columns"] = cols[i * n:(i + 1) * n]
        elif tds and cur:
            cells = [clean(td.get_text()).replace("−", "-") for td in tds]
            n = len(cur[0]["columns"]) or len(cells)
            for i, s in enumerate(cur):
                part = cells[i * n:(i + 1) * n]
                if any(part):
                    s["rows"].append(part)
    # Fußnoten (Turnierleitung, Korrekturen)
    notes = [clean(e.get_text()) for e in soup.find_all(class_=["turnierleitung", "korrektur"]) if clean(e.get_text())]
    return full, sections, notes


def split_title(full):
    # "Dienstag Abend Acol BC - Acol Bridgeclub - 01.12.2026" -> "Dienstag Abend Acol BC"
    parts = [p.strip() for p in full.split(" - ")]
    parts = [p for p in parts if p and p != "Acol Bridgeclub" and not re.fullmatch(r"\d\d\.\d\d\.\d{4}", p)]
    return " – ".join(parts) or full


def restyle(html):
    html = html.replace('charset=ISO-8859-1', 'charset=windows-1252')
    return re.sub(r"</head>", STYLE_LINK + "</head>", html, count=1, flags=re.I)


def main():
    dates = [d.strip() for d in open(os.path.join(RAW, "dates.txt")) if d.strip()]
    data = []
    for d in dates:
        src = os.path.join(RAW, d)
        erg = os.path.join(src, "Ergebnis.html")
        if not os.path.exists(erg):
            print("fehlt:", d, file=sys.stderr)
            continue
        full, sections, notes = parse_ergebnis(read(erg))
        os.makedirs(os.path.join(OUT, d), exist_ok=True)
        pages = []
        for name in DETAILS:
            p = os.path.join(src, name + ".html")
            if os.path.exists(p):
                with open(p, "rb") as f:
                    raw = f.read().decode("windows-1252", errors="replace")
                with open(os.path.join(OUT, d, name + ".html"), "w", encoding="windows-1252", errors="replace") as f:
                    f.write(restyle(raw))
                pages.append(name)
        data.append({"date": d, "title": split_title(full), "sections": sections, "notes": notes, "pages": pages})
    with open(os.path.join(OUT, "daten.js"), "w", encoding="utf-8") as f:
        f.write("// Automatisch erzeugt von tools/ergebnisse_konvertieren.py\nwindow.ERGEBNISSE = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"{len(data)} Turniere konvertiert")


main()
