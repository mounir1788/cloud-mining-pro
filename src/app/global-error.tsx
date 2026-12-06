"use client";

/** Last-resort boundary (root layout failed): no i18n context is available here. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#070b14", color: "#e6ebf5", fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <div style={{ background: "#f5b300", color: "#1a1300", padding: "6px 12px", fontSize: 12, fontWeight: 600, textAlign: "center" }}>
          DEMO PLATFORM — All balances, deposits, mining rewards and transactions are simulated. No real cryptocurrency is generated or transferred.
        </div>
        <main style={{ maxWidth: 480, margin: "15vh auto", textAlign: "center", padding: 16 }}>
          <h1 style={{ fontSize: 24 }}>Unexpected error</h1>
          <p style={{ color: "#93a1bf" }}>Something went wrong. Please try again.</p>
          <button onClick={reset} style={{ marginTop: 24, background: "#10b981", color: "#03140d", border: 0, borderRadius: 12, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
