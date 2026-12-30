# Abgleich zwischen Mac und Handy

Dein Mac holt deine Werte von WHOOP und Garmin, verschlüsselt sie und legt sie in ein „Fach“ in deinem Supabase-Projekt. Dein Handy holt sie dort ab. Nur Mac und Handy können sie lesen, weil nur sie den Kopplungscode haben.

Alle Befehle gibst du im Terminal ein. Wechsle zuerst in den Ordner:

    cd ~/Developer/gym-tracker

Du brauchst Node 24. Mit `node -v` siehst du die Version.

## 1. Fach anlegen

1. Öffne supabase.com, dann dein Projekt, dann links „SQL Editor“.
2. Kopiere den ganzen Inhalt von `sync/schema.sql` hinein und drücke „Run“.

**Das bringt es dir:** Es gibt jetzt eine neue Tabelle `gym_fach` und zwei Funktionen. Sonst ändert sich nichts an deinem Projekt. Du kannst das Ganze auch zweimal ausführen.

## 2. Mac und Handy koppeln

    node sync/gym-sync.mjs einrichten

Der Befehl fragt nach der „Project URL“ und dem „publishable“- oder „anon“-Schlüssel. Beides findest du in Supabase in den Projekteinstellungen unter „API“. Nimm niemals den „secret“- oder „service_role“-Schlüssel.

Danach liegt der Kopplungscode in der Zwischenablage. Füge ihn am iPhone in der App in das Feld für den Kopplungscode ein. Das geht direkt, wenn auf Mac und iPhone dieselbe Apple-ID und Handoff aktiv sind.

**Wichtig:** Der Code ist wie ein Passwort. Schick ihn niemandem und kopiere danach etwas anderes, damit er aus der Zwischenablage verschwindet.

## 3. WHOOP verbinden

1. Öffne developer-dashboard.whoop.com und melde dich mit deinem WHOOP-Konto an.
2. Lege ein „Team“ an, falls du gefragt wirst, und dann eine neue App.
3. Gib ihr einen Namen, zum Beispiel „Gym“. Fülle die weiteren Pflichtfelder aus, die angezeigt werden (etwa eine Kontakt-Adresse).
4. Bei „Redirect URLs“ trägst du genau das ein: `https://filipvsh.github.io/gym-tracker/whoop.html`
5. Bei „Scopes“ wählst du `read:recovery`, `read:cycles`, `read:workout` und `read:sleep`. Falls `offline` zur Auswahl steht, wähle es auch.
6. Speichere. Du bekommst eine „Client ID“ und ein „Client Secret“.

Dann am Mac:

    node sync/gym-sync.mjs whoop

Gib beides ein. Der Browser öffnet sich, du erlaubst den Zugriff, und das Terminal meldet „WHOOP ist verbunden“.

**Das bringt es dir:** Erholung, HRV, Ruhepuls, Tagesbelastung, Schlaf und deine WHOOP-Trainings erscheinen in der App.

Die Seite `whoop.html` muss dafür schon online sein. Lies vor dem Anlegen die Nutzungsbedingungen von WHOOP. Wenn sie ein Mindestalter verlangen, das du noch nicht hast, sprich vorher mit deinen Eltern.

## 4. Garmin verbinden

1. Öffne connect.garmin.com/app/settings/personalApiToken und melde dich an.
2. Wähle „Create Key“, lies die Bedingungen und wähle, wie lange der Schlüssel gilt (höchstens ein Jahr).
3. Kopiere den Schlüssel sofort. Er wird nur einmal angezeigt.

Dann am Mac:

    node sync/gym-sync.mjs garmin

**Das bringt es dir:** Deine Aktivitäten aus Garmin Connect mit Zeit, Strecke und Puls erscheinen in der App. Werte vom Brustgurt tauchen nur auf, wenn sie als Aktivität in Garmin Connect ankommen.

Wenn der Schlüssel abläuft, meldet die App „anmelden“. Dann erstellst du einen neuen und wiederholst den Befehl.

## 5. Automatik einschalten

Erst einmal von Hand testen:

    node sync/gym-sync.mjs lauf

Wenn das klappt:

    node sync/gym-sync.mjs dauer an

**Das bringt es dir:** Der Mac gleicht bei jeder Anmeldung und danach alle 2 Stunden ab, ohne dass du etwas tun musst. Wenn der Mac aus ist, kommen keine neuen Werte. Fragt macOS nach dem Schlüsselbund, erlaube den Zugriff.

Verschiebst du den Ordner oder installierst Node neu, führe `dauer an` noch einmal aus.

Weitere Befehle:

- `node sync/gym-sync.mjs status` zeigt, was eingerichtet ist und wann der letzte Lauf war.
- `node sync/gym-sync.mjs sicherung` holt die Sicherung deines Handys nach `Dokumente/Gym-Sicherung`. Die WHOOP-Werte aus der Schnittstelle werden dabei weggelassen.

## Welche Daten wohin gehen

- **Von WHOOP und Garmin zum Mac:** die Werte der letzten 30 Tage. Der Mac speichert sie nicht auf der Festplatte. Im Fach verfallen sie 7 Tage nach dem letzten Abgleich, bei `dauer aus` werden sie sofort geleert.
- **Vom Mac ins Fach:** dieselben Werte, verschlüsselt. Ältere WHOOP-Werte werden beim nächsten Lauf überschrieben. Pro Fach bleibt zusätzlich der Stand davor erhalten.
- **Vom Handy ins Fach:** eine verschlüsselte Sicherung deines Trainingstagebuchs.
- **Im Schlüsselbund des Macs:** Kopplungscode, WHOOP-Zugang und Garmin-Schlüssel.
- **Im Protokoll** (`~/Library/Logs/gym-sync.log`): nur Uhrzeit und ob es geklappt hat.

Supabase sieht nur Geheimtext, die Uhrzeit und die Größe. Wenn du den Kopplungscode verlierst, kann niemand die Daten im Fach mehr lesen. Die Trainings auf dem Handy bleiben trotzdem da.

## Aufräumen

Wer den öffentlichen Schlüssel deines Projekts kennt, kann eigene Zeilen ins Fach schreiben, aber deine nicht lesen. Es gibt höchstens 12 Zeilen. Sind alle voll, leerst du die Tabelle im SQL Editor. Danach lädt der nächste Lauf alles neu hoch:

    delete from public.gym_fach;

Die Sicherung vom Handy ist danach weg, bis die App neu sichert.

## Ausschalten und alles löschen

1. Automatik aus: `node sync/gym-sync.mjs dauer aus`
2. Fach löschen, im Supabase SQL Editor:

       drop function if exists public.gym_lesen(text);
       drop function if exists public.gym_schreiben(text, text);
       drop table if exists public.gym_fach;

3. Am Mac die App „Schlüsselbundverwaltung“ öffnen, nach `gym-tracker` suchen und alle Einträge löschen.
4. Im WHOOP Developer Dashboard die App löschen. In Garmin Connect den Personal API Key löschen.
5. Diese Dateien und Ordner in den Papierkorb legen, falls vorhanden: `~/Library/Application Support/gym-sync`, `~/Library/Logs/gym-sync.log` und `Dokumente/Gym-Sicherung`.
6. In der App den Kopplungscode entfernen.
