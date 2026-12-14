import Link from "next/link";
import { bestTipsRecord, liveRecord, type FixtureRow } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { agentNoteFor } from "@/lib/agent-notes";
import { explainMiss } from "@/model/review";
import { FAMILY_OF, MARKETS, hits, marketLabel, marketsFor, type MarketKey } from "@/model/markets";
import { dayLabel, shortName } from "@/components/ui";

const KEYS = new Set(MARKETS.map((m) => m.key));
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface Row {
  g: FixtureRow;
  market: MarketKey;
  p: number | null;
  ok: boolean;
  reason: string | null;
  green: boolean;
  agent: boolean;
}

/** why a tip was wrong – matching the kind of tip (result, goals, both teams score) */
function missReason(g: FixtureRow, market: MarketKey): string {
  const t = g.hg! + g.ag!;
  switch (FAMILY_OF[market]) {
    case "tore":
      return `${t} ${t === 1 ? "Tor" : "Tore"} gefallen – der Tipp brauchte ${market.startsWith("O") ? "mehr" : "weniger"}.`;
    case "beide":
      return market === "BTTS" ? "Nicht beide Teams haben getroffen." : "Beide Teams haben getroffen.";
    default:
      return explainMiss(g.pred!, g.hg!, g.ag!, { home: g.home_name, away: g.away_name }).reasons[0];
  }
}

function evaluate(g: FixtureRow, market: MarketKey, green: boolean, agent: boolean): Row {
  const ok = hits(market, g.hg!, g.ag!);
  const p = marketsFor(g.pred!).find((m) => m.key === market)?.p ?? null;
  return { g, market, p, ok, reason: ok ? null : missReason(g, market), green, agent };
}

/** both lists for the last 3 days: green = the app's recommendation, agent = the tip the agent confirmed */
function lists(): { green: Row[]; agent: Row[] } {
  const from = localDay(-3);
  const best = new Map(bestTipsRecord().map((t) => [t.id, t]));
  const games = liveRecord().filter((g) => g.day >= from && g.pred && g.hg !== null && g.ag !== null);
  const green: Row[] = [], agent: Row[] = [];
  for (const g of games) {
    const p = g.pred!;
    const note = agentNoteFor(g.id);
    const isGreen = p.confidence.level === "hoch";
    const isAgent = note?.verdict === "ok";
    if (isGreen) green.push(evaluate(g, (p.pick?.label ?? p.tip) as MarketKey, true, isAgent));
    if (isAgent) {
      const noteMarket = note?.market && KEYS.has(note.market as MarketKey) ? (note.market as MarketKey) : null;
      const market = noteMarket ?? best.get(g.id)?.market ?? ((p.pick?.label ?? p.tip) as MarketKey);
      agent.push(evaluate(g, market, isGreen, true));
    }
  }
  return { green, agent };
}

function Score({ label, list, tone }: { label: string; list: Row[]; tone: string }) {
  const ok = list.filter((r) => r.ok).length;
  return (
    <div className="rounded-2xl bg-panel p-3 text-center">
      <p className={`tabular text-2xl font-bold ${tone}`}>{list.length ? pct(ok / list.length) : "–"}</p>
      <p className="text-[11px] text-mute">{label}</p>
      <p className="tabular text-[11px] text-mute">{ok} von {list.length}</p>
    </div>
  );
}

function Block({ title, hint, list }: { title: string; hint: string; list: Row[] }) {
  const days = [...new Set(list.map((r) => r.g.day))].sort().reverse();
  return (
    <section className="overflow-hidden rounded-2xl bg-panel">
      <div className="border-b border-line px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-mute">{hint}</p>
      </div>
      {list.length === 0 && <p className="px-4 py-6 text-center text-sm text-mute">Noch keine beendeten Spiele in den letzten 3 Tagen.</p>}
      {days.map((day) => {
        const sel = list.filter((r) => r.g.day === day).sort((a, b) => a.g.kickoff.localeCompare(b.g.kickoff));
        return (
          <div key={day}>
            <p className="bg-panel2 px-4 py-1.5 text-xs font-semibold text-mute">
              {dayLabel(day)} · {sel.filter((r) => r.ok).length}/{sel.length} richtig
            </p>
            <ul className="divide-y divide-line">
              {sel.map((r) => (
                <li key={r.g.id}>
                  <Link href={`/spiel/${r.g.id}/`} className="block px-4 py-3 hover:bg-panel2">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        {shortName(r.g.home_name)} – {shortName(r.g.away_name)} <b className="tabular">{r.g.hg}:{r.g.ag}</b>
                      </span>
                      <span className={`text-lg ${r.ok ? "text-emerald-400" : "text-rose-400"}`}>{r.ok ? "✓" : "✗"}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-mute">
                      {r.g.league_name} · Tipp: <span className="text-ink">{marketLabel(r.market, shortName(r.g.home_name), shortName(r.g.away_name))}</span>
                      {r.p !== null && <> ({pct(r.p)})</>}
                      {r.green && r.agent && <> · 🟢 + ✅</>}
                    </p>
                    {r.reason && <p className="mt-0.5 text-xs text-rose-300/80">{r.reason}</p>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

export default function SichereTipps() {
  const { green, agent } = lists();
  const both = agent.filter((r) => r.green);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Sichere Tipps – Rückblick</h1>
        <p className="mt-1 text-sm text-mute">
          Haben die sichersten Tipps der letzten 3 Tage gestimmt? Nur Tipps, die vor dem Anpfiff feststanden.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Score label="🟢 Sicherheit hoch" list={green} tone="text-emerald-400" />
        <Score label="✅ Agent bestätigt" list={agent} tone="text-emerald-300" />
        <Score label="🟢 + ✅ beides" list={both} tone="text-ink" />
      </div>

      <Block title="🟢 Sicherheit hoch" hint="Spiele mit grünem Punkt – geprüft wird die Empfehlung der App" list={green} />
      <Block title="✅ Vom Agenten bestätigt" hint="Tipps, die ein Prüf-Agent vor dem Spiel mit ✅ bewertet hat" list={agent} />

      <p className="text-xs text-mute">
        Bei wenigen Spielen schwanken die Prozente stark. Aussagekräftig wird es ab etwa 30 Tipps – die Gesamtzahlen stehen unter „Bilanz“.
      </p>
    </div>
  );
}
