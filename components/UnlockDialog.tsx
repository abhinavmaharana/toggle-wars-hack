"use client";

import { useEffect, useRef, useState } from "react";
import { useSim } from "./SimProvider";

/** Asks for the demo passcode before Roll out winner or Kill switch can change the flag. */
export function UnlockDialog() {
  const { dialogOpen, closeDialog, setUnlocked, say } = useSim();
  const ref = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (dialogOpen && !d.open) d.showModal();
    if (!dialogOpen && d.open) d.close();
  }, [dialogOpen]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: code }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (r.ok) {
        setUnlocked(true);
        setCode("");
        closeDialog();
        say("Controls unlocked. You can roll out or kill the flag.");
      } else {
        setError(j.error ?? "Could not unlock. Try again.");
      }
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="dlg" onClose={closeDialog} aria-labelledby="dlg-title">
      <form onSubmit={submit}>
        <h2 id="dlg-title">Unlock the controls</h2>
        <p>
          Roll out winner and Kill switch change the live flag, so they need the demo passcode. Everything else stays open to read.
        </p>
        <label htmlFor="pass">Demo passcode</label>
        <input
          id="pass"
          type="password"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "pass-err" : undefined}
        />
        {error && (
          <div id="pass-err" className="err" role="alert">
            {error}
          </div>
        )}
        <div className="ctl">
          <button type="submit" className="btn p" disabled={!code || busy}>
            {busy ? "Checking…" : "Unlock controls"}
          </button>
          <button type="button" className="btn" onClick={closeDialog}>
            Stay read-only
          </button>
        </div>
      </form>
    </dialog>
  );
}
