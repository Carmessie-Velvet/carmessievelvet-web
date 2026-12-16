import type { ResumePaymentState } from "@/types/order";

// The email that authorizes `resume-payment`, handed from the order screen (or
// the Stripe return page) to /checkout/completar. It stays out of the URL.
const KEY = "carmessie-velvet-resume-payment";

export function saveResumeAccess(orderNumber: string, email: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ orderNumber, email }));
  } catch {
    // Without it the page just asks for the email.
  }
}

export function readResumeEmail(orderNumber: string): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as { orderNumber: string; email: string }) : null;
    return saved?.orderNumber === orderNumber ? saved.email : null;
  } catch {
    return null;
  }
}

const dateFormat = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Mexico_City",
});

/** What to tell her about an unpaid order; `PAYABLE` and `PAID` need no explanation. */
export function resumeCopy(
  state: ResumePaymentState,
  payableUntil?: string
): { title: string; text: string | null } {
  const title = "Tu pago no se realizó";
  switch (state) {
    case "STORE_CLOSED":
      return {
        title,
        text: payableUntil
          ? // The formatted time already ends in "a.m." / "p.m.".
            `La tienda está cerrada ahorita. Puedes completarlo cuando vuelva a abrir, antes del ${dateFormat.format(new Date(payableUntil))}`
          : "La tienda está cerrada ahorita. Puedes completarlo cuando vuelva a abrir.",
      };
    case "IN_PROCESS":
      return {
        title: "Tu pago está en proceso",
        text: "Te avisamos por correo en cuanto se confirme.",
      };
    case "EXPIRED":
      return {
        title,
        text: "Este pedido ya no se puede pagar. Si quieres las piezas, haz un pedido nuevo o escríbenos.",
      };
    case "ALREADY_BOUGHT":
      return {
        title,
        text: "Ya tienes un pedido pagado más reciente, así que este no se puede pagar.",
      };
    default:
      return { title, text: null };
  }
}
