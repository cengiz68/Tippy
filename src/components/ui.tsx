import Link from "next/link";
import type { ConfidenceLevel, Prediction } from "@/model/types";
import type { FixtureRow } from "@/lib/queries";

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export function ProbBar({ p, big = false }: { p: Prediction["probs"]; big?: boolean }) {
  const seg = [
    { k: "1", v: p.home, c: "bg-home" },
    { k: "X", v: p.draw, c: "bg-draw" },
    { k: "2", v: p.away, c: "bg-away" },
  ];
  return (
    <div>
      <div className={`flex w-full overflow-hidden rounded-full ${big ? "h-3" : "h-2"} bg-line`}>
        {seg.map((s) => (
          <div key={s.k} className={s.c} style={{ width: `${s.v * 100}%` }} />
        ))}
      </div>
      <div className={`mt-1.5 grid grid-cols-3 tabular ${big ? "text-sm" : "text-xs"} text-mute`}>
        <span><b className="text-home">1</b> {pct(p.home)}</span>
        <span className="text-center"><b className="text-draw">X</b> {pct(p.draw)}</span>
        <span className="text-right"><b className="text-away">2</b> {pct(p.away)}</span>
      </div>
    </div>
  );
}

const CONF_STYLE: Record<ConfidenceLevel, string> = {
  hoch: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  mittel: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  niedrig: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
};

export function ConfBadge({ level, score }: { level: ConfidenceLevel; score?: number }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${CONF_STYLE[level]}`}>
      Sicherheit {level}
      {score !== undefined && <span className="tabular opacity-70">{score}</span>}
    </span>
  );
}

export function TeamLogo({ src, name, size = 24 }: { src: string | null; name: string; size?: number }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  }
  const initials = name.replace(/^(FC|AC|AS|SC|1\.|SV|VfB|VfL|RC|CF|OGC)\s+/i, "").slice(0, 2).toUpperCase();
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-panel2 text-[10px] font-bold text-mute ring-1 ring-line" style={{ width: size, height: size }}>
      {initials}
    </span>
  );
}

export function tipLabel(f: FixtureRow): string {
  const p = f.pred!;
  if (p.tip === "1") return `Sieg ${f.home_name}`;
  if (p.tip === "2") return `Sieg ${f.away_name}`;
  return "Unentschieden";
}

export function time(iso: string) {
  return new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function dayLabel(day: string, today: string) {
  const diff = Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
  const names: Record<number, string> = { [-1]: "Gestern", 0: "Heute", 1: "Morgen" };
  const d = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(day));
  return names[diff] ? `${names[diff]}` : d;
}

const FINISHED = new Set(["FT", "AET", "PEN"]);

export function MatchCard({ f }: { f: FixtureRow }) {
  const finished = FINISHED.has(f.status);
  const live = !finished && !["NS", "TBD", "PST", "CANC"].includes(f.status);
  const p = f.pred;
  let verdict: null | boolean = null;
  if (finished && p && f.hg !== null && f.ag !== null) {
    const o = f.hg > f.ag ? "1" : f.hg === f.ag ? "X" : "2";
    verdict = o === p.tip;
  }
  return (
    <Link href={`/spiel/${f.id}`} className="block rounded-2xl border border-line bg-panel p-4 transition hover:border-slate-500 hover:bg-panel2">
      <div className="mb-3 flex items-center justify-between text-xs text-mute">
        <span className="tabular">{live ? <span className="font-semibold text-rose-400">● LIVE {f.status}</span> : time(f.kickoff)}</span>
        {p && <ConfBadge level={p.confidence.level} />}
      </div>
      <div className="grid grid-cols-[1fr_auto] items-center gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <TeamLogo src={f.home_logo} name={f.home_name} />
          <span className="truncate font-medium">{f.home_name}</span>
        </div>
        <span className="tabular text-lg font-semibold">{f.hg ?? ""}</span>
        <div className="flex min-w-0 items-center gap-2">
          <TeamLogo src={f.away_logo} name={f.away_name} />
          <span className="truncate font-medium">{f.away_name}</span>
        </div>
        <span className="tabular text-lg font-semibold">{f.ag ?? ""}</span>
      </div>
      {p ? (
        <div className="mt-4">
          <ProbBar p={p.probs} />
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-mute">
              Tipp: <b className="text-ink">{tipLabel(f)}</b>
            </span>
            {verdict !== null && (
              <span className={verdict ? "font-semibold text-emerald-400" : "font-semibold text-rose-400"}>{verdict ? "✓ richtig" : "✗ falsch"}</span>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-xs text-mute">{finished ? "Kein Tipp vor Anpfiff gespeichert" : "Noch keine Prognose"}</p>
      )}
    </Link>
  );
}
