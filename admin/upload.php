<?php
/*
 * Nimmt ein Turnier (RuderSyv-HTML-Export) aus dem Upload-Dialog der Website entgegen.
 *
 * Erwartet (POST, multipart/form-data):
 *   passwort        – Upload-Passwort (Hash steht in config.php)
 *   eintrag         – JSON des Gesamtergebnisses (vom Browser aus Ergebnis.html gelesen)
 *   Ergebnis, Boardzettel, Privatscores, Verteilungen – die HTML-Seiten
 *   ueberschreiben  – "1", um ein vorhandenes, anderes Ergebnis zu ersetzen
 *
 * Schreibt ergebnisse-raw/<datum>/*.html, ergebnisse/<datum>/*.html und ergebnisse/daten.js.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function antwort($status, $daten) {
    http_response_code($status);
    echo json_encode($daten, JSON_UNESCAPED_UNICODE);
    exit;
}
function fehler($status, $text) { antwort($status, ['ok' => false, 'fehler' => $text]); }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fehler(405, 'Nur POST erlaubt.');

$PASSWORT_HASH = '';
if (is_file(__DIR__ . '/config.php')) require __DIR__ . '/config.php';
if (empty($PASSWORT_HASH)) fehler(503, 'Der Upload ist noch nicht eingerichtet (Passwort fehlt in admin/config.php).');
if (!password_verify((string)($_POST['passwort'] ?? ''), $PASSWORT_HASH)) {
    sleep(2);   // bremst Durchprobieren
    fehler(403, 'Falsches Passwort.');
}

$ROOT   = dirname(__DIR__);
$RAW    = $ROOT . '/ergebnisse-raw';
$OUT    = $ROOT . '/ergebnisse';
$SEITEN = ['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'];
$DETAILS = ['Boardzettel', 'Privatscores', 'Verteilungen'];
$MAX    = 5 * 1024 * 1024;

// ---- Dateien prüfen ----
$inhalt = [];
foreach ($SEITEN as $s) {
    if (!isset($_FILES[$s]) || $_FILES[$s]['error'] === UPLOAD_ERR_NO_FILE) continue;
    $f = $_FILES[$s];
    if ($f['error'] !== UPLOAD_ERR_OK) fehler(400, "$s.html konnte nicht hochgeladen werden (Fehler {$f['error']}).");
    if ($f['size'] > $MAX) fehler(400, "$s.html ist zu groß.");
    $html = file_get_contents($f['tmp_name']);
    if (preg_match('/<\s*(script|iframe|object|embed)\b|javascript:|\son[a-z]+\s*=/i', $html)) {
        fehler(400, "$s.html enthält aktive Inhalte und wird nicht angenommen.");
    }
    $inhalt[$s] = $html;
}
if (!isset($inhalt['Ergebnis'])) fehler(400, 'Ergebnis.html fehlt.');
if (strpos($inhalt['Ergebnis'], 'RuderSyv') === false) fehler(400, 'Ergebnis.html stammt nicht aus RuderSyv.');

// Datum serverseitig aus dem Titel lesen (nicht dem Browser glauben)
if (!preg_match('#<title>(.*?)</title>#is', $inhalt['Ergebnis'], $m)) fehler(400, 'Kein Titel in Ergebnis.html.');
$titel = trim(preg_replace('/\s+/', ' ', $m[1]));
if (!preg_match('/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/', $titel, $m) || !checkdate((int)$m[2], (int)$m[1], (int)$m[3])) {
    fehler(400, 'Kein Datum im Titel von Ergebnis.html gefunden.');
}
$datum = sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);

// ---- Eintrag prüfen ----
$e = json_decode((string)($_POST['eintrag'] ?? ''), true);
if (!is_array($e) || ($e['date'] ?? '') !== $datum || !is_string($e['title'] ?? null) || !is_array($e['sections'] ?? null)) {
    fehler(400, 'Die Ergebnisdaten passen nicht zur Datei.');
}
$text = fn($v) => is_scalar($v) ? mb_substr((string)$v, 0, 300) : '';
$sections = [];
foreach (array_slice($e['sections'], 0, 20) as $s) {
    if (!is_array($s)) continue;
    $sections[] = [
        'heading' => $text($s['heading'] ?? ''),
        'columns' => array_map($text, array_slice((array)($s['columns'] ?? []), 0, 30)),
        'rows'    => array_map(fn($r) => array_map($text, array_slice((array)$r, 0, 30)), array_slice((array)($s['rows'] ?? []), 0, 500)),
    ];
}
$pages = array_values(array_filter($DETAILS, fn($s) => isset($inhalt[$s])));
$eintrag = [
    'date' => $datum,
    'title' => $text($e['title']),
    'sections' => $sections,
    'notes' => array_map($text, array_slice((array)($e['notes'] ?? []), 0, 20)),
    'pages' => $pages,
];

// ---- Speichern (mit Sperre, damit zwei Uploads sich nicht überschreiben) ----
$sperre = fopen($OUT . '/.upload.lock', 'c');
flock($sperre, LOCK_EX);

$rawDir = "$RAW/$datum";
if (is_file("$rawDir/Ergebnis.html")) {
    if (file_get_contents("$rawDir/Ergebnis.html") === $inhalt['Ergebnis'] && ($_POST['ueberschreiben'] ?? '') !== '1') {
        antwort(200, ['ok' => true, 'unveraendert' => true, 'datum' => $datum, 'titel' => $eintrag['title']]);
    }
    if (($_POST['ueberschreiben'] ?? '') !== '1') {
        antwort(409, ['ok' => false, 'konflikt' => true, 'datum' => $datum,
            'fehler' => "Für den $datum gibt es schon ein anderes Ergebnis."]);
    }
    foreach (glob("$rawDir/*.html") as $alt) unlink($alt);
    foreach (glob("$OUT/$datum/*.html") as $alt) unlink($alt);
}

@mkdir($rawDir, 0755, true);
@mkdir("$OUT/$datum", 0755, true);
foreach ($inhalt as $s => $html) {
    file_put_contents("$rawDir/$s.html", $html);
    if (in_array($s, $DETAILS, true)) {
        $neu = str_replace('charset=ISO-8859-1', 'charset=windows-1252', $html);
        $neu = preg_replace('#</head>#i', '<link rel="stylesheet" href="../detail.css"></head>', $neu, 1);
        file_put_contents("$OUT/$datum/$s.html", $neu);
    }
}

// Turnierliste für das Python-Werkzeug
$liste = "$RAW/dates.txt";
$daten = is_file($liste) ? array_filter(array_map('trim', file($liste))) : [];
$daten[] = $datum;
$daten = array_unique($daten);
rsort($daten);
file_put_contents($liste, implode("\n", $daten) . "\n");

// daten.js aktualisieren
$js = is_file("$OUT/daten.js") ? file_get_contents("$OUT/daten.js") : '';
$alle = [];
if (preg_match('/window\.ERGEBNISSE\s*=\s*(.*);\s*$/s', $js, $m)) $alle = json_decode($m[1], true) ?: [];
$alle = array_values(array_filter($alle, fn($t) => ($t['date'] ?? '') !== $datum));
$alle[] = $eintrag;
usort($alle, fn($a, $b) => strcmp($b['date'], $a['date']));
$tmp = "$OUT/daten.js.tmp";
file_put_contents($tmp, "// Automatisch erzeugt (Upload " . date('Y-m-d H:i') . ")\nwindow.ERGEBNISSE = "
    . json_encode($alle, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ";\n");
rename($tmp, "$OUT/daten.js");

flock($sperre, LOCK_UN);
antwort(200, ['ok' => true, 'datum' => $datum, 'titel' => $eintrag['title'], 'seiten' => array_keys($inhalt)]);
