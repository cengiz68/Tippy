import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tippwert – Fussball-Prognosen",
  description: "Wahrscheinlichkeiten für Fussballspiele aus Teamstärke, Torbilanz, Form, direkten Duellen und Ausfällen.",
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manifest.webmanifest`,
  appleWebApp: { capable: true, title: "Tippwert", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0b1117", width: "device-width", initialScale: 1 };

const NAV = [
  { href: "/", label: "Spiele" },
  { href: "/beste-tipps", label: "Beste Tipps" },
  { href: "/sichere-tipps", label: "Sichere Tipps" },
  { href: "/rueckblick", label: "Rückblick" },
  { href: "/bilanz", label: "Bilanz" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-screen font-sans antialiased">
        <header className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-home text-sm text-bg">%</span>
              Tippwert
            </Link>
            <nav className="-mx-2 flex w-full gap-1 overflow-x-auto text-sm sm:mx-0 sm:w-auto sm:flex-1 sm:justify-end">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-mute hover:bg-panel hover:text-ink">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-2xl px-4 pb-10 pt-4 text-xs leading-relaxed text-mute">
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/info/`} className="underline">So rechnet Tippwert</a> ·{" "}
          Tippwert berechnet Wahrscheinlichkeiten – keine Garantien. Auch ein Tipp mit hoher Sicherheit geht oft daneben.
          Wetten kann süchtig machen: Setze nur Geld, dessen Verlust du verkraftest. Hilfe: sos-spielsucht.ch · Tel. 0800 040 080.
        </footer>
      </body>
    </html>
  );
}
