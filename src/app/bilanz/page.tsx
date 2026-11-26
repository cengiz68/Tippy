import { backtest, learnLog, liveRecord } from "@/lib/queries";
import { MatchRow, Panel } from "@/components/ui";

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
                <span className="tabular">{d(e.date)}</span> · {e.kind === "club" ? "Vereine" : "Länderspiele"}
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

export default function Bilanz() {
  const bt = backtest();
  const live = liveRecord();
  const hits = live.filter((x) => x.pred?.tip === (x.hg! > x.ag! ? "1" : x.hg === x.ag ? "X" : "2")).length;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Bilanz</h1>
      <section className="rounded-2xl bg-panel p-5">
        <h2 className="font-semibold">Seit Start der App</h2>
        {live.length === 0 ? (
          <p className="mt-1 text-sm text-mute">Noch keine beendeten Spiele. Die Bilanz füllt sich automatisch.</p>
        ) : (
          <p className="mt-1 text-sm"><b className="tabular text-xl">{hits} von {live.length}</b> Tipps richtig ({f(hits / live.length)})</p>
        )}
      </section>
      {live.length > 0 && <Panel title="Letzte Spiele">{live.slice(0, 15).map((x) => <MatchRow key={x.id} f={x} showDate />)}</Panel>}
      <Learning />
      {bt && <Stats title="Test an Vereinsspielen (letzte 6 Monate)" r={bt.club} />}
      {bt && <Stats title="Test an Länderspielen (letzte 6 Monate)" r={bt.nat} />}
    </div>
  );
}
