import type { StatusCopy, StatusIcon } from "@/lib/apartado-copy";

const ICONS: Record<StatusIcon, React.ReactNode> = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  box: (
    <>
      <path d="M21 8l-9-5-9 5 9 5 9-5z" />
      <path d="M3 8v8l9 5 9-5V8M12 13v8" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  truck: (
    <>
      <path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
};

/** What she sees when there is nothing for her to do: an icon, where things stand and what happens next. */
export function StatusScreen({ copy }: { copy: StatusCopy }) {
  return (
    <div role="status" className="mt-8 border border-sand bg-paper px-5 py-8 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-cream-soft text-velvet">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7" aria-hidden="true">
          {ICONS[copy.icon]}
        </svg>
      </span>
      <h2 className="mt-4 text-xl font-black uppercase tracking-tight text-ink">{copy.title}</h2>
      {copy.text && <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">{copy.text}</p>}
    </div>
  );
}
