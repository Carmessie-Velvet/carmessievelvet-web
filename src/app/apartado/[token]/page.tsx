"use client";

import Link from "next/link";
import { clearApartadoLink, saveApartadoLink } from "@/lib/saved-apartado";
import { use, useCallback, useEffect, useState } from "react";
import { BalanceForm, EMPTY_ADDRESS } from "@/components/apartado/BalanceForm";
import { ReceiptUpload } from "@/components/apartado/ReceiptUpload";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api-client";
import { ORDER_STATUS_LABELS } from "@/lib/order-status";
import { orderLinkService } from "@/services/order-link-service";
import type { ShippingAddress } from "@/types/order";
import type { OrderLinkSummary } from "@/types/order-link";
import type { ShippingMethod } from "@/types/shipping";

// Two decimals: the deposit of an odd total or a late fee must not be rounded
// away on the very screen that tells her what to transfer.
const money = (amount: number, currency = "MXN") =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency }).format(amount);

const dateFormat = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "long",
  timeZone: "America/Mexico_City",
});

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
    if (err.status === 409) return "El pedido cambió de estado. Recarga la página.";
    return err.message;
  }
  return "Ocurrió un error inesperado.";
}

function daysLeft(until: string): number {
  return Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000);
}

export default function ApartadoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [summary, setSummary] = useState<OrderLinkSummary | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [address, setAddress] = useState<ShippingAddress>(EMPTY_ADDRESS);
  const [shippingMethod, setShippingMethod] = useState("");
  const [method, setMethod] = useState<ShippingMethod | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSummary(await orderLinkService.get(token));
      setLoadError(null);
      saveApartadoLink(token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setInvalid(true);
        clearApartadoLink();
      }
      else setLoadError(errorMessage(err));
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  if (invalid) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center sm:px-6">
        <h1 className="text-2xl font-black uppercase tracking-tight text-ink">Enlace no válido o vencido</h1>
        <p className="mt-4 text-sm text-ink-muted">
          Este enlace ya no está activo (el pedido pudo cancelarse, completarse o el enlace fue reemplazado). Responde en el mismo chat de WhatsApp donde te lo mandamos y te enviamos uno nuevo; si no lo encuentras, escríbenos desde la página de contacto.
        </p>
        <Link href="/contacto" className={`${buttonClasses("solid")} mt-8`}>Ir a contacto</Link>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-sm text-velvet">{loadError}</p>
        <Button className="mt-6" onClick={() => void load()}>Reintentar</Button>
      </div>
    );
  }
  if (!summary) {
    return (
      <div className="flex justify-center py-24"><Spinner /></div>
    );
  }

  const s = summary;
  const settling = s.status === "READY";
  const canSendDeposit = s.status === "AWAITING_DEPOSIT";
  const showBank = (canSendDeposit || settling) && s.bankDetails;
  const lastRejected = [...s.payments].reverse().find((p) => p.status === "REJECTED");
  const shippingPrice = method?.price ?? 0;
  const amountToTransfer = settling ? s.amountDue + shippingPrice : s.amountDue;
  const addressComplete =
    !!address.fullName && !!address.phone && !!address.street && !!address.extNumber &&
    !!address.suburb && !!address.city && !!address.stateCode && /^\d{5}$/.test(address.postalCode);
  const canSubmit = !!file && !submitting && (canSendDeposit || (settling && addressComplete && !!shippingMethod));

  async function submit() {
    if (!file) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const next = settling
        ? await orderLinkService.submitBalance(token, {
            file,
            shippingAddress: address,
            shippingMethod,
            email: email || undefined,
          })
        : await orderLinkService.submitDepositReceipt(token, file);
      setSummary(next);
      setFile(null);
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">Pedido {s.orderNumber}</p>
      <h1 className="mt-2 text-3xl font-black uppercase tracking-tight text-ink">
        {s.customerName ? `Hola, ${s.customerName}` : "Tu apartado"}
      </h1>
      <p className="mt-3 inline-block bg-ink px-3 py-1 text-xs uppercase tracking-[0.18em] text-cream-soft">
        {ORDER_STATUS_LABELS[s.status]}
      </p>

      <StatusMessage s={s} />

      {lastRejected && (s.status === "AWAITING_DEPOSIT" || s.status === "READY") && (
        <p className="mt-6 border border-velvet bg-paper p-4 text-sm text-velvet">
          No pudimos validar tu último comprobante{lastRejected.rejectionReason ? `: ${lastRejected.rejectionReason}` : "."} Sube uno nuevo.
        </p>
      )}

      <section className="mt-8 border border-sand bg-paper p-5">
        <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">Tu pedido</h2>
        <ul className="mt-3 divide-y divide-sand">
          {s.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-4 py-2 text-sm">
              <span>{item.quantity} × {item.name}{item.size ? ` · ${item.size}` : ""}{item.color ? ` · ${item.color}` : ""}</span>
              <span>{money(item.lineTotal, s.currency)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1 text-sm">
          <Row label="Subtotal" value={money(s.subtotal, s.currency)} />
          {s.discountTotal > 0 && <Row label="Descuento" value={`-${money(s.discountTotal, s.currency)}`} />}
          <Row
            label={settling ? "Anticipo ya pagado" : "Anticipo (apartado)"}
            value={settling ? `-${money(s.deposit, s.currency)}` : money(s.deposit, s.currency)}
          />
          {settling && s.lateFee > 0 && <Row label="Recargo por días de retraso" value={money(s.lateFee, s.currency)} />}
          {settling && method && <Row label="Envío" value={money(shippingPrice, s.currency)} />}
        </dl>
      </section>

      {(canSendDeposit || settling) && (
        <section className="mt-8 flex flex-col gap-6">
          <div className="border border-ink bg-cream-soft p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-ink-muted">
              {settling ? "Saldo a transferir" : "Anticipo a transferir"}
            </p>
            <p className="mt-1 text-3xl font-black text-ink">{money(amountToTransfer, s.currency)}</p>
            {settling && !method && (
              <p className="mt-1 text-xs text-ink-muted">Elige tu envío para ver el total exacto.</p>
            )}
          </div>

          {showBank && s.bankDetails && (
            <dl className="space-y-1 border border-sand bg-paper p-5 text-sm">
              <Row label="Banco" value={s.bankDetails.bank} />
              <Row label="Titular" value={s.bankDetails.accountHolder} />
              <Row label="CLABE" value={s.bankDetails.clabe} />
              {s.bankDetails.concept && <Row label="Concepto" value={s.bankDetails.concept} />}
            </dl>
          )}

          {settling && (
            <BalanceForm
              address={address}
              onAddressChange={setAddress}
              shippingMethod={shippingMethod}
              onShippingMethodChange={(code, m) => {
                setShippingMethod(code);
                setMethod(m);
              }}
              needsEmail={!s.hasEmail}
              email={email}
              onEmailChange={setEmail}
            />
          )}

          <ReceiptUpload file={file} onChange={setFile} disabled={submitting} />
          {submitError && <p role="alert" className="text-sm text-velvet">{submitError}</p>}
          <Button disabled={!canSubmit} onClick={() => void submit()}>
            {submitting ? "Enviando…" : "Enviar comprobante"}
          </Button>
        </section>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{value}</dd>
    </div>
  );
}

function StatusMessage({ s }: { s: OrderLinkSummary }) {
  const r = s.rules;
  let text: string;
  switch (s.status) {
    case "AWAITING_DEPOSIT":
      text = `Para apartar tus piezas transfiere el anticipo (${r.depositPercent}%) y sube tu comprobante.`;
      break;
    case "DEPOSIT_UNDER_REVIEW":
      text = "Recibimos tu comprobante. Lo estamos validando y te avisaremos en cuanto esté confirmado.";
      break;
    case "RESERVED":
      text = "Tu pedido está apartado. Te avisaremos en cuanto tu prenda esté lista para liquidar.";
      break;
    case "READY": {
      const left = s.balanceDueAt ? daysLeft(s.balanceDueAt) : null;
      const due = s.balanceDueAt ? dateFormat.format(new Date(s.balanceDueAt)) : null;
      const forfeit = s.forfeitAt ? dateFormat.format(new Date(s.forfeitAt)) : null;
      text =
        left !== null && left > 0
          ? `Tu pedido está listo. Tienes ${left} ${left === 1 ? "día" : "días"} (hasta el ${due}) para liquidar sin recargo.`
          : `Tu plazo sin recargo venció${due ? ` el ${due}` : ""}. Se suman ${money(r.lateFeePerUnit)} por pieza por cada día de retraso (recargo actual: ${money(s.lateFee)}).`;
      if (forfeit) text += ` Si no se liquida antes del ${forfeit}, el pedido se cancela y el anticipo no es reembolsable.`;
      break;
    }
    case "BALANCE_UNDER_REVIEW":
      text = "Recibimos tu comprobante del saldo. Lo estamos validando; después prepararemos tu envío.";
      break;
    case "PAID":
    case "PROCESSING":
      text = "Tu pago está completo. Estamos preparando el envío de tu pedido.";
      break;
    case "SHIPPED":
      text = "Tu pago está completo y tu pedido ya va en camino.";
      break;
    case "DELIVERED":
      text = "Tu pedido fue entregado. ¡Gracias por tu compra!";
      break;
    default:
      text = "";
  }
  return text ? <p className="mt-6 text-sm text-ink">{text}</p> : null;
}
