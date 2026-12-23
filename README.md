# Krabbenteam

Pixel-Krabben für Claude Code, direkt über dem Eingabefeld.

- **Der Weg:** Eine Krabbe läuft die Schritte ab, an denen Claude arbeitet. Erledigtes bekommt ein Fähnchen, am Ende steht die Zielflagge. «Schritte» klappt die Liste auf.
- **Das Team:** Jeder laufende Sub-Agent wird zu einem Charakter mit Namen, Hut und Spruch. Die Pose zeigt, was er gerade tut, die Farbe ist zufällig.
- **Der Moment:** Wer auftaucht, hängt von Jahreszeit, Wetter, Feiertag und Uhrzeit ab.

`/krabben` zeigt das Team von heute und würfelt ein neues aus. Farbe, Charaktere, Sprüche, Fortschritt, Wetterort und Bewegung stehen in den Plugin-Einstellungen.

Ist die Mod [plan-progress](https://github.com/zycck/claude-mods) installiert, zeichnet Krabbenteam auch deren Balken und blendet deren eigene Zeile aus. An plan-progress selbst wird nichts verändert.

## Daten

Die Mod macht keine KI-Aufrufe und liest keine Dateien. Fürs Wetter fragt sie höchstens alle 30 Minuten [Open-Meteo](https://open-meteo.com) und schickt dabei nur den eingestellten Ort, ab Werk Zürich. Mit `aus` als Ort gibt es keine Netzabfrage.

## Herkunft

Alle Figuren sind selbst gezeichnet und eng an das Maskottchen von Claude Code angelehnt, das Anthropic gehört. Das Projekt steht in keiner Verbindung zu Anthropic. Lizenz des Codes: MIT
