// Patchnote-Fenster beim Spielstart: zeigt die neuesten Änderungen einmal
// pro Tag — oder sofort wieder, wenn eine neue Version neue Notizen bringt.
// Das Häkchen „Heute nicht mehr anzeigen" speichert Tag + Version.
import { readStorage, writeStorage } from './storage.js';

export const PATCH_NOTES = {
  version: '0.24.0',
  date: '05.12.2026',
  headline: 'Neu ausbalanciert — vom ersten Gebiet bis in die Tiefen',
  sections: [
    {
      heading: '0.24.0 — Neu ausbalanciert',
      items: [
        'Neu: Fortschritt im Hintergrund. Bremst der Browser den verborgenen Tab oder schläft der Rechner, holt der Held die liegen gebliebene Kampfzeit nach — nach denselben Regeln wie offline.',
        'Geändert: Die Werkstatt kostet überall gleich viel Kampf. Verstärken hebt ein Stück um 30 % seines Grundwerts je Stufe, und die Preise wachsen auch in den Tiefen weiter.',
        'Geändert: Statpunkte und flache Runen zählen bis zum Schluss — jeder Punkt gibt zusätzlich einen kleinen Prozentbonus. Ein Kritpunkt gibt jetzt +0,5 % Chance.',
        'Geändert: Rüstung fängt bis zu 75 % eines Schlags auf und bleibt länger nützlich. Die Gegnerkurve ist geglättet, kein Gebiet zieht sich mehr übermäßig.',
        'Geändert: Prestige lohnt sich ab dem ersten Erwachen. Kronenasche segnet Asche und Erfahrung mit +40 %, jede weitere hebt den Segen sanft. Der Thron zeigt ihn an.',
        'Geändert: Offline und im Hintergrund gibt es 70 % der Asche und Erfahrung. Abwesenheit bringt so nie mehr als Spielen.',
        'Bestehende Spielstände dürfen Statpunkte und Runen je einmal kostenlos neu verteilen.',
      ],
    },
    {
      heading: '0.23.0 — Auto-Abstieg und sichere Beute',
      items: [
        'Neu: Auto-Abstieg. Nach einem Tod heilt dein Held am Schrein und steigt von allein wieder ab. Ist ein Gebiet zu hart, farmt er eins tiefer und kehrt zwei Stufen stärker zurück. „Hier bleiben“ bricht den Abstieg ab, in den Optionen lässt er sich abschalten.',
        'Neu: Auch offline ist ein Tod nicht mehr das Ende — der Held rastet und kämpft weiter. Todeszoll und Tod zählen je Abwesenheit nur einmal. Wer am Schrein steht, heilt jetzt auch bei geschlossenem Spiel.',
        'Neu: Stücke lassen sich sperren und sind dann unverkäuflich. „Alles auswählen“ lässt Legendäres aus, und vor dem Verkauf von Legendärem fragt das Spiel nach.',
        'Neu: Passt Legendäres nicht mehr ins Inventar, landet es im Überlauf mit 10 Plätzen. Er will zuerst geleert werden: Bis dahin ruht das normale Inventar. Ist auch der Überlauf voll, wird sein billigstes ungesperrtes Stück verkauft.',
        'Neu: Den Helden kannst du in den Optionen umbenennen. Der Schrein zeigt freie Punkte und abholbare Errungenschaften.',
        'Geändert: „Bestes anlegen“ wählt nach echter Kampfkraft. Die Bosstür heilt nur noch direkt nach dem ersten Sieg über den Boss.',
        'Fix: „Bestes anlegen“ verdoppelt keine Stücke mehr. Statpunkte lassen sich nicht mehr über 75 % Kritchance hinaus ausgeben, und das Umschmieden berechnet den Verstärkungsbonus richtig neu.',
        'Fix: Das Trefferblitzen sitzt auf der richtigen Figur, Klicks gehen beim Aktualisieren von Listen nicht mehr verloren, und Tooltips bleiben im Fenster. Schmale Fenster und blasse Texte sind überarbeitet.',
      ],
    },
    {
      heading: '0.22.3 — Fehlerbehebungen',
      items: [
        'Fix: Angriffstempo zählt jetzt mit jedem Prozent. Zuvor wirkte es im Kampf nur in groben Stufen — kleine Boni verpufften.',
        'Fix: Meldungen erscheinen auf allen Seiten, nicht mehr nur im Kampf — auch „Inventar voll“, erfüllte Errungenschaften und Warnungen zum Spielstand.',
        'Fix: Solange ein Text das Bild verdeckt, ruht der Kampf. Der Todesbildschirm bleibt lange genug zum Lesen stehen, schließt auf Klick und nennt die tatsächliche Lebenskraft beim Erwachen.',
        'Fix: „Bestes anlegen“ behält bei gleichwertigen Stücken das getragene — samt Gedächtnis. Eliten zeigen wieder ihre Angriffs- und Trefferanimation, und am Schrein erscheint kein Gegner mehr.',
        'Fix: Wer das Spiel während des Intros neu lädt, bekommt Intro und Namenswahl erneut. Namen mit Sonderzeichen werden überall richtig angezeigt.',
        'Fix: Ein importierter Spielstand kann vor dem Neuladen nicht mehr überschrieben werden. In der Desktop-App lädt kein Update mehr im Hintergrund, wenn das Spiel schon während der Update-Prüfung gestartet wurde.',
      ],
    },
    {
      heading: '0.22.2 — Endgame-Ausrüstung und Balance',
      items: [
        'Gegenstandswerte und Werkstattverstärkungen wachsen in den Tiefen entlang der Gegnerkurve weiter. Die automatische Ausrüstungswahl berücksichtigt jetzt die verbleibende Kritchance; späte Gegenstandsbases werden nach ihrer tatsächlichen Stärke gewichtet.',
        'Die Tiefen-Balance wird über mehrere Spielprofile und Seeds geprüft. Die bestehende Zahlengrenze bleibt bestehen; sehr tiefe Werte können deshalb weiterhin sättigen.',
      ],
    },
    {
      heading: '0.22.1 — Härtung und Zuverlässigkeit',
      items: [
        'Spielstände und Importe werden an den Grenzen geprüft und auf sichere Wertebereiche begrenzt. Offline-Fortschritt wird vor der Simulation gespeichert, damit ein Abbruch dieselbe Zeit nicht erneut gutschreibt.',
        'Die Windows-Desktop-Version wird vor Releases installiert und gestartet. Web- und Desktop-Prüfungen müssen erfolgreich sein, bevor GitHub- und itch.io-Veröffentlichungen beginnen.',
      ],
    },
    {
      heading: '0.22.0 — Gedächtnis & Nachhall',
      items: [
        'Neu: Ausrüstung mit Gedächtnis. Jedes getragene Stück zählt seine Beutezüge je Kreaturfamilie — je 100 Beutezüge wächst der Schaden gegen diese Familie um +1 % (bis +3 % je Stück). Verstärken und Umschmieden würfeln die Werte neu, nie die Erinnerung: Die Biografie einer Klinge reist mit dem Stahl. Tooltips und Werkstatt erzählen sie, der Gegner-Inspektor zeigt den aktiven Bonus — und auch offline wird mitgezählt.',
        'Neu: Der Asche-Nachhall. Jedes „Erneut erwachen“ hinterlässt einen Nachhall deines alten Ichs — Name, Stufe, Tempo und die Klinge samt Gedächtnis — in der Grenzzone des vergangenen Laufs, markiert auf der Gebiete-Karte. Dort manifestiert er sich und verteidigt die Zone, bis du ihn brichst: ein Duell gegen dein früheres Ich, das rast, wenn es wankt. Brechen zahlt +1 Kronenasche und hinterlässt die Klinge als Nachhallrelikt — legendär, mit gesicherter Lifeleech und dem vollen Gedächtnis deiner alten Waffe.',
        'Neu: Zwei Errungenschaften dazu — „Die Klinge erinnert sich“ (2 Ruhm) und „Das Ich im Aschenschleier“ (3 Ruhm); insgesamt 31. Der Ruhm-Laden kostet weiterhin mehr, als es je gibt: Ruhm bleibt eine Entscheidung.',
        'Unter der Haube: Gedächtnis und Nachhall-Snapshot sind im Spielstand gehärtet (nur bekannte Familien, Werte am Deckel), der Offline-Held weicht dem Nachhall aus wie einer Boss-Wand, und der automatisierte Sprach-Check beweist alle neuen Texte auch auf Englisch. Die Balance-Kurve ist unberührt — der Simulator misst unverändert 25,8 Stunden bis zur Krone.',
      ],
    },
    {
      heading: '0.21.4 — Hotfix: Desktop-Anzeige & Export',
      items: [
        'Fix (Desktop): Das in 0.21.3 aktivierte Sicherheitsschutzschild (Content Security Policy) war strenger als beabsichtigt — Seltenheitsfarben in Tooltips, die Beutestück-Icons in Inventar und Ausrüstung und die Größe der Arena-Figuren konnten im Desktop-Build still nicht angezeigt werden. All diese Stile laufen jetzt über CSS-Klassen bzw. sichere Zuweisungen; das Schutzschild bleibt voll aktiv.',
        'Fix: Der Spielstand-Export bricht bei einem beschädigten Hauptspielstand nicht mehr mit einem Fehler ab — er fällt auf das neueste lesbare Backup zurück und sagt dir, welches er exportiert hat. Ist gar nichts Lesbares vorhanden, gibt es eine klare Meldung statt einer kaputten Datei.',
        'Unter der Haube: Ein neuer automatisierter Check verhindert dauerhaft, dass Inline-Stile in den HTML-Bau zurückkommen; der Speicher-Test deckt den Export-Rettungsfall ab.',
      ],
    },
    {
      heading: '0.21.3 — Härtung: Schutzschild, Updates & Offline',
      items: [
        'Sicherheit: Die Desktop-App trägt jetzt eine Content Security Policy — ein zusätzlicher Schutzschild, der festlegt, welche Skripte und Ressourcen das Spiel laden darf. Falls irgendwann einmal eine Injection-Lücke entstünde, bliebe ihr Schaden begrenzt. Alles Bekannte funktioniert wie zuvor; sollte in der Desktop-App dennoch etwas klemmen, meldet es gern.',
        'Fix: Der Fortschritt beim Selbst-Update („Aktualisiere 42 %“) spricht jetzt die eingestellte Sprache — zuvor stand er immer auf Englisch, egal was eingestellt war.',
        'Fix: Der Offline-Fortschritt wird jetzt in jedem Fall gespeichert — auch dann, wenn die Abwesenheit nicht einmal für einen kompletten Kampf reichte. Zuvor konnte dieselbe Zeitspanne beim nächsten Start ein zweites Mal zur Simulation herangezogen werden.',
        'Unter der Haube: Der automatisierte Sprach-Check fährt den Update-Fortschritt jetzt in beiden Sprachen, und der Smoke-Test deckt den Offline-Randfall ab — beides dauerhaft abgesichert.',
      ],
    },
    {
      heading: '0.21.2 — Härtung: Ruhm-Käufe, Speicher & Prüfgelände',
      items: [
        'Fix: Ruhm-Käufe lassen sich nicht mehr manipulieren. Negative oder gebrochene Kaufstufen in einem bearbeiteten oder beschädigten Spielstand verfälschten Inventar, Asche-Ertrag, Todeszoll & Co. — und wer die Stufen auf Maximalwerte setzte, ohne die Ruhm-Ausgaben mitzuschreiben, bekam den ganzen Ruhm-Laden gratis. Beim Laden sind die Stufen jetzt ganzzahlig zwischen 0 und Maximum geklemmt, und die Ausgaben werden exakt aus den Kaufstufen nachberechnet.',
        'Klarstellung: Betrifft wieder ausschließlich lokal bearbeitete oder beschädigte Spielstände — reguläre Spielstände bleiben unverändert, und bereits bezahlte Rerolls bleiben sauber gebucht.',
        'Robustheit: Ein blockierter Speicher (Privatmodus, volle Quota, verweigerte Freigabe) bringt das Spiel nirgends mehr zum Stolpern. Jeder Zugriff — Lesen, Schreiben, Backup-Rotation, Löschen, Einstellungen — ist abgefangen; eine gedrosselte Warnung ersetzt den Absturz. Ein Import, dessen Schreiben fehlschlägt, bricht sichtbar ab, statt nach einem Reload einen Schein-Erfolg zu zeigen.',
        'Unter der Haube: Das Prüfgelände wächst. Der Smoke-Test läuft jetzt in jeder CI, ein neuer Storage-Test wirft gezielt SecurityError und QuotaExceededError gegen alle Speicherpfade, und die Tiefen-Balance (Zone 51+) wird als eigenes Gate gefahren — Ziel erreicht, Zahlen präzise, Gesamtzeit im Korridor, Killzeit gedeckelt.',
      ],
    },
    {
      heading: '0.21.1 — Härtung: Spielstand & Release-Pipeline',
      items: [
        'Fix: Doppelte Runen im Spielstand zählen nicht mehr doppelt. Ein bearbeiteter oder beschädigter Spielstand konnte Runen-Effekte vervielfachen und die Runenpunkte-Rechnung verfälschen. Beim Laden werden die Runen jetzt kanonisiert: nur bekannte IDs ohne Duplikate, der Startknoten genau einmal, und die Pfad-Bindung (maximal zwei Farben) wird erzwungen.',
        'Fix: Errungenschaften können Ruhm nicht mehr vervielfachen. Wiederholte IDs in einem importierten Spielstand ließen sich als Ruhm mehrfach buchen — und den Ruhm-Laden damit umgehen. Beim Laden gelten nur bekannte IDs ohne Duplikate; das Abhol-Regal verwirft zusätzlich alles bereits Eingesammelte.',
        'Klarstellung: Beides betrifft ausschließlich lokal bearbeitete oder beschädigte Spielstände. Normale Spielstände bleiben unverändert — es geht nichts verloren.',
        'Unter der Haube: Ein Release wird erst nach bestandener Prüfung veröffentlicht. Der Release-Workflow wiederholt jetzt alle CI-Gates (Build, Übersetzung, Balance, cargo check) auf exakt dem getaggten Commit, bevor etwas hochgeladen wird — ein Tag kann die Prüfungen nicht mehr umgehen.',
      ],
    },
    {
      heading: '0.21.0 — Drag & Drop: Beute in die Hand nehmen',
      items: [
        'Neu: Inventar-Stücke lassen sich direkt in die Ausrüstungsslots ziehen. Der Ziel-Slot glüht leicht grün, wenn das Stück passt — und leicht rot an fremden Slots; dort verwirft das Spiel den Drop.',
        'Beim Ablegen landet das Stück exakt im gewählten Slot; der bisherige Bewohner wandert als Tausch zurück ins Inventar. Die beiden Handschuh-Slots nehmen beide Handschuhe an — gezielt in die Hand, in die sie gehören.',
        'Der Klick-Weg (Anlegen, „Bestes anlegen“, Verkaufen) bleibt unverändert; im Verkaufsmodus ist Ziehen aus.',
        'Unter der Haube: Die Desktop-App akzeptiert jetzt HTML5-Ziehen (die Windows-Weboberfläche schluckte solche Events bislang), und der automatisierte Spiel-Check prüft die Drag-&-Drop-Regeln bei jedem Commit.',
      ],
    },
    {
      heading: '0.20.1 — Hotfix: Epitaphe sprechen nun auch Englisch',
      items: [
        'Fix: Nach einem besiegten Boss stand das Epitaph noch auf Deutsch — egal welche Sprache eingestellt war. Die Boss-Sieges-Meldung spricht jetzt durchgehend die gewählte Sprache.',
        'Nachgezogen: Gegner-Inspektor (Hover) und die Runen-Beschriftungen für die Tastatursteuerung aktualisieren sich jetzt sauber bei einem Sprachwechsel.',
        'Unter der Haube: Ein neuer automatisierter Check fährt das Spiel komplett auf Englisch und prüft jeden angezeigten Text (fester CI-Bestandteil) — solche Sprach-Lücken rutschen nicht mehr durch.',
      ],
    },
    {
      heading: '0.20.0 — Zweisprachig: Deutsch & Englisch',
      items: [
        'Neu: Ashen Crown spielt auf Deutsch oder Englisch. Frisch installiert folgt das Spiel der Sprache deines Betriebssystems; unter Optionen → Anzeige → Sprache stellst du jederzeit um (Automatisch / Deutsch / English) — live, ohne Neuladen.',
        'Alles ist übersetzt: die gesamte Bedienoberfläche, Kampf- und Offline-Meldungen, Werkstatt, Runenbaum, Gebiete-Karte, Bestiarium, Errungenschaften, Ruhm-Laden, Thron und Chronik — dazu alle Namen (Kontinente, Gebiete, 150+ Gegner, Items, Runen, Errungenschaften, Titel) und die Lore: Intro, Kontinent-Annalen und sämtliche Boss-Epitaphe. Selbst die Zahlen sprechen mit: Aus dem deutschen Komma wird im Englischen ein Punkt.',
        'Dein Spielstand bleibt, wie er ist: Gespeicherte Item- und Bestiariumsnamen bleiben deutsch gespeichert und werden nur für die Anzeige übersetzt — Hin- und Herschalten verliert nichts.',
        'Hinweis: Diese Patchnoten bleiben (als historisches Protokoll, wie das CHANGELOG) auf Deutsch — das Fenster drumherum spricht deine Sprache.',
        'Unter der Haube: Neues i18n-Audit (tools/i18n-check.mjs, fester CI-Schritt) prüft bei jedem Commit, dass jeder Übersetzungs-Schlüssel im Code und in der Kartei liegt — fehlende Übersetzungen können nicht mehr still durchrutschen.',
      ],
    },
    {
      heading: '0.18.4 — Hotfix: Die Auto-Tür öffnet wieder',
      items: [
        'Fix: Nach einem besiegten Boss sprang die Auto-Tür nicht mehr — der Kampf blieb beim toten Boss hängen. Zonenwechsel, Heilung und der nächste Gegner laufen wieder wie gehabt (manueller Overlay-Klick ebenfalls).',
        'Der Fehler kam mit der 0.18.x-Aufbauphase und betraf alle Bosse seit 0.18.2 — wir bitten um Entschuldigung für die blockierenden Läufe.',
      ],
    },
    {
      heading: '0.18.3 — Hotfix: Der Kampf kehrt zurück',
      items: [
        'Fix: Der Autokampf stand still — die Annalen-Reiter brachen den Render-Pfad (fehlender Import). Absteigen und kämpfen funktioniert wieder wie gewohnt.',
        'Nachgereicht: Kriegerherz, Wuchtschlag und Aschewille (offline) waren in 0.18.2 nicht voll wirksam — die Verdrahtung ist jetzt komplett.',
        'Komfort: Der Zurück-Knopf klebt oben links am Bildschirmrand, auch in langen Listen — kein Hochscrollen mehr.',
      ],
    },
    {
      heading: '0.18.2 — Eingesammelter Ruhm',
      items: [
        'Abholbare Errungenschaften: Erfüllte Errungenschaften schütten ihren Ruhm nicht mehr automatisch aus — sie pulsieren in den Annalen und warten auf deinen Klick („Abholen · +X Ruhm“). Die Zusammenfassung zählt mit, was bereit liegt.',
        'Ordnung in den Annalen: Errungenschaften und Ruhm-Laden sind jetzt eigene Reiter — die Liste atmet, der Shop steht für sich.',
        'Ruhm-Laden erweitert: 10 permanente Upgrades. Neu: Kriegerherz (+5 % Lebenskraft), Wuchtschlag (+10 % Kritschaden), Alte Lehre (+5 % Erfahrung), Schrein-Atem (Regeneration +25 %) und Aschewille (Auferstehung bis 40 %).',
        'Runenpunkte im Takt: Ab Stufe 20 kommt alle zwei Stufen ein Runenpunkt dazu — und der Zustrom stoppt, sobald zwei vollständige Pfade gesättigt sind (102 Punkte). Bereits geskillte Runen bleiben unangetastet.',
      ],
    },
    {
      heading: '0.18.1 — Ein Name in der Asche',
      items: [
        'Dein Name: Am Ende des Erwachens fragt der Schrein, wie du heißt — und erinnert sich fortan an dich: am Schrein, im Todesrückblick und auf dem Kronen-Screen. Wer leer lässt, bleibt schlicht „Held“.',
        'Fix: Handschuhe waren beim Fund fest an die linke oder rechte Hand gebunden. Jetzt füllen sie beim Anlegen automatisch die schwächere Hand, der Tooltip-Vergleich zeigt immer den Unterschied — und „Bestes anlegen“ rüstet beide Hände als Paar aus.',
        'Feinschliff: „Punkte neu verteilen“ erscheint erst, sobald mindestens 5 Statpunkte verteilt sind — vorher stand er ohne Grund im Weg.',
      ],
    },
    {
      heading: '0.18.0 — Der Schrein neu geordnet',
      items: [
        'Ruhigerer Schrein: Nur Kacheln mit etwas zu sagen. Fertigkeiten erscheinen ab Stufe 20 (mit Meldestreifen), die Werkstatt mit der ersten Beute — ein frischer Lauf startet mit Held, Krypta und Gebieten.',
        'Die Annalen: Bestiarium, Errungenschaften und Chronik sind jetzt eine kompakte eigene Reihe unter den Kacheln — Ansehen getrennt vom Handeln.',
        'Statistik in den Optionen: Spielzeit, Tode, Beute je Seltenheit und die Tiefe liegen als eigener Reiter in den Optionen — die Kachel im Schrein ist weg.',
        'Der Held am Schrein: Das Porträt füllt den Bereich oben links und steht auf seiner Lebenskraft-Leiste — Wert und Regenerations-Timer („voll in X s“) sitzen am unteren Rand.',
        'Fix: Nach dem „Erneut erwachen“ zeigte das Inventar noch die Ausrüstung des vorigen Laufs — das Panel leert sich jetzt sauber, der Verkaufsmodus ebenfalls.',
        'Unter der Haube: Die Spiellogik wurde in Fach-Module um einen zentralen Bus geordnet (Overlay, Speicher-Subsystem, Offline-Fortschritt, Thron, Aufzeichnungen) — gleiche Regeln, wartbarer Code für alles Kommende.',
      ],
    },
    {
      heading: '0.17.0 — Flüssiger durch die Asche',
      items: [
        'Daueranimationen auf dem Grafik-Compositor: Filmkorn, Low-HP-Puls und Schrein-Schimmer malen die Arena nicht mehr pro Frame neu — spürbar auf schwächeren Maschinen und im Desktop-Fenster.',
        'Angriffsanimationen starten ohne erzwungenes Layout neu — Hieb, Rückstoß und Funken kosten im Kampf kaum noch etwas.',
        'Spielstand-Sicherung leichter: Die Backup-Rotation liest den Spielstand nicht mehr bei jedem Speichern komplett neu (3-Sekunden-Takt plus jeder Kill).',
        'Render-Pfad schreibt nur Änderungen: Im Kampf sinken die DOM-Operationen um gut die Hälfte; der Gegner-Inspektor baut sein Markup nur noch bei geänderter Signatur, Effekt-Knoten sind auf 14 pro Kämpfer gedeckelt.',
      ],
    },
    {
      heading: '0.16.3 — Momente, Klang & Layout',
      items: [
        'Elite-Moment: Eliten blitzen beim Auftritt gold auf und melden sich mit einem kurzen Sting.',
        'Musik atmet: Am Schrein ruhig, im Feld dichter — weiche Übergänge bei Abstieg und Rückkehr.',
        'Sieg & Prestige: Der Krone-Titel senkt sich glühend auf den Sieg-Screen; beim „Erneut erwachen" atmet der Hub kronengolden.',
        'Layout: Kontinent-Fortschritt sitzt unter dem Namen (0 links, 10 rechts), der Helden-HP-Balken ist doppelt so dick mit Wert darin, der EP-Balken gleich darunter.',
        'Fix: Das Intro-Overlay verdeckt den Schrein jetzt sicher — der Lebenskraft-Balken leuchtete vorher durch.',
      ],
    },
    {
      heading: '0.16.2 — Orientierung & Fortschritt',
      items: [
        'Siege-Balken: Im Kampf-HUD läuft neben der Zahl ein goldener Faden — in der Boss-Phase voll und golden.',
        'Gebiete-Kopf: Jeder Kontinent zählt seine offenen Gebiete („3 / 10" mit Balken), die Tiefen nennen die erreichte Tiefe.',
        'Prestige-Vorschau: Der Thron zeigt „Verfällt / Bleibt" in zwei klaren Spalten mit Belohnungs-Zeile.',
        'Vermächtnis-Akzent: Die Vermächtnis-Zeilen tragen Kronengold — klar getrennt vom Ruhm-Laden.',
      ],
    },
    {
      heading: '0.16.1 — Loot & Vergleich',
      items: [
        'Delta-Vergleich: Inventar-Tooltips zeigen unter „Getragen: …" nur die Unterschiede zum angelegten Stück — grün rauf, rot runter, Meisterschafts-Wechsel inklusive.',
        'Loot-Puls: Jedes Fund leuchtet beim Sterben des Gegners in seiner Seltenheitsfarbe auf — der Beute-Moment passiert in der Arena.',
        'Legendär: Legendäre Stücke hatten bisher gar keinen Toast und keinen Klang — jetzt eigenes Jingle plus oranger Meldestreifen.',
      ],
    },
    {
      heading: '0.16.0 — Feinschliff: XP-Streifen, Erstkill-Feier & Tastatur',
      items: [
        'XP-Streifen: Unter deiner Lebenskraft läuft jetzt ein goldener Faden mit dem Stufenfortschritt — Hover zeigt die exakten EP.',
        'Erstkill-Feier: Die erste Erlegung einer Kreaturart blendet „Neue Kreatur erlegt“ ein — das Bestiarium füllt sich nicht mehr heimlich.',
        'Tastatur: Tooltips öffnen sich per Fokus (Tab), Enter/Leer legt Ausrüstung ab oder skillt Runen — im Baum sind nur freischaltbare Knoten Tab-Stops.',
        'Prestige-Balance: Tiefenwissen zahlt jetzt +10 % Elite-/Boss-Fundchance je Stufe; jede erworbene Kronenasche segnet +3 % Asche & Erfahrung.',
        'Save-Härtung: Ein blockierter Speicher (Privatmodus, Quota) wirft das Spiel nicht mehr um — Warnung statt Absturz.',
        'Grafik-Polish: Sieben handgesetzte Gegner-Sprites mit Arena-Bühne je Kontinent, Funken/Hieb/HP-Geist bei Treffern, Kronen-Menü.',
        'Schrein: Heldenporträt mit Lebenskraft-Leiste und Regenerations-Timer („voll in 12 s“).',
        'Fixes: „Alles auswählen“ im Verkaufsmodus greift sofort; sinnlose Render-Arbeit im Kampf entfernt.',
      ],
    },
    {
      heading: '0.15.1 — Prestige: Erneut erwachen',
      items: [
        'Der Thron: Nach dem ersten Kronensieg öffnet sich die neue Kachel — hebe die Krone erneut und forme dich aus Kronenasche neu.',
        'Kronenasche: Jeder Lauf zahlt 1 plus 1 je fünf Tiefen; jede erworbene segnet alle künftigen Läufe (+2 % Asche & Erfahrung).',
        'Das Vermächtnis: Sechs Titel mit je drei Stufen — Grundwerte, Erfahrung, Asche, Start-Statpunkte, Fundchance, Start-Asche.',
        'Der Reset nimmt Zone, Held, Asche, Ausrüstung und Runen — Ruhm, Bestiarium, Chronik und dein Vermächtnis bleiben.',
        'Außerdem: Der Stat-Respec-Knopf sitzt jetzt sauber unter dem letzten Stat.',
      ],
    },
    {
      heading: '0.15.0 — Pfad-Bindung, Schrein-Regen & die Ruhm-Wirtschaft',
      items: [
        'Pfad-Bindung: Maximal zwei Fertigkeiten-Farben gleichzeitig — die übrigen versiegeln sich, Respec öffnet sie wieder.',
        'Die Schrein-Regeneration zählt: Wer aufbricht, nimmt seine Lebenskraft mit; nach dem Tod erwachst du mit einem Viertel.',
        'Ruhm wächst weiter: 9 neue Errungenschaften (+37 Ruhm) und 3 neue Käufe — Aschesegen, Tiefenkunde, Werkstatthandwerk.',
        'Statpunkte neu verteilen: In der Held-Szene lassen sich alle Statpunkte erstatten (Doppelklick bestätigt).',
        'Offline an der Boss-Wand? Der simulierte Held weicht aufs beste errungene Gebiet aus und farmt die Nacht weiter.',
        'Gegner-Inspektor (Hover) und Todesrückblick: Du weißt endlich, warum du gestorben bist.',
        'Fixes: Tiefenrelikt ehrt den Beutelschein, Offline zahlt Safedrops und Bestiarium, Klick aufs Boss-Gate geht sofort weiter.',
      ],
    },
    {
      heading: '0.14.0 — Ruhm, Safedrops & das Level-System',
      items: [
        'Ruhm: Errungenschaften zahlen jetzt eine eigene Währung — Beutelschein (+Inventar) und Zollerlass (−Todeszoll) im Ruhm-Laden.',
        'Tiefen-Meisterschaften von Relikten lassen sich für 2 Ruhm neu schmieden.',
        'Safedrops: Der erste Elite-Kill jedes Gebiets garantiert Beute, Bosse rollen 75 %.',
        'Level-System neu: Der Held hält konstant ~3 Stufen Abstand zu den Gegnern — kein Hintenherlaufen mehr.',
        'Meisterschafts-Rerolls zeigen ihren Grund und würfeln garantiert ein anderes Ergebnis.',
      ],
    },
    {
      heading: '0.13.0 — Bestiarium, Ruhm & Tiefenrelikte',
      items: [
        'Neues Bestiarium: 150 Kreaturen plus Tiefen-Namen — erlegen entschleiert, unerlegt bleibt „???"',
        '20 Errungenschaften von der ersten Ernte bis zur Aschenkrone — mit Fortschrittsanzeige.',
        'Tiefenrelikte: Der erste Boss jeder Aschentiefe hinterlässt ein Legendärstück mit ZWEI Meisterschaften und gesicherter Lifeleech.',
      ],
    },
    {
      heading: '0.12.1 — Hotfix: Werkstatt ohne Wartezeit',
      items: [
        'Die Werkstatt zeigt ihre Slots jetzt sofort beim Öffnen statt bis zu 3 Sekunden später.',
      ],
    },
    {
      heading: '0.12.0 — Zahlwerk & Härtung',
      items: [
        'Neue Statistik-Seite: Spielzeit, Tode, Beute je Seltenheit und Rekorde am Schrein.',
        'Verkaufswerte wachsen jetzt mit dem Itemlevel — Spätspiel-Verkäufe zählen endlich.',
        'Screenshake abschaltbar; Bewegungsreduktion aus der Systemeinstellung wird respektiert.',
        'Härtung: Item-Namen aus importierten Saves werden bereinigt, Tiefen-Zahlen geklemmt.',
      ],
    },
    {
      heading: '0.11.2 — Hotfix: Der Beutel ist wieder da',
      items: [
        'Auto-Verkauf „Aus" verkaufte heimlich JEDE Beute beim Fund — jetzt landet Loot wieder im Inventar, wie es die Einstellung verspricht.',
      ],
    },
    {
      heading: '0.11.1 — Die Krone überall',
      items: [
        'Setup-Installer und Browser-Tabs tragen jetzt ebenfalls die Aschenkrone.',
        'Das Spiel läuft zusätzlich im Browser: trobikus.github.io/ashen-crown',
      ],
    },
    {
      heading: 'Loot — Basen, Tiers, Affixe',
      items: [
        'Fünf Item-Basen pro Slot (35 insgesamt): Klinge bis Sense, Brustplatte bis Plattenharnisch — höhere Basen schalten per Itemlevel frei und rollen bis +50 % Hauptwert.',
        'Jede Basis trägt eine Prägung: Axt-Wucht gegen Speer-Präzision, Plattenharnisch gegen Knochenpanzer.',
        'Seltenheit kauft Affixplätze (0–4) aus Slot-Pools — Krit ist ab jetzt ein Wurf, kein Garant.',
        'Itemlevel sichtbar; gedrückte Alt-Taste zeigt die Roll-Spannen jedes Werts (Diablo-Lese).',
        'Meisterschaft rollt nur noch auf Legendär — und lässt sich jetzt neu schmieden.',
      ],
    },
    {
      heading: 'Werkstatt & Komfort',
      items: [
        'Meisterschaft neu schmieden: Der goldene Bonus lässt sich gegen viel Asche neu würfeln — die Jagd nach dem Perfekt-Wurf hat ein Zuhause (Doppelklick bestätigt).',
        'Umschmieden senkt das Itemlevel nie mehr — Tiefen-Beute bleibt beim Umschmieden wertvoll.',
        'Auto-Tür: Nach dem Boss geht es von allein weiter (Optionen → Spiel, abschaltbar).',
        'Auto-Verkauf: Beute unter einer gewählten Seltenheit wird beim Fund sofort zu Asche (Optionen → Spiel).',
        'Inventar voll? Beute wird sofort zum Verkaufspreis in Asche umgetauscht statt zu verfallen.',
      ],
    },
    {
      heading: 'Im Hintergrund',
      items: [
        'Die Offline-Zusammenfassung meldet jetzt auch gefundene Beutestücke.',
        'Tod an einer Boss-Wand erklärt den Weg: Gebiets-Reise (auch erneut ins gleiche Gebiet) setzt das Zählwerk zurück.',
        'Der Spielstand zählt jetzt Tode, Spielzeit und Beute je Seltenheit — Fundament für die Statistik-Seite.',
        'Der Balance-Simulator spielt das echte Loot-System mit: Neu vermessen ~58 Stunden bis zur Aschenkrone.',
      ],
    },
  ],
};

const STORAGE_KEY = 'ashen-crown-patchnotes';

// Lokales Datum als yyyy-mm-dd — „dieser Tag" zählt im Spieler-Localtime.
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function dismissedForToday() {
  let stored = null;
  try {
    stored = JSON.parse(readStorage(STORAGE_KEY)); // blockierter Speicher → null, kein Wurf
  } catch {
    return false; // kaputtes JSON → Notizen einfach wieder zeigen
  }
  return stored?.day === todayKey() && stored?.version === PATCH_NOTES.version;
}

function rememberDismissed() {
  writeStorage(STORAGE_KEY, JSON.stringify({ day: todayKey(), version: PATCH_NOTES.version }));
}

function renderNotes() {
  const versionEl = document.getElementById('patch-version');
  const dateEl = document.getElementById('patch-date');
  const bodyEl = document.getElementById('patch-body');
  versionEl.textContent = `v${PATCH_NOTES.version}`;
  dateEl.textContent = PATCH_NOTES.date;
  const headline = document.createElement('p');
  headline.className = 'patch-headline';
  headline.textContent = PATCH_NOTES.headline;
  bodyEl.replaceChildren(headline);
  for (const section of PATCH_NOTES.sections) {
    const heading = document.createElement('h3');
    heading.className = 'patch-heading';
    heading.textContent = section.heading;
    const list = document.createElement('ul');
    for (const item of section.items) {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    }
    bodyEl.append(heading, list);
  }
}

export function initPatchNotes() {
  if (dismissedForToday()) return;
  renderNotes();
  const modal = document.getElementById('patchnotes');
  const checkbox = document.getElementById('patch-skip-checkbox');
  checkbox.checked = false;
  modal.hidden = false;
  document.getElementById('patch-close').addEventListener('click', () => {
    if (checkbox.checked) rememberDismissed();
    modal.hidden = true;
  });
}
