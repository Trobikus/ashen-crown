# Marketing readiness — Ashen Crown

Stand: 2026-11-28, Repository-Version 0.22.1.

## Im Repository erledigt

- README, itch-Storetexte und Launch-Devlog beschreiben das Spiel als öffentliche Alpha und führen aktuelle Zahlen auf: 50 Gebiete, 150 Kampagnengegnernamen plus 13 rotierende Namen in den Aschentiefen, 217 Runenknoten und 31 Errungenschaften.
- Veraltete oder relative GitHub-Links wurden durch konkrete Release-, Workflow- und Issue-Links ersetzt. Der itch-Link bleibt aus dem README heraus, bis die tatsächlich öffentliche Projekt-URL verifiziert ist.
- Desktop wird als empfohlene Plattform beschrieben. Touch-Steuerung und kleine Handy-Layouts sind ausdrücklich noch nicht als mobilfreundlich ausgewiesen.
- Fünf Screenshots sind als Hauptgalerie priorisiert. Die Startseite hat Beschreibung und Social-Preview-Metadaten erhalten.

## Vor bezahlter Werbung abschließen

1. **Öffentliche Zielseite:** Im itch-Dashboard die korrekte URL und Sichtbarkeit feststellen. Die beiden bisher geprüften URL-Kandidaten gaben anonym HTTP 404 zurück. Danach ausgeloggt prüfen, dass Storeseite und Spiel erreichbar sind; `ITCH_TARGET` im Deploy-Workflow muss genau zu diesem Projekt passen.
2. **Release-Pfad:** Auf der echten itch-Seite Browser-iframe, frische Windows-Installation, Upgrade von 0.22.0 mit bestehendem Save sowie Export/Import durchspielen.
3. **Erstspieler-Test:** Fünf Personen spielen ohne Anleitung; Beobachter gibt keine Hinweise und notiert Zeit bis zum Start, Verständnis des nächsten Schritts, Umgang mit Beute/Verbesserungen, Reaktion auf Tod oder Boss-Wand sowie Erwartungen an Offline-Fortschritt. Probleme nach Häufigkeit beheben und den Test wiederholen. Es liegen hier noch keine Testergebnisse vor.
4. **Echtes Gameplay-Video:** 20–30 Sekunden aufnehmen: Kampf und Trefferfeedback, Beute, Held/Ausrüstung, Werkstatt, eine Runenbaum-Entscheidung, Karte mit Übergang in die Tiefen und Endkarte mit Spiel-Link. Vor Veröffentlichung prüfen, dass UI-Texte lesbar sind und keine privaten Benachrichtigungen sichtbar sind.
5. **Ladezeit:** Erststart einmal mit gedrosselter Verbindung messen. `src/assets/hero.png` ist rund 1,95 MB. Nur wenn die Ladezeit tatsächlich stört, die konkrete Ursache optimieren und den Erststart erneut messen.

## Kleine Erstspieler-Session

- Rekrutiere fünf Personen, die Ashen Crown noch nicht kennen. Bitte sie, laut auszusprechen, was sie erwarten und was sie gerade suchen.
- Gib nur die Aufgabe: „Starte ein neues Spiel und finde selbst heraus, was du als Nächstes tun möchtest.“ Beobachte still.
- Notiere ohne Interpretation: Wo pausieren sie? Welche Schaltfläche übersehen sie? Wann verstehen sie Kampf, Ausrüstung und Fortschritt? Was glauben sie, bedeutet ein Tod oder ein Boss, der nicht fällt?
- Frage danach: „Was war unklar?“, „Was wurde langweilig?“ und „Was dachtest du, passiert offline?“ Trenne Zitate von deiner Interpretation.
- Behebe die häufigsten Blocker und wiederhole den Test. Keine Resultate oder Spielerzahlen in Werbung behaupten, bevor sie gemessen wurden.

## Messung nach dem Start

- Vor jeder Werbephase Datum, Zielseite und verfügbare itch.io-Aufrufe/Downloads als Ausgangswert festhalten. Später dieselben Zeitfenster vergleichen und Kampagnenlinks mit nachvollziehbaren UTM-Parametern versehen.
- Rückmeldungen aus itch-Kommentaren und GitHub-Issues manuell nach Einstieg, Verständnis, Balance und Technik sortieren.
- Kein In-Game-Analytics hinzufügen: Die bestehende Datenschutz-Aussage verspricht kein Drittanbieter-Tracking. Für erste Reichweitenmessung die Plattformstatistiken verwenden.
