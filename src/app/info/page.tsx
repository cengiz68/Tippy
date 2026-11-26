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
      <Item t="4 · Sicherheitsfaktor">
        <p>Kombiniert, wie klar der Favorit ist, wie viele Spieldaten es zu beiden Teams gibt und ob Infos zu Ausfällen vorliegen. Er ist auf 95 begrenzt: Im Fussball gibt es keine sicheren Tipps.</p>
      </Item>
      <Item t="5 · Aus Fehlern lernen">
        <p>Die Teamstärken ändern sich nach jedem Resultat. Zusätzlich lernt das Modell jede Woche aus seinen Fehlern: Es stellt seine Gewichte an den Spielen der letzten 18 Monate neu ein und prüft sie an den letzten 6 Monaten. Eine neue Einstellung wird nur übernommen, wenn sie dort besser tippt. So wird es nicht schlechter, sondern höchstens besser. Ergebnisse siehe „Bilanz“.</p>
      </Item>
      <Item t="Datenquellen">
        <p>Spielplan & Resultate: football-data.org (Top 5 Ligen, Champions League, WM/EM) und API-Football (Europa League, Nations League, Verletzte – falls verfügbar). Vereins-Historie: openfootball (football.json). Länderspiele: martj42/international_results.</p>
      </Item>
    </div>
  );
}
