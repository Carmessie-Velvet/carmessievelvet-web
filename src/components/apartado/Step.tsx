/** A numbered block of the page: what to do, in the order she does it. */
export function Step({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`paso-${n}`} className="mt-9">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-cream-soft"
        >
          {n}
        </span>
        <h2 id={`paso-${n}`} className="text-sm font-black uppercase tracking-[0.14em] text-ink">
          {title}
        </h2>
      </div>
      {hint && <p className="mt-2 pl-10 text-sm text-ink-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
