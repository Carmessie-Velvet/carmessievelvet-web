// A caller that sets its own size (`h-9 w-9`) replaces the default; one that
// only sets colors (`border-cream-soft/40 border-t-cream-soft`, as a button's
// busy state does) still gets a 16px ring instead of a size-less dot of two
// borders.
const HAS_SIZE = /(^|\s)(size|h|w)-/;

export function Spinner({ className = "" }: { className?: string }) {
  const size = HAS_SIZE.test(className) ? "" : "h-4 w-4";
  return (
    <span
      className={`inline-block shrink-0 animate-spin rounded-full border-2 ${size} ${className}`}
      aria-hidden="true"
    />
  );
}
