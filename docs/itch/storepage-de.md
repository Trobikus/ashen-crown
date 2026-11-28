# Ashen Crown — itch.io-Storepage (Deutsch)

> Alles hier ist Copy-Paste-fertig für den itch-Page-Editor. itch versteht in
> der Beschreibung Markdown (Überschriften, Listen, Tabellen, Bilder). Die
> Screenshots liegen unter `docs/screenshots/`, das Cover unter
> `docs/itch/cover-de.png` (1260×1000 — itch nimmt es an, Seitenverhältnis
> 630×500). Passt die Texte beim Release-Bump nur an, wenn sich Systeme
> geändert haben — die Zahlen stammen aus dem README der aktuellen Version.

## Kurzbeschreibung (Feld „Short description / tagline“)

> Ein Idle-RPG in dunkler Fantasy: Der Kampf läuft von selbst, deine Entscheidungen formen den Abstieg. 5 Kontinente, 50 Gebiete, 150 Kampagnengegner und eine endlose Tiefe.

## Beschreibung (Feld „Description“)

```markdown
Du erwachst in der Asche. Der Kampf läuft von selbst — die Entscheidungen sind deine.

**Ashen Crown** ist ein Idle-RPG in dunkler Fantasy: Erjage Kreaturen, sammle Asche, schmiede deinen Helden — und steige Gebiet für Gebiet tiefer, bis am Ende der Leere die Aschenkrone selbst auf dich wartet.

| 🌍 | 🗺️ | ⚔️ | 🌳 | 🏆 | 🌌 |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **5** Kontinente | **50** Gebiete | **163** Kreaturnamen¹ | **217** Runen | **31** Errungenschaften | **∞** Tiefen |

¹ 150 Gegnernamen der Hauptkampagne plus 13 rotierende Namen in den Aschentiefen.

### Systeme, die ineinandergreifen

- **⚔️ Kampf & Gebiete** — Jedes der 50 Gebiete hat drei Gegnernamen; nach 30 Siegen erscheint sein Boss. Bosse geraten unter 35 % Leben in Raserei, jedes Gebiet kämpft mit eigenem Temperament — und jede Kreatur trägt die Farbe ihres Kontinents.
- **🌳 Der Runenbaum** — 217 Knoten im Stil von Path of Exile: vier Pfade, zwölf Keystones mit echten Trade-offs, zwölf Brücken für Build-Ideen, die es nur einmal gibt. Erwacht ab Stufe 20 — und verlangt Bindung: maximal zwei Pfade gleichzeitig.
- **🗡️ Beute & Inventar** — Sieben Slots, fünf Seltenheiten, 35 Basen in der Diablo-Tradition. Jedes Stück würfelt eigene Werte (Alt halten zeigt die Spannen) — das perfekte Exemplar ist ein Fund, kein Rechenresultat. Drag & Drop inklusive.
- **🏺 Die Werkstatt** — Ausrüstung verstärken, Seltenheiten Umschmieden, goldene Meisterschaften neu Würfeln: die Endgame-Jagd nach dem perfekten Roll.
- **🏆 Ruhm & Errungenschaften** — 31 Auszeichnungen zahlen Ruhm, und der Ruhm-Laden verkauft dauerhafte Erleichterungen: mehr Inventar, weniger Todeszoll, längerer Offline-Fortschritt.
- **👑 Kronenasche** — Nach der Krone beginnt die Meta-Ebene: Erneut erwachen, Kronenasche sammeln, Vermächtnis-Titel freischalten — und tiefer steigen als je zuvor.

### Gut zu wissen

- **Sprache:** Deutsch und Englisch — das Spiel folgt deiner Systemsprache und schaltet jederzeit live um. Alles ist übersetzt: Oberfläche, Namen, Lore, Epitaphe, Zahlenformate.
- **Plattform:** Auf itch **im Browser** und als **Windows-x64-Download** spielbar. Die Desktop-Releases enthalten zusätzlich **Linux x64** und **macOS Apple Silicon**; sie stehen auf der [GitHub-Release-Seite](https://github.com/Trobikus/ashen-crown/releases/latest).
- **Spielstand:** Export/Import als Datei ist eingebaut (Optionen → Spiel). Im Browser können strenge Privatsphäre-Einstellungen das lokale Speichern blockieren — für lange Läufe ist der Desktop-Build der sicherere Ort.
- **Offline-Fortschritt:** Bis zu 8 Stunden kämpft dein Held weiter, während du weg bist (mit Tiefenkunde bis 20).
- **Alpha:** Öffentliche Alpha mit regelmäßigen Updates. Systeme können sich noch ändern; Feedback ist in den Kommentaren oder als [GitHub-Issue](https://github.com/Trobikus/ashen-crown/issues/new) willkommen.
- **Geräte:** Die Oberfläche ist auf Desktop ausgelegt. Touch-Steuerung und kleine Handy-Layouts sind noch nicht auspoliert; bitte nicht als mobilfreundliches Spiel erwarten.

*Die Asche erinnert sich. Der Thron wartet.*
```

## Credits (Feld „Credits“ oder Ende der Beschreibung)

```markdown
**Ashen Crown** — ein Hobbyprojekt von Trobikus (Grimoire Interactive).

Ausrüstungs-Icons: [game-icons.net](https://game-icons.net/) von Lorc und Delapouite — [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

Musik & Soundeffekte: prozedural erzeugt (Web Audio API) — keine Samples, keine Dateien.
```

## Empfohlene Einstellungen (nicht Teil der Page-Texte)

| Feld | Wert |
| --- | --- |
| Kind of project | **Downloadable** *und* **HTML5** (spielbar im Browser) — beide anhaken |
| Classification | Video game |
| Genre | Role Playing |
| Tags | `idle`, `incremental`, `dark fantasy`, `singleplayer`, `loot`, `progression` (max. sinnvoll 5–10) |
| Made with | `HTML5`, `JavaScript`, `Tauri` |
| Languages | Deutsch, English |
| Release state | Alpha |
| Price | Name your own price (0 $ Minimum) — erlaubt Unterstützung ohne Kaufschwelle |
| Visibilität | „Public“ erst nach komplett eingerichteter Page (Cover, Screenshots, ZIP + Download) |
| Community | Kommentare an; „Devlogs“ an |

## Screenshot-Reihenfolge (Upload-Reihenfolge = Anzeige oben)

1. `docs/screenshots/kampf.png` — Kampf: Arena, Lebensbalken und Schadenszahlen
2. `docs/screenshots/held.png` — Held, Ausrüstung und Inventar
3. `docs/screenshots/skilltree.png` — Runenbaum und Build-Entscheidungen
4. `docs/screenshots/werkstatt.png` — Ausrüstung verbessern und umschmieden
5. `docs/screenshots/gebiete.png` — Kampagnenfortschritt und Aschentiefen

Die restlichen Ansichten (`schrein.png`, `menu.png`) nur ergänzen, wenn sie in der Galerie noch etwas Neues zeigen.

GIF/Video (optional, später): Arena-Kampf in Bewegung als erstes Asset — still Browsing-Nutzer bewegt ein bewegtes Bild mehr.
