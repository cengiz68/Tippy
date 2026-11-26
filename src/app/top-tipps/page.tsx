import { backtest, upcomingTopTips } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { MatchRow, Panel } from "@/components/ui";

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
        <p className="mt-1 text-sm text-mute">Die Spiele, bei denen das Modell am sichersten ist.</p>
      </div>
      {tips.length === 0 ? (
        <p className="rounded-2xl bg-panel p-8 text-center text-mute">Im Moment kein Spiel mit hoher Sicherheit.</p>
      ) : (
        <Panel>{tips.map((f) => <MatchRow key={f.id} f={f} showDate />)}</Panel>
      )}
      {bt && (
        <p className="rounded-2xl bg-panel p-4 text-sm text-mute">
          Zum Vergleich: Früher lagen solche Tipps bei Vereinen in <b className="text-ink">{rate("club")}%</b> und bei Länderspielen in{" "}
          <b className="text-ink">{rate("nat")}%</b> der Fälle richtig. Etwa jeder dritte geht also daneben.
        </p>
      )}
    </div>
  );
}
