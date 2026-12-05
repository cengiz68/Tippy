export default function OldTop5() {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <>
      <meta httpEquiv="refresh" content={`0; url=${base}/beste-tipps/`} />
      <p className="text-mute">Weiter zu <a className="underline" href={`${base}/beste-tipps/`}>Beste Tipps</a> …</p>
    </>
  );
}
