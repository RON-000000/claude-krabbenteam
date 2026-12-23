# Krabbenteam

![Eine Krabbe läuft die Schritte ab, darunter vier Sub-Agenten als Charaktere](docs/krabbenteam.svg)
![Die aufgeklappte Schrittliste](docs/krabbenteam-schritte.svg)

Pixel-Krabben für Claude Code, direkt über dem Eingabefeld.

- **Der Weg:** Eine Krabbe läuft die Schritte ab, an denen Claude arbeitet. Erledigtes bekommt ein Fähnchen, am Ende steht die Zielflagge. «Schritte» klappt die Liste auf.
- **Das Team:** Jeder laufende Sub-Agent wird zu einem Charakter mit Namen, Hut und Spruch. Darunter steht, was er gerade konkret tut, etwa welche Datei er liest. Die Farbe ist zufällig.
- **Der Moment:** Wer auftaucht, hängt von Jahreszeit, Wetter, Feiertag und Uhrzeit ab.

`/krabben` zeigt das Team von heute und würfelt ein neues aus. Farbe, Charaktere, Sprüche, Fortschritt, Wetterort und Bewegung stehen in den Plugin-Einstellungen.

Ist die Mod [plan-progress](https://github.com/zycck/claude-mods) installiert, zeichnet Krabbenteam auch deren Balken und blendet deren eigene Zeile aus. An plan-progress selbst wird nichts verändert.

## Installieren

```bash
claude plugin marketplace add RON-000000/claude-krabbenteam
```

```bash
claude plugin install krabbenteam@claude-krabbenteam
```

In der Desktop-App geht es auch über + neben dem Eingabefeld, dann Plugins, «Add marketplace» mit `RON-000000/claude-krabbenteam` und «Add plugin».

## Lieblingskrabbe

Im [Krabben-Studio](https://claude.ai/artifact/U2SLPkFUeryKgRmyCkurtN) hat jede Krabbe einen Code. Eine gewählte Lieblingskrabbe gilt in allen Krabben-Mods: mit `/krabben <Code>` in Krabbenteam oder «Überall verwenden» im Konfigurator der Kulissen. Gespeichert wird sie in `~/.claude/krabbe.json`. Ohne Lieblingskrabbe lost die Mod eine aus und zieht sie passend zur Aufgabe an.

## Daten

Die Mod macht keine KI-Aufrufe und liest ausser der Lieblingskrabbe keine Dateien. Fürs Wetter fragt sie höchstens alle 30 Minuten [Open-Meteo](https://open-meteo.com) und schickt dabei nur den eingestellten Ort, ab Werk Zürich. Mit `aus` als Ort gibt es keine Netzabfrage.

## Herkunft

Alle Figuren sind selbst gezeichnet und eng an das Maskottchen von Claude Code angelehnt, das Anthropic gehört. Das Projekt steht in keiner Verbindung zu Anthropic. Lizenz des Codes: MIT
