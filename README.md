# Website-Widgets für XCTrack

Fünf eigenständige Webseiten, ohne die Vario-App:

- `ahead.html` – Ansicht in Flugrichtung (Querschnitt nach vorne)
- `3d.html` – Lufträume 3D (Gelände und Lufträume, Berge verdecken)
- `side.html` – Seitenansicht (eigene Position links, Gelände, Lufträume und Gleitlinie voraus; Gleitzahl der letzten 60 s, sonst Polare)
- `current.html` – Infos aktueller Luftraum (Name, Grenzen, Distanz/Pfeil zum Rand, vertikaler Abstand, Frequenz; mehrere: alle 3 s der nächste)
- `nearest.html` – Infos nächster Luftraum (gleiche Zeilen, bis 100 km)

Dazu gehören `common.js`, `aspinfo.js` (für current/nearest) und `airspace.txt` (SHV-Luftraumdatei, metrisch). Alle Dateien müssen im
selben Ordner auf einem Webserver liegen (https). Gelände (Terrain Tiles) und three.js (cdnjs) kommen aus dem Internet.
Im Zahnrad-Popup steht der Hinweis „Keine Garantie auf Richtigkeit“ mit Link auf das DABS (skybriefing.com).

## Online

- https://marcopolo85.github.io/vario-widgets/ahead.html
- https://marcopolo85.github.io/vario-widgets/3d.html
- https://marcopolo85.github.io/vario-widgets/side.html
- https://marcopolo85.github.io/vario-widgets/current.html
- https://marcopolo85.github.io/vario-widgets/nearest.html

Aktualisieren: im Repository `vario-widgets` auf GitHub „Add file › Upload files“, Dateien ersetzen, „Commit changes“.

## In XCTrack

1. Widget „Web page“ auf eine Seite legen, URL eintragen, z. B. `https://<server>/ahead.html`.
2. In den Widget-Einstellungen **„Allow web page to access XCTrack data“** einschalten.
   Dann liest die Seite Position, Höhe und Richtung über `XCTrack.getLocation()` (ab XCTrack 0.9.12).

Ohne diese Daten nimmt die Seite URL-Parameter (`lat`, `lng`, `alt`, `hdg`), sonst die Browser-Ortung,
sonst eine Demo-Position. Oben rechts steht dann klein, woher die Position kommt.

## Einstellungen und Blickrichtung

- Zahnrad oben rechts: dieselben Einstellungen wie das Feld in der App (Sichtweite, Ansicht bis, Sichtbreite, Höhenlinien,
  Luftraumtypen, Lufträume bis, nur die nächsten N, Blickwinkel, Konturstärke, Deckkraft, Sichtbarkeit). Gespeichert im
  localStorage des Browsers (ob XCTrack ihn behält, ist am Handy noch nicht geprüft), „Standardwerte“ setzt zurück.
- Blickrichtung kommt vom Kompass (Magnetsensor, `deviceorientationabsolute`): flach gehalten zählt die Oberkante,
  aufrecht die Rückseite. Ohne Kompass oder mit Haken „Blickrichtung = Kompass“ aus: Flugrichtung (GPS-Kurs).
- Darstellung genau wie in der App: `ahead.html` ist eine Nachbildung von `FieldGraphs.aheadCross`, `3d.html` ein WebGL2-Port von
  `Airspace3DGL` (gleiche Shader, Gelände-Polarnetz, Berglinien, Seen und Flüsse aus den swisstopo-Vektorkacheln, Schilder).
  Warnfüllung wie in der App (drin hellrot, näher als 500 m / 100 m hellgelb, Deckkraft 40 %). Braucht WebGL2, kein three.js mehr.

## Demo-Modus (Zahnrad → „Demo-Modus“)
- Finger links/rechts schieben = drehen, Finger hoch/runter = vorwärts/rückwärts (10 km pro Bildhöhe),
  2 Finger hoch/runter = Höhe (3000 m pro Bildhöhe, 0–7000 m, Anzeige oben links).
  Am PC: linke Maus = 1 Finger, rechte Maus/Umschalt = 2 Finger.
- Einstellungen erscheinen als kompaktes, halbdurchsichtiges Popup unter dem Zahnrad; Tippen daneben oder ✕ schliesst es.
- Popup 200 px breit, Texte kurz („LR“ = Luftraum), LR-Typen in einer Spalte.
- Schriftgrösse der Luftraumnamen 10–300 % (`fs`); 100 % = 70 % der App-Grösse (Wunsch User).
- Ausklappbare LR-Liste nur mit den Lufträumen, die der Filter zeigt (Typ + Sichtweite; ausgeschaltete bleiben drin),
  nach Distanz oder ABC, Suchfeld, Haken aus = Luftraum wird nicht gezeichnet.
  Gemeinsam für beide Widgets gespeichert (`va2-hidden`, Schlüssel Titel + Unter-/Obergrenze); höchstens 150 Zeilen, sonst Suche.
- Start an der letzten echten Position, Stand gemeinsam für beide Widgets gespeichert (`va2-demopos`). GPS/XCTrack/Kompass sind im Demo-Modus aus.

## URL-Parameter (Startwerte, das Menü hat Vorrang)

| Seite | Parameter | Bedeutung | Standard |
|---|---|---|---|
| ahead | `sw` | Sichtbreite ± km (1–10) | 1 |
| ahead | `d` | Sichtweite km (5–50) | 20 |
| ahead | `top` | Ansicht bis m (0 = automatisch) | 0 |
| 3d | `fov` | Blickwinkel ° (30–120) | 70 |
| 3d | `dt` | Sichtweite Berge km (5–100) | 30 |
| 3d | `da` | Sichtweite Lufträume km (5–100) | 30 |
| 3d | `op` | Deckkraft Flächen % (0–100) | 16 |

Beispiel: `https://<server>/3d.html?fov=90&dt=40`

## Lokal testen

`python -m http.server 8777 --directory Web` und `http://127.0.0.1:8777/ahead.html?lat=47.40&lng=8.35&alt=1400&hdg=80` öffnen.

Luftraumdatei aktualisieren: https://airspace.shv-fsvl.ch/downloads/switzerland-airspace-metric.txt als `airspace.txt` speichern
(der SHV-Server erlaubt das direkte Laden aus fremden Seiten nicht, darum liegt sie daneben).
