import { backtest, upcomingTopTips } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { MatchCard } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function TopTipps() {
  const tips = upcomingTopTips(localDay(0));
  const bt = backtest();
  const rate = (k: "club" | "nat") => {
    const v = bt?.[k]?.model?.byLevel?.hoch;
    return v?.n ? Math.round((v.hit / v.n) * 100) : null;
  };
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Top-Tipps</h1>
        <p className="mt-1 text-sm text-mute">Kommende Spiele mit der höchsten Sicherheit – also klarer Favorit und genug Daten zu beiden Teams.</p>
      </div>
      {bt && (
        <div className="rounded-2xl border border-line bg-panel p-4 text-sm">
          <b>Realitäts-Check:</b> Im Backtest an echten Spielen lagen Tipps mit „Sicherheit hoch“
          {rate("club") !== null && <> bei Vereinen in <b className="tabular">{rate("club")}%</b></>}
          {rate("nat") !== null && <> und bei Länderspielen in <b className="tabular">{rate("nat")}%</b></>} der Fälle richtig.
          Das heisst auch: etwa jeder dritte bis vierte „sichere“ Tipp geht daneben. Kombi-Wetten aus mehreren Top-Tipps verlieren deshalb meistens.
        </div>
      )}
      {tips.length === 0 ? (
        <p className="rounded-2xl border border-line bg-panel p-8 text-center text-mute">Aktuell keine Spiele mit hoher Sicherheit.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{tips.map((f) => <MatchCard key={f.id} f={f} />)}</div>
      )}
    </div>
  );
}
