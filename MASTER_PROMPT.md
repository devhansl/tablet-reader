# MASTER PROMPT – Premium E-Book Reader

## Projektziel

Entwickle eine hochwertige, vollständig offlinefähige E-Book-Reader-PWA, gemacht für Tablets und ebenso am PC nutzbar.

Die App soll importierte PDF-Dateien lokal verwalten und ein erstklassiges Leseerlebnis mit verschiedenen Darstellungsmodi bieten.

Ziel ist eine professionelle, produktionsreife Anwendung, keine Demo.

## Technologie

- React
- TypeScript
- Vite
- Tailwind CSS
- PDF.js
- IndexedDB mit Dexie.js
- Service Worker / PWA

Wähle zusätzliche Bibliotheken nur bei tatsächlichem Bedarf.

## Kernfunktionen

### 1. Bibliothek
- PDF-Dateien lokal importieren
- Bücher dauerhaft in IndexedDB speichern
- Automatische Covergenerierung
- Cover und Metadaten bearbeiten
- Sammlungen und Favoriten
- Suche und Filter
- Sortierung nach Titel, Autor, Datum und Fortschritt
- Grid- und Listenansicht
- Lesefortschritt auf Buchcovern

### 2. PDF-Reader
Vier Modi:
- Einzelseite
- Doppelseite
- Mehrseitige Ansicht
- Continuous Scrolling

Zusätzlich:
- Zoom und Touch-Gesten
- Seitenübersicht
- Direkte Seitennavigation
- Automatische Speicherung der Leseposition
- Individuelle Einstellungen pro Buch

### 3. Realistischer Buchmodus
Besonders wichtig.

- Zwei Seiten nebeneinander
- Realistische Page-Curl-Animation
- Buchrücken und Seitenwölbung
- Dezente Schatten und Papieroptik
- Sichtbarer Seitenstapel
- Darstellung des gelesenen und ungelesenen Buchanteils
- Geschlossenes Buch mit realistischer Seitenstärke

Verwende eine geeignete Page-Flip-Bibliothek. Achte auf Performance und Touch-Bedienung.

### 4. Lesezeichen
- Lesezeichen erstellen und löschen
- Benennen und mit Notizen versehen
- Übersicht pro Buch
- Direkter Sprung zur gespeicherten Seite
- Bibliotheksweite Lesezeichenübersicht

### 5. Design
Hochwertige, minimalistische Benutzeroberfläche.

Designvarianten:
- Modern Light
- Modern Dark
- Warm Paper
- Minimalist
- OLED Black

Optimiert für große Tablet-Displays und Hoch-/Querformat.

### 6. Offline und Datensicherheit
- Vollständige Offline-Nutzung
- Lokale PDF-Speicherung in IndexedDB
- Service Worker
- Keine Cloud-Abhängigkeit
- Keine externe Datenübertragung
- Persistenter Browser-Speicher, soweit verfügbar
- Backup und Wiederherstellung der Bibliothek
- Speicherung sämtlicher Einstellungen und Lesefortschritte

### 7. Zusätzliche Funktionen
- Lesestatistik
- Lesezeit
- Fortschritt in Prozent
- Favoriten und Sammlungen
- Geschätzte verbleibende Seiten
- Letzte gelesene Bücher
- Vollbildmodus

## Zielgeräte

Tablets, insbesondere mit großem Display; die App funktioniert ebenso am PC.

Prioritäten:
- Optimale Nutzung des großen Displays
- Flüssige Touch-Bedienung
- Quer- und Hochformat
- Performante PDF-Darstellung
- Speicheroptimierung
- Keine Smartphone-zentrierte Benutzeroberfläche

## Entwicklungsphasen

Arbeite strikt in dieser Reihenfolge.

### Phase 1 – Projektgrundlage
- Projektstruktur erstellen
- Abhängigkeiten installieren
- Designsystem und Grundlayout
- Navigation
- PWA-Grundgerüst
- Projektstart und Build testen

### Phase 2 – Bibliothek und Datenbank
- IndexedDB einrichten
- PDF-Import implementieren
- Metadaten und Cover
- Grid- und Listenansicht
- Suche, Filter und Sortierung
- Persistenz testen

### Phase 3 – PDF-Reader
- PDF.js integrieren
- Einzelseitenmodus
- Doppelseitenmodus
- Mehrseitenmodus
- Continuous Scrolling
- Zoom und Navigation
- Lesefortschritt speichern

### Phase 4 – Realistischer Buchmodus
- Page-Flip-Bibliothek integrieren
- Buchdarstellung gestalten
- Animationen implementieren
- Seitenstapel und Lesefortschritt visualisieren
- Touch-Performance optimieren

### Phase 5 – Komfortfunktionen
- Lesezeichen
- Notizen
- Sammlungen
- Favoriten
- Lesestatistik
- Reader-Einstellungen

### Phase 6 – Offline und Backup
- Service Worker vervollständigen
- Offline-Nutzung testen
- Persistenten Speicher anfordern
- Backup und Wiederherstellung implementieren

### Phase 7 – Qualitätssicherung
- Fehler beheben
- Performance optimieren
- Große PDFs testen
- Android Chrome testen
- Hoch- und Querformat testen
- Touch-Bedienung prüfen
- Gesamten Build überprüfen

## Arbeitsregeln

1. Bearbeite immer nur eine Entwicklungsphase.
2. Lies vor jeder Phase nur die dafür relevanten Anforderungen.
3. Implementiere keine Funktionen vorzeitig aus späteren Phasen.
4. Schreibe wartbaren, modularen TypeScript-Code.
5. Keine Platzhalter oder funktionslosen Bedienelemente.
6. Bestehende funktionierende Implementierungen nicht unnötig ersetzen.
7. Teste jede Phase vor ihrem Abschluss.
8. Behebe Fehler direkt.
9. Dokumentiere wichtige Architekturentscheidungen knapp.
10. Vermeide unnötige Abhängigkeiten und überdimensionierte Lösungen.

## Abschluss jeder Phase

Gib eine kurze Zusammenfassung mit:
- Implementierten Funktionen
- Geänderten Hauptdateien
- Durchgeführten Tests
- Bekannten Problemen
- Status der Phase

Warte anschließend auf die Freigabe zur nächsten Phase.

## Start

Beginne mit Phase 1.

Lies zusätzlich die CLAUDE.md und halte dich an deren Arbeitsregeln.

Arbeite selbstständig und triff sinnvolle technische Entscheidungen.