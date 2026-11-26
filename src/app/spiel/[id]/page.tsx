import Link from "next/link";
import { notFound } from "next/navigation";
import { absencesFor, fixture, teamLabel } from "@/lib/queries";
import { ConfBadge, ProbBar, TeamLogo, pct, tipLabel } from "@/components/ui";
import type { FormEntry, TeamSnapshot } from "@/model/types";

export const dynamic = "force-dynamic";

const RES_STYLE = { S: "bg-emerald-500 text-bg", U: "bg-slate-500 text-bg", N: "bg-rose-500 text-bg" };

function FormChips({ form }: { form: FormEntry[] }) {
  if (!form.length) return <p className="text-xs text-mute">Keine Spieldaten</p>;
  return (
    <div className="flex gap-1">
      {form.slice(0, 10).reverse().map((g, i) => (
        <span key={i} title={`${g.date}: ${g.gf}:${g.ga} vs ${teamLabel(g.opp)}`} className={`grid h-6 w-6 place-items-center rounded text-[11px] font-bold ${RES_STYLE[g.result]}`}>
          {g.result}
        </span>
      ))}
    </div>
  );
}

function TeamBlock({ name, logo, t }: { name: string; logo: string | null; t: TeamSnapshot }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="mb-3 flex items-center gap-2">
        <TeamLogo src={logo} name={name} size={28} />
        <h3 className="font-semibold">{name}</h3>
      </div>
      <dl className="mb-3 grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg bg-panel2 p-2"><dt className="text-mute">Elo</dt><dd className="tabular text-base font-semibold">{Math.round(t.elo)}</dd></div>
        <div className="rounded-lg bg-panel2 p-2"><dt className="text-mute">Angriff</dt><dd className="tabular text-base font-semibold">{t.attack.toFixed(2)}</dd></div>
        <div className="rounded-lg bg-panel2 p-2"><dt className="text-mute">Abwehr*</dt><dd className="tabular text-base font-semibold">{t.defense.toFixed(2)}</dd></div>
      </dl>
      <p className="mb-1.5 text-xs text-mute">Form (ältestes → neuestes)</p>
      <FormChips form={t.form} />
      <ul className="mt-3 space-y-1 text-xs">
        {t.form.slice(0, 5).map((g, i) => (
          <li key={i} className="flex justify-between gap-2 text-mute">
            <span className="truncate">{g.date.slice(5).split("-").reverse().join(".")} · {g.home ? "vs" : "@"} {teamLabel(g.opp)}</span>
            <span className="tabular font-semibold text-ink">{g.gf}:{g.ga}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function Spiel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = fixture(Number(id));
  if (!f) notFound();
  const p = f.pred;
  const abs = absencesFor(f.id);
  const kickoff = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "full", timeStyle: "short" }).format(new Date(f.kickoff));

  return (
    <div className="space-y-5">
      <Link href={`/?tag=${f.day}`} className="text-sm text-mute hover:text-ink">← Zurück</Link>

      <section className="rounded-2xl border border-line bg-panel p-5">
        <p className="text-center text-xs uppercase tracking-wide text-mute">{f.league_name}{f.round ? ` · ${f.round}` : ""}</p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex flex-col items-center gap-2 text-center"><TeamLogo src={f.home_logo} name={f.home_name} size={48} /><span className="font-semibold">{f.home_name}</span></div>
          <div className="tabular text-3xl font-bold">{f.hg !== null ? `${f.hg} : ${f.ag}` : "vs"}</div>
          <div className="flex flex-col items-center gap-2 text-center"><TeamLogo src={f.away_logo} name={f.away_name} size={48} /><span className="font-semibold">{f.away_name}</span></div>
        </div>
        <p className="mt-3 text-center text-xs text-mute">{kickoff}{f.venue ? ` · ${f.venue}` : ""}</p>
      </section>

      {!p ? (
        <p className="rounded-2xl border border-line bg-panel p-6 text-center text-mute">Für dieses Spiel wurde vor Anpfiff keine Prognose gespeichert.</p>
      ) : (
        <>
          <section className="rounded-2xl border border-line bg-panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Prognose</h2>
              <ConfBadge level={p.confidence.level} score={p.confidence.score} />
            </div>
            <ProbBar p={p.probs} big />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-panel2 p-3">
                <p className="text-xs text-mute">Wahrscheinlichster Ausgang</p>
                <p className="font-semibold">{tipLabel(f)} <span className="tabular text-mute">({pct(Math.max(p.probs.home, p.probs.draw, p.probs.away))})</span></p>
              </div>
              <div className="rounded-xl bg-panel2 p-3">
                <p className="text-xs text-mute">Doppelte Chance (vorsichtiger)</p>
                <p className="font-semibold">{p.doubleChance.tip} <span className="tabular text-mute">({pct(p.doubleChance.p)})</span></p>
              </div>
              <div className="rounded-xl bg-panel2 p-3">
                <p className="text-xs text-mute">Wahrscheinlichste Resultate</p>
                <p className="tabular font-semibold">{p.topScores.map((s) => `${s.h}:${s.a} (${pct(s.p)})`).join(" · ")}</p>
              </div>
              <div className="rounded-xl bg-panel2 p-3">
                <p className="text-xs text-mute">Tore</p>
                <p className="tabular font-semibold">Über 2.5: {pct(p.over25)} · Beide treffen: {pct(p.btts)}</p>
                <p className="tabular text-xs text-mute">Erwartete Tore {p.lambdas.home.toFixed(2)} : {p.lambdas.away.toFixed(2)}</p>
              </div>
            </div>
            {p.confidence.reasons.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2 text-xs">
                {p.confidence.reasons.map((r) => <li key={r} className="rounded-full bg-panel2 px-2.5 py-1 text-mute">{r}</li>)}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="mb-1 text-lg font-semibold">Was die Prognose beeinflusst</h2>
            <p className="mb-4 text-xs text-mute">Änderung der Siegchance in Prozentpunkten, Schritt für Schritt</p>
            <ul className="space-y-3">
              {p.factors.map((x) => (
                <li key={x.key} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
                  <span className="font-medium">{x.label}</span>
                  <span className="tabular text-right text-sm">
                    <span className="text-home">{x.deltaHome > 0 ? "+" : ""}{x.deltaHome.toFixed(1)}</span>
                    <span className="text-mute"> / </span>
                    <span className="text-away">{x.deltaAway > 0 ? "+" : ""}{x.deltaAway.toFixed(1)}</span>
                  </span>
                  <span className="col-span-2 text-xs text-mute">{x.detail}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] text-mute">Grün = Heimteam, Blau = Gastteam. Die erste Zeile vergleicht mit einer 33/33/33-Ausgangslage.</p>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <TeamBlock name={f.home_name} logo={f.home_logo} t={p.teams.home} />
            <TeamBlock name={f.away_name} logo={f.away_logo} t={p.teams.away} />
          </div>
          <p className="-mt-2 text-[11px] text-mute">* Angriff/Abwehr: Tore pro Spiel im Verhältnis zum Schnitt (1.00 = Durchschnitt; bei der Abwehr ist tiefer besser).</p>

          <section className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="mb-3 text-lg font-semibold">Direkte Duelle</h2>
            {p.h2h.length === 0 ? <p className="text-sm text-mute">Keine Duelle in den letzten Jahren in unseren Daten.</p> : (
              <ul className="space-y-1.5 text-sm">
                {p.h2h.map((m, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-mute tabular">{m.date.split("-").reverse().join(".")}</span>
                    <span className="flex-1 truncate">{teamLabel(m.home)} – {teamLabel(m.away)}</span>
                    <span className="tabular font-semibold">{m.hg}:{m.ag}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="mb-3 text-lg font-semibold">Verletzte & Sperren</h2>
            {abs.length === 0 ? (
              <p className="text-sm text-mute">{p.confidence.reasons.includes("Keine Infos zu Verletzten/Sperren") ? "Keine Daten verfügbar (benötigt API-Football Pro)." : "Keine Ausfälle gemeldet."}</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {(["home", "away"] as const).map((side) => (
                  <ul key={side} className="space-y-1 text-sm">
                    <li className="mb-1 text-xs font-semibold text-mute">{side === "home" ? f.home_name : f.away_name}</li>
                    {abs.filter((a) => a.side === side).map((a) => (
                      <li key={a.player} className="flex justify-between gap-2">
                        <span className="truncate">{a.player} <span className="text-xs text-mute">{a.reason}</span></span>
                        <span className="tabular text-xs text-mute">Wichtigkeit {Math.round(a.importance * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
