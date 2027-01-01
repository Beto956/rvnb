export default function LoadingPage() {
  return (
    <main style={{ minHeight: "40vh", display: "grid", placeItems: "center" }} aria-live="polite">
      <p role="status">Loading RVNB…</p>
    </main>
  );
}
