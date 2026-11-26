import Link from "next/link";
import type { ConfidenceLevel } from "@/model/types";
import type { FixtureRow } from "@/lib/queries";

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export const CONF_DOT: Record<ConfidenceLevel, string> = {
  hoch: "bg-emerald-400",
  mittel: "bg-amber-400",
  niedrig: "bg-rose-400",
};

export function ConfDot({ level }: { level: ConfidenceLevel }) {
  return <span title={`Sicherheit ${level}`} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${CONF_DOT[level]}`} />;
}

export function ConfLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute">
      <span>Sicherheit:</span>
      {(["hoch", "mittel", "niedrig"] as const).map((l) => (
        <span key={l} className="flex items-center gap-1.5"><ConfDot level={l} />{l}</span>
      ))}
    </div>
  );
}

export function TeamLogo({ src, name, size = 20 }: { src: string | null; name: string; size?: number }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  }
  const clean = name.replace(/^(\d+\.\s*)?(FC|AC|AS|SC|FSV|VfB|VfL|RC|CF|OGC|TSG|SSC|US)\s+/i, "");
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-panel2 text-[9px] font-bold text-mute" style={{ width: size, height: size }}>
      {clean.slice(0, 2).toUpperCase()}
    </span>
  );
}

/** shorter display name: "Manchester United FC" -> "Manchester United" */
export function shortName(n: string): string {
  const s = n
    .replace(/\b(FC|AFC|CF|SC|FSV|VfL|VfB|TSG|OGC|RC|RCD|SSC|AC|AS|US|CD|UD|SD|CA|ES|AJ|LOSC|Club|Calcio|de|of)\b\.?/g, " ")
    .replace(/(^|\s)\d+\.?(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.length >= 3 ? s : n;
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

export function dayLabel(day: string) {
  return new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(day));
}

const FINISHED = new Set(["FT", "AET", "PEN"]);

function Cell({ label, p, on }: { label: string; p: number; on: boolean }) {
  return (
    <div className={`flex w-10 flex-col items-center rounded-lg py-1 sm:w-14 ${on ? "bg-ink text-bg" : "text-mute"}`}>
      <span className="text-[10px] leading-none opacity-70">{label}</span>
      <span className="tabular text-[13px] font-semibold leading-tight sm:text-sm">{pct(p)}</span>
    </div>
  );
}

/** one compact line per match: time · teams · 1 X 2 · confidence */
export function MatchRow({ f, showDate = false }: { f: FixtureRow; showDate?: boolean }) {
  const p = f.pred;
  const finished = FINISHED.has(f.status) && f.hg !== null;
  let verdict: boolean | null = null;
  if (finished && p) verdict = (f.hg! > f.ag! ? "1" : f.hg === f.ag ? "X" : "2") === p.tip;
  return (
    <Link href={`/spiel/${f.id}/`} className="flex items-center gap-2 px-3 py-3 hover:bg-panel2 sm:gap-3 sm:px-4">
      <div className="w-10 shrink-0 text-xs tabular text-mute">
        {showDate && <div>{dayLabel(f.day).split(", ")[1]}</div>}
        {time(f.kickoff)}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        {[
          [f.home_name, f.home_logo, f.hg],
          [f.away_name, f.away_logo, f.ag],
        ].map(([name, logo, g], i) => (
          <div key={i} className="flex items-center gap-2">
            {logo ? <TeamLogo src={logo as string} name={name as string} size={18} /> : null}
            <span className="truncate text-[15px]">{shortName(name as string)}</span>
            {finished && <span className="ml-auto tabular font-semibold">{g}</span>}
          </div>
        ))}
      </div>
      {p ? (
        <div className="flex shrink-0 items-center gap-1">
          <Cell label="1" p={p.probs.home} on={p.tip === "1"} />
          <Cell label="X" p={p.probs.draw} on={p.tip === "X"} />
          <Cell label="2" p={p.probs.away} on={p.tip === "2"} />
          <span className="ml-1 flex w-3 justify-center">
            {verdict === null ? <ConfDot level={p.confidence.level} /> : <span className={verdict ? "text-emerald-400" : "text-rose-400"}>{verdict ? "✓" : "✗"}</span>}
          </span>
        </div>
      ) : (
        <span className="text-xs text-mute">–</span>
      )}
    </Link>
  );
}

export function Panel({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-panel">
      {title && <h2 className="border-b border-line px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-mute">{title}</h2>}
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}
