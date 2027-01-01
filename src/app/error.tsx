"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: "2rem", textAlign: "center" }}>
      <div>
        <h1>Something went wrong</h1>
        <p>The page could not complete this action. You can try again without changing your account data.</p>
        <button type="button" onClick={() => reset()} style={{ padding: "0.75rem 1rem" }}>Try again</button>
      </div>
    </main>
  );
}
