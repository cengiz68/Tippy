import { backtest, bestTipsRecord, learnLog, liveRecord } from "@/lib/queries";
import { FAMILY_LABEL, FAMILY_OF, hits } from "@/model/markets";
import { agentNoteFor } from "@/lib/agent-notes";
import { MatchRow, Panel } from "@/components/ui";
import { explainMiss } from "@/model/review";
import type { FixtureRow } from "@/lib/queries";

const f = (x: number) => `${Math.round(x * 100)}%`;

function Stats({ title, r }: { title: string; r: any }) {
  const hoch = r.model.byLevel.hoch;
  return (
    <section className="rounded-2xl bg-panel p-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-4 text-xs text-mute">{r.model.n} echte Spiele, die das Modell vorher nicht kannte</p>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-2xl font-bold">{f(r.model.accuracy)}</p><p className="text-xs text-mute">aller Tipps richtig</p></div>
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-2xl font-bold text-emerald-400">{f(hoch.hit / hoch.n)}</p><p className="text-xs text-mute">bei Sicherheit hoch</p></div>
      </div>
      <h3 className="mt-5 text-sm font-semibold">Stimmen die Prozente?</h3>
      <p className="mb-2 text-xs text-mute">Links: wie sicher der Tipp war · rechts: wie oft er eingetroffen ist</p>
      <div className="space-y-1.5">
        {r.model.calibration.filter((c: any) => c.n >= 20).map((c: any) => (
          <div key={c.bucket} className="flex items-center gap-3 text-xs">
            <span className="w-16 whitespace-nowrap tabular text-mute">{c.bucket}</span>
            <div className="h-2 flex-1 rounded-full bg-panel2"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${c.actual * 100}%` }} /></div>
            <span className="w-10 tabular text-right">{f(c.actual)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Learning() {
  const log = learnLog().slice().reverse().slice(0, 12);
  const d = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
  return (
    <section className="rounded-2xl bg-panel p-5">
      <h2 className="font-semibold">Lernverlauf</h2>
      <p className="mb-4 mt-1 text-sm text-mute">
        Jede Woche schaut sich das Modell seine Fehler an und probiert bessere Einstellungen. Übernommen werden sie nur,
        wenn sie bei Spielen, die es beim Lernen nicht gesehen hat, besser tippen.
      </p>
      {log.length === 0 ? (
        <p className="text-sm text-mute">Noch kein Lerndurchgang.</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {log.map((e, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span className="text-mute">
                <span className="tabular">{d(e.date)}</span> · {e.kind === "club" ? "Vereine" : e.kind === "nat" ? "Länderspiele" : "Gewicht der Quoten"}
              </span>
              <span className="tabular">
                {f(e.current.accuracy)} → {f(e.candidate.accuracy)}{" "}
                <span className={e.adopted ? "text-emerald-400" : "text-mute"}>{e.adopted ? "übernommen" : "behalten"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Analysis({ games }: { games: FixtureRow[] }) {
  const rows = games.map((g) => ({ g, r: explainMiss(g.pred!, g.hg!, g.ag!, { home: g.home_name, away: g.away_name }) }));
  const n = rows.length;
  const tipHits = rows.filter((x) => x.r.correct).length;
  const pickHits = rows.filter((x) => x.r.pickCorrect).length;
  const expected = rows.reduce((s, x) => s + Math.max(x.g.pred!.probs.home, x.g.pred!.probs.draw, x.g.pred!.probs.away), 0);
  const ou = rows.filter((x) => x.r.overUnderCorrect).length;
  const kinds = [
    ["remis-verpasst", "Unentschieden nicht erwartet"],
    ["favorit-verloren", "Überraschung – Aussenseiter gewann"],
    ["knapp", "Knappes Spiel, anderer Sieger"],
  ] as const;
  const leagues = [...new Set(rows.map((x) => x.g.league_name))].map((l) => {
    const sel = rows.filter((x) => x.g.league_name === l);
    return { l, n: sel.length, hit: sel.filter((x) => x.r.pickCorrect).length };
  }).sort((a, b) => b.n - a.n);
  return (
    <section className="rounded-2xl bg-panel p-5">
      <h2 className="font-semibold">Fehleranalyse</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-xl font-bold">{pickHits}/{n}</p><p className="text-[11px] text-mute">Empfehlung richtig</p></div>
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-xl font-bold">{tipHits}/{n}</p><p className="text-[11px] text-mute">Einzeltipp 1/X/2 richtig</p></div>
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-xl font-bold">{expected.toFixed(1)}</p><p className="text-[11px] text-mute">Treffer laut Modell erwartet</p></div>
        <div className="rounded-xl bg-panel2 p-3"><p className="tabular text-xl font-bold">{ou}/{n}</p><p className="text-[11px] text-mute">Über/Unter 2.5 richtig</p></div>
      </div>
      <p className="mt-3 text-sm text-mute">
        {n < 30
          ? `Erst ${n} Spiele – zu wenig für ein Urteil. Erwartet waren ${expected.toFixed(1)} Treffer, eingetroffen ${tipHits}. Ab etwa 30 Spielen wird die Bilanz aussagekräftig.`
          : tipHits < expected - 1.5
          ? "Weniger Treffer als das Modell selbst erwartet hat. Bei wenigen Spielen ist das oft Pech – wenn es so bleibt, korrigiert das wöchentliche Lernen."
          : tipHits > expected + 1.5
            ? "Mehr Treffer als erwartet – auch das kann Glück sein."
            : "Treffer etwa so viele wie erwartet – die Prozente stimmen."}
      </p>
      <h3 className="mb-2 mt-4 text-sm font-semibold">Warum lag der Einzeltipp daneben?</h3>
      <ul className="space-y-1 text-sm">
        {kinds.map(([k, label]) => (
          <li key={k} className="flex justify-between gap-3"><span className="text-mute">{label}</span><span className="tabular">{rows.filter((x) => x.r.kind === k).length}</span></li>
        ))}
      </ul>
      {leagues.length > 1 && (
        <>
          <h3 className="mb-2 mt-4 text-sm font-semibold">Nach Liga (Empfehlung)</h3>
          <ul className="space-y-1 text-sm">
            {leagues.map((x) => (
              <li key={x.l} className="flex justify-between gap-3"><span className="text-mute">{x.l}</span><span className="tabular">{x.hit}/{x.n}</span></li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function BestRecord() {
  const rows = bestTipsRecord().map((t) => ({ t, ok: hits(t.market, t.hg!, t.ag!) }));
  if (!rows.length) return null;
  const n = rows.length, ok = rows.filter((x) => x.ok).length;
  const expected = rows.reduce((a, x) => a + x.t.tip_score, 0);
  const fams = [...new Set(rows.map((x) => FAMILY_OF[x.t.market]))];
  const share = (sel: typeof rows) => (sel.length ? `${sel.filter((x) => x.ok).length}/${sel.length} (${f(sel.filter((x) => x.ok).length / sel.length)})` : "–");
  const withAgent = rows.map((x) => ({ ...x, v: agentNoteFor(x.t.id)?.verdict }));
  const groups: [string, typeof rows][] = [
    ["Rang 1–5", rows.filter((x) => (x.t.tip_rank ?? 1) <= 5)],
    ["Rang 6–7", rows.filter((x) => (x.t.tip_rank ?? 1) > 5)],
    ["Agent ✅ bestätigt", withAgent.filter((x) => x.v === "ok")],
    ["Agent ⚠️ / ❌", withAgent.filter((x) => x.v === "warn" || x.v === "no")],
  ];
  return (
    <section className="rounded-2xl bg-panel p-5">
      <h2 className="font-semibold">Beste Tipps – Bilanz</h2>
      <p className="mt-1 text-sm"><b className="tabular text-xl">{ok} von {n}</b> richtig ({f(ok / n)}) · erwartet waren {expected.toFixed(1)}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {groups.filter(([, sel]) => sel.length).map(([label, sel]) => (
          <li key={label} className="flex justify-between gap-3"><span className="text-mute">{label}</span><span className="tabular">{share(sel)}</span></li>
        ))}
      </ul>
      <h3 className="mb-1 mt-3 text-xs font-semibold text-mute">Nach Tipp-Art</h3>
      <ul className="space-y-1 text-sm">
        {fams.map((fam) => {
          const sel = rows.filter((x) => FAMILY_OF[x.t.market] === fam);
          return <li key={fam} className="flex justify-between gap-3"><span className="text-mute">{FAMILY_LABEL[fam]}</span><span className="tabular">{sel.filter((x) => x.ok).length}/{sel.length}</span></li>;
        })}
      </ul>
    </section>
  );
}

const COMP_NAME: Record<string, string> = {
  CL: "Champions League", PL: "Premier League", LL: "LaLiga", BL: "Bundesliga", SA: "Serie A", L1: "Ligue 1", nat: "Länderspiele",
};

function Leagues({ byComp }: { byComp: Record<string, any> }) {
  const rows = Object.entries(byComp)
    .map(([c, v]) => ({ c, fav: v.favourite.n ? v.favourite.hit / v.favourite.n : 0, favN: v.favourite.n, dc: v.doubleChance.n ? v.doubleChance.hit / v.doubleChance.n : 0 }))
    .sort((a, b) => b.fav - a.fav);
  return (
    <section className="rounded-2xl bg-panel p-5">
      <h2 className="font-semibold">Wie gut tippt die App pro Liga?</h2>
      <p className="mb-3 mt-1 text-xs text-mute">Gemessen an echten Spielen der letzten 2 Jahre</p>
      <table className="w-full text-sm tabular">
        <thead className="text-left text-xs text-mute">
          <tr><th className="py-1 font-normal">Wettbewerb</th><th className="text-right font-normal">Siegtipp ab 60 %</th><th className="text-right font-normal">Doppelte Chance ab 85 %</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.c} className="border-t border-line">
              <td className="py-1.5">{COMP_NAME[r.c] ?? r.c}</td>
              <td className={`text-right ${r.fav < 0.65 ? "text-amber-300" : r.fav >= 0.75 ? "text-emerald-400" : ""}`}>{f(r.fav)}</td>
              <td className="text-right">{f(r.dc)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function Bilanz() {
  const bt = backtest();
  const live = liveRecord();
  const hits = live.filter((x) => (x.pred?.pick?.label ?? x.pred?.tip ?? "").includes(x.hg! > x.ag! ? "1" : x.hg === x.ag ? "X" : "2")).length;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Bilanz</h1>
      <section className="rounded-2xl bg-panel p-5">
        <h2 className="font-semibold">Seit Start der App</h2>
        {live.length === 0 ? (
          <p className="mt-1 text-sm text-mute">Noch keine beendeten Spiele. Die Bilanz füllt sich automatisch.</p>
        ) : (
          <p className="mt-1 text-sm"><b className="tabular text-xl">{hits} von {live.length}</b> Empfehlungen richtig ({f(hits / live.length)})</p>
        )}
      </section>
      <BestRecord />
      {live.length > 0 && <Analysis games={live} />}
      {live.length > 0 && <Panel title="Letzte Spiele">{live.slice(0, 15).map((x) => <MatchRow key={x.id} f={x} showDate />)}</Panel>}
      {bt?.marketCompare?.n >= 10 && (
        <section className="rounded-2xl bg-panel p-5">
          <h2 className="font-semibold">App gegen Wettanbieter</h2>
          <p className="mb-3 mt-1 text-xs text-mute">{bt.marketCompare.n} Spiele mit Quoten vor Anpfiff · Einzeltipp 1/X/2 richtig</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Nur App", bt.marketCompare.app], ["Nur Quoten", bt.marketCompare.market], ["Mischung", bt.marketCompare.mix]].map(([l, v]) => (
              <div key={l as string} className="rounded-xl bg-panel2 p-3"><p className="tabular text-xl font-bold">{f(v as number)}</p><p className="text-[11px] text-mute">{l as string}</p></div>
            ))}
          </div>
          <p className="mt-2 text-xs text-mute">Die Quoten zählen aktuell zu {Math.round(bt.marketCompare.weight * 100)} % – das Gewicht lernt die App wöchentlich.</p>
        </section>
      )}
      {bt?.byComp && <Leagues byComp={bt.byComp} />}
      <Learning />
      {bt && <Stats title="Test an Vereinsspielen (letzte 6 Monate)" r={bt.club} />}
      {bt && <Stats title="Test an Länderspielen (letzte 6 Monate)" r={bt.nat} />}
    </div>
  );
}
