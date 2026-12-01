# Viskoelastizitäts-Simulator (2K-PU)

**Von der DMTA über Arrhenius-TTS & Prony-Reihen bis zur 1D-Spannungs-Dehnungs-Kurve.**

Reine clientseitige Web-Applikation zur synthetischen Erzeugung und Analyse von Multi-Frequenz-DMTA-Daten, Arrhenius-Regressionen, Frequenz- und Zeitdomänen-Masterkurven, FEA-Prony-Parametern sowie 1D-Spannungs-Dehnungs-Kurven – optimiert für typische **kreidegefüllte 2K-Polyurethan-Systeme**.

Läuft ohne Backend und ohne Internetverbindung direkt in **Firefox** und **Chrome**.

## Funktionen
- **Tab-Ansicht & kompakte Kennwerte:** Abbildung 1 steht direkt unter der Kopfzeile; alle weiteren Ansichten (Abb. 2, Abb. 3, Prony-Tabelle und Abb. 4) lassen sich per Tab durchschalten, während die Modell-Kennwerte kompakt unter dem jeweiligen Diagramm angezeigt werden.
- **Optionaler Dark Mode:** Helles und dunkles Design umschaltbar im Header (inkl. angepasster Plotly-Diagramme und Web-Dokumentation `docs.html`), persistent im Browser gespeichert.
- **Abbildung 1:** Speichermodul $E'$, Verlustmodul $E''$ und Verlustfaktor $\tan\delta$ (Sekundärachse) über der Temperatur mit bis zu **6 auswählbaren Frequenzen (1–50 Hz)** (inkl. 1-Klick-Auswahl **5 Labor: 1, 2, 5, 10, 50 Hz**) und Arrhenius-Frequenzverschiebung.
- **Abbildung 2:** Masterkurve ($E'$, $E''$, $\tan\delta$) in der **Frequenzdomäne** bezogen auf die wählbare Referenztemperatur $T_{\text{ref}}$ (Standard: $23\,^\circ\text{C}$), inkl. Überlagerung der Prony-Approximation, geshifteter Einzelfrequenzen sowie umschaltbarem **Arrhenius-Plot ($\ln f$ über $1000/T_{g,K}$)** zur experimentellen $E_a$-Rückrechnung aus den $\tan\delta$-Maxima.
- **Abbildung 3:** Masterkurve in der **Zeitdomäne** (Relaxationsmodul $E(t)$ aus der Prony-Reihe), inkl. $E_a$-Vergleich und „Kurve merken“-Funktion.
- **Prony-Tabelle:** Automatisch gefittete Prony-Parameter (Standard: 24 Paare mit Langzeit-Relaxationszeiten bis $10^{10}\,\text{s}$, konfigurierbar) per Non-Negative Least Squares (NNLS), inkl. Kopierfunktion für Excel und Abaqus (`*VISCOELASTIC, TIME=PRONY`).
- **Abbildung 4 (Spannung–Dehnung):** 1-dimensionale linear-viskoelastische Spannungs-Dehnungs-Kurve (0–3 % Dehnung) direkt aus den ermittelten Prony-Parametern bei $T_{\text{ref}}$ mit umschaltbarer Dehnrate (`1/s`, `%/s`, `%/min`), „Kurve merken“-Funktion sowie CSV- und PNG-Export.
- **Exporte:** Direkter **CSV-** und **PNG-Download** für alle Abbildungen sowie CSV-Download der Prony-Tabelle.
- **Integrierte Web-Dokumentation:** Kontextbezogene Theorie-Links (`?` / `Theorie ↗`) öffnen direkt das passende englischsprachige Kapitel in [docs.html](docs.html) in einem neuen Tab (zusätzlich als Word-Datei `DMTA_Generator_Materials_Science_Documentation.docx` herunterladbar).
- **Erweitert-Bereich:** Aufklappbare Feineinstellungen für Havriliak-Negami-Asymmetrie $\beta$, Prony-Paar-Anzahl, maximale Relaxationszeit $\tau_{\max}$ (Standard $10^{10}\,\text{s}$), synthetisches Messrauschen, Achsenskalierung und Überlagerungsoptionen.

## Lokal starten (Windows)
1. **Mit lokalem Server (empfohlen):** Doppelklick auf `start_local.bat` – öffnet automatisch `http://localhost:8080`.
2. **Direkt ohne Server:** `index.html` direkt per Doppelklick in Firefox oder Chrome öffnen.

## Deployment auf dem NAS
### Variante A: Direkt über NAS-Webserver (z. B. Synology Web Station / QNAP / Nginx / Apache)
Kopiere die folgenden Dateien/Ordner in einen Unterordner deines NAS-Webverzeichnisses:
- `index.html`, `docs.html`, `DMTA_Generator_Materials_Science_Documentation.docx`
- `css/`
- `js/`
- `vendor/`
- `assets/`

### Variante B: Docker / Container Manager auf dem NAS
Im Projektordner ausführen (oder als Stack im NAS Container Manager importieren):
```bash
docker compose up -d --build
```
Danach erreichbar unter `http://<NAS-IP>:8080`.

## Kostenlos online hosten (GitHub Pages)
1. Neues öffentliches Repository auf GitHub anlegen und Projektdateien hochladen (`.gitignore` schließt interne Dateien automatisch aus; `.nojekyll` aktiviert direktes statisches Hosting).
2. Im Repository unter **Settings → Pages** als Quelle den Branch `main` und den Ordner `/ (root)` wählen und speichern.
3. Nach ca. 30–60 Sekunden ist die App unter `https://<username>.github.io/<repo-name>/` per HTTPS erreichbar.
