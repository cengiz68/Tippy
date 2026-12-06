import Link from "next/link";
import { backtest, bestTipsFor } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { ConfDot, TeamLogo, dayLabel, shortName, time } from "@/components/ui";
import { FAMILY_LABEL, FAMILY_OF, hits, marketLabel, type Family } from "@/model/markets";
import { oddsFor } from "@/lib/odds";
import { priceFor } from "@/model/odds";
import { AgentNote } from "@/components/agent-note";
import { agentNoteFor } from "@/lib/agent-notes";

const FAMILY_HINT: Record<Family, string> = {
  ergebnis: "1 von 3 Ausgängen",
  doppelt: "2 von 3 Ausgängen",
  tore: "über oder unter 2.5 Tore (beide Teams zusammen)",
  beide: "jedes Team mind. 1 Tor",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export type BestMode = 5 | 7 | "ok";

const TABS: { mode: BestMode; label: string; href: string }[] = [
  { mode: 5, label: "Top 5", href: "/beste-tipps/" },
  { mode: 7, label: "Top 7", href: "/beste-tipps/top7/" },
  { mode: "ok", label: "Nur ✅", href: "/beste-tipps/bestaetigt/" },
];

export function BestTipsView({ mode }: { mode: BestMode }) {
  const today = localDay(0), tomorrow = localDay(1);
  const all = bestTipsFor([today, tomorrow]);
  const top7 = all.filter((t) => t.status === "NS" || t.status === "TBD").slice(0, 7);
  const verdicts = top7.map((t) => agentNoteFor(t.id)?.verdict);
  const rated = verdicts.filter(Boolean).length;
  const count = (v: string) => verdicts.filter((x) => x === v).length;
  const open = mode === "ok" ? top7.filter((_, i) => verdicts[i] === "ok") : top7.slice(0, mode);
  const done = all.filter((t) => !(t.status === "NS" || t.status === "TBD"));
  const combo = open.reduce((a, t) => a * t.tip_score, 1);
  // with agent ratings the 2er-Kombi only uses confirmed tips
  const pair = rated ? top7.filter((_, i) => verdicts[i] === "ok").slice(0, 2) : open.slice(0, 2);
  const pairP = pair.reduce((a, t) => a * t.tip_score, 1);
  const combos = backtest()?.combos as Record<string, { n: number; hit: number }> | undefined;
  const rate = (k: number) => (combos?.[k]?.n ? Math.round((combos[k].hit / combos[k].n) * 100) : null);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Beste Tipps</h1>
        <p className="mt-1 text-sm text-mute">
          Die sichersten Tipps für heute und morgen – gemischt aus Sieg, doppelter Chance, Toren und „beide treffen“.
          Höchstens ein Tipp pro Spiel.
        </p>
      </div>

      <details className="rounded-2xl bg-panel px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Was bedeuten die Zahlen?</summary>
        <ul className="mt-2 space-y-1.5 text-mute">
          <li><b className="text-ink">Berechnet:</b> die Chance, die die App aus Teamstärke, Torbilanz, Heimvorteil usw. ausrechnet.</li>
          <li><b className="text-ink">Bei früheren solchen Tipps eingetroffen:</b> wie oft Tipps mit ähnlicher berechneter Chance bei vergangenen, echten Spielen wirklich gestimmt haben.</li>
          <li><b className="text-ink">Grosse Zahl rechts:</b> die Mischung aus beidem – die ehrlichste Schätzung. Danach ist die Liste sortiert.</li>
          <li><b className="text-ink">✅ ⚠️ ❌ Agent:</b> Ein Claude-Agent prüft die Tipps vor dem Spiel auf Verletzungen, Sperren und Aufstellungen. Die Bewertung wird nur angezeigt, die Liste ändert sie nicht.</li>
          <li><b className="text-ink">Doppelte Chance:</b> zwei Ausgänge gleichzeitig, z. B. 1X = Heimteam gewinnt oder Unentschieden.</li>
        </ul>
      </details>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.label} href={t.href}
            className={`rounded-full px-5 py-1.5 text-sm font-semibold ${t.mode === mode ? "bg-ink text-bg" : "bg-panel text-mute hover:text-ink"}`}>
            {t.label}
          </Link>
        ))}
      </div>

      {rated > 0 && (
        <p className="text-xs text-mute">
          Agenten-Prüfung der Top 7: <b className="text-emerald-300">{count("ok")} ✅</b> · <b className="text-amber-200">{count("warn")} ⚠️</b> ·{" "}
          <b className="text-rose-300">{count("no")} ❌</b>{count("unknown") > 0 && <> · {count("unknown")} ❔</>}
          {rated < top7.length && <> · {top7.length - rated} noch ungeprüft</>}
        </p>
      )}
      {mode === "ok" && rated === 0 && (
        <p className="rounded-2xl bg-panel p-4 text-sm text-mute">Die Agenten haben die aktuellen Tipps noch nicht geprüft.</p>
      )}

      {open.length === 0 && <p className="rounded-2xl bg-panel p-8 text-center text-mute">Heute und morgen gibt es keine passenden Spiele mehr.</p>}

      <ol className="space-y-3">
        {open.map((t, i) => (
          <li key={t.id}>
            <Link href={`/spiel/${t.id}/`} className="flex items-center gap-4 rounded-2xl bg-panel p-4 hover:bg-panel2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-panel2 text-sm font-bold text-mute">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-mute">
                  {t.day === today ? "Heute" : t.day === tomorrow ? "Morgen" : dayLabel(t.day)} {time(t.kickoff)} · {t.league_name}
                </p>
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm">
                  {t.home_logo && <TeamLogo src={t.home_logo} name={t.home_name} size={16} />}
                  <span className="truncate">{shortName(t.home_name)} – {shortName(t.away_name)}</span>
                  {t.away_logo && <TeamLogo src={t.away_logo} name={t.away_name} size={16} />}
                </p>
                <p className="mt-1.5 font-semibold leading-snug">{marketLabel(t.market, shortName(t.home_name), shortName(t.away_name))}</p>
                <p className="mt-0.5 text-[11px] text-mute">
                  {FAMILY_LABEL[FAMILY_OF[t.market]]} = {FAMILY_HINT[FAMILY_OF[t.market]]} · berechnet {pct(t.tip_p)}
                  {t.tip_measured !== null && <> · bei früheren solchen Tipps eingetroffen: {pct(t.tip_measured)}</>}
                </p>
                {(() => {
                  const o = oddsFor(t.id);
                  const q = o ? priceFor(t.market, o) : null;
                  return q ? (
                    <p className="mt-1 text-[11px] text-amber-200/90">
                      Quote ca. {q.toFixed(2)} → aus 10 Fr. werden {(10 * Number(q.toFixed(2))).toFixed(2)} Fr.
                    </p>
                  ) : null;
                })()}
                <AgentNote fixtureId={t.id} market={t.market} compact />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="tabular text-2xl font-bold leading-none">{pct(t.tip_score)}</span>
                <span className="text-[10px] uppercase tracking-wide text-mute">Chance</span>
                {t.pred && <ConfDot level={t.pred.confidence.level} />}
              </div>
            </Link>
          </li>
        ))}
      </ol>

      {pair.length === 2 && (
        <section className="rounded-2xl bg-emerald-500/10 p-4 ring-1 ring-emerald-500/30">
          <h2 className="font-semibold">Sicherste 2er-Kombi{rated > 0 && " (✅ bestätigt)"}</h2>
          <p className="mt-1 text-sm">
            {pair.map((t) => shortName(t.home_name)).join(" + ")}: <b className="tabular">{pct(pairP)}</b> Chance, dass beide Tipps stimmen.
          </p>
          {rate(2) !== null && (
            <p className="mt-1 text-xs text-mute">
              Früher war die beste 2er-Kombi eines Tages zu {rate(2)}% komplett richtig, die 3er zu {rate(3)}%, die 5er nur zu {rate(5)}%.
              Mehr als 2 Tipps zu kombinieren lohnt sich kaum.
            </p>
          )}
        </section>
      )}

      {open.length > 2 && (
        <p className="rounded-2xl bg-panel p-4 text-sm text-mute">
          Jeder Tipp einzeln ist ziemlich sicher – <b className="text-ink">alle {open.length} zusammen</b> (Kombi) stimmen aber nur mit etwa{" "}
          <b className="tabular text-ink">{pct(combo)}</b>. Je mehr Tipps man kombiniert, desto wahrscheinlicher geht einer daneben.
        </p>
      )}

      {done.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-mute">Heute schon gespielt</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">
            {done.map((t) => {
              const finished = ["FT", "AET", "PEN"].includes(t.status) && t.hg !== null;
              const ok = finished ? hits(t.market, t.hg!, t.ag!) : null;
              return (
                <li key={t.id}>
                  <Link href={`/spiel/${t.id}/`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-panel2">
                    <span className="min-w-0">
                      <span className="block truncate">{shortName(t.home_name)} – {shortName(t.away_name)} {finished && <b className="tabular">{t.hg}:{t.ag}</b>}</span>
                      <span className="block truncate text-xs text-mute">{marketLabel(t.market, shortName(t.home_name), shortName(t.away_name))} · {pct(t.tip_score)}</span>
                    </span>
                    <span className={ok === null ? "text-xs text-mute" : ok ? "text-emerald-400" : "text-rose-400"}>{ok === null ? "läuft" : ok ? "✓" : "✗"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-mute">
        Die Prozente sind ehrlich geprüft: Jede Woche misst die App, wie oft solche Tipps bei vergangenen Spielen wirklich eingetroffen sind, und
        korrigiert die Modell-Prozente damit. Die Liste wird alle 2 Stunden neu berechnet; sobald ein Spiel läuft, bleibt sein Tipp stehen.
      </p>
    </div>
  );
}
