# Architekturentscheidungen

- **Stack:** React 19, TypeScript (strict), Vite, Tailwind CSS v4, Dexie, PDF.js, vite-plugin-pwa.
- **Routing:** react-router `createBrowserRouter`; der Service Worker liefert `index.html` als Navigations-Fallback, dadurch funktionieren Deep Links offline.
- **Designsystem:** Fünf Themes als CSS-Variablen (`[data-theme]` in `src/index.css`), über `@theme inline` als Tailwind-Farben verfügbar (`bg-surface`, `text-muted`, `bg-accent` …). Theme-Metadaten in `src/theme/themes.ts`.
- **Theme-Persistenz:** `localStorage` statt IndexedDB, damit ein Inline-Script in `index.html` das Theme vor dem ersten Paint setzt (kein Aufflackern).
- **Layout:** Tablet-first, vertikale Navigationsleiste links (funktioniert in Hoch- und Querformat), Safe-Area-Insets berücksichtigt.
- **PWA:** `registerType: 'prompt'` – neue Versionen werden erst nach Bestätigung aktiviert, damit kein laufender Lesevorgang unterbrochen wird. Icons werden beim Build aus `public/icon.svg` erzeugt (`pwa-assets.config.ts`).
- **Keine Netzwerkzugriffe:** Keine externen Fonts/CDNs; System-Schriften.

## Bibliothek und Datenbank (Phase 2)

- **Dexie-Schema:** `books` (Metadaten, Fortschritt, Reader-Einstellungen), `files` (PDF-Blob) und `covers` (JPEG-Blob) getrennt – die Bibliotheksliste lädt nie PDF-Daten in den Speicher.
- **Import:** sequenziell (begrenzter Speicherbedarf), Prüfung des `%PDF`-Headers, Duplikaterkennung per SHA-256 (Fallback ohne Secure Context: Name+Größe+Datum). Gespeichert wird das Original-`File`, pdf.js bekommt den ArrayBuffer.
- **Cover:** Seite 1 als JPEG (480 px). Ersetzbar durch eigenes Bild oder eine beliebige PDF-Seite; `coverVersion` dient als Cache-Schlüssel.
- **Fortschritt:** `progress = letzte sichtbare Seite / Seitenzahl`; Status „Ungelesen/Am Lesen/Gelesen“ wird daraus abgeleitet.
- **Ansichts-, Filter- und Sortierwahl** liegen in `localStorage` (UI-Präferenzen, kein Nutzerinhalt).

## PDF-Reader (Phase 3)

- **pdf.js** wird erst beim Import bzw. Öffnen eines Buchs nachgeladen (eigener Chunk). cMaps, Standardschriften, WASM- und ICC-Dateien werden per `scripts/copy-pdfjs-assets.mjs` nach `public/pdfjs` kopiert – kein CDN.
- **Rendering:** `PageCanvas` rendert in ein neues Canvas außerhalb des DOM und tauscht es erst nach Abschluss aus (kein Flackern beim Nachschärfen). Pixelbudget pro Bildschirm (24 MP, max. 16 MP pro Canvas) schützt vor Speicherspitzen bei hohem Zoom.
- **Seitenmodi (Einzel/Doppel/Mehrseitig):** Seitengruppen aus `buildGroups`, Layout per `fitGrid`. Zoom/Pan per CSS-Transform während der Geste, danach Neu-Rendern in passender Auflösung.
- **Fortlaufend:** virtualisierte Liste (nur sichtbare Seiten ±1 existieren als Canvas), Ein-Finger-Scrollen nativ, Pinch über Touch-Events.
- **Seitengröße:** Layout basiert auf dem Seitenverhältnis von Seite 1; abweichende Seiten werden eingepasst.
- **Speichern der Position:** entprellt (600 ms) und zusätzlich beim Verlassen/Ausblenden der Seite. Reader-Modus pro Buch in `book.reader`.

## Realistischer Buchmodus (Phase 4)

- **Bibliothek:** `page-flip` (StPageFlip 2.0.7, MIT, keine Abhängigkeiten) im HTML-Modus: echte Seitenwölbung per Clip-Path/Transform, Hardcover für erste/letzte Seite, Schatten während des Blätterns.
- **Speicher:** Alle Seiten existieren nur als leere `div`s; PDF-Canvases werden per React-Portal nur für die Seiten rund um die aufgeschlagene Doppelseite (−2/+3) gerendert.
- **Bugfix der Bibliothek:** `flipNext/flipPrev` berechnen den Startpunkt ohne Versatz des Buchs; mit `disableFlipByClick` wurde Zurückblättern verworfen. `patchFlipCorners` ersetzt beide Methoden am Flip-Controller (wirkt auch für Wischgesten und `flip(page)`).
- **Optik:** Papierton, Körnung und Wölbungsschatten liegen als `mix-blend-mode: multiply`-Ebene je Seite (isoliert); Buchdeckel, Seitenstapel (gelesen links / ungelesen rechts, Dicke ∝ log₂ Seitenzahl) und Unterkante werden aus den Buchgrenzen berechnet (`bookLayout.ts`). Geschlossenes Buch am Anfang/Ende zeigt die volle Seitenstärke.
- **Ausrichtung:** Doppelseite, wenn sie ausreichend groß ist, sonst Einzelseite mit Blätteranimation (Hochformat). Bei Größenänderung wird das Buch an der aktuellen Seite neu aufgebaut.
- **Bedienung:** Ränder antippen/wischen/Ecke ziehen blättert, Mitte blendet die Leisten ein/aus. Zoom ist im Buchmodus bewusst deaktiviert (kollidiert mit dem Blättern); dafür gibt es die anderen Modi.
- **Standardmodus:** Beim ersten Öffnen im Querformat Buchmodus, im Hochformat Einzelseite; die Wahl wird sofort pro Buch gespeichert.

## Komfortfunktionen (Phase 5)

- **Schema v2** (Dexie-Upgrade ergänzt bestehende Bücher): `bookmarks` (Name, Notiz, Seite), `collections`, `readingDays` (Lesezeit und Seiten je Buch und Kalendertag, Schlüssel `[bookId+day]`); Bücher erhalten `favorite`, `collectionIds` (Multi-Entry-Index) und `readingTimeMs`.
- **Lesezeichen** werden mit dem Buch gelöscht; Lesestatistik (`readingDays`) bleibt erhalten, damit Summen stimmen. Notizen gehören zum Lesezeichen. Sprung aus der Übersicht über `/lesen/:id?seite=N` (Parameter wird danach aus der URL entfernt).
- **Lesezeit** (`useReadingTracker`): zählt nur, wenn die App sichtbar ist und in den letzten 3 Minuten eine Eingabe erfolgte; Speicherung alle 30 s, beim Ausblenden und beim Verlassen.
- **Reader-Einstellungen pro Buch**: Seitenfarbe (Original/Sepia/Nacht per CSS-Filter auf den Canvas-Hosts), Leisten automatisch ausblenden (nur wenn die letzte Eingabe nicht auf einer Leiste/einem Panel war), Titelseite einzeln, Seiten pro Ansicht, Blättergeschwindigkeit. Gespeicherte Einstellungen werden mit Standardwerten zusammengeführt (`resolveSettings`), damit neue Optionen ältere Datensätze nicht brechen.
- **Statistik-Diagramm**: Einfache SVG-Balken ohne Chart-Bibliothek; eigene, mit dem Dataviz-Validator geprüfte Farbe `--c-chart` je Design (die Akzentfarben von Minimalist/OLED sind grau bzw. zu hell). Tooltip bei Berührung/Hover, Tabellenansicht als Alternative.

## Offline und Backup (Phase 6)

- **Service Worker** (Workbox `generateSW`): Precache von App-Shell, pdf.js-Worker und allen pdf.js-Laufzeitdateien (168 cMaps, Standardschriften, WASM-Decoder für JPEG 2000/JBIG2, ICC-Profil) – ca. 5,4 MB, 206 Einträge. Alle Routen inkl. Reader-Deep-Links funktionieren offline über den Navigations-Fallback. Hinweis „offline verfügbar“ beim ersten Einrichten, Update-Abfrage bei neuen Versionen.
- **Persistenter Speicher:** `navigator.storage.persist()` still beim Start und nach jedem Import (Chrome entscheidet ohne Dialog, installierte PWAs werden bevorzugt). Status, Belegung und manueller Antrag in den Einstellungen.
- **Sicherungsformat `.liesl`** (`src/backup/format.ts`): 16-Byte-Header (Magic `LIESLBK1` + Manifestlänge), JSON-Manifest, danach alle PDF- und Cover-Blobs hintereinander. Erzeugt per `new Blob([...])` aus IndexedDB-Blobs (keine Kopie im Speicher), gelesen per `Blob.slice` – auch große Bibliotheken passen nicht in den Arbeitsspeicher und müssen es nicht. Keine ZIP-Bibliothek nötig. Das Manifest wird vor jeder Änderung vollständig validiert (Format, Version, Blob-Bereiche innerhalb der Datei).
- **Wiederherstellen:** „Zusammenführen“ ergänzt fehlende Bücher (Duplikate per ID oder Inhalts-Hash), Lesezeichen, Sammlungen und Statistik (Maximum je Tag, daher idempotent). „Ersetzen“ leert die Bibliothek und übernimmt auch die Einstellungen. Bücher werden einzeln in eigenen Transaktionen geschrieben (Fortschrittsanzeige, begrenzte Transaktionsgröße); vorher Prüfung des freien Speichers. Während Sicherung/Wiederherstellung warnt der Browser vor dem Schließen.

## Qualitätssicherung (Phase 7)

- **Große PDFs:** Dateien > 8 MB werden per `PDFDataRangeTransport` direkt aus dem gespeicherten Blob in 256-KB-Blöcken gelesen (Reader, Import, Cover). Gemessen (89-MB-Scan, 150 Bildseiten): Öffnen liest 39 MB statt der ganzen Datei; Seitenwechsel rendert in ~35 ms. 1.500-Seiten-Buch: Buchmodus und Seitenübersicht öffnen in ~0,3 s, nur sichtbare Seiten/Vorschaubilder existieren als Canvas.
- **Behobene Fehler:** Pinch-Zoom wurde nicht übernommen, wenn die Finger nacheinander abgehoben wurden (Normalfall auf echten Geräten). Der fortlaufende Modus verlor beim Drehen die Leseposition. Konsolenwarnung „No HydrateFallback“ beim direkten Öffnen eines Reader-Links.
- **Prüfung:** Android-Tablet-Emulation (1480×924 CSS-px bei DPR 2 wie Galaxy Tab S11 Ultra, Touch, 2× CPU-Drosselung): Tippzonen, Wischen, Pinch, Pan, Doppeltipp, natives Touch-Scrollen, Buch-Wischen und Eckenziehen, Drehen in allen fünf Modi, PWA-Installierbarkeit (keine Installability-Errors).

## Überarbeitung nach Tablet-Test

- **Bibliothek „verschwand“ nach dem Schließen eines Buchs:** Lesezugriffe auf gespeicherte PDF-Blobs teilen sich in Chrome die IndexedDB-Warteschlange mit allen Abfragen. Viele kleine Bereichs-Lesezugriffe (256 KB) konnten die Bibliotheksabfrage auf langsamem Tablet-Speicher sekunden- bis minutenlang verzögern. Jetzt: PDFs bis 256 MB werden mit **einem** Lesezugriff geladen, größere in 1-MB-Blöcken; beim Schließen werden ausstehende Lesezugriffe verworfen. Bibliothek und Lesezeichen zeigen während laufender Abfragen „Wird geladen …“ statt einer leeren Seite.
- **Seitenzoom (global, pro Buch gespeichert):** Die Seite behält ihre Größe, der PDF-Inhalt wird um die Mitte vergrößert (breite Ränder werden abgeschnitten). Gerendert wird nur der sichtbare Ausschnitt (pdf.js-Viewport mit Offset); beim Ziehen des Reglers skaliert das vorhandene Bild sofort per CSS, das scharfe Rendering folgt. Funktioniert so in allen fünf Modi, auch innerhalb des Page-Flip-Buchs. Speichern verzögert (500 ms) und immer mit dem aktuellen Stand, damit ein direkt danach gewählter Modus nicht überschrieben wird. Pinch-Zoom (temporär) bleibt in Einzel-/Mehrseiten- und Scroll-Modus erhalten.
- **Doppelseite** nutzt jetzt denselben Page-Flip wie der Buchmodus (Variante `plain`: weiße Seiten, keine Buchdeckel, immer zwei Seiten – auch im Hochformat; „Titelseite einzeln“ steuert `showCover`).
- **Realistischerer Buchmodus:** Buchdeckel mit Lederstruktur und Kantenlicht, sichtbarer Buchrücken oben/unten, Seitenblöcke mit geschichteten Seitenkanten (je eine Box-Shadow-Ebene pro „Blatt“, `stackShadow`) seitlich und unten, tiefere Bundwölbung mit Lichtkante, Lichtabfall über das Buch, Bodenschatten.
- **Fix:** Das Stylesheet von page-flip setzt `.stf__parent { position: relative }` – der Container war dadurch nur eine Seite hoch und das Buch klebte am oberen Rand. Position wird nun inline gesetzt.
- **Ausschnitt verschieben:** Zusätzlich zum Seitenzoom eine Position des Ausschnitts pro Achse (−1 = linker/oberer Rand, 0 = Mitte, 1 = rechter/unterer Rand), für jede Seite des Dokuments gleich und pro Buch gespeichert (`pageOffsetX/Y`, gemeinsam mit dem Zoom verzögert gespeichert). Bedienung über eine Mini-Seite mit ziehbarem Rahmen, Pfeiltasten (Schritt 10 %) und „Zentrieren“; nur aktiv, wenn vergrößert. Zoom-Reset zentriert auch wieder. Die Vorschau verschiebt/skaliert das vorhandene Bild sofort per CSS (`contentShift`), das scharfe Rendering folgt.
- **„Display immer an“:** Screen Wake Lock API (`useWakeLock`), Einstellung global in `localStorage`. Der Browser gibt die Sperre beim Verlassen/Ausblenden frei; sie wird beim Zurückkehren neu angefordert. Ausgeschaltet gilt das System-Timeout. Wird die Sperre abgelehnt (z. B. Energiesparmodus), zeigt der Button das an; ohne Browser-Unterstützung wird er nicht angezeigt.
- **Automatisch zentrieren / Einzelseiten:** Zwei Ausrichtungen – „Alle gleich“ (ein Ausschnitt für alle Seiten) oder „Automatisch“: Für jede Seite wird per kleinem Render (200 px breit) der Bereich mit Tinte erkannt (`detectContentBox`; dunkle Scannerränder an den Kanten werden übersprungen) und innerhalb des Zooms mittig gesetzt (`centringOffset`). Erkennung einmal pro Seite und Sitzung (Cache je Dokument); die Seite wartet beim Rendern auf das Ergebnis, wird also nur einmal gerendert. Zusätzlich eigene Anpassungen für einzelne Seiten (`pageOffsets`), die immer Vorrang haben (`resolvePageOffset`). Die Mini-Seite im Ausschnitt-Feld zeigt die echte Seite mit dem sichtbaren Rahmen.
- **Hinweis „Display immer an“:** Beim Umschalten erscheint für einige Sekunden ein Hinweis, was gerade gilt; eine Ablehnung durch das System wird ebenfalls angezeigt.

## Umbau: Doppelseiten statt Buchmodus, Komfort, Tests im Projekt

- **Realistischer Buchmodus entfernt** (Buchdeckel, Seitenstapel, `BookView`/`bookLayout`). Gespeicherter Modus `book` wird beim Öffnen zu `double` (`resolveSettings`); Standard im Querformat ist Doppelseite.
- **Doppelseite:** Seitenwechsel wählbar – „Blättern“ (`FlipView`, StPageFlip) oder „Sliden“ (`PagedView` im Modus `double`: Seiten folgen dem Finger, neue Doppelseite gleitet herein). Eine allein stehende Titel- oder letzte Seite wird mittig angezeigt (`singlePageShift`), ohne weiße Fläche daneben. Den glänzenden Streifen-Verlauf von StPageFlip auf der umschlagenden Seite dämpfen `opacity`/`blur`, die Seite wirkt matt.
- **Seitenfarben:** Neu „Papier“ (mattes, warmes Buchpapier mit Körnung als `::after`-Multiply-Ebene über jeder Seite, in allen Modi); Sepia mit Stärkeregler (`--sepia`), Nacht mit Helligkeitsregler (`--night`). Regler werden verzögert gespeichert.
- **Ränder automatisch entfernen** (`pageFit`): pro Seite Zoom so, dass der erkannte Inhalt (+3,5 % Rand) die Seite füllt (`fitZoom`), zentriert. Erkennungsergebnisse werden in `pageBoxes` (Dexie v3, Schlüssel `[bookId+page]`, Versionsfeld) gespeichert und beim nächsten Öffnen wiederverwendet; sie werden mit dem Buch gelöscht und sind nicht Teil der Sicherung (jederzeit neu berechenbar).
- **Inhaltsverzeichnis:** PDF-Outline (`getOutline`, benannte und explizite Ziele) als Reiter „Kapitel“ in der Seitenübersicht, aktuelles Kapitel markiert.
- **Volltextsuche:** Textebene Seite für Seite (`getTextContent`), unabhängig von Groß-/Kleinschreibung und Akzenten, Zeilenumbrüche zählen als Leerzeichen; Trefferliste mit Ausschnitt, abbrechbar, max. 300 Treffer. Reine Bild-Scans ohne OCR werden erkannt und gemeldet.
- **Bibliothek:** Karte „Weiterlesen“ mit dem zuletzt gelesenen, nicht beendeten Buch (nur ohne Suche/Filter).
- **Browser-Tests im Repository** (`tests/e2e`, `npm run test:e2e`): baut die App, startet `vite preview`, erzeugt die Test-PDFs (inkl. Inhaltsverzeichnis und wanderndem Textblock) und prüft in Chrome mit Android-Tablet-Emulation (Touch, Drehen, Offline, Sicherung …). Chrome-Pfad über `CHROME_PATH`, sonst übliche Installationsorte.

## Vereinfachung: Auto-Frame statt Zoom-Werkzeugen, flüssigeres Aufschlagen

- **Seitenzoom, Ausschnitt-Verschieben, Einzelseiten-Anpassungen und „Sliden“ entfernt.** Übrig ist ein Schalter „Auto-Frame“ (`pageFit`): jede Seite wird auf ihren erkannten Inhalt gezoomt und zentriert. Früher gespeicherte Zoom-/Ausschnittwerte werden ignoriert, damit kein Buch dauerhaft gezoomt bleibt. Doppelseiten blättern immer; „Mehrseitig“ bietet zusätzlich 2 Seiten.
- **Titelseite öffnen:** Titel- und einzelne letzte Seite sind „weich“ (blättern wie Papier statt als steifer Deckel). Beim Start eines Umblätterns (`changeState: flipping`) bewegt sich das Buch bereits zur Position der Ziel-Doppelseite – über die gesamte Blätterdauer; ein abgebrochenes Umblättern bewegt es zurück. Die Papierfläche darunter wächst erst, wenn die Seite gelandet ist, damit beim Blättern keine leere weiße Hälfte sichtbar wird.

## Teilen, Vorlesen, Info-Anzeige, Tagesziel, Einschlafsicherung

- **Teilen → Liesl:** Das Manifest meldet ein `share_target` (POST `./teilen`, Feld `pdf`). `public/sw-extensions.js` wird per Workbox `importScripts` in den Service Worker geladen, legt geteilte Dateien im Cache `liesl-shared` ab und leitet auf `./?geteilt` um. Die Bibliothek holt sie mit `takeSharedFiles()` (einmalig, auch bei parallelen Aufrufen) und importiert sie wie gewählte Dateien. Funktioniert nur in der installierten App (Android zeigt Liesl dann im Teilen-Menü).
- **Vorlesen (`readAloud.ts`):** Web Speech API mit deutscher (bevorzugt lokaler, also offline nutzbarer) Stimme. Seitentext → Satzblöcke ≤ 240 Zeichen; liest Seite für Seite und blättert selbst um; manuelles Blättern setzt an der neuen Seite fort. Seiten ohne Text (Scans) → Hinweis.
- **Seitenvorschau am Regler:** Beim Ziehen rendert `PageCanvas` die Zielseite klein über dem Regler, erst nach 90 ms Ruhe (nicht jede überstrichene Seite).
- **Info-Anzeige (`infoOverlay.tsx`):** ersetzt die Seiten-Pille; immer sichtbar, wandert mit ein-/ausgeblendeten Leisten (gemessene Höhen) und bleibt neben einem offenen Seitenpanel sichtbar. Die Leseeinstellungen dunkeln die Seite nicht ab (Live-Vorschau). Tagesziel immer als „X Min. von Y Min.“. Seitenzahl, Prozent, Lesezeit im Buch einzeln schaltbar (alle oder keine), Position oben/unten × links/Mitte/rechts, Deckkraft, Textgröße. Global in `localStorage` (`liesl.info`).
- **Lesezeit:** zählt, solange ein Buch offen und die App im Vordergrund ist (keine Inaktivitätsgrenze mehr). `useReadingTracker` liefert die Sitzungszeit für die Info-Anzeige.
- **Statistik:** Zeiteinheit wählbar (Minuten/Stunden/Tage/Jahre), Tagesziel (5-Min.-Schritte, 0 = aus) mit Fortschritt, Serie und Ziellinie im Diagramm. `liesl.stats` in `localStorage`.
- **Einschlafsicherung (`useSleepGuard`):** Nur bei „Display immer an“: 10 Min. ohne Eingabe → „Noch da?“; ohne Berührung binnen 30 s wird „Display immer an“ ausgeschaltet, es gilt wieder das System-Timeout.
- **Sicherungs-Erinnerung:** 30 Tage nach der letzten Sicherung (bzw. dem ältesten Buch) Hinweis in der Bibliothek mit Sprung zu „Einstellungen → Sicherung“; „Später“ = 7 Tage Ruhe.
- **App-Icon:** neues `public/icon.svg` (aufgeschlagenes Buch mit Lesebändchen); maskierbare Variante ohne Rand, damit Android sie sauber zuschneidet. Der Startbildschirm entsteht aus Icon, Name und Hintergrundfarbe.

## Marke „Liesl“

- Name **Liesl**, Slogan *So good you’ll finish twice.* (Manifest, Titel, Einstellungen → Über).
- **Logo:** eigene monolineare Kleinbuchstaben „liesl“ als SVG-Pfade (`src/brand/wordmark.ts`), keine Schriftdatei; das l endet in einem kleinen Fuß, der i-Punkt und ein Lesefortschritts-Balken darunter tragen den Akzent. `src/brand/Logo.tsx` zeichnet es in Theme-Farben (Navigation, „Über“). `node scripts/build-icon.ts` erzeugt daraus `public/icon.svg`, die Quelle aller App-Icons – das Homescreen-Symbol ist das Logo.
- **Standard-Theme `liesl`:** #151515 Hintergrund, #1c1c1c/#242424 Flächen, #ecece6 Text, #f2b705 nur als Akzent (Hauptknöpfe, Auswahl, Regler). Diagramm in der gedämpften Stufe #b88700 (Validator: das helle Goldgelb liegt außerhalb des Helligkeitsbands).
- **Speichernamen:** IndexedDB `liesl`, Einstellungen `liesl.*` in `localStorage`, Sicherungen `liesl-sicherung-JJJJ-MM-TT.liesl` (Magic `LIESLBK1`). `src/storage/takeOver.ts` übernimmt beim ersten Start einmalig eine Bibliothek unter dem früheren internen Namen und löscht diese danach; das Modul kann entfernt werden, sobald alle Geräte umgestellt sind.

## Vorlesen mit natürlichen Stimmen (offline)

- **Text (`readingText.ts`):** Seitentext in Lesereihenfolge – Zeilen nach Grundlinie (Leerzeichen-Stücke überbrücken Blocksatz-Lücken), Spalten über Häufungen der Zeilenanfänge, Silbentrennung aufgelöst. Weggelassen: alles kleiner als 88 % der Fließtextgröße des *ganzen Buchs* (Stichprobe von 12 Seiten; Bildunterschriften, Fußnoten), Absätze mit „Abb./Abbildung/Bild/Fig./Tafel …“, reine Seitenzahlen, Erkennungsrauschen ohne echtes Wort. Seiten nur mit Bildbeschreibungen werden still übersprungen; „kein Text“ meldet nur eine fehlende Textebene (Scan).
- **Stimmen (`src/tts/catalog.ts`):** nur „high“-Qualität – Thorsten (männlich, CC0) und Lila „Hokuspokus“ (weiblich, Forschungslizenz, privat nutzbar), je ~114 MB, plus die Systemstimme. Jede Stimme einzeln laden/entfernen; die gemeinsame Laufzeit (~33 MB) kommt mit der ersten. Kurze Hörproben (`public/voice-samples/`) sind ohne Download abspielbar.
- **Auslieferung:** `scripts/copy-tts-assets.mjs` lädt die Modelle beim Bauen (fixierte Revision, SHA-256) nach `node_modules/.cache` und legt sie in 48-MB-Teilen unter `public/tts/` ab (GitHub Pages: max. 100 MB pro Datei); `public/tts` wird jedes Mal komplett neu aufgebaut. Die App lädt die Teile, setzt sie zusammen, prüft Größe und SHA-256 und speichert das Modell im Cache `liesl-voice` – nicht im Offline-Grundpaket (`globIgnores`). Veraltete Einträge früherer Stimmen werden entfernt.
- **Synthese (`public/tts-worker.js`):** piper-phonemize (eSpeak NG) → Phoneme → IDs nach der Tabelle des Modells → onnxruntime-web (WebAssembly) → 22-kHz-Audio über Web Audio. Liest nur aus dem Cache (Blob-URLs), daher vollständig offline. Aufträge laufen nacheinander; beim Beenden werden wartende verworfen (`cancel`). Die gewählte Stimme wird 4 s nach dem Öffnen eines Buchs vorgeladen.
- **Mehrere Kerne:** `public/sw-extensions.js` (per Workbox `importScripts`) liefert Seitenaufrufe mit COOP/COEP aus → `crossOriginIsolated` → bis zu 4 Threads (PC: Thorsten high 0,28 statt 1,31 s Rechenzeit pro Sekunde Sprache). Der allererste Aufruf vor dem Service Worker läuft einkernig. Der Dev-Server setzt die Header direkt.
- **Ablauf und Player (`readAloud.ts`, `ReadAloudPlayer.tsx`):** Blöcke von etwa einem Satz (≤ 100 Zeichen, der erste einer Seite ≤ 60 für einen schnellen Start); der aktuelle Block wird vor dem nächsten angefordert. Player: Wiedergabe/Pause (setzt an derselben Stelle fort), ±10 s, Spulleiste über die aktuelle Seite (Dauer geschätzt, nach dem Sprechen exakt); über das Seitenende hinaus → nächste Seite, −10 s am Seitenanfang → vorige Seite. Manuelles Blättern liest auf der neuen Seite weiter. Stimme und Tempo global in `liesl.voice`.
- **Robuster Start:** Der Worker läuft aus einer Blob-URL (übernimmt die Sicherheitsrichtlinie der isolierten Seite; Chrome auf Android blockiert sonst ein Worker-Skript ohne eigene COEP-Header – zusätzlich setzt `sw-extensions.js` diese Header für Worker-Skripte) und meldet sich sofort („alive“, sonst Fehler nach 10 s). Er lädt beim Start die Stimme und spricht ein Testwort, erst dann gilt die Engine als bereit (Schritte werden gemeldet und im Player angezeigt). Hängt oder scheitert der Mehrkern-Start (z. B. weil ein Gerät die Hilfs-Threads nicht starten kann), wird er nach 45 s aufgegeben und einmal mit einem Kern wiederholt; scheitert auch das, liest die Systemstimme mit Angabe des Grunds. Jeder Satz hat ein Zeitlimit (60 s). Die Tonausgabe wird direkt beim Antippen freigeschaltet (Android-Vorgabe). Zustand der Engine (Kerne / Fehler) steht unter Leseeinstellungen → Vorlesen.
