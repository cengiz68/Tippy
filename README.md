# Tippwert – Fussball-Prognosen

Web-App, die für die Spiele der Top 5 Ligen, der Champions und Europa League und für Länderspiele (WM, EM, Nations League, Qualifikationen) Wahrscheinlichkeiten berechnet: Sieg, Remis, Niederlage, Resultate, Über/Unter 2.5, beide treffen. Dazu gibt es einen **Sicherheitsfaktor**.

> Es gibt keine sicheren Tipps. Im Backtest lagen Tipps mit „Sicherheit hoch“ bei Vereinen in rund 66 % und bei Länderspielen in rund 73 % der Fälle richtig.

## Start

```bash
npm install
npm run sync      # Historie laden, Spiele von API-Football holen, Prognosen rechnen
npm run backtest  # optional: Modell an echten Spielen prüfen und Parameter einstellen (ca. 1 Min.)
npm run build     # statische Seite in out/
```

## Online (GitHub Pages)

Der Workflow `.github/workflows/update.yml` läuft **alle 2 Stunden**. Er holt neue Daten, rechnet die Prognosen neu und veröffentlicht die Seite auf GitHub Pages.
Schlüssel als Repository-Secrets hinterlegen (Settings → Secrets and variables → Actions):
- `FOOTBALL_DATA_KEY` – football-data.org (gratis): Top 5 Ligen, Champions League, WM/EM, aktuelle Resultate
- `API_FOOTBALL_KEY` – optional, API-Football: Europa League, Nations League, Verletzte
- `ODDS_API_KEY` – optional, the-odds-api.com (gratis, 500 Credits/Monat): Quoten der Wettanbieter, einmal täglich
Ohne Schlüssel läuft die Seite mit openfootball-Ersatzdaten.

## Konfiguration (Umgebungsvariablen)

| Variable | Zweck |
|---|---|
| `FOOTBALL_DATA_KEY` | Schlüssel von football-data.org (Hauptquelle) |
| `API_FOOTBALL_KEY` | Schlüssel von dashboard.api-football.com. In der Claude-Cloud wird er automatisch vom Proxy eingesetzt. |
| `API_DAILY_LIMIT` | Abfragen pro Tag (Standard 100 = Gratis-Plan) |
| `NEXT_PUBLIC_BASE_PATH` | Unterpfad für GitHub Pages, z. B. `/tippwert` |
| `TIPPWERT_EXTRA_LEAGUES` | Zusätzliche API-Football-Liga-IDs, z. B. `848` für die Conference League |

**Gratis-Plan:** Er liefert nur die Spiele von gestern, heute und morgen. Verletzte, Spielerform und die Rückfüllung ganzer Saisons gibt es erst ab dem Pro-Plan. Der Code nutzt diese Daten automatisch, sobald der Plan sie freigibt.
Ist API-Football nicht erreichbar, nimmt die App den Ligaspielplan von openfootball als Ersatz.

## Seite „Beste Tipps“ (Top 5 / Top 7)

Die 7 sichersten Tipps für heute und morgen (Ansicht Top 5, Top 7 oder nur von den Agenten ✅ bestätigte), gemischt aus allen Tipp-Arten (Sieg/Remis, doppelte Chance, Über/Unter, beide treffen). Es gibt höchstens einen Tipp pro Spiel und höchstens drei derselben Art. Die Prozente werden mit der wöchentlich gemessenen Trefferquote (`data/market-calibration.json`) korrigiert.

## Modell

1. **Elo** pro Team. Vereine und Nationalteams werden getrennt geführt, der K-Faktor hängt vom Wettbewerb ab.
2. **Dixon-Coles-Poisson** aus Torbilanz (zeitgewichtet) und Elo-Differenz → Resultat-Matrix.
3. **Anpassungen:** direkte Duelle, Verletzte und Sperren (gewichtet nach Minuten und Scorerpunkten), Rating der Stammspieler.
4. **Sicherheitsfaktor:** Klarheit des Favoriten, Datenmenge, Aktualität der Daten, Infos zu Ausfällen.
5. **Backtest:** Die Parameter werden an der Saison 2024/25 eingestellt und an 2025/26 und später geprüft (`data/backtest.json`, Seite „Bilanz“).

Datenquellen: API-Football, openfootball/football.json und martj42/international_results.

## Tests

```bash
npm test
```
