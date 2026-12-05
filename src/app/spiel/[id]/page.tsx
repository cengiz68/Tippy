import Link from "next/link";
import { absencesFor, allFixtureIds, backtest, fixture, fixtureKeys, scorersFor, teamGoalsThisSeason, teamLabel } from "@/lib/queries";
import { explainMiss } from "@/model/review";
import { COMP_BY_ID } from "@/lib/competitions";
import { oddsFor } from "@/lib/odds";
import { AgentNote } from "@/components/agent-note";
import { ConfDot, TeamLogo, pct, tipLabel } from "@/components/ui";
import type { FormEntry } from "@/model/types";

export const dynamicParams = false;

export function generateStaticParams() {
  const ids = allFixtureIds();
  return (ids.length ? ids : [0]).map((id) => ({ id: String(id) }));
}

const RES = { S: "bg-emerald-500", U: "bg-slate-500", N: "bg-rose-500" };

function Form({ form }: { form: FormEntry[] }) {
  return (
    <div className="flex gap-1">
      {form.slice(0, 5).reverse().map((g, i) => (
        <span key={i} title={`${g.gf}:${g.ga} ${g.home ? "vs" : "@"} ${teamLabel(g.opp)}`}
          className={`grid h-6 w-6 place-items-center rounded text-[11px] font-bold text-bg ${RES[g.result]}`}>{g.result}</span>
      ))}
    </div>
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-panel2 p-3">
      <p className="text-xs text-mute">{label}</p>
      <p className="tabular font-semibold">{value}</p>
    </div>
  );
}

const shortLabel = (n: string) => n.replace(/\b(FC|CF|AC|AS|SC|SV|AFC)\b/g, "").trim();

export default async function Spiel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = fixture(Number(id));
  if (!f) return <p className="text-mute">Spiel nicht gefunden.</p>;
  const p = f.pred;
  const abs = absencesFor(f.id);
  const kickoff = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(f.kickoff));
  const pickLabel = p?.pick?.label ?? p?.tip ?? "";
  const pickP = p?.pick?.p ?? (p ? Math.max(p.probs.home, p.probs.draw, p.probs.away) : 0);
  const finished = ["FT", "AET", "PEN"].includes(f.status) && f.hg !== null && f.ag !== null;
  const review = p && finished ? explainMiss(p, f.hg!, f.ag!, { home: f.home_name, away: f.away_name }) : null;
  const keys = fixtureKeys(f.id);
  const seasonStart = `${Number(f.day.slice(0, 4)) - (Number(f.day.slice(5, 7)) < 7 ? 1 : 0)}-07-01`;
  const scorers = keys
    ? ([[f.home_name, keys.home_key], [f.away_name, keys.away_key]] as const).map(([name, key]) => ({
        name, list: scorersFor(key), teamGoals: teamGoalsThisSeason(key, seasonStart),
      }))
    : [];
  const goalLabels = ["0", "1", "2", "3", "4", "5+"];
  const odds = oddsFor(f.id);
  const own = p?.modelProbs ?? p?.probs;
  let oddsNote: string | null = null;
  if (odds && own) {
    const diffs = [
      [own.home - odds.p_home, shortLabel(f.home_name)],
      [own.away - odds.p_away, shortLabel(f.away_name)],
      [own.draw - odds.p_draw, "ein Unentschieden"],
    ] as [number, string][];
    const [dmax, who] = diffs.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a));
    if (Math.abs(dmax) >= 0.08) oddsNote = `Die App sieht ${who} um ${Math.round(Math.abs(dmax) * 100)} Punkte ${dmax > 0 ? "stärker" : "schwächer"} als die Wettanbieter.`;
  }
  const compCode = f.kind === "nat" ? "nat" : COMP_BY_ID.get(f.league_id)?.short;
  const compStats = compCode ? backtest()?.byComp?.[compCode] : null;
  const hardLeague = compStats && compStats.favourite.n >= 30 && compStats.favourite.hit / compStats.favourite.n < 0.65;
  const why = p
    ? [
        `Teamstärke (Elo): ${f.home_name} ${Math.round(p.teams.home.elo)}, ${f.away_name} ${Math.round(p.teams.away.elo)}`,
        `Erwartete Tore: ${p.lambdas.home.toFixed(1)} : ${p.lambdas.away.toFixed(1)}`,
        ...p.factors.filter((x) => x.key !== "base").map((x) => `${x.label}: ${x.detail}`),
        ...p.confidence.reasons,
      ]
    : [];

  return (
    <div className="space-y-4">
      <Link href={`/tag/${f.day}/`} className="text-sm text-mute hover:text-ink">← Zurück</Link>

      <section className="rounded-2xl bg-panel p-5 text-center">
        <p className="text-xs text-mute">{f.league_name} · {kickoff}</p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex flex-col items-center gap-2"><TeamLogo src={f.home_logo} name={f.home_name} size={44} /><span className="font-semibold">{f.home_name}</span></div>
          <span className="tabular text-2xl font-bold">{f.hg !== null ? `${f.hg}:${f.ag}` : "–"}</span>
          <div className="flex flex-col items-center gap-2"><TeamLogo src={f.away_logo} name={f.away_name} size={44} /><span className="font-semibold">{f.away_name}</span></div>
        </div>
      </section>

      {!p ? (
        <p className="rounded-2xl bg-panel p-6 text-center text-mute">Für dieses Spiel gibt es keine Prognose.</p>
      ) : (
        <>
          {review && (
            <section className={`rounded-2xl p-5 ring-1 ${review.pickCorrect ? "bg-emerald-500/10 ring-emerald-500/30" : "bg-rose-500/10 ring-rose-500/30"}`}>
              <h2 className="font-semibold">{review.pickCorrect ? "✓ Tipp richtig – warum?" : "✗ Tipp daneben – warum?"}</h2>
              <ul className="mt-2 space-y-1.5 text-sm text-mute">
                {review.reasons.map((r) => <li key={r}>• {r}</li>)}
              </ul>
            </section>
          )}

          <section className="rounded-2xl bg-panel p-5">
            <p className="text-xs text-mute">{finished ? "Tipp vor dem Spiel" : "Tipp"}</p>
            <p className="mt-1 text-xl font-bold">{tipLabel(f)} <span className="tabular text-mute">{pct(pickP)}</span></p>
            <p className="mt-1 flex items-center gap-2 text-sm text-mute"><ConfDot level={p.confidence.level} /> Sicherheit {p.confidence.level}</p>
            <AgentNote fixtureId={f.id} />
            {hardLeague && (
              <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Diese Liga ist schwer vorherzusagen: Siegtipps ab 60 % stimmten hier nur zu {Math.round((compStats.favourite.hit / compStats.favourite.n) * 100)}%. Doppelte Chance ist sicherer.
              </p>
            )}

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[["1", p.probs.home, f.home_name], ["X", p.probs.draw, "Remis"], ["2", p.probs.away, f.away_name]].map(([k, v, n]) => (
                <div key={k as string} className={`rounded-xl p-3 ${pickLabel.includes(k as string) ? "bg-ink text-bg" : "bg-panel2"}`}>
                  <p className="tabular text-2xl font-bold">{pct(v as number)}</p>
                  <p className="truncate text-xs opacity-70">{n as string}</p>
                </div>
              ))}
            </div>

            {odds && (
              <div className="mt-2 rounded-xl bg-panel2 p-3 text-sm">
                <p className="text-xs text-mute">Quoten der Wettanbieter (Mittel von {odds.books} Anbietern)</p>
                <div className="mt-1 grid grid-cols-3 text-center tabular">
                  {[["1", odds.h, odds.p_home], ["X", odds.d, odds.p_draw], ["2", odds.a, odds.p_away]].map(([k, q, pp]) => (
                    <div key={k as string}><b>{(q as number).toFixed(2)}</b> <span className="text-xs text-mute">({pct(pp as number)})</span></div>
                  ))}
                </div>
                {odds.over25 && odds.under25 && (
                  <p className="mt-1 text-center text-xs text-mute tabular">Über 2.5: {odds.over25.toFixed(2)} · Unter 2.5: {odds.under25.toFixed(2)}</p>
                )}
                {oddsNote && <p className="mt-2 text-xs text-amber-200">{oddsNote}</p>}
              </div>
            )}

            <div className="mt-2 grid grid-cols-2 gap-2">
              <Box label="Doppelte Chance" value={`${p.doubleChance.tip} · ${pct(p.doubleChance.p)}`} />
              <Box label="Wahrscheinlichstes Resultat" value={`${p.topScores[0].h}:${p.topScores[0].a}`} />
              <Box label="Über 2.5 Tore" value={pct(p.over25)} />
              <Box label="Beide treffen" value={pct(p.btts)} />
            </div>
          </section>

          {p.goals && (
            <section className="rounded-2xl bg-panel p-5">
              <h2 className="font-semibold">Tore im Spiel</h2>
              <p className="mt-1 text-sm text-mute">
                Erwartet: <b className="tabular text-ink">{p.goals.expected.toFixed(1)} Tore</b> · am wahrscheinlichsten{" "}
                <b className="text-ink">{p.goals.likely} Tore</b>
                {finished && <> · gefallen: <b className="tabular text-ink">{f.hg! + f.ag!}</b></>}
              </p>
              <div className="mt-4 flex h-24 items-end gap-2">
                {p.goals.dist.map((v, i) => {
                  const hit = finished && Math.min(5, f.hg! + f.ag!) === i;
                  return (
                    <div key={i} className="flex flex-1 flex-col items-center gap-1">
                      <span className="tabular text-[11px] text-mute">{pct(v)}</span>
                      <div className={`w-full rounded-t ${hit ? "bg-emerald-400" : "bg-slate-500"}`} style={{ height: `${Math.max(3, v * 220)}px` }} />
                      <span className="text-xs">{goalLabels[i]}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Box label="Über 1.5" value={pct(p.goals.over15)} />
                <Box label="Über 2.5" value={pct(p.goals.over25)} />
                <Box label="Über 3.5" value={pct(p.goals.over35)} />
              </div>
              {scorers.some((x) => x.list.length) && (
                <>
                  <h3 className="mb-2 mt-5 text-sm font-semibold">Top-Torschützen diese Saison</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {scorers.map((t) => (
                      <ul key={t.name} className="space-y-1 text-sm">
                        <li className="text-xs font-semibold text-mute">{t.name}</li>
                        {t.list.length === 0 && <li className="text-xs text-mute">Keine Daten</li>}
                        {t.list.map((x) => (
                          <li key={x.player} className="flex justify-between gap-2">
                            <span className="truncate">{x.player}</span>
                            <span className="tabular whitespace-nowrap text-mute">
                              <b className="text-ink">{x.goals}</b> Tore / {x.played} Sp.
                              {t.teamGoals > 0 && <> · {Math.round((x.goals / t.teamGoals) * 100)} %</>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-mute">% = Anteil an allen Toren des Teams. Ob ein Spieler heute spielt (Verletzung, Aufstellung), weiss die App nicht – darum nur zur Info.</p>
                </>
              )}
            </section>
          )}

          <section className="rounded-2xl bg-panel p-5">
            <h2 className="mb-3 font-semibold">Warum?</h2>
            <ul className="space-y-1.5 text-sm text-mute">
              {why.map((w) => <li key={w}>• {w}</li>)}
            </ul>
          </section>

          <section className="rounded-2xl bg-panel p-5">
            <h2 className="mb-3 font-semibold">Form (letzte 5 Spiele)</h2>
            <div className="space-y-3">
              {[[f.home_name, p.teams.home.form], [f.away_name, p.teams.away.form]].map(([n, form]) => (
                <div key={n as string} className="flex items-center justify-between gap-3">
                  <span className="truncate text-sm">{n as string}</span>
                  <Form form={form as FormEntry[]} />
                </div>
              ))}
            </div>
            {p.h2h.length > 0 && (
              <>
                <h2 className="mb-2 mt-5 font-semibold">Letzte direkte Duelle</h2>
                <ul className="space-y-1 text-sm">
                  {p.h2h.slice(0, 5).map((m, i) => (
                    <li key={i} className="flex justify-between gap-3 text-mute">
                      <span className="truncate">{m.date.slice(0, 4)} · {teamLabel(m.home)} – {teamLabel(m.away)}</span>
                      <span className="tabular font-semibold text-ink">{m.hg}:{m.ag}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {abs.length > 0 && (
            <section className="rounded-2xl bg-panel p-5">
              <h2 className="mb-3 font-semibold">Fehlende Spieler</h2>
              <ul className="space-y-1 text-sm text-mute">
                {abs.map((a) => <li key={a.side + a.player}>• {a.player} ({a.side === "home" ? f.home_name : f.away_name}){a.reason ? ` – ${a.reason}` : ""}</li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
