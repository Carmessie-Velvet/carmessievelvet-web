"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copies `value` to the clipboard and says so for a couple of seconds. The CLABE and
 * the amount are the two things she has to type into her banking app: copying them
 * avoids a typo that sends the money to the wrong account.
 */
export function CopyButton({
  value,
  label,
  className = "",
}: {
  value: string;
  /** What it copies, read by screen readers: «Copiar CLABE». */
  label: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2200);
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={label}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 border border-ink px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ink transition-colors hover:bg-ink hover:text-cream-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-velvet ${className}`}
    >
      {state === "copied" ? "Copiado ✓" : state === "failed" ? "No se pudo" : "Copiar"}
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "Copiado" : state === "failed" ? "No se pudo copiar" : ""}
      </span>
    </button>
  );
}
