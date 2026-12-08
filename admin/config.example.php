<?php
/*
 * Upload-Passwort für „Turnier hochladen“.
 *
 * Vorlage: als admin/config.php kopieren (die echte config.php wird NICHT ins Git-Repo eingecheckt).
 *
 * Hier steht nicht das Passwort selbst, sondern sein Hash. Erzeugen auf einem Rechner mit PHP:
 *     php -r 'echo password_hash("DEIN-PASSWORT", PASSWORD_DEFAULT), "\n";'
 * und die Ausgabe (beginnt mit $2y$…) unten zwischen die Anführungszeichen setzen.
 * Solange der Wert leer ist, ist der Upload abgeschaltet.
 */
$PASSWORT_HASH = '';

// Login ohne HTTPS erlauben? Nur im Notfall – das Passwort geht dann unverschlüsselt über die Leitung.
$HTTP_ERLAUBT = false;

// Nur auf dem eigenen Rechner: Aufruf über http://localhost ohne Passwort.
// Wirkt nur bei Zugriff von 127.0.0.1/::1. Auf dem Webserver NIE einschalten.
$LOKAL_OHNE_PASSWORT = false;
