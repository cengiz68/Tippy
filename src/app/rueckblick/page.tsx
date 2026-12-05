import Link from "next/link";
import { bestTipsRecord, liveRecord } from "@/lib/queries";
import { explainMiss } from "@/model/review";
import { hits, marketLabel } from "@/model/markets";
import { dayLabel, shortName } from "@/components/ui";
import { agentNoteFor } from "@/lib/agent-notes";

const AGENT_ICON = { ok: "✅", warn: "⚠️", no: "❌", unknown: "❔" } as const;

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export default function Rueckblick() {
  const games = liveRecord();
  const best = new Map(bestTipsRecord().map((t) => [t.id, t]));
  const days = [...new Set(games.map((g) => g.day))].sort().reverse().slice(0, 14);

  const all = games.map((g) => explainMiss(g.pred!, g.hg!, g.ag!, { home: g.home_name, away: g.away_name }));
  const totalPick = all.filter((r) => r.pickCorrect).length;
  const bestAll = [...best.values()];
  const bestHit = bestAll.filter((t) => hits(t.market, t.hg!, t.ag!)).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Rückblick</h1>
        <p className="mt-1 text-sm text-mute">Wie lagen die Tipps der letzten Tage? Nur Tipps, die vor dem Anpfiff feststanden.</p>
      </div>

      {games.length === 0 ? (
        <p className="rounded-2xl bg-panel p-8 text-center text-mute">Noch keine beendeten Spiele mit Tipp.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-panel p-4"><p className="tabular text-2xl font-bold">{pct(totalPick, games.length)}</p><p className="text-xs text-mute">Empfehlungen richtig ({totalPick}/{games.length})</p></div>
          <div className="rounded-2xl bg-panel p-4"><p className="tabular text-2xl font-bold text-emerald-400">{pct(bestHit, bestAll.length)}</p><p className="text-xs text-mute">Beste Tipps richtig ({bestHit}/{bestAll.length})</p></div>
        </div>
      )}

      {days.map((day) => {
        const list = games.filter((g) => g.day === day).sort((a, b) => a.kickoff.localeCompare(b.kickoff));
        const reviews = list.map((g) => ({ g, r: explainMiss(g.pred!, g.hg!, g.ag!, { home: g.home_name, away: g.away_name }) }));
        const ok = reviews.filter((x) => x.r.pickCorrect).length;
        const ou = reviews.filter((x) => x.r.overUnderCorrect).length;
        const dayBest = list.map((g) => best.get(g.id)).filter(Boolean);
        const dayBestOk = dayBest.filter((t) => hits(t!.market, t!.hg!, t!.ag!)).length;
        return (
          <section key={day} className="overflow-hidden rounded-2xl bg-panel">
            <div className="border-b border-line px-4 py-3">
              <h2 className="font-semibold">{dayLabel(day)}</h2>
              <p className="mt-0.5 text-xs text-mute">
                Empfehlungen {ok}/{list.length} · Über/Unter 2.5 {ou}/{list.length}
                {dayBest.length > 0 && <> · Beste Tipps {dayBestOk}/{dayBest.length}</>}
              </p>
            </div>
            <ul className="divide-y divide-line">
              {reviews.map(({ g, r }) => {
                const bt = best.get(g.id);
                const btOk = bt ? hits(bt.market, g.hg!, g.ag!) : null;
                return (
                  <li key={g.id}>
                    <Link href={`/spiel/${g.id}/`} className="block px-4 py-3 hover:bg-panel2">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{shortName(g.home_name)} – {shortName(g.away_name)} <b className="tabular">{g.hg}:{g.ag}</b></span>
                        <span className={r.pickCorrect ? "text-emerald-400" : "text-rose-400"}>{r.pickCorrect ? "✓" : "✗"}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-mute">{r.reasons[0]}</p>
                      {bt && (
                        <p className={`mt-0.5 text-xs ${btOk ? "text-emerald-400" : "text-rose-400"}`}>
                          ★ Beste Tipps (Rang {bt.tip_rank}): {marketLabel(bt.market, shortName(g.home_name), shortName(g.away_name))} {btOk ? "✓" : "✗"}
                          {(() => {
                            const v = agentNoteFor(g.id)?.verdict;
                            return v ? <span className="text-mute"> · Agent {AGENT_ICON[v]}</span> : null;
                          })()}
                        </p>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
