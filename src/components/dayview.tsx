import Link from "next/link";
import { availableDays, compOrder, fixturesForDay, syncInfo } from "@/lib/queries";
import { ConfLegend, MatchRow, Panel, dayLabel } from "@/components/ui";

export function DayView({ day }: { day: string }) {
  const days = availableDays();
  const all = fixturesForDay(day);
  const leagues = [...new Map(all.map((f) => [f.league_id, f.league_name])).entries()].sort((a, b) => compOrder(a[0]) - compOrder(b[0]));
  const info = syncInfo();
  const stand = info.lastSync
    ? new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }).format(new Date(info.lastSync))
    : "–";

  return (
    <div className="space-y-5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {days.map((d) => (
          <Link key={d} href={`/tag/${d}/`}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ${d === day ? "bg-ink text-bg" : "bg-panel text-mute hover:text-ink"}`}>
            {dayLabel(d)}
          </Link>
        ))}
      </div>

      <ConfLegend />

      {leagues.length === 0 && <p className="rounded-2xl bg-panel p-8 text-center text-mute">Keine Spiele an diesem Tag.</p>}

      {leagues.map(([id, name]) => (
        <Panel key={id} title={name}>
          {all.filter((f) => f.league_id === id).map((f) => <MatchRow key={f.id} f={f} />)}
        </Panel>
      ))}

      <p className="text-xs text-mute">
        Stand {stand} · wird alle 2 Stunden aktualisiert
        {info.source === "openfootball" && <> · <span className="text-amber-300">Ersatzdaten: nur Ligaspiele, Resultate bis {info.historyUntil?.split("-").reverse().join(".")}</span></>}
      </p>
    </div>
  );
}
