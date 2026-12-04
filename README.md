# Gym – persönliche Fitness-App

Web-App (PWA) für Training, Verlauf und Rezepte. Läuft auf dem iPhone wie eine normale App vom Home-Bildschirm, funktioniert offline und speichert alle Daten nur auf dem Gerät.

Die App liegt im Ordner [`docs/`](docs/). Nur dieser Ordner wird über GitHub Pages veröffentlicht – `CLAUDE.md` (mit deinem Profil) und diese Anleitung sind nicht Teil der Website.

## 1. Auf GitHub Pages veröffentlichen

### Vorab: privat oder öffentlich?

Das Repository ist im Moment **privat**. GitHub Pages für private Repositories gibt es nur mit einem kostenpflichtigen Plan (z. B. GitHub Pro). Du hast zwei Möglichkeiten:

- **GitHub Pro** abschliessen → Repository bleibt privat.
- **Repository öffentlich machen** (Settings → General → ganz unten «Danger Zone» → «Change visibility»). Dann kann jeder den Code sehen – auch `CLAUDE.md` mit deinem Profil (Alter, Grösse, Gewicht, Ziele). Entferne diese Angaben vorher, falls dir das nicht recht ist.

In beiden Fällen ist die **Website selbst öffentlich** erreichbar, wenn man die Adresse kennt. Das ist unproblematisch: Deine Trainings- und Ernährungsdaten liegen nicht auf GitHub, sondern nur auf deinem iPhone.

### Pages einschalten

1. Der Code muss auf dem Branch `main` liegen.
2. Repository auf github.com öffnen → **Settings** → links **Pages**.
3. Unter **Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: **main**, Ordner: **/docs**
   - **Save**
4. Nach 1–2 Minuten ist die App online unter:
   **https://jazziftan-dot.github.io/gym/**
   Den Fortschritt siehst du im Tab **Actions** (grüner Haken = fertig).

Ab dann ist jede Änderung, die auf `main` landet, nach 1–2 Minuten online.

## 2. Auf dem iPhone installieren

1. https://jazziftan-dot.github.io/gym/ in **Safari** öffnen (nicht in Chrome oder einer anderen App).
2. Auf **Teilen** tippen (Quadrat mit Pfeil nach oben). Bei neueren iOS-Versionen zuerst auf **«…»** unten rechts, dann **Teilen**.
3. Nach unten scrollen → **«Zum Home-Bildschirm»**.
4. Falls der Schalter **«Als Web-App öffnen»** erscheint: eingeschaltet lassen. Dann **Hinzufügen**.
5. Die App ab jetzt immer über das Hantel-Icon auf dem Home-Bildschirm starten. Nach dem ersten Start funktioniert sie auch ohne Internet (unter Einstellungen → App steht dann «Offline nutzbar: Ja»; sonst die App einmal schliessen und neu öffnen).

> **Wichtig zu deinen Daten**
> - Die installierte App hat ihren **eigenen Speicher**, getrennt von Safari. Gib Daten nur in der installierten App ein.
> - Wenn du die App vom Home-Bildschirm löschst, sind die Daten **weg**.
> - Darum regelmässig ein **Backup** machen (siehe unten).

## 3. Updates

Ist eine neue Version online, erscheint in der App unten **«Neue Version verfügbar»** → auf **Aktualisieren** tippen. Kommt der Hinweis nicht: App im App-Umschalter ganz nach oben wegwischen und neu öffnen. Die aktuelle Version steht unter **Einstellungen → App → Version**.

## 4. Backup

- **Einstellungen → Backup exportieren:** erstellt eine Datei `gym-backup-JJJJ-MM-TT.json` mit allen Daten. Im Teilen-Menü **«In Dateien sichern»** wählen und z. B. in iCloud Drive ablegen.
- **Einstellungen → Backup importieren:** stellt alle Daten aus so einer Datei wieder her. Achtung: Die aktuellen Daten werden dabei ersetzt.
- Ist dein letztes Backup älter als 14 Tage, erscheint auf Home ein Hinweis und am Einstellungen-Tab ein oranger Punkt.

## Lokal testen (am Computer)

```bash
python3 -m http.server 8000 --directory docs
```

Dann http://localhost:8000 im Browser öffnen.
