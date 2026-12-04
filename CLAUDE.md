# Gym – persönliche Fitness-PWA

Persönliche Fitness-Web-App, die als PWA auf dem iPhone-Homescreen läuft und über GitHub Pages gehostet wird. Keine Konten, kein Server: Alle Daten liegen lokal im Browser. Jede Installation hat genau einen Nutzer – die App soll aber auch für Kollegen funktionieren, die sie mit ihren eigenen Daten installieren.

## Nutzer und Ziele

- Hauptnutzer trainiert 2–3× pro Woche im Gym und macht täglich Liegestütze.
- Ziele: stärkerer Rücken und Bizeps, Bauchfett reduzieren, insgesamt stärker werden, proteinreich essen.
- **Keine persönlichen Daten (Name, Alter, Grösse, Gewicht, Ernährungszahlen) in Code, Doku oder Commits** – das Repo wird öffentlich. Alles Nutzerspezifische kommt aus dem Profil, das beim ersten Start in der App eingegeben wird.

## Technikregeln (verbindlich)

- Reines HTML, CSS und JavaScript (ES-Module), **kein Build-Schritt**, keine Frameworks, keine npm-Abhängigkeiten in der App. Läuft direkt auf GitHub Pages.
- PWA: `manifest.json`, Service Worker (offline nutzbar), App-Icon, installierbar über «Zum Home-Bildschirm».
- Daten lokal in **IndexedDB** (`docs/js/db.js`). Kein localStorage für Nutzerdaten.
- Erster Start: Profil abfragen (Geschlecht, Alter, Grösse, Gewicht, Aktivität, Ziel), daraus Kalorien, Protein usw. automatisch berechnen.
- Einstellungen: Export und Import **aller** Daten als JSON-Datei. Erinnerung, wenn das letzte Backup älter als 14 Tage ist (Banner auf Home + Punkt am Einstellungen-Tab).
- Mobile-first fürs iPhone: grosse Buttons (min. 56 px hoch), einhändig im Gym bedienbar, nur Dark Mode, Safe-Area (Notch/Dynamic Island/Home-Indicator) beachten.
- Sprache: Deutsch (Hochdeutsch). **Schweizer Schreibweise: «ss» statt «ß»**, Anführungszeichen «…». Datums-/Zahlenformat über `LOCALE = 'de-CH'` in `docs/js/config.js`.
- Nur metrische Einheiten: kg, g, ml, l, cm, kcal.

## Projektstruktur

```
docs/                 ← die App (Quelle für GitHub Pages, nur dieser Ordner wird veröffentlicht)
  index.html          App-Hülle: Kopfzeile, <main id="view">, Tab-Leiste
  manifest.json       PWA-Manifest
  sw.js               Service Worker (Cache, Offline, Updates)
  .nojekyll           GitHub Pages ohne Jekyll ausliefern
  css/styles.css      alle Styles, Farben/Masse als CSS-Variablen in :root
  data/rezepte.json   alle Rezepte (Daten, keine Logik) – erweitern ohne neue VERSION
  icons/              icon.svg (Favicon) + PNGs (180, 192, 512, maskable 512)
  js/
    app.js            Einstieg: Hash-Router, Tab-Leiste, Zurück-Knopf, Start von DB und Service Worker
    config.js         LOCALE, BACKUP_REMINDER_DAYS, DAY_MS
    db.js             IndexedDB: Migrationen, get/put/remove, updateRecord, Settings, exportAll/importAll
    backup.js         Backup-Datei erstellen/teilen/einlesen, Erinnerungslogik
    pwa.js            Service-Worker-Registrierung, Update-Hinweis, Installationsstatus
    nutrition.js      Bedarfsrechnung (rein, ohne Browser): calculateTargets, ACTIVITY_LEVELS, GOALS, SEXES
    profile.js        Profil lesen/speichern, Eingaben prüfen (validateProfileInput), targetsForProfile
    exercises.js      Übungsbibliothek: Standardübungen, Muskelgruppen, eigene Übungen, Suche
    workouts.js       Trainings: laufendes Training, letzte Werte, Kennzahlen, Abschluss, Vorlagen, Verlauf pro Übung
    stats.js          Auswertung (rein, ohne Browser): Epley-1-RM, Kennzahlen pro Einheit, Rekorde, Progression,
                      Druck/Zug, Wochen (ISO-KW) und Monatsraster
    tracking.js       Liegestütze und Körpermasse (rein, ohne Browser): Tages-Schlüssel, Serie, Max-Tests,
                      gleitender Schnitt, Gewichtstrend, Eingaben prüfen
    pushups.js        Liegestütze speichern: Runden eintragen/löschen, Tagesziel
    body.js           Gewicht und Bauchumfang speichern (ein Datensatz pro Tag)
    recipes.js        Rezepte (rein, ohne Browser): Datei prüfen (parseRecipeFile/normalizeRecipe), Kategorien,
                      Suche, Filter, Sortierung, Portionen umrechnen (scaleAmount, formatQuantity), Anteil am Bedarf
    recipe-store.js   rezepte.json laden (einmal pro App-Start), Favoriten speichern
    chart.js          Liniendiagramm als SVG (Fadenkreuz, Tooltip, Tastatur, optional Trendlinie, kompakt)
    timer.js          Pausentimer (Ton über Web Audio, Wake Lock)
    format.js         Datum, Uhr/Dauer, Zahlen und Spannen im Schweizer Format, parseNumber
    ui.js             esc(), showToast(), placeholder(), targetsHtml(), safePath(), segmentLinks(), Formular-Bausteine
                      (numberField, dateField, choiceGroup, renderErrors)
    icons.js          Linien-Icons (SVG-Strings)
    views/            eine Datei pro Tab: home, training, verlauf, rezepte, einstellungen
                      + rezepte-detail.js (ein Rezept mit Portionenrechner)
                      + profil.js (Willkommens-Bildschirm und «Profil bearbeiten»)
                      + training-aktiv/-auswahl/-einheit/-vorlage.js (Unterseiten von Training)
                      + uebungen.js (Übungsbibliothek)
                      + verlauf-uebung.js (Diagramm, Rekorde und Progression einer Übung)
                      + home-liegestuetze.js, home-koerper.js (Unterseiten von Home)
CLAUDE.md, README.md  liegen bewusst ausserhalb von docs/ → nicht auf der Website
```

## Architektur

- **Routing:** Hash-Router `#/<route>/<params…>?<query>` (z. B. `#/training/vorlage/t_…`). Routen stehen in `ROUTES` in `app.js`; `tab: false` = ohne eigenen Tab, `parent` = welcher Tab hervorgehoben wird. Unbekannte Routen → Home.
- **Erster Start:** Solange kein Profil gespeichert ist, zeigt `renderRoute()` für jede Route den Willkommens-Bildschirm (`views/profil.js`) ohne Tab-Leiste. Dort kann man auch direkt ein Backup importieren (neues iPhone).
- **Profil und Bedarf:** Profil als Setting `profile` = `{ sex, birthYear, heightCm, weightKg, activity, goal, updatedAt }`. Gespeichert wird der Jahrgang statt des Alters (Alter stimmt so jedes Jahr). Berechnung in `nutrition.js`:
  - Kalorien: Grundumsatz nach Mifflin-St Jeor × Aktivitätsfaktor (1.2–1.9) × Zielfaktor (Fett abbauen 0.85, halten 1.0, aufbauen 1.1), angezeigt als Spanne ±100 kcal, auf 50 gerundet.
  - Protein 1.6–2.0 g/kg, Wasser 35 ml/kg – jeweils mit Bezugsgewicht (bei BMI über 30 das Gewicht bei BMI 30). Fett 25–30 % der Kalorien, Kohlenhydrate = Rest.
  - Bedarf immer mit `targetsForProfile(profile)` berechnen, nie Zahlen fest in den Code schreiben.
- **Ansichten:** Jede Datei in `js/views/` exportiert `async function render(root, ctx, { params, query })`. `root` ist ein neues, noch nicht eingehängtes `<div class="page">` → Elemente immer über `root.querySelector(...)` suchen, nie über `document.getElementById`. `ctx` bietet `navigate(pfad)`, `refresh()`, `updateBadges()` (Punkte an den Tabs), `setTitle(text)`, `setBack(pfad | null)` (Zurück-Knopf in der Kopfzeile) und `setScroll(y)` (Scroll-Position nach dem Einhängen, Standard 0 – z. B. Rezeptliste nach «Zurück»).
- **Datenbank:** `MIGRATIONS` in `db.js`; `DB_VERSION = MIGRATIONS.length`. Neue Stores nur über eine **neue Migration am Ende** anlegen, bestehende nie ändern.
  - Jeder Store braucht einen `keyPath` (In-line-Keys) – sonst funktioniert der Import nicht.
  - Nur JSON-taugliche Werte speichern (Datum als ISO-String `YYYY-MM-DD` bzw. Zeitstempel in ms, keine `Date`-Objekte, keine Blobs).
  - Ändert eine Migration die Form bestehender Datensätze, muss `importAll` ältere Backups (`schemaVersion` kleiner) entsprechend umwandeln.
  - Der Store `settings` (`{ key, value }`) zählt nicht als Nutzerdaten. Neue Stores mit Nutzerdaten zählen automatisch für die Backup-Erinnerung.
- **Training:**
  - Standardübungen stehen in `BUILTIN_EXERCISES` (`exercises.js`, feste ids – nie umbenennen, sonst passen alte Trainings nicht mehr). Im Store `exercises` liegen nur eigene Übungen (`u_…`), geänderte Standardübungen und Lösch-Markierungen (`{ id, deleted: true }`). Immer über `listExercises()` / `getExercise()` lesen.
  - Übungstypen: `gewicht` (kg × Wdh.), `koerpergewicht` (Wdh., optional +kg), `zeit` (Sekunden).
  - Laufendes Training = Setting `activeWorkout`, wird bei jeder Eingabe gespeichert. Beim Beenden landen nur abgehakte Sätze im Store `workouts` (Index `startedAt` und `exerciseIds` multiEntry → «letztes Mal»). Ende = spätestens 20 min nach dem letzten Satz.
  - Vorlagen im Store `templates`: `{ id, name, exercises: [{ exerciseId, sets }] }`.
  - Pausentimer (`timer.js`): Restzeit immer aus dem Endzeitpunkt berechnen. iOS kann in Web-Apps nicht vibrieren → Ton; `primeAudio()` muss im Tipp-Ereignis laufen. Einstellung im Setting `restTimerSec`.
  - Übungen mit Gewicht haben `repTarget` (Wiederholungsziel, Standard 10) und `increment` (2.5 oder 1 kg, «klein» = 1). Ältere Datensätze ohne diese Felder bekommen die Standardwerte beim Lesen (`repTargetOf`, `incrementOf` in `stats.js`) – keine Migration nötig. Optional `pattern` (`'druck'`, `'zug'`, `null`) überschreibt die Zuordnung aus der Muskelgruppe.
- **Verlauf:** Routen `#/verlauf/<woche|kalender|liste|uebungen>`, `#/verlauf/training/<id>?zurueck=<pfad>` (Details, gleiche Ansicht wie nach dem Beenden) und `#/verlauf/uebung/<id>`. Rücksprünge immer durch `safePath()` (nur App-interne Pfade). Alle Rechenregeln stehen in `stats.js` und sind ohne Browser testbar:
  - 1-RM nach Epley: Gewicht × (1 + Wdh. ÷ 30), bei 1 Wdh. = Gewicht. Volumen = Σ Gewicht × Wdh.
  - Rekorde (`RECORD_KINDS`): pro Satz (schwerstes Gewicht, 1-RM, meiste Wdh., längste Zeit) oder pro Training (Volumen, Wdh./Zeit gesamt). Immer aus allen gespeicherten Trainings berechnet, nichts zusätzlich gespeichert. Beim ersten Mal mit einer Übung gibt es keinen Rekord. Im laufenden Training (`liveRecords`) zählen auch frühere abgehakte Sätze desselben Trainings; der Satz bekommt `record` (Pokal) und es kommt ein Toast.
  - Progression (`progressionSuggestion`): Arbeitsgewicht = schwerstes Gewicht der letzten Einheit. Haben alle Sätze mit diesem Gewicht `repTarget` erreicht → Vorschlag Arbeitsgewicht + `increment`. Leichtere Sätze (Aufwärmen) zählen nicht. Nur Art `gewicht`. Wird beim Start in `entry.suggestion` gespeichert, Antwort in `entry.suggestionState`.
  - Druck/Zug (`movementPattern`, `balanceStatus`): Brust, Schultern, Trizeps = Druck; Rücken, Bizeps = Zug; Beine, Bauch zählen nicht. Ausnahmen über `pattern` (Face Pulls und Reverse Butterfly = Zug, Rückenstrecker = keins). Warnung, wenn Druck − Zug ≥ 4 und Druck > 1,5 × Zug (Sätze pro Woche).
  - Wochen laufen Montag bis Sonntag (`startOfWeek`, ISO-KW). Tage immer mit `addDays` verschieben (sommerzeitsicher), nie ms addieren.
  - Diagramme: eine Reihe pro Diagramm, Farben aus `:root` (`--accent`, `--druck`, `--zug`), Werte im Text immer in Textfarbe, nie in der Reihenfarbe.
- **Home:** Übersicht (Trainings diese Woche, Liegestütz-Serie, Gewichtstrend), Karten Liegestütze, Körpergewicht, Bauchumfang, Tagesbedarf. Unterseiten `#/home/liegestuetze` (`?alle=1`) und `#/home/koerper`. Jede Karte zeichnet sich nach einer Eingabe selbst neu (kein `ctx.refresh()`, sonst springt die Seite nach oben). Wechselt das Datum, während Home offen ist, lädt `checkDay()` neu.
  - DB v3: Stores `pushups` und `body`, beide mit `keyPath: 'date'` (`YYYY-MM-DD`, lokale Zeit; Tage immer mit `addDaysKey`/`dayNumber` aus `tracking.js` rechnen). Änderungen an einem Tag immer über `updateRecord()` (lesen + schreiben in einer Transaktion → schnelle Doppel-Tipps gehen nicht verloren).
  - Liegestütze: `{ date, rounds: [{ reps, at, test?, backfilled? }] }`. Der Max-Test ist eine Runde mit `test: true` (zählt fürs Tagesziel). `backfilled` = für einen früheren Tag nachgetragen, `at` ist dann keine echte Uhrzeit (Anzeige «nachgetragen»). Tagesziel im Setting `pushupGoal` = `{ rounds, min, max }`, Standard 3 × 15–20.
  - Serie (`pushupStreak`): Tage hintereinander mit Runden ≥ `goal.rounds`. Ist heute noch nicht geschafft, zählt die Serie bis gestern. Max-Test «diese Woche» = Montag bis heute.
  - Körper: `{ date, weightKg?, waistCm?, updatedAt }`, ein neuer Wert am selben Tag ersetzt den alten. Gleitender Schnitt = alle Messungen der letzten 7 Kalendertage. Trend = Ø Tage 0–6 minus Ø Tage 7–13 (`null`, solange eines leer ist). Weicht der Ø (sonst die letzte Messung) ≥ 1 kg vom Profilgewicht ab, bietet Home «Profil auf X kg setzen» an.
  - Diagramm mit `trend`: Messwerte als graue Punkte, Trend als Linie, Legende, keine Wertbeschriftung (die Zahlen stehen im Kopf darüber und im Tooltip). Ohne Trend: Beschriftung am letzten Punkt und am Höchstwert; fällt die Linie zum letzten Punkt, steht sie darunter.
- **Rezepte:** Daten in `docs/data/rezepte.json` (`{ hinweis, version: 1, rezepte: [...] }`), deutsche Feldnamen, damit sie von Hand erweiterbar sind (Aufbau mit Vorlage im README, Abschnitt «Rezepte hinzufügen»):
  - `{ id, name, kategorie, zeitMin, portionen, zutaten: [{ menge?, einheit?, name, hinweis? }], schritte: [Text], tipp?, proPortion: { kcal, protein, kohlenhydrate, fett } }`. Zutat ohne `menge` = nach Belieben. Einheiten nur `g`, `ml`, `Stück`. Kategorien (`kategorie` = Label): Frühstück, Mittag/Abend, Snack, Shake, Meal Prep.
  - `normalizeRecipe()` prüft jedes Rezept und bringt es in die interne englische Form (`category` = id, `timeMin`, `servings`, `ingredients: [{ name, amount, unit, note }]`, `perServing: { kcal, protein, carbs, fat }`). Fehlerhafte Rezepte werden einzeln übersprungen und in der Liste als Hinweis gemeldet, der Rest bleibt nutzbar.
  - **ids nie ändern** – Favoriten (DB v4, Store `recipeFavorites`, `{ id, addedAt }`) verweisen darauf. Ein Favorit ohne passendes Rezept wird einfach ignoriert.
  - **Inhaltliche Regeln (verbindlich):** gesund, proteinreich – Hauptmahlzeiten (Frühstück, Mittag/Abend, Meal Prep) mindestens 30 g Protein pro Portion; Zutaten aus Migros oder Coop; **keine Randen (Rote Bete), in keinem Rezept**; Nährwerte realistisch, pro Portion, aus Nährwerttabellen berechnet (kcal auf 10, Makros auf ganze g gerundet; kcal ≈ 4 × Protein + 4 × KH + 9 × Fett).
  - Portionenrechner: Faktor = gewählte ÷ Original-Portionen (1–20). Gerundet wird in `scaleAmount`: Stück auf ¼ (unter 3) bzw. ½, g/ml auf 0,5 / 1 / 5 / 10 je nach Grösse; Anzeige mit ¼ ½ ¾, ab 1000 ml als l bzw. ab 1000 g als kg. Nährwerte bleiben pro Portion. Gewählte Portionen, Suche, Filter und Scroll-Position bleiben als Modulzustand erhalten, solange die App offen ist.
  - Anteil am Tagesbedarf: Portion ÷ Mitte der Spanne aus `targetsForProfile()`.
- **Backup:** Import-Ablauf für alle Stellen: `importBackupInteractive(ctx)` in `backup.js`. `exportAll()` liest alle Stores aus: `{ app: 'gym', schemaVersion, exportedAt, stores: { name: [...] } }`. `importAll()` ersetzt alles in **einer** Transaktion (bei Fehlern bleibt alles unverändert). Backups aus neueren Versionen werden abgelehnt. Auf dem iPhone läuft der Export über das Teilen-Menü (`navigator.share` mit Datei, Datei wird vorab erstellt, weil iOS das Teilen nur direkt nach dem Tippen erlaubt), sonst als Download.
- **Service Worker:** Cache-first mit fester Dateiliste (`ASSETS`) und versioniertem Cache-Namen `gym-<VERSION>`. Ausnahme `data/` (Rezepte): stale-while-revalidate – sofort aus dem Cache, im Hintergrund neu laden (`cache: 'no-cache'`). Neue Rezepte erscheinen so beim nächsten App-Start, ohne VERSION-Wechsel. Neue Version → Toast «Neue Version verfügbar» → «Aktualisieren» lädt neu. Die Version wird in Einstellungen → App angezeigt.

## Checkliste bei jeder Änderung

1. **`VERSION` in `docs/sw.js` erhöhen** (z. B. 0.1.0 → 0.2.0). Ohne das bekommt das iPhone die Änderung nicht. Ausnahme: Änderungen nur in `docs/data/rezepte.json` brauchen keine neue VERSION.
2. Jede neue Datei in `docs/` in `ASSETS` in `docs/sw.js` eintragen – sonst fehlt sie offline.
3. Neue Daten: neue Migration in `db.js` (mit `keyPath`), JSON-taugliche Werte.
4. Texte auf Deutsch, «ss» statt «ß», nur metrische Einheiten. Keine persönlichen Daten in Code oder Doku. Neue Rezepte: Regeln oben (≥ 30 g Protein bei Hauptmahlzeiten, Migros/Coop, keine Randen).
5. Lokal testen (siehe unten), auch offline und in iPhone-Grösse (375–430 px breit).

## Lokal testen

```bash
python3 -m http.server 8000 --directory docs
```

Dann http://localhost:8000 öffnen. Service Worker funktionieren auf `localhost` auch ohne HTTPS. Im Browser «Offline» simulieren und neu laden, um den Offline-Betrieb zu prüfen.

## Wichtige Eigenheiten

- **Geteilte Domain:** Alle GitHub-Pages-Projekte eines Kontos laufen unter `jazziftan-dot.github.io`. IndexedDB, Caches und localStorage teilen sich diese Domain → DB-Name `gym` und Cache-Präfix `gym-` beibehalten, nie fremde Caches löschen.
- **iOS-Speicher:** Die Homescreen-App hat einen eigenen Speicher, getrennt vom Safari-Tab. Wird die App vom Homescreen gelöscht, sind die Daten weg → darum das Backup.
- **Eingabefelder** mindestens 16 px Schrift, sonst zoomt iOS beim Antippen hinein (in `styles.css` bereits global gesetzt). Für Zahlen `inputmode="decimal"` bzw. `inputmode="numeric"` verwenden.

## Stand

- Fertig: Grundgerüst, Tab-Navigation, PWA (Manifest, Service Worker, Icons), IndexedDB-Grundlage, Backup-Export/-Import mit 14-Tage-Erinnerung, Update-Hinweis, Profil mit Willkommens-Bildschirm und Bedarfsrechnung (Tagesziele auf Home, Profil in Einstellungen).
- Fertig: Training (DB v2: `exercises`, `workouts`, `templates`) – Übungsbibliothek mit eigenen Übungen, Training mit Vorausfüllung vom letzten Mal, Abhaken, Pausentimer, Abschluss mit Dauer und Volumen, Vorlagen. Banner «Training läuft» auf Home.
- Fertig: Verlauf – Woche (Sätze pro Muskelgruppe, Druck/Zug-Warnung), Kalender, Liste mit Details, Diagramm pro Übung (Gewicht, 1-RM, Volumen), persönliche Rekorde mit Meldung im Training, Progressions-Vorschlag (+2,5 kg / +1 kg) mit einstellbarem Wiederholungsziel.
- Fertig: Home (DB v3: `pushups`, `body`) – Übersicht, Liegestütz-Tracker mit Runden, Rückgängig, Serie, wöchentlichem Max-Test (Diagramm), Nachtragen und einstellbarem Tagesziel; Körpergewicht mit gleitendem 7-Tage-Schnitt, Trend und Abgleich mit dem Profil; Bauchumfang (optional) mit Diagramm.
- Fertig: Rezepte (DB v4: `recipeFavorites`) – 50 Rezepte in `data/rezepte.json`, Liste mit Suche (auch ohne Umlaute, in Zutaten), Kategorien, Filter (Zeit, Protein, kcal) und Sortierung, Favoriten mit Rückgängig, Rezept mit Nährwerten pro Portion, Anteil am Tagesbedarf und Portionenrechner; neue Rezepte ohne neue App-Version.
