# itch.io-Release — aktueller Publish- und Werbecheck

Diese Checkliste beschreibt den vorhandenen Stand für Ashen Crown **0.22.1**. Sie trennt bereits im Repository vorbereitete Inhalte von Schritten, die im itch.io-Dashboard oder auf echten Zielgeräten geprüft werden müssen.

## Bereits im Repository vorbereitet

- [x] Storetexte auf öffentliche Alpha, aktuelle Zahlen (31 Errungenschaften; 150 Kampagnen- plus 13 rotierende Tiefen-Gegnernamen) und unterstützte Desktop-Plattformen aktualisiert.
- [x] Fünf primäre Screenshots in `storepage-de.md` und `storepage-en.md` priorisiert.
- [x] Windows- und HTML5-Deploys sind im Workflow `.github/workflows/itch-deploy.yml` vorgesehen; Ziel ist `grimoire-interactive/ashen-crown`.
- [x] Release 0.22.1 und Deploy-Ablauf wurden bereits in der Vergangenheit ausgeführt.

## Vor jeder Werbung: itch-Seite verifizieren

- [ ] Im itch.io-Dashboard die Projekt-URL und Sichtbarkeit prüfen. Die zuvor vermuteten URLs `trobikus.itch.io/ashen-crown` und `grimoire-interactive.itch.io/ashen-crown` lieferten beim letzten anonymen Abruf HTTP 404. Daher ist eine öffentlich erreichbare Seite derzeit **nicht bestätigt**.
- [ ] Als ausgeloggter Besucher die kanonische Projekt-URL öffnen und sicherstellen, dass sie ohne Anmeldung HTTP 200 liefert. Erst dann in README, Anzeigen und Social Posts verlinken.
- [ ] Zielkonto/-projekt im Workflow `ITCH_TARGET` mit der echten Dashboard-URL abgleichen, bevor ein Deploy ausgelöst wird.
- [ ] Im Dashboard Visibility auf Public stellen, falls die Seite noch im Entwurf oder eingeschränkt ist.
- [ ] Prüfen, dass Projektart HTML5 und Downloadable umfasst, `:html` im Browser eingebettet wird und der Windows-Installer im Download-Bereich korrekt erkannt wird.
- [ ] Mobile Friendly ausgeschaltet lassen, bis Touch-Steuerung und kleine Viewports auf echten Geräten geprüft wurden.

## Storeseite fertigstellen

- [ ] Deutsches oder englisches Cover und die fünf priorisierten Screenshots aus `docs/screenshots/` bzw. `docs/screenshots-en/` hochladen. Vorhandene Reihenfolge steht in den jeweiligen Storepage-Dateien.
- [ ] Beschreibung, Kurztext und Credits aus `storepage-de.md` / `storepage-en.md` übernehmen und auf der veröffentlichten Seite auf Formatierungsfehler prüfen.
- [ ] Relevante Tags, Sprache, Genre, Preis und Kommentar-Einstellungen im Dashboard prüfen.
- [ ] Feedback-Link auf eine funktionierende GitHub-Issue-Seite setzen.

## Release- und Spielablauf prüfen

- [ ] Eingebettetes Spiel auf der echten itch-Seite starten: neues Spiel, Kampf, Optionen DE/EN, Speichern sowie Export/Import prüfen.
- [ ] Frischen Windows-Download installieren und starten.
- [ ] Upgrade von 0.22.0 auf 0.22.1 mit vorhandenem Spielstand durchführen; Save-Erhalt und anschließend Export/Import prüfen.
- [ ] Den tatsächlichen itch-iframe auf Desktop-Browsern prüfen. Auf Smartphone nicht als unterstützt bewerben, bis Touch und Layout erfolgreich geprüft sind.
- [ ] Große Erstlade-Assets unter langsamer Verbindung messen. `src/assets/hero.png` ist etwa 1,95 MB; nur bei auffällig langer Ladezeit gezielt optimieren.

## Nach Veröffentlichung

- [ ] Anonyme öffentliche URL, HTML-Spiel und Download-Seite erneut prüfen.
- [ ] Echte Spielaufnahmen für einen kurzen Trailer aufnehmen; keine Mockups als Gameplay ausgeben. Vorschlag: automatischer Kampf → Beute → Ausrüstung/Werkstatt → Build-Entscheidung im Runenbaum → Gebiete/Tiefen → Endkarte mit „Kostenlos spielen · Public Alpha“.
- [ ] Vor Werbestart fünf neue Spieler ohne Hinweise beobachten. Festhalten, ob sie den Start, den nächsten sinnvollen Schritt, Ausrüstung/Verbesserungen, Tod/Boss-Wände und Offline-Fortschritt verstehen. Ergebnisse erst nach tatsächlichen Sessions eintragen.
- [ ] Vor der ersten Kampagne Ausgangswerte notieren und für Reichweite/Downloads die itch.io-Statistiken nutzen. Kein neues In-Game-Tracking ergänzen.
- [ ] Kommentare und GitHub-Issues regelmäßig beantworten; nach Releases Storetexte/Screenshots nur bei sichtbaren Änderungen aktualisieren.
