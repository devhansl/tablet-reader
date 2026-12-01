# Folio – E-Book Reader

Offlinefähige PDF-Reader-PWA für große Tablets (optimiert für Samsung Galaxy Tab S11 Ultra). Alle Bücher und Daten bleiben lokal im Browser (IndexedDB); es gibt keine Server- oder Cloud-Komponente.

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver (auch im LAN erreichbar)
npm test           # Unit- und Komponententests (Vitest)
npm run build      # Typprüfung + Produktions-Build nach dist/
npm run preview    # Build lokal ausliefern
```

## Auf dem Tablet nutzen

Service Worker (Offline-Betrieb) und dauerhafter Speicher funktionieren nur über **HTTPS** (oder `localhost`). Den Inhalt von `dist/` daher über einen beliebigen statischen HTTPS-Webserver ausliefern; alle Pfade müssen auf `index.html` zurückfallen (SPA-Fallback).

1. Seite in Chrome auf dem Tablet öffnen.
2. Menü → „Zum Startbildschirm hinzufügen“ / „App installieren“.
3. Einmal online starten, bis „Die App ist jetzt auch offline verfügbar“ erscheint – danach funktioniert alles ohne Netz.
4. Unter Einstellungen → Speicher prüfen, ob „Dauerhafter Speicher aktiv“ angezeigt wird, und regelmäßig eine Sicherung erstellen.

Architekturentscheidungen: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
