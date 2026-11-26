export function DataNotice({ info }: { info: { lastSync: string | null; historyUntil: string | null; source: string; injuries: boolean } }) {
  const fmt = (iso: string) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  if (!info.lastSync) {
    return <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Noch keine Daten – bitte <code>npm run sync</code> ausführen.</div>;
  }
  return (
    <div className="space-y-2 text-xs">
      {info.source !== "api-football" && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
          <b>Ersatzdaten:</b> API-Football ist gerade nicht erreichbar. Angezeigt werden nur Ligaspiele aus dem openfootball-Spielplan (ohne Champions/Europa League und Länderspiele, ohne Live-Resultate).
          Vereinsresultate liegen nur bis {info.historyUntil ? info.historyUntil.split("-").reverse().join(".") : "?"} vor – neuere Spiele fehlen in der Formberechnung.
        </div>
      )}
      <p className="text-mute">
        Stand {fmt(info.lastSync)} · {info.injuries ? "inkl. Verletzte & Spielerform" : "ohne Verletzten-/Spielerdaten (API-Plan)"}
      </p>
    </div>
  );
}
