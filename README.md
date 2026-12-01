# Liesl

Ein Reader für PDF-Bücher, gemacht für Tablets – auf dem PC funktioniert er genauso. Liesl läuft als Web-App (PWA) im Browser, lässt sich wie eine App installieren und funktioniert danach vollständig offline. Alle Bücher und Daten bleiben lokal auf dem Gerät (IndexedDB); es gibt keine Server- oder Cloud-Komponente.

**Funktionen:** Bibliothek mit Sammlungen und Suche, Einzel-, Doppel- (mit Blättern), Mehrseiten- und fortlaufende Ansicht, Auto-Frame (breite Ränder automatisch entfernen), Lesezeichen mit Notizen, Volltextsuche und Inhaltsverzeichnis, Seitenfarben (Papier, Sepia, Nacht), Vorlesen mit Player, Lesestatistik mit Tagesziel, Sicherung und Wiederherstellung, Teilen aus anderen Apps (Android).

**App starten:** https://devhansl.github.io/tablet-reader/

## Installieren (Tablet oder PC)

1. https://devhansl.github.io/tablet-reader/ in Chrome oder Edge öffnen.
2. Menü (⋮) → **„Zum Startbildschirm hinzufügen“** bzw. **„App installieren“** (am PC auch über das Installieren-Symbol in der Adressleiste).
3. Einmal online starten, bis „Die App ist jetzt auch offline verfügbar“ erscheint – danach funktioniert alles ohne Netz.
4. Unter Einstellungen → Speicher prüfen, ob „Dauerhafter Speicher aktiv“ angezeigt wird, und regelmäßig eine Sicherung erstellen.

Die PDFs werden nur im Browser des Geräts gespeichert, nie hochgeladen. Neue Versionen meldet die App selbst („Eine neue Version ist verfügbar“).

## Tipp: Vorlesen mit besserer Stimme

Liesl liest mit der Sprachausgabe des Geräts vor – und die Wahl der Stimme macht einen sehr großen Unterschied. Auf Android lohnt es sich, die Google-Stimmen durchzuprobieren:

1. **Einstellungen → Allgemeine Verwaltung → Text-in-Sprache** (je nach Gerät auch unter *Bedienungshilfen*) öffnen.
2. Als bevorzugte Engine **Google Sprachausgabe** wählen.
3. Über das Zahnrad → **Stimme installieren → Deutsch (Deutschland)** die verschiedenen Stimmen (Modelle) anhören und die natürlichste auswählen bzw. in hoher Qualität herunterladen.
4. Liesl verwendet danach automatisch die gewählte Stimme; das Sprechtempo lässt sich in Liesl unter *Leseeinstellungen → Vorlesen* einstellen.

Heruntergeladene Stimmen funktionieren auch offline.

## Lokal entwickeln

```bash
npm install
npm run dev        # Entwicklungsserver unter http://localhost:5173 (auch im LAN erreichbar)
npm test           # Unit- und Komponententests (Vitest)
npm run test:e2e   # Browser-Tests (Build + Chrome mit Tablet-Emulation; CHROME_PATH optional)
npm run build      # Typprüfung + Produktions-Build nach dist/
npm run preview    # Build lokal ausliefern
```

Service Worker (Offline) und dauerhafter Speicher funktionieren nur über HTTPS oder `localhost`.

## Veröffentlichen (GitHub Pages)

```bash
npm run deploy     # baut für /tablet-reader/ und veröffentlicht dist/ auf dem Branch gh-pages
```

Die Seite ist danach nach ca. 1 Minute unter https://devhansl.github.io/tablet-reader/ aktualisiert.

Architekturentscheidungen: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Verwendete Open-Source-Bausteine

| Baustein | Zweck | Lizenz |
| --- | --- | --- |
| [pdf.js](https://github.com/mozilla/pdf.js) | PDF-Darstellung | Apache-2.0 |
| [Dexie.js](https://dexie.org) | Lokale Datenbank (IndexedDB) | Apache-2.0 |
| [StPageFlip](https://github.com/Nodlik/StPageFlip) | Blätter-Animation | MIT |
