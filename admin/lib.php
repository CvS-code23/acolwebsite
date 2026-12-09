<?php
/*
 * Gemeinsame Funktionen für den Admin-Bereich: Konfiguration, Login-Sitzung, Schutz, Dateizugriff.
 * Wird nur von api.php eingebunden (direkter Aufruf ist per .htaccess gesperrt).
 */

if (!defined('ADMIN')) { http_response_code(403); exit; }

// PHP-Warnungen nie in die Antwort schreiben (würden das JSON kaputt machen), nur ins Server-Log
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ob_start();

const SITZUNG_MINUTEN = 120;      // Abmeldung nach so viel Inaktivität
const MAX_VERSUCHE    = 5;        // falsche Passwörter …
const SPERRE_MINUTEN  = 15;       // … innerhalb dieser Zeit sperren die IP

$ROOT = dirname(__DIR__);
define('ROOT', $ROOT);
define('RAW', "$ROOT/ergebnisse-raw");
define('OUT', "$ROOT/ergebnisse");
define('BILDER', "$ROOT/bilder");
define('AKTUELL', "$ROOT/aktuelles");
const SEITEN  = ['Ergebnis', 'Boardzettel', 'Privatscores', 'Verteilungen'];
const DETAILS = ['Boardzettel', 'Privatscores', 'Verteilungen'];

// ---------- Konfiguration ----------
$PASSWORT_HASH = '';
$HTTP_ERLAUBT = false;   // nur auf ausdrücklichen Wunsch: Login ohne HTTPS
$LOKAL_OHNE_PASSWORT = false;   // nur zum Arbeiten am eigenen Rechner: Aufruf über localhost ohne Anmeldung
if (is_file(__DIR__ . '/config.php')) require __DIR__ . '/config.php';
define('PASSWORT_HASH', $PASSWORT_HASH);
define('HTTP_ERLAUBT', $HTTP_ERLAUBT);
define('LOKAL_OHNE_PASSWORT', $LOKAL_OHNE_PASSWORT === true);

// ---------- Antworten ----------
function antwort($daten, $status = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($daten, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fehler($text, $status = 400, $extra = []) { antwort(['ok' => false, 'fehler' => $text] + $extra, $status); }

// ---------- Verbindung ----------
function ist_https() {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'
        || ($_SERVER['SERVER_PORT'] ?? '') == 443;
}
function ist_lokal() {
    return in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
}
function verbindung_ok() { return ist_https() || ist_lokal() || HTTP_ERLAUBT; }
// Lokaler Modus: nur wenn in config.php eingeschaltet UND der Aufruf vom eigenen Rechner kommt
function ohne_passwort() { return LOKAL_OHNE_PASSWORT && ist_lokal(); }

// ---------- Sitzung ----------
function sitzung_starten() {
    session_name('acol_admin');
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => dirname($_SERVER['SCRIPT_NAME']) . '/',
        'secure'   => ist_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    ini_set('session.use_strict_mode', '1');
    session_start();
    if (!empty($_SESSION['angemeldet']) && time() - ($_SESSION['zuletzt'] ?? 0) > SITZUNG_MINUTEN * 60) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    if (ohne_passwort()) $_SESSION['angemeldet'] = true;
    if (!empty($_SESSION['angemeldet'])) $_SESSION['zuletzt'] = time();
}
function angemeldet() { return !empty($_SESSION['angemeldet']); }

function anmeldung_pruefen() {
    if (!angemeldet()) fehler('Bitte neu anmelden.', 401, ['abgemeldet' => true]);
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!hash_equals($_SESSION['csrf'], $token)) fehler('Sicherheitsprüfung fehlgeschlagen. Bitte Seite neu laden.', 403);
}

// ---------- Schutz gegen Durchprobieren ----------
function versuche_datei() { return __DIR__ . '/.versuche.json'; }
function versuche_lesen() {
    $d = @json_decode(@file_get_contents(versuche_datei()), true) ?: [];
    $grenze = time() - SPERRE_MINUTEN * 60;
    foreach ($d as $ip => $zeiten) {
        $d[$ip] = array_values(array_filter($zeiten, fn($t) => $t > $grenze));
        if (!$d[$ip]) unset($d[$ip]);
    }
    return $d;
}
function gesperrt() {
    $d = versuche_lesen();
    return count($d[$_SERVER['REMOTE_ADDR'] ?? ''] ?? []) >= MAX_VERSUCHE;
}
function fehlversuch() {
    $d = versuche_lesen();
    $d[$_SERVER['REMOTE_ADDR'] ?? ''][] = time();
    file_put_contents(versuche_datei(), json_encode($d), LOCK_EX);
}
function versuche_loeschen() {
    $d = versuche_lesen();
    unset($d[$_SERVER['REMOTE_ADDR'] ?? '']);
    file_put_contents(versuche_datei(), json_encode($d), LOCK_EX);
}

// ---------- Dateien ----------
function sperren() {
    static $f;
    $f = fopen(__DIR__ . '/.schreiben.lock', 'c');
    flock($f, LOCK_EX);
}
function atomar_schreiben($pfad, $inhalt) {
    $tmp = $pfad . '.tmp' . bin2hex(random_bytes(4));
    if (file_put_contents($tmp, $inhalt) === false) fehler('Konnte nicht speichern (Schreibrechte prüfen).', 500);
    rename($tmp, $pfad);
}
function js_lesen($pfad, $name) {
    $js = is_file($pfad) ? file_get_contents($pfad) : '';
    if (preg_match('/window\.' . $name . '\s*=\s*(.*);\s*$/s', $js, $m)) return json_decode($m[1], true) ?: [];
    return [];
}
function js_schreiben($pfad, $name, $daten) {
    atomar_schreiben($pfad, "// Automatisch erzeugt (Admin-Bereich, " . date('Y-m-d H:i') . ")\nwindow.$name = "
        . json_encode($daten, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ";\n");
}
function ordner_loeschen($dir) {
    if (!is_dir($dir)) return;
    foreach (glob("$dir/*") as $f) is_dir($f) ? ordner_loeschen($f) : unlink($f);
    rmdir($dir);
}
function text($v, $max = 300) { return is_scalar($v) ? mb_substr(trim((string)$v), 0, $max) : ''; }
function datum_gueltig($d) {
    return is_string($d) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}
