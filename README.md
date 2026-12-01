# Liesl

*So good you’ll finish twice.*

Offlinefähige PDF-Reader-PWA für große Tablets (optimiert für Samsung Galaxy Tab S11 Ultra). Alle Bücher und Daten bleiben lokal im Browser (IndexedDB); es gibt keine Server- oder Cloud-Komponente.

**App starten:** https://devhansl.github.io/tablet-reader/

## Auf dem Tablet installieren

1. https://devhansl.github.io/tablet-reader/ in Chrome öffnen.
2. Menü (⋮) → **„Zum Startbildschirm hinzufügen“** bzw. **„App installieren“**.
3. Einmal online starten, bis „Die App ist jetzt auch offline verfügbar“ erscheint – danach funktioniert alles ohne Netz.
4. Unter Einstellungen → Speicher prüfen, ob „Dauerhafter Speicher aktiv“ angezeigt wird, und regelmäßig eine Sicherung erstellen.

Die PDFs werden nur im Browser des Geräts gespeichert, nie hochgeladen. Neue Versionen meldet die App selbst („Eine neue Version ist verfügbar“).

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
| [onnxruntime-web](https://github.com/microsoft/onnxruntime) | Sprachsynthese-Laufzeit (WebAssembly) | MIT |
| [piper-phonemize](https://github.com/rhasspy/piper-phonemize) / [piper-wasm](https://github.com/diffusion-studio/piper-wasm) | Text → Phoneme | MIT |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (Sprachdaten im Phonemizer) | Aussprache-Regeln | GPL-3.0 |
| [Piper-Stimme „Thorsten“ (de_DE, high)](https://huggingface.co/rhasspy/piper-voices) / [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice) | Natürliche Männerstimme | CC0 |
| [Piper-Stimme „Lila Hokuspokus“ (de_DE, high)](https://huggingface.co/mahihossain/lila-piper-voices-de) (LibriVox-Sprecherin, gemeinfrei) | Natürliche Frauenstimme | Forschungslizenz, ohne Gewähr |
