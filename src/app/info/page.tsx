export default function Info() {
  const Item = ({ t, children }: { t: string; children: React.ReactNode }) => (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="mb-2 font-semibold">{t}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-mute">{children}</div>
    </section>
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">So rechnet Tippwert</h1>
      <Item t="1 · Teamstärke (Elo)">
        <p>Jedes Team hat eine Stärke-Zahl. Nach jedem Spiel gewinnt der Sieger Punkte vom Verlierer – mehr bei einer Überraschung oder einem hohen Sieg. Vereine und Nationalteams haben getrennte Tabellen; Länderspiele zählen je nach Wichtigkeit (Freundschaftsspiel &lt; Qualifikation &lt; Turnier).</p>
      </Item>
      <Item t="2 · Erwartete Tore (Poisson / Dixon-Coles)">
        <p>Aus geschossenen und kassierten Toren (neue Spiele zählen mehr) und der Elo-Differenz inkl. Heimvorteil schätzt das Modell, wie viele Tore jedes Team erwartet. Daraus ergibt sich die Wahrscheinlichkeit jedes Resultats – und damit Sieg, Remis, Niederlage, Über/Unter 2.5 und „beide treffen“.</p>
      </Item>
      <Item t="3 · Anpassungen">
        <p><b className="text-ink">Direkte Duelle</b> wirken schwach. <b className="text-ink">Verletzte & Sperren</b> senken die Torerwartung – gewichtet nach Einsatzminuten und Scorerpunkten des Spielers. <b className="text-ink">Form der Top-Spieler</b> vergleicht die Ratings der Stammspieler. (Verletzte & Spielerform brauchen den API-Football-Pro-Plan.)</p>
        <p>Die kurzfristige Mannschaftsform wird angezeigt, im Backtest brachte sie aber zusätzlich zum Elo keinen Vorteil – deshalb verändert sie die Prozente nicht.</p>
      </Item>
      <Item t="Tore">
        <p>Aus den erwarteten Toren beider Teams berechnet Tippwert, wie wahrscheinlich 0, 1, 2, 3, 4 oder 5+ Tore sind – daraus Über/Unter 1.5, 2.5 und 3.5. Grundlage sind die Torbilanz (neue Spiele zählen mehr), die Heim-/Auswärtsstärke und der aktuelle Tortrend der letzten 6 Spiele. Die Top-Torschützen werden angezeigt, verändern die Prozente aber nicht, weil unbekannt ist, ob sie spielen.</p>
      </Item>
      <Item t="Tipp-Empfehlung">
        <p>Ist ein Ausgang klar (ab 45 %), empfiehlt Tippwert diesen. Ist das Spiel offen, empfiehlt es die doppelte Chance (z. B. 1X = Heimsieg oder Unentschieden). Liegt Unentschieden fast gleichauf vorne, wird X empfohlen.</p>
      </Item>
      <Item t="Quoten der Wettanbieter">
        <p>Sind Quoten vorhanden (einmal täglich von the-odds-api.com), mischt Tippwert sie mit der eigenen Rechnung. Die Quoten enthalten Wissen, das die Gratis-Daten nicht haben – etwa Verletzte und Aufstellungen. Wie stark sie zählen, lernt die App wöchentlich an den eigenen Tipps. Auf der Spielseite siehst du die Quoten und ob die App anders denkt als die Wettanbieter.</p>
      </Item>
      <Item t="Sichere Tipps – Rückblick">
        <p>Die Seite „Sichere Tipps“ prüft nur die sichersten Tipps der letzten 3 Tage: Spiele mit grünem Punkt (Sicherheit hoch) und Tipps, die ein Prüf-Agent vor dem Spiel mit ✅ bestätigt hat – mit Resultat und ✓ / ✗.</p>
      </Item>
      <Item t="So tippst du am sichersten">
        <p>Aus tausenden vergangenen Spielen: Am sichersten ist „Favorit verliert nicht“ (doppelte Chance), wenn die App mindestens 90 % sagt – das stimmte in über 90 % der Fälle. Kombiniere höchstens 2 Tipps: 2er-Kombis waren meist richtig, 5er-Kombis gingen mehr als die Hälfte der Zeit daneben. Siegtipps in der Premier League sind am unberechenbarsten, Champions League, LaLiga und Serie A am besten vorhersagbar (siehe „Bilanz“). Wichtig: Sichere Tipps haben bei Wettanbietern sehr kleine Quoten – ein Fehltipp frisst den Gewinn vieler richtiger.</p>
      </Item>
      <Item t="Beste Tipps (Top 5 / Top 7)">
        <p>Für jedes Spiel von heute und morgen rechnet Tippwert alle Tipp-Arten durch (Sieg, Unentschieden, doppelte Chance, Über/Unter 2.5 Tore, beide treffen ja/nein) und wählt die 7 sichersten – höchstens einen pro Spiel und höchstens drei derselben Art. „Top 5“ zeigt die ersten 5, „Top 7“ alle. Prüf-Agenten können jeden Tipp mit ✅ / ⚠️ / ❌ bewerten; „Nur ✅“ zeigt nur bestätigte Tipps. Die Prozente werden mit der gemessenen Trefferquote ähnlicher Tipps aus vergangenen Spielen korrigiert.</p>
      </Item>
      <Item t="4 · Sicherheitsfaktor">
        <p>„Hoch“ gibt es erst ab der Favoriten-Chance, ab der früher mindestens 65 % der Tipps richtig waren (wird wöchentlich neu gemessen). Kombiniert, wie klar der Favorit ist, wie viele Spieldaten es zu beiden Teams gibt und ob Infos zu Ausfällen vorliegen. Er ist auf 95 begrenzt: Im Fussball gibt es keine sicheren Tipps.</p>
      </Item>
      <Item t="5 · Aus Fehlern lernen">
        <p>Die Teamstärken ändern sich nach jedem Resultat. Zusätzlich lernt das Modell jede Woche aus seinen Fehlern: Nach jedem Spiel steht auf der Spielseite, warum der Tipp richtig oder falsch war; die Seite „Bilanz“ zählt die Fehlerarten. Es stellt seine Gewichte an den Spielen der letzten 18 Monate neu ein und prüft sie an den letzten 6 Monaten. Dabei zählen Fehler bei Sieg/Remis/Niederlage und bei der Anzahl Tore. Eine neue Einstellung wird nur übernommen, wenn sie dort besser tippt. Neue Faktoren (Heim-/Auswärtsstärke, Tortrend, Müdigkeit) schaltet das Lernen nur ein, wenn sie helfen. So wird es nicht schlechter, sondern höchstens besser. Ergebnisse siehe „Bilanz“.</p>
      </Item>
      <Item t="Datenquellen">
        <p>Spielplan & Resultate: football-data.org (Top 5 Ligen, Champions League, WM/EM) und API-Football (Europa League, Nations League, Verletzte – falls verfügbar). Vereins-Historie: openfootball (football.json). Länderspiele: martj42/international_results.</p>
      </Item>
    </div>
  );
}
