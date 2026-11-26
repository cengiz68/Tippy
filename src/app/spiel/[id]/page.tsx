import Link from "next/link";
import { absencesFor, allFixtureIds, fixture, teamLabel } from "@/lib/queries";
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

export default async function Spiel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = fixture(Number(id));
  if (!f) return <p className="text-mute">Spiel nicht gefunden.</p>;
  const p = f.pred;
  const abs = absencesFor(f.id);
  const kickoff = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(f.kickoff));
  const max = p ? Math.max(p.probs.home, p.probs.draw, p.probs.away) : 0;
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
          <section className="rounded-2xl bg-panel p-5">
            <p className="text-xs text-mute">Tipp</p>
            <p className="mt-1 text-xl font-bold">{tipLabel(f)} <span className="tabular text-mute">{pct(max)}</span></p>
            <p className="mt-1 flex items-center gap-2 text-sm text-mute"><ConfDot level={p.confidence.level} /> Sicherheit {p.confidence.level}</p>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[["1", p.probs.home, f.home_name], ["X", p.probs.draw, "Remis"], ["2", p.probs.away, f.away_name]].map(([k, v, n]) => (
                <div key={k as string} className={`rounded-xl p-3 ${p.tip === k ? "bg-ink text-bg" : "bg-panel2"}`}>
                  <p className="tabular text-2xl font-bold">{pct(v as number)}</p>
                  <p className="truncate text-xs opacity-70">{n as string}</p>
                </div>
              ))}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2">
              <Box label="Doppelte Chance" value={`${p.doubleChance.tip} · ${pct(p.doubleChance.p)}`} />
              <Box label="Wahrscheinlichstes Resultat" value={`${p.topScores[0].h}:${p.topScores[0].a}`} />
              <Box label="Über 2.5 Tore" value={pct(p.over25)} />
              <Box label="Beide treffen" value={pct(p.btts)} />
            </div>
          </section>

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
