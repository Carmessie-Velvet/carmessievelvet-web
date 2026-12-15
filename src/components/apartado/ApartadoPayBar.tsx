import { Spinner } from "@/components/ui/Spinner";

/**
 * Phone-only bar pinned to the bottom (like the checkout's) with what she has to
 * transfer and the button that sends the receipt. When the button is off it says
 * why, so she never wonders what is missing. On desktop the button sits at the end
 * of the page instead.
 */
export function ApartadoPayBar({
  amount,
  amountLabel,
  message,
  isError = false,
  busy,
  disabled,
  onSubmit,
}: {
  /** Formatted total, or `null` while it can't be known yet (the shipping isn't chosen). */
  amount: string | null;
  amountLabel: string;
  /** Why the button is off («Falta elegir tu envío») or what went wrong sending; `null` when there is nothing to say. */
  message: string | null;
  /** The message is a failed send, not a missing step: it is announced right away. */
  isError?: boolean;
  busy: boolean;
  disabled: boolean;
  onSubmit: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-sand bg-paper/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
      {message && !busy && (
        <p role={isError ? "alert" : "status"} className="mb-2 text-center text-xs font-medium text-velvet">
          {message}
        </p>
      )}
      <div className="flex items-center gap-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">{amountLabel}</p>
          <p className="text-xl font-black leading-tight text-ink">{amount ?? "Elige tu envío"}</p>
        </div>
        <button
          type="button"
          onClick={onSubmit}
          disabled={disabled}
          className="flex h-[52px] shrink-0 basis-[52%] items-center justify-center gap-2.5 bg-ink px-3 text-xs font-bold uppercase tracking-[0.16em] text-cream-soft transition-colors hover:bg-velvet disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy && <Spinner className="border-cream-soft/40 border-t-cream-soft" />}
          {busy ? "Enviando…" : "Enviar comprobante"}
        </button>
      </div>
    </div>
  );
}
