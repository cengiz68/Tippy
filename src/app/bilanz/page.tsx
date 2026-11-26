import { backtest, liveRecord } from "@/lib/queries";
import { MatchCard } from "@/components/ui";

export const dynamic = "force-dynamic";

const f = (x: number) => `${(x * 100).toFixed(1)}%`;

function Calibration({ rows }: { rows: { bucket: string; n: number; predicted: number; actual: number }[] }) {
  const shown = rows.filter((r) => r.n >= 20);
  return (
    <div className="space-y-2">
      {shown.map((r) => (
        <div key={r.bucket} className="grid grid-cols-[4.5rem_1fr_6.5rem] items-center gap-3 text-xs">
          <span className="tabular text-mute">{r.bucket}</span>
          <div className="relative h-4 rounded bg-panel2">
            <div className="absolute inset-y-0 left-0 rounded bg-home/70" style={{ width: `${r.actual * 100}%` }} />
            <div className="absolute inset-y-[-3px] w-0.5 bg-ink" style={{ left: `${r.predicted * 100}%` }} title="vorhergesagt" />
          </div>
          <span className="tabular text-right">{f(r.actual)} <span className="text-mute">n={r.n}</span></span>
        </div>
      ))}
      <p className="pt-1 text-[11px] text-mute">Balken = wie oft der Favorit tatsächlich gewann · Strich = vorhergesagte Wahrscheinlichkeit. Liegen beide nah beieinander, sind die Prozente ehrlich.</p>
    </div>
  );
}

function Block({ title, r }: { title: string; r: any }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mb-4 text-xs text-mute">Testzeitraum {r.period} · {r.model.n} Spiele · nie fürs Einstellen der Parameter benutzt</p>
      <div className="mb-5 overflow-x-auto">
        <table className="w-full text-sm tabular">
          <thead className="text-left text-xs text-mute">
            <tr><th className="py-1 font-normal">Methode</th><th className="pl-3 text-right font-normal">Treffer</th><th className="pl-3 text-right font-normal">Brier ↓</th><th className="pl-3 text-right font-normal">Log-Loss ↓</th></tr>
          </thead>
          <tbody>
            <tr className="font-semibold"><td className="py-1">Tippwert-Modell</td><td className="pl-3 text-right">{f(r.model.accuracy)}</td><td className="pl-3 text-right">{r.model.brier.toFixed(3)}</td><td className="pl-3 text-right">{r.model.logLoss.toFixed(3)}</td></tr>
            <tr className="text-mute"><td className="py-1">Nur Elo</td><td className="pl-3 text-right">{f(r.eloOnly.accuracy)}</td><td className="pl-3 text-right">{r.eloOnly.brier.toFixed(3)}</td><td className="pl-3 text-right">{r.eloOnly.logLoss.toFixed(3)}</td></tr>
            <tr className="text-mute"><td className="py-1">Basisrate</td><td className="pl-3 text-right">{f(r.baseline.accuracy)}</td><td className="pl-3 text-right">{r.baseline.brier.toFixed(3)}</td><td className="pl-3 text-right">{r.baseline.logLoss.toFixed(3)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="mb-5 grid grid-cols-3 gap-2 text-center">
        {(["hoch", "mittel", "niedrig"] as const).map((l) => {
          const v = r.model.byLevel[l];
          return (
            <div key={l} className="rounded-xl bg-panel2 p-3">
              <p className="text-xs text-mute">Sicherheit {l}</p>
              <p className="tabular text-xl font-bold">{v.n ? f(v.hit / v.n) : "–"}</p>
              <p className="tabular text-[11px] text-mute">{v.n} Spiele</p>
            </div>
          );
        })}
      </div>
      <h3 className="mb-2 text-sm font-semibold">Stimmen die Prozente?</h3>
      <Calibration rows={r.model.calibration} />
    </section>
  );
}

export default function Bilanz() {
  const bt = backtest();
  const live = liveRecord();
  const hits = live.filter((x) => {
    const o = x.hg! > x.ag! ? "1" : x.hg === x.ag ? "X" : "2";
    return x.pred?.tip === o;
  }).length;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Bilanz</h1>
        <p className="mt-1 text-sm text-mute">Wie gut lag das Modell? Ehrlich gemessen an echten Spielen, die es vorher nicht kannte.</p>
      </div>
      <section className="rounded-2xl border border-line bg-panel p-5">
        <h2 className="text-lg font-semibold">Live-Bilanz</h2>
        {live.length === 0 ? (
          <p className="mt-2 text-sm text-mute">Noch keine abgeschlossenen Spiele mit vor Anpfiff gespeichertem Tipp. Die Bilanz füllt sich ab jetzt automatisch.</p>
        ) : (
          <>
            <p className="mt-2 text-sm"><b className="tabular text-xl">{hits} / {live.length}</b> richtig ({f(hits / live.length)})</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{live.slice(0, 12).map((x) => <MatchCard key={x.id} f={x} />)}</div>
          </>
        )}
      </section>
      {bt ? (
        <>
          <Block title="Backtest Vereine (Top 5 Ligen + CL/EL)" r={bt.club} />
          <Block title="Backtest Länderspiele (Pflichtspiele)" r={bt.nat} />
        </>
      ) : (
        <p className="text-mute">Noch kein Backtest – <code>npm run backtest</code> ausführen.</p>
      )}
    </div>
  );
}
