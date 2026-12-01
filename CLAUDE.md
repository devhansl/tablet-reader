# CLAUDE.md

## Projekt

Premium E-Book Reader als lokale, offlinefähige PWA, gemacht für Tablets und ebenso am PC nutzbar.

Der vollständige Projektauftrag und die Entwicklungsphasen stehen in `MASTER_PROMPT.md`.

## Arbeitsweise

- Arbeite strikt nach den Phasen in MASTER_PROMPT.md.
- Immer nur eine Phase gleichzeitig bearbeiten.
- Keine nächste Phase ohne ausdrückliche Freigabe.
- Anforderungen gezielt nachschlagen, nicht den gesamten Master Prompt ständig neu auswerten.
- Selbstständig Entscheidungen treffen.
- Nur bei wirklich notwendigen Entscheidungen nachfragen.

## Technische Regeln

- React + TypeScript + Vite
- Tailwind CSS
- PDF.js
- IndexedDB / Dexie.js
- PWA / Service Worker

- TypeScript strikt verwenden.
- Komponenten modular und wiederverwendbar entwickeln.
- Keine unnötigen Abhängigkeiten.
- Keine unnötigen Neuimplementierungen.
- Keine externen Cloud-Dienste.
- PDFs und Benutzerdaten bleiben lokal.
- Speicherverbrauch und Rendering-Performance berücksichtigen.

## UI / UX

- Tablet-first statt Smartphone-first.
- Optimiert für große Displays.
- Hoch- und Querformat unterstützen.
- Touch-Bedienung priorisieren.
- Hochwertiges, minimalistisches Design.
- Keine generischen Dashboard-Layouts.
- Alle sichtbaren Funktionen müssen funktionieren.

## Qualität

Nach jeder Änderung:
1. Relevante Tests ausführen.
2. TypeScript-Fehler prüfen.
3. Build prüfen, sofern sinnvoll.
4. Fehler beheben.
5. Keine unfertigen Änderungen als abgeschlossen bezeichnen.

Keine bestehenden Funktionen ohne Grund beschädigen.

## Token-Effizienz

- Kurz und zielorientiert arbeiten.
- Keine langen Erklärungen während der Implementierung.
- Keine unnötigen Code-Wiederholungen.
- Dateien gezielt lesen und bearbeiten.
- Nur relevante Tests ausführen.
- Keine bereits erledigten Aufgaben erneut durchführen.
- Keine unnötigen Architekturänderungen.

## Phasenabschluss

Am Ende jeder Phase kurz berichten:
- Ergebnis
- Geänderte Dateien
- Tests
- Offene Probleme

Danach auf Freigabe warten.

## Wichtig

Stabilität, Offline-Funktionalität und Performance haben Vorrang vor unnötigen visuellen Effekten.

Nicht nur eine Demo bauen. Ziel ist eine tatsächlich nutzbare Anwendung.