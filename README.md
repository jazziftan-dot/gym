# Gym – persönliche Fitness-App

Web-App (PWA) für Training, Verlauf und Rezepte. Läuft auf dem iPhone wie eine normale App vom Home-Bildschirm, funktioniert offline und speichert alle Daten nur auf dem Gerät.

Beim ersten Öffnen gibt man Geschlecht, Alter, Grösse, Gewicht, Aktivität und Ziel ein. Die App schätzt daraus den Tagesbedarf an Kalorien, Protein, Fett, Kohlenhydraten und Wasser. Diese Angaben bleiben auf dem Gerät – im Code stehen keine persönlichen Daten. So kann jede Person die App mit ihren eigenen Werten nutzen.

Die App liegt im Ordner [`docs/`](docs/). Nur dieser Ordner wird über GitHub Pages veröffentlicht.

## 1. Auf GitHub Pages veröffentlichen

### Vorab: privat oder öffentlich?

Das Repository ist im Moment **privat**. GitHub Pages für private Repositories gibt es nur mit einem kostenpflichtigen Plan (z. B. GitHub Pro). Du hast zwei Möglichkeiten:

- **Repository öffentlich machen** (Settings → General → ganz unten «Danger Zone» → «Change visibility»). Das Repository enthält keine persönlichen Daten.
- **GitHub Pro** abschliessen → Repository bleibt privat.

In beiden Fällen ist die **Website selbst öffentlich** erreichbar, wenn man die Adresse kennt. Das ist unproblematisch: Profil, Trainings- und Ernährungsdaten liegen nicht auf GitHub, sondern nur auf dem jeweiligen iPhone. **Lade nie eine Backup-Datei ins Repository hoch** – die enthält deine Daten.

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
5. Die App ab jetzt immer über das Hantel-Icon auf dem Home-Bildschirm starten. Beim ersten Start fragt sie nach deinen Daten (Alter, Grösse, Gewicht usw.) und berechnet deinen Tagesbedarf. Ändern kannst du das später unter **Einstellungen → Profil bearbeiten** – z. B. wenn sich dein Gewicht ändert. Nach dem ersten Start funktioniert sie auch ohne Internet (unter Einstellungen → App steht dann «Offline nutzbar: Ja»; sonst die App einmal schliessen und neu öffnen).

> **Wichtig zu deinen Daten**
> - Die installierte App hat ihren **eigenen Speicher**, getrennt von Safari. Gib Daten nur in der installierten App ein.
> - Wenn du die App vom Home-Bildschirm löschst, sind die Daten **weg**.
> - Darum regelmässig ein **Backup** machen (siehe unten).

## 3. Updates

Ist eine neue Version online, erscheint in der App unten **«Neue Version verfügbar»** → auf **Aktualisieren** tippen. Kommt der Hinweis nicht: App im App-Umschalter ganz nach oben wegwischen und neu öffnen. Die aktuelle Version steht unter **Einstellungen → App → Version**.

## 4. Training

- **Training starten:** Übungen antippen (die Nummern zeigen die Reihenfolge), dann **Training starten**. Über die Suche findest du Übungen nach Name oder Muskelgruppe, z. B. «Rücken» oder «Curl».
- **Sätze erfassen:** Pro Satz Gewicht in kg und Wiederholungen eintragen, dann mit einem Tipp auf den Haken abhaken. Trägst du im ersten Satz etwas ein, übernehmen die folgenden Sätze den Wert automatisch. Bei Körpergewicht-Übungen (z. B. Klimmzüge) ist «+kg» ein optionales Zusatzgewicht, bei «Auf Zeit» (z. B. Plank) erfasst du Sekunden.
- **Werte vom letzten Mal** sind beim nächsten Training schon eingetragen. Darüber steht, was du letztes Mal geschafft hast.
- **Pausentimer:** Startet beim Abhaken eines Satzes. Oben im Training auf **Pausentimer** tippen, um zwischen 60, 90, 120, 180 Sekunden und «aus» zu wechseln. Mit −15/+15 anpassen, mit **Weiter** überspringen.
- **Training beenden:** Gespeichert werden Datum, Dauer, Gesamtvolumen (Gewicht × Wiederholungen) und alle abgehakten Sätze. Nicht abgehakte Sätze zählen nicht.
- **Vorlagen:** Nach dem Training unter «Als Vorlage speichern» einen Namen eingeben (z. B. «Oberkörper Zug»). Vorlagen startest du in der Training-Übersicht mit einem Tipp; unter **Bearbeiten** änderst du Name, Übungen, Reihenfolge und Satzanzahl.
- **Übungen verwalten:** Über 40 Standardübungen sind dabei. Eigene Übungen hinzufügen, bearbeiten oder löschen unter **Training → Übungen verwalten**. Gelöschte Standardübungen lassen sich dort wiederherstellen.
- Ein laufendes Training geht nicht verloren, wenn du die App schliesst – es wird bei jeder Eingabe gespeichert. Am Training-Tab leuchtet dann ein grüner Punkt.

> **Hinweis zum Pausentimer auf dem iPhone:** iPhone-Web-Apps können **nicht vibrieren** – am Ende der Pause gibt es darum einen **Ton** (Lautlos-Schalter beachten). Der Ton kommt nur, solange die App offen ist. Während der Pause bleibt der Bildschirm deshalb eingeschaltet.

## 5. Backup

- **Einstellungen → Backup exportieren:** erstellt eine Datei `gym-backup-JJJJ-MM-TT.json` mit allen Daten. Im Teilen-Menü **«In Dateien sichern»** wählen und z. B. in iCloud Drive ablegen.
- **Einstellungen → Backup importieren:** stellt alle Daten aus so einer Datei wieder her. Achtung: Die aktuellen Daten werden dabei ersetzt.
- **Neues iPhone:** App installieren, beim Willkommens-Bildschirm ganz unten **Backup importieren** wählen – dann ist alles wieder da, inklusive Profil.
- Ist dein letztes Backup älter als 14 Tage, erscheint auf Home ein Hinweis und am Einstellungen-Tab ein oranger Punkt.

## Lokal testen (am Computer)

```bash
python3 -m http.server 8000 --directory docs
```

Dann http://localhost:8000 im Browser öffnen.
