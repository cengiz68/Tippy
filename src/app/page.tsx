import Link from "next/link";
import { availableDays, fixturesForDay, syncInfo, compOrder } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { MatchCard, dayLabel } from "@/components/ui";
import { DataNotice } from "@/components/notice";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ tag?: string; liga?: string }> }) {
  const sp = await searchParams;
  const today = localDay(0);
  const days = availableDays();
  const day = sp.tag && days.includes(sp.tag) ? sp.tag : days.find((d) => d >= today) ?? days.at(-1) ?? today;
  const all = fixturesForDay(day);
  const leagues = [...new Map(all.map((f) => [f.league_id, f.league_name])).entries()].sort((a, b) => compOrder(a[0]) - compOrder(b[0]));
  const liga = sp.liga ? Number(sp.liga) : null;
  const list = liga ? all.filter((f) => f.league_id === liga) : all;
  const groups = leagues.filter(([id]) => !liga || id === liga).map(([id, name]) => ({ id, name, items: list.filter((f) => f.league_id === id) }));
  const info = syncInfo();
  const q = (o: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ tag: day, liga, ...o })) if (v !== null && v !== undefined) p.set(k, String(v));
    return `/?${p}`;
  };

  return (
    <div className="space-y-6">
      <DataNotice info={info} />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {days.map((d) => (
          <Link key={d} href={q({ tag: d, liga: null })}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium ring-1 ${d === day ? "bg-ink text-bg ring-ink" : "text-mute ring-line hover:text-ink"}`}>
            {dayLabel(d, today)}
          </Link>
        ))}
      </div>

      {leagues.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <Link href={q({ liga: null })} className={`whitespace-nowrap rounded-lg px-3 py-1 text-xs ring-1 ${!liga ? "bg-panel2 text-ink ring-slate-500" : "text-mute ring-line"}`}>
            Alle ({all.length})
          </Link>
          {leagues.map(([id, name]) => (
            <Link key={id} href={q({ liga: id })}
              className={`whitespace-nowrap rounded-lg px-3 py-1 text-xs ring-1 ${liga === id ? "bg-panel2 text-ink ring-slate-500" : "text-mute ring-line"}`}>
              {name} ({all.filter((f) => f.league_id === id).length})
            </Link>
          ))}
        </div>
      )}

      {groups.length === 0 && (
        <p className="rounded-2xl border border-line bg-panel p-8 text-center text-mute">An diesem Tag gibt es keine Spiele in den gewählten Wettbewerben.</p>
      )}

      {groups.map((g) => (
        <section key={g.id}>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-mute">{g.name}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((f) => <MatchCard key={f.id} f={f} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
