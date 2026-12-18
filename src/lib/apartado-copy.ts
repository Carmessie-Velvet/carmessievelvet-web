import { formatVariantMeta } from "@/lib/format-variant-meta";
import type { OrderItem } from "@/types/order";
import type { OrderLinkSummary } from "@/types/order-link";

// Two decimals: the deposit of an odd total or a late fee must not be rounded
// away on the very screen that tells her what to transfer.
export const money = (amount: number, currency = "MXN") =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency }).format(amount);

/** The plain number a banking app takes ("1655.00"), for the «Copiar monto» button. */
export const plainAmount = (amount: number) => amount.toFixed(2);

/** «Talla M · Negro» (or the set's pieces) and, past one unit, «2 piezas» — the line under a product's name. */
export function itemMeta(item: OrderItem): string {
  const hasVariant = item.selections.length > 0 || item.size;
  return [
    hasVariant ? formatVariantMeta(item.size, item.selections, item.color) : item.color,
    item.quantity > 1 && `${item.quantity} piezas`,
  ]
    .filter(Boolean)
    .join(" · ");
}

const dateFormat = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "long",
  timeZone: "America/Mexico_City",
});

function daysLeft(until: string): number {
  return Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000);
}

/** The four moments she goes through, from her side (the admin has five: it also confirms the draft). */
export const CLIENT_STEPS = ["Anticipo", "Elaboración", "Liquidación", "Envío"];

/** Which of {@link CLIENT_STEPS} she is in, and whether that one is already done. */
export function clientStep(status: OrderLinkSummary["status"]): { index: number; done: boolean } {
  switch (status) {
    case "AWAITING_DEPOSIT":
    case "DEPOSIT_UNDER_REVIEW":
      return { index: 0, done: false };
    case "RESERVED":
      return { index: 1, done: false };
    case "READY":
    case "BALANCE_UNDER_REVIEW":
      return { index: 2, done: false };
    case "PAID":
    case "PROCESSING":
      return { index: 3, done: false };
    case "SHIPPED":
    case "DELIVERED":
      return { index: 3, done: true };
    default:
      return { index: 0, done: false };
  }
}

export type StatusIcon = "clock" | "box" | "check" | "truck";

export interface StatusCopy {
  /** Headline of the status screen (only for the states where she has nothing to do). */
  title: string;
  text: string;
  icon: StatusIcon;
  /** True when time is already against her (the grace period is over). */
  alert?: boolean;
}

/**
 * What the page tells her in each state. The wording follows what the team does
 * (and the notices go out by WhatsApp, which many of these customers use instead
 * of email) — keep it in step with the admin's «Siguiente paso» card
 * (`carmessievelvet-admin` → `lib/transfer-flow.ts`).
 */
export function statusCopy(s: OrderLinkSummary, justSent: boolean): StatusCopy {
  const r = s.rules;
  switch (s.status) {
    case "AWAITING_DEPOSIT":
      return {
        title: "Aparta tus piezas",
        text: `Para apartar tus piezas transfiere el anticipo (${r.depositPercent}%), o paga todo desde ahora con el envío incluido, y sube tu comprobante.`,
        icon: "clock",
      };
    case "DEPOSIT_UNDER_REVIEW":
      return {
        title: justSent ? "¡Recibimos tu comprobante!" : "Estamos validando tu comprobante",
        text: "Lo estamos validando y te avisaremos en cuanto esté confirmado.",
        icon: "clock",
      };
    case "RESERVED":
      return {
        title: "Tu pedido está apartado",
        text: s.fullyPaid
          ? "Ya pagaste todo, envío incluido. Te avisaremos en cuanto tu pedido esté listo; no tienes nada más que pagar."
          : "Te avisaremos en cuanto tu prenda esté lista para liquidar.",
        icon: "box",
      };
    case "READY": {
      const left = s.balanceDueAt ? daysLeft(s.balanceDueAt) : null;
      const due = s.balanceDueAt ? dateFormat.format(new Date(s.balanceDueAt)) : null;
      const forfeit = s.forfeitAt ? dateFormat.format(new Date(s.forfeitAt)) : null;
      let text =
        left !== null && left > 0
          ? `Tu pedido está listo. Tienes ${left} ${left === 1 ? "día" : "días"} (hasta el ${due}) para liquidar sin recargo.`
          : `Tu plazo sin recargo venció${due ? ` el ${due}` : ""}. Se suman ${money(r.lateFeePerUnit)} por pieza por cada día de retraso (recargo actual: ${money(s.lateFee)}).`;
      if (forfeit) text += ` Si no se liquida antes del ${forfeit}, el pedido se cancela y el anticipo no es reembolsable.`;
      return { title: "Tu pedido está listo", text, icon: "box", alert: !(left !== null && left > 0) };
    }
    case "BALANCE_UNDER_REVIEW":
      return {
        title: justSent ? "¡Recibimos tu comprobante!" : "Estamos validando tu pago",
        text: "Recibimos tu comprobante del saldo. Lo estamos validando; después prepararemos tu envío.",
        icon: "clock",
      };
    case "PAID":
    case "PROCESSING":
      return {
        title: "Tu pago está completo",
        text: "Estamos preparando el envío de tu pedido.",
        icon: "check",
      };
    case "SHIPPED":
      return { title: "Tu pedido va en camino", text: "Tu pago está completo y tu pedido ya va en camino.", icon: "truck" };
    case "DELIVERED":
      return { title: "Tu pedido fue entregado", text: "¡Gracias por tu compra!", icon: "check" };
    default:
      return { title: "Tu apartado", text: "", icon: "clock" };
  }
}
