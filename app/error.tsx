"use client";

import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="w app nf" id="main">
      <div>
        <div className="eyebrow">Something broke</div>
        <h1>This screen hit an error.</h1>
        <p>The demo is simulated, so nothing real was affected. Try again, and if it repeats, reload the page.</p>
        <button className="btn p" onClick={() => retry()}>Try again</button>
      </div>
    </main>
  );
}
