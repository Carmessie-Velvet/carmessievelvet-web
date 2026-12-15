import { CLIENT_STEPS, clientStep } from "@/lib/apartado-copy";
import type { OrderLinkSummary } from "@/types/order-link";

/** Where her order is: four bars with the current moment named. Read-only orientation, not navigation. */
export function ClientProgress({ status }: { status: OrderLinkSummary["status"] }) {
  const { index, done } = clientStep(status);
  return (
    <ol className="mt-6 grid grid-cols-4 gap-1.5" aria-label="Avance de tu pedido">
      {CLIENT_STEPS.map((name, k) => {
        const reached = k < index || (k === index && done);
        const current = k === index && !done;
        return (
          <li key={name} aria-current={current ? "step" : undefined} className="flex flex-col gap-1.5">
            <span
              aria-hidden="true"
              className={`block h-1.5 ${reached ? "bg-ink" : current ? "bg-velvet" : "bg-sand"}`}
            />
            <span
              className={`text-[10px] uppercase tracking-[0.03em] sm:text-[11px] sm:tracking-[0.14em] ${
                current ? "font-bold text-ink" : reached ? "font-medium text-ink" : "text-ink-muted"
              }`}
            >
              {name}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
