<?php
/*
 * Server-Schnittstelle für die Upload- und Bearbeiten-Knöpfe der Website (upload.js).
 * Aufruf: api.php?aktion=<name>, Antworten als JSON (außer backup: ZIP-Datei).
 */
define('ADMIN', true);
require __DIR__ . '/lib.php';

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');

sitzung_starten();
$aktion = $_GET['aktion'] ?? '';
$post = $_SERVER['REQUEST_METHOD'] === 'POST';

// ---------- ohne Anmeldung ----------
if ($aktion === 'status') {
    antwort([
        'ok' => true,
        'angemeldet' => angemeldet(),
        'csrf' => $_SESSION['csrf'],
        'eingerichtet' => PASSWORT_HASH !== '' || ohne_passwort(),
        'ohne_passwort' => ohne_passwort(),
        'verbindung_ok' => verbindung_ok(),
        'https' => ist_https(),
    ]);
}

if (!verbindung_ok()) fehler('Der Admin-Bereich funktioniert nur über eine verschlüsselte Verbindung (https://).', 403);

if ($aktion === 'login') {
    if (!$post) fehler('Nur POST erlaubt.', 405);
    if (PASSWORT_HASH === '') fehler('Es ist noch kein Passwort eingerichtet (admin/config.php).', 503);
    if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) fehler('Sicherheitsprüfung fehlgeschlagen. Bitte Seite neu laden.', 403);
    if (gesperrt()) fehler('Zu viele falsche Versuche. Bitte in ' . SPERRE_MINUTEN . ' Minuten noch einmal versuchen.', 429);
    if (!password_verify((string)($_POST['passwort'] ?? ''), PASSWORT_HASH)) {
        fehlversuch();
        sleep(1);
        fehler('Falsches Passwort.', 403);
    }
    versuche_loeschen();
    session_regenerate_id(true);
    $_SESSION['angemeldet'] = true;
    $_SESSION['zuletzt'] = time();
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    antwort(['ok' => true, 'csrf' => $_SESSION['csrf']]);
}

// ---------- ab hier nur angemeldet ----------
if ($post) anmeldung_pruefen();
elseif (!angemeldet()) fehler('Bitte neu anmelden.', 401, ['abgemeldet' => true]);

switch ($aktion) {

case 'logout':
    $_SESSION = [];
    session_destroy();
    antwort(['ok' => true]);

// ================= Turniere =================
case 'turniere':
    $liste = array_map(fn($t) => [
        'date' => $t['date'], 'title' => $t['title'], 'pages' => $t['pages'] ?? [],
        'paare' => array_sum(array_map(fn($s) => count($s['rows'] ?? []), $t['sections'] ?? [])),
    ], js_lesen(OUT . '/daten.js', 'ERGEBNISSE'));
    antwort(['ok' => true, 'turniere' => $liste]);

case 'turnier_hochladen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $inhalt = [];
    foreach (SEITEN as $s) {
        if (!isset($_FILES[$s]) || $_FILES[$s]['error'] === UPLOAD_ERR_NO_FILE) continue;
        $f = $_FILES[$s];
        if ($f['error'] !== UPLOAD_ERR_OK) fehler("$s.html konnte nicht hochgeladen werden (Fehler {$f['error']}).");
        if ($f['size'] > 5 * 1024 * 1024) fehler("$s.html ist zu groß.");
        $html = file_get_contents($f['tmp_name']);
        if (preg_match('/<\s*(script|iframe|object|embed)\b|javascript:|\son[a-z]+\s*=/i', $html)) {
            fehler("$s.html enthält aktive Inhalte und wird nicht angenommen.");
        }
        $inhalt[$s] = $html;
    }
    if (!isset($inhalt['Ergebnis'])) fehler('Ergebnis.html fehlt.');
    if (strpos($inhalt['Ergebnis'], 'RuderSyv') === false) fehler('Ergebnis.html stammt nicht aus RuderSyv.');
    // Datum selbst aus dem Titel lesen (nicht dem Browser glauben)
    if (!preg_match('#<title>(.*?)</title>#is', $inhalt['Ergebnis'], $m)) fehler('Kein Titel in Ergebnis.html.');
    if (!preg_match('/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/', trim(preg_replace('/\s+/', ' ', $m[1])), $m)
        || !checkdate((int)$m[2], (int)$m[1], (int)$m[3])) fehler('Kein Datum im Titel von Ergebnis.html gefunden.');
    $datum = sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);

    $e = json_decode((string)($_POST['eintrag'] ?? ''), true);
    if (!is_array($e) || ($e['date'] ?? '') !== $datum || !is_string($e['title'] ?? null) || !is_array($e['sections'] ?? null)) {
        fehler('Die Ergebnisdaten passen nicht zur Datei.');
    }
    $sections = [];
    foreach (array_slice($e['sections'], 0, 20) as $s) {
        if (!is_array($s)) continue;
        $sections[] = [
            'heading' => text($s['heading'] ?? ''),
            'columns' => array_map('text', array_slice((array)($s['columns'] ?? []), 0, 30)),
            'rows'    => array_map(fn($r) => array_map('text', array_slice((array)$r, 0, 30)), array_slice((array)($s['rows'] ?? []), 0, 500)),
        ];
    }
    $eintrag = [
        'date' => $datum, 'title' => text($e['title']), 'sections' => $sections,
        'notes' => array_map('text', array_slice((array)($e['notes'] ?? []), 0, 20)),
        'pages' => array_values(array_filter(DETAILS, fn($s) => isset($inhalt[$s]))),
    ];

    sperren();
    $rawDir = RAW . "/$datum";
    $ersetzen = ($_POST['ueberschreiben'] ?? '') === '1';
    if (is_file("$rawDir/Ergebnis.html")) {
        if (!$ersetzen && file_get_contents("$rawDir/Ergebnis.html") === $inhalt['Ergebnis']) {
            antwort(['ok' => true, 'unveraendert' => true, 'datum' => $datum, 'titel' => $eintrag['title']]);
        }
        if (!$ersetzen) fehler("Für den " . implode('.', array_reverse(explode('-', $datum))) . " gibt es schon ein anderes Ergebnis.", 409, ['konflikt' => true, 'datum' => $datum]);
        ordner_loeschen($rawDir);
        ordner_loeschen(OUT . "/$datum");
    }
    @mkdir($rawDir, 0755, true);
    @mkdir(OUT . "/$datum", 0755, true);
    foreach ($inhalt as $s => $html) {
        file_put_contents("$rawDir/$s.html", $html);
        if (in_array($s, DETAILS, true)) {
            $neu = str_replace('charset=ISO-8859-1', 'charset=windows-1252', $html);
            $neu = preg_replace('#</head>#i', '<link rel="stylesheet" href="../detail.css"></head>', $neu, 1);
            file_put_contents(OUT . "/$datum/$s.html", $neu);
        }
    }
    daten_liste_aendern($datum, true);
    $alle = array_values(array_filter(js_lesen(OUT . '/daten.js', 'ERGEBNISSE'), fn($t) => ($t['date'] ?? '') !== $datum));
    $alle[] = $eintrag;
    usort($alle, fn($a, $b) => strcmp($b['date'], $a['date']));
    js_schreiben(OUT . '/daten.js', 'ERGEBNISSE', $alle);
    antwort(['ok' => true, 'datum' => $datum, 'titel' => $eintrag['title'], 'seiten' => array_keys($inhalt), 'ersetzt' => $ersetzen]);

case 'turnier_loeschen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $datum = $_POST['datum'] ?? '';
    if (!datum_gueltig($datum)) fehler('Ungültiges Datum.');
    sperren();
    $alle = js_lesen(OUT . '/daten.js', 'ERGEBNISSE');
    $rest = array_values(array_filter($alle, fn($t) => ($t['date'] ?? '') !== $datum));
    if (count($rest) === count($alle)) fehler('Dieses Turnier gibt es nicht.', 404);
    js_schreiben(OUT . '/daten.js', 'ERGEBNISSE', $rest);
    ordner_loeschen(RAW . "/$datum");
    ordner_loeschen(OUT . "/$datum");
    daten_liste_aendern($datum, false);
    antwort(['ok' => true]);

// ================= Bilder =================
case 'bilder':
    antwort(['ok' => true, 'bilder' => js_lesen(BILDER . '/galerie.js', 'GALERIE')]);

case 'bild_hochladen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $titel = text($_POST['titel'] ?? '', 200);
    $id = date('Ymd') . '-' . bin2hex(random_bytes(4));
    @mkdir(BILDER . '/klein', 0755, true);
    [$b, $h] = bild_speichern('bild', BILDER . "/$id.jpg", 2400);
    bild_speichern('klein', BILDER . "/klein/$id.jpg", 1000);
    sperren();
    $alle = js_lesen(BILDER . '/galerie.js', 'GALERIE');
    array_unshift($alle, ['id' => $id, 'datei' => "bilder/$id.jpg", 'klein' => "bilder/klein/$id.jpg",
                          'titel' => $titel, 'breite' => $b, 'hoehe' => $h]);
    js_schreiben(BILDER . '/galerie.js', 'GALERIE', $alle);
    antwort(['ok' => true, 'bilder' => $alle]);

case 'bild_aendern':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    sperren();
    $alle = js_lesen(BILDER . '/galerie.js', 'GALERIE');
    $gefunden = false;
    foreach ($alle as &$bild) if ($bild['id'] === ($_POST['id'] ?? '')) { $bild['titel'] = text($_POST['titel'] ?? '', 200); $gefunden = true; }
    unset($bild);
    if (!$gefunden) fehler('Dieses Bild gibt es nicht.', 404);
    js_schreiben(BILDER . '/galerie.js', 'GALERIE', $alle);
    antwort(['ok' => true, 'bilder' => $alle]);

case 'bilder_reihenfolge':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $ids = json_decode((string)($_POST['ids'] ?? ''), true);
    sperren();
    $alle = js_lesen(BILDER . '/galerie.js', 'GALERIE');
    $nachId = array_column($alle, null, 'id');
    if (!is_array($ids) || count($ids) !== count($alle) || array_diff(array_keys($nachId), $ids)) {
        fehler('Die Bilderliste hat sich inzwischen geändert. Bitte Seite neu laden.', 409);
    }
    $alle = array_map(fn($id) => $nachId[$id], $ids);
    js_schreiben(BILDER . '/galerie.js', 'GALERIE', $alle);
    antwort(['ok' => true, 'bilder' => $alle]);

case 'bild_loeschen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    sperren();
    $alle = js_lesen(BILDER . '/galerie.js', 'GALERIE');
    $id = $_POST['id'] ?? '';
    $bild = current(array_filter($alle, fn($b) => $b['id'] === $id));
    if (!$bild) fehler('Dieses Bild gibt es nicht.', 404);
    $alle = array_values(array_filter($alle, fn($b) => $b['id'] !== $id));
    js_schreiben(BILDER . '/galerie.js', 'GALERIE', $alle);
    foreach (['datei', 'klein'] as $k) {
        $pfad = realpath(ROOT . '/' . $bild[$k]);
        if ($pfad && str_starts_with($pfad, realpath(BILDER) . '/')) unlink($pfad);
    }
    antwort(['ok' => true, 'bilder' => $alle]);

// ================= Aktuelles =================
case 'beitrag_speichern':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $titel = text($_POST['titel'] ?? '', 200);
    $datum = $_POST['datum'] ?? '';
    if ($titel === '') fehler('Bitte eine Überschrift eingeben.');
    if (!datum_gueltig($datum)) fehler('Bitte ein gültiges Datum wählen.');
    $text = str_replace("\r", '', text($_POST['text'] ?? '', 8000));
    sperren();
    $a = aktuelles_lesen();
    $id = $_POST['id'] ?? '';
    $i = $id === '' ? null : array_search($id, array_column($a['beitraege'], 'id'), true);
    if ($id !== '' && $i === false) fehler('Diesen Beitrag gibt es nicht mehr. Bitte Seite neu laden.', 404);
    $alt = $i === null ? [] : $a['beitraege'][$i];
    $bild = $alt['bild'] ?? '';
    $neuesBild = isset($_FILES['bild']) && $_FILES['bild']['error'] !== UPLOAD_ERR_NO_FILE;
    if ($neuesBild || ($_POST['bild_entfernen'] ?? '') === '1') { aktuell_bild_loeschen($bild); $bild = ''; }
    if ($id === '') $id = date('Ymd') . '-' . bin2hex(random_bytes(4));
    if ($neuesBild) {
        $name = $id . '-' . bin2hex(random_bytes(3)) . '.jpg';
        bild_speichern('bild', AKTUELL . "/$name", 2400);
        $bild = "aktuelles/$name";
    }
    $eintrag = ['id' => $id, 'datum' => $datum, 'titel' => $titel, 'text' => $text, 'bild' => $bild];
    if ($i === null) $a['beitraege'][] = $eintrag; else $a['beitraege'][$i] = $eintrag;
    antwort(['ok' => true, 'aktuelles' => aktuelles_schreiben($a)]);

case 'beitrag_loeschen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    sperren();
    $a = aktuelles_lesen();
    $id = $_POST['id'] ?? '';
    $i = array_search($id, array_column($a['beitraege'], 'id'), true);
    if ($i === false) fehler('Diesen Beitrag gibt es nicht mehr.', 404);
    aktuell_bild_loeschen($a['beitraege'][$i]['bild'] ?? '');
    array_splice($a['beitraege'], $i, 1);
    antwort(['ok' => true, 'aktuelles' => aktuelles_schreiben($a)]);

case 'termin_speichern':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    $titel = text($_POST['titel'] ?? '', 120);
    $datum = $_POST['datum'] ?? '';
    $link = text($_POST['link'] ?? '', 500);
    if ($titel === '') fehler('Bitte einen Titel eingeben.');
    if (!datum_gueltig($datum)) fehler('Bitte ein gültiges Datum wählen.');
    if ($link !== '' && !preg_match('~^(#[a-z0-9-]+|https?://\S+)$~i', $link)) fehler('Der Link muss mit https:// beginnen.');
    sperren();
    $a = aktuelles_lesen();
    $id = $_POST['id'] ?? '';
    $i = $id === '' ? null : array_search($id, array_column($a['termine'], 'id'), true);
    if ($id !== '' && $i === false) fehler('Diesen Termin gibt es nicht mehr. Bitte Seite neu laden.', 404);
    $eintrag = ['id' => $id !== '' ? $id : date('Ymd') . '-' . bin2hex(random_bytes(4)), 'datum' => $datum,
                'zeit' => text($_POST['zeit'] ?? '', 40), 'titel' => $titel, 'zeile' => text($_POST['zeile'] ?? '', 200), 'link' => $link];
    if ($i === null) $a['termine'][] = $eintrag; else $a['termine'][$i] = $eintrag;
    antwort(['ok' => true, 'aktuelles' => aktuelles_schreiben($a)]);

case 'termin_loeschen':
    if (!$post) fehler('Nur POST erlaubt.', 405);
    sperren();
    $a = aktuelles_lesen();
    $i = array_search($_POST['id'] ?? '', array_column($a['termine'], 'id'), true);
    if ($i === false) fehler('Diesen Termin gibt es nicht mehr.', 404);
    array_splice($a['termine'], $i, 1);
    antwort(['ok' => true, 'aktuelles' => aktuelles_schreiben($a)]);

// ================= Sicherung =================
case 'backup':
    if (!class_exists('ZipArchive')) fehler('Auf diesem Server fehlt die PHP-Erweiterung „zip“.', 500);
    $tmp = tempnam(sys_get_temp_dir(), 'acol');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::OVERWRITE);
    foreach (['ergebnisse', 'ergebnisse-raw', 'bilder', 'aktuelles'] as $ordner) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(ROOT . "/$ordner", FilesystemIterator::SKIP_DOTS));
        foreach ($it as $datei) {
            if ($datei->isFile() && !str_starts_with($datei->getFilename(), '.')) {
                $zip->addFile($datei->getPathname(), substr($datei->getPathname(), strlen(ROOT) + 1));
            }
        }
    }
    $zip->close();
    while (ob_get_level()) ob_end_clean();
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="acol-inhalte-' . date('Y-m-d') . '.zip"');
    header('Content-Length: ' . filesize($tmp));
    readfile($tmp);
    unlink($tmp);
    exit;

default:
    fehler('Unbekannte Aktion.', 404);
}

// ---------- Hilfsfunktionen ----------
function aktuelles_lesen() {
    $a = js_lesen(AKTUELL . '/daten.js', 'AKTUELLES');
    return ['beitraege' => array_values((array)($a['beitraege'] ?? [])), 'termine' => array_values((array)($a['termine'] ?? []))];
}
/** Sortiert (Beiträge neueste zuerst, Termine nach Datum), räumt Termine auf, die über 30 Tage vorbei sind, und speichert. */
function aktuelles_schreiben($a) {
    usort($a['beitraege'], fn($x, $y) => strcmp($y['datum'], $x['datum']));
    $grenze = date('Y-m-d', strtotime('-30 days'));
    $a['termine'] = array_values(array_filter($a['termine'], fn($t) => $t['datum'] >= $grenze));
    usort($a['termine'], fn($x, $y) => strcmp($x['datum'], $y['datum']));
    @mkdir(AKTUELL, 0755, true);
    js_schreiben(AKTUELL . '/daten.js', 'AKTUELLES', $a);
    return $a;
}
function aktuell_bild_loeschen($bild) {
    if (!$bild) return;
    $pfad = realpath(ROOT . '/' . $bild);
    if ($pfad && str_starts_with($pfad, realpath(AKTUELL) . '/')) unlink($pfad);
}

function daten_liste_aendern($datum, $hinzu) {
    $liste = RAW . '/dates.txt';
    $daten = is_file($liste) ? array_filter(array_map('trim', file($liste))) : [];
    $daten = array_values(array_filter($daten, fn($d) => $d !== $datum));
    if ($hinzu) $daten[] = $datum;
    rsort($daten);
    atomar_schreiben($liste, implode("\n", $daten) . "\n");
}

/** Prüft ein hochgeladenes Bild und speichert es neu als JPEG (dabei fallen Metadaten wie GPS weg). */
function bild_speichern($feld, $ziel, $maxSeite) {
    $f = $_FILES[$feld] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) fehler('Das Bild konnte nicht hochgeladen werden.');
    if ($f['size'] > 15 * 1024 * 1024) fehler('Das Bild ist zu groß.');
    $info = @getimagesize($f['tmp_name']);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) fehler('Das ist kein gültiges Bild (JPEG, PNG oder WebP).');
    [$b, $h] = $info;
    if ($b > $maxSeite || $h > $maxSeite) fehler('Das Bild ist zu groß (Pixelmaße).');
    if (function_exists('imagecreatefromstring')) {
        $img = @imagecreatefromstring(file_get_contents($f['tmp_name']));
        if (!$img) fehler('Das Bild konnte nicht gelesen werden.');
        imagejpeg($img, $ziel, 85);
    } else {
        // Ohne GD: nur JPEGs annehmen, die der Browser schon neu erzeugt hat (ohne Metadaten)
        if ($info[2] !== IMAGETYPE_JPEG) fehler('Auf diesem Server können nur JPEG-Bilder gespeichert werden.');
        move_uploaded_file($f['tmp_name'], $ziel);
    }
    return [$b, $h];
}
