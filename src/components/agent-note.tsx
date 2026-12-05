import { agentNoteFor, type Verdict } from "@/lib/agent-notes";

const STYLE: Record<Verdict, { icon: string; label: string; cls: string }> = {
  ok: { icon: "✅", label: "Agent: bestätigt", cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30" },
  warn: { icon: "⚠️", label: "Agent: Vorsicht", cls: "bg-amber-500/10 text-amber-200 ring-amber-500/30" },
  no: { icon: "❌", label: "Agent: eher abraten", cls: "bg-rose-500/10 text-rose-300 ring-rose-500/30" },
  unknown: { icon: "❔", label: "Agent: Aufstellung noch offen", cls: "bg-panel2 text-mute ring-line" },
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Rating of the Claude check agents for this game (only shown, does not change the tip) */
export function AgentNote({ fixtureId, market, compact = false }: { fixtureId: number; market?: string; compact?: boolean }) {
  const n = agentNoteFor(fixtureId);
  if (!n) return null;
  const s = STYLE[n.verdict];
  const otherTip = market && n.market && n.market !== market ? n.tip : null;
  return (
    <div className={`mt-1.5 rounded-lg px-2.5 py-1.5 text-[11px] leading-snug ring-1 ${s.cls}`}>
      <span className="font-semibold">
        {s.icon} {s.label}
      </span>
      {n.reason && <> · {n.reason}</>}
      {otherTip && <span className="text-mute"> (bewertet: {otherTip})</span>}
      {!compact && (
        <span className="block text-mute">
          {n.source}, {when(n.created_at)}
        </span>
      )}
    </div>
  );
}
