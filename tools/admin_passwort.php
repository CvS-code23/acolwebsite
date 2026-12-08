<?php
// Setzt das Passwort für den Admin-Bereich: fragt es verdeckt ab und schreibt den Hash in admin/config.php.
// Aufruf im Website-Ordner:  php tools/admin_passwort.php

$ziel = dirname(__DIR__) . '/admin/config.php';
$vorlage = dirname(__DIR__) . '/admin/config.example.php';

function frage($text) {
    echo $text;
    @shell_exec('stty -echo 2>/dev/null');
    $wert = rtrim((string)fgets(STDIN), "\r\n");
    @shell_exec('stty echo 2>/dev/null');
    echo "\n";
    return $wert;
}

$pw = frage('Neues Admin-Passwort: ');
if (strlen($pw) < 8) { fwrite(STDERR, "Bitte mindestens 8 Zeichen.\n"); exit(1); }
if (frage('Noch einmal: ') !== $pw) { fwrite(STDERR, "Die Eingaben stimmen nicht überein.\n"); exit(1); }

$inhalt = is_file($ziel) ? file_get_contents($ziel) : file_get_contents($vorlage);
$hash = password_hash($pw, PASSWORD_DEFAULT);
$neu = preg_replace_callback('/\$PASSWORT_HASH\s*=\s*[\'"][^\'"]*[\'"]\s*;/', fn() => '$PASSWORT_HASH = ' . var_export($hash, true) . ';', $inhalt, 1, $n);
if (!$n) { fwrite(STDERR, "In $ziel wurde keine Zeile \$PASSWORT_HASH gefunden.\n"); exit(1); }
file_put_contents($ziel, $neu);
echo "Passwort gespeichert in admin/config.php.\n";
