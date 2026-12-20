"use client";

import Image from "next/image";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { ApartadoPayBar } from "@/components/apartado/ApartadoPayBar";
import { BalanceForm, EMPTY_ADDRESS } from "@/components/apartado/BalanceForm";
import { ClientProgress } from "@/components/apartado/ClientProgress";
import { ReceiptUpload } from "@/components/apartado/ReceiptUpload";
import { StatusScreen } from "@/components/apartado/StatusScreen";
import { Step } from "@/components/apartado/Step";
import { TransferCard } from "@/components/apartado/TransferCard";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api-client";
import { itemMeta, money, plainAmount, statusCopy } from "@/lib/apartado-copy";
import { clearApartadoLink, saveApartadoLink } from "@/lib/saved-apartado";
import { orderLinkService } from "@/services/order-link-service";
import type { ShippingAddress } from "@/types/order";
import type { OrderLinkShipmentGroup, OrderLinkSummary } from "@/types/order-link";
import type { ShippingMethod } from "@/types/shipping";

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
    if (err.status === 409) return "El pedido cambió de estado. Recarga la página.";
    return err.message;
  }
  return "Ocurrió un error inesperado.";
}

export default function ApartadoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [summary, setSummary] = useState<OrderLinkSummary | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  // First transfer: the deposit (default) or everything, shipping included.
  const [plan, setPlan] = useState<"DEPOSIT" | "FULL">("DEPOSIT");
  const [address, setAddress] = useState<ShippingAddress>(EMPTY_ADDRESS);
  const [shippingMethod, setShippingMethod] = useState("");
  const [method, setMethod] = useState<ShippingMethod | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // True right after she sends a receipt from this screen: the status screen then
  // says «recibimos» instead of the generic «estamos validando».
  const [justSent, setJustSent] = useState(false);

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
      <div className="flex justify-center py-24"><Spinner className="h-9 w-9 border-sand border-t-ink" /></div>
    );
  }

  const s = summary;
  const settling = s.status === "READY";
  const canSendDeposit = s.status === "AWAITING_DEPOSIT";
  // Address + shipping are asked for the balance, or up front when she pays everything.
  const paysFull = canSendDeposit && plan === "FULL";
  // Envío conjunto: otro pedido del paquete ya pagó el envío, así que aquí no se pide dirección ni se cobra envío.
  const covered = Boolean(s.shipment?.shippingCovered);
  const asksAddress = (settling || paysFull) && !covered;
  const actionable = canSendDeposit || settling;
  const showBank = actionable && s.bankDetails;
  const lastRejected = [...s.payments].reverse().find((p) => p.status === "REJECTED");
  const shippingPrice = covered ? 0 : (method?.price ?? 0);
  const fullAmount = s.total + shippingPrice;
  const amountToTransfer = settling ? s.amountDue + shippingPrice : paysFull ? fullAmount : s.amountDue;
  // The exact total is unknown until she picks her shipping.
  const knownAmount = asksAddress && !method ? null : amountToTransfer;
  const addressComplete =
    !!address.fullName && !!address.phone && !!address.street && !!address.extNumber &&
    !!address.suburb && !!address.city && !!address.stateCode && /^\d{5}$/.test(address.postalCode);
  const canSubmit =
    !!file && !submitting && (asksAddress ? addressComplete && !!shippingMethod : actionable);
  // What is still missing, in the order she fills it in: it is shown wherever the
  // button is off, so she never has to guess why.
  const missing = asksAddress && !addressComplete
    ? "Falta completar tu dirección"
    : asksAddress && !shippingMethod
      ? "Falta elegir tu envío"
      : !file
        ? "Falta subir tu comprobante"
        : null;
  const copy = statusCopy(s, justSent);
  const pieces = s.items.reduce((sum, item) => sum + item.quantity, 0);

  async function submit() {
    if (!file) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const shipping = covered
        ? { email: email || undefined }
        : { shippingAddress: address, shippingMethod, email: email || undefined };
      const next = settling
        ? await orderLinkService.submitBalance(token, { file, ...shipping })
        : await orderLinkService.submitDepositReceipt(
            token,
            paysFull ? { file, plan: "FULL", ...shipping } : { file, plan: "DEPOSIT" }
          );
      setSummary(next);
      setFile(null);
      setJustSent(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-10 pt-8 sm:px-6 sm:pt-12">
      <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">Pedido {s.orderNumber}</p>
      <h1 className="mt-2 text-3xl font-black uppercase tracking-tight text-ink">
        {s.customerName ? `Hola, ${s.customerName}` : "Tu apartado"}
      </h1>

      <ClientProgress status={s.status} />

      {s.shipment && <ShipmentNotice group={s.shipment} orderNumber={s.orderNumber} />}

      {actionable ? (
        <>
          <p
            className={`mt-6 border p-4 text-sm leading-relaxed ${
              copy.alert ? "border-velvet bg-paper text-velvet" : "border-sand bg-paper text-ink"
            }`}
          >
            {copy.text}
          </p>
          {lastRejected && (
            <p role="alert" className="mt-4 border border-velvet bg-paper p-4 text-sm text-velvet">
              No pudimos validar tu último comprobante{lastRejected.rejectionReason ? `: ${lastRejected.rejectionReason}` : "."} Sube uno nuevo.
            </p>
          )}
        </>
      ) : (
        <StatusScreen copy={copy} />
      )}

      <details open={!actionable} className="group mt-6 border border-sand bg-paper">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
          <span className="font-bold uppercase tracking-[0.14em] text-ink">Tu pedido</span>
          <span className="flex items-center gap-2 text-ink-muted">
            {pieces} {pieces === 1 ? "pieza" : "piezas"}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </summary>
        <ul className="divide-y divide-sand border-t border-sand px-4">
          {s.items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-3 text-sm">
              {item.productImage && (
                <span className="relative h-16 w-12 shrink-0 overflow-hidden bg-cream-soft">
                  <Image src={item.productImage} alt="" fill sizes="48px" className="object-cover" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{item.productName}</span>
                <span className="block text-xs text-ink-muted">{itemMeta(item)}</span>
              </span>
              <span className="shrink-0 text-ink">{money(item.lineTotal, s.currency)}</span>
            </li>
          ))}
        </ul>
      </details>

      {canSendDeposit && showBank && s.bankDetails && (
        <>
          <Step n={1} title="¿Cómo quieres pagar?" hint="Puedes apartar con el anticipo o pagar todo desde ahora.">
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Forma de pago</legend>
              <PlanOption
                checked={plan === "DEPOSIT"}
                onSelect={() => setPlan("DEPOSIT")}
                title={`Solo el anticipo (${s.rules.depositPercent}%)`}
                detail="Liquidas el resto y eliges tu envío cuando tu pedido esté listo."
                amount={money(s.deposit, s.currency)}
              />
              <PlanOption
                checked={plan === "FULL"}
                onSelect={() => setPlan("FULL")}
                title="Pagar todo, con el envío incluido"
                detail={
                  covered
                    ? `Ya no tienes nada que liquidar: el envío ya lo cubre ${s.shipment?.coveredBy ?? "tu otro pedido"}.`
                    : "Ya no tienes nada que liquidar: eliges tu envío y das tu dirección ahora."
                }
                amount={covered ? "Solo tus prendas" : "Prendas + envío"}
              />
            </fieldset>
          </Step>
          {paysFull && !covered && (
            <Step n={2} title="Dónde enviamos tu pedido" hint="Con estos datos preparamos tu envío.">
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
            </Step>
          )}
          <Step
            n={paysFull && !covered ? 3 : 2}
            title={paysFull ? "Transfiere el total" : "Transfiere tu anticipo"}
            hint="Copia el monto y la CLABE en la app de tu banco."
          >
            <dl className="mb-3 space-y-1 text-sm">
              <Row label="Subtotal" value={money(s.subtotal, s.currency)} />
              {s.discountTotal > 0 && <Row label="Descuento" value={`-${money(s.discountTotal, s.currency)}`} />}
              {paysFull ? (
                <>
                  <Row
                    label="Envío"
                    value={covered ? "Ya cubierto" : method ? money(shippingPrice, s.currency) : "Elígelo arriba"}
                  />
                  <Row label="Total a transferir" value={knownAmount === null ? "—" : money(knownAmount, s.currency)} strong />
                </>
              ) : (
                <Row label={`Anticipo (${s.rules.depositPercent}%)`} value={money(s.deposit, s.currency)} strong />
              )}
            </dl>
            <TransferCard
              amount={knownAmount === null ? null : money(knownAmount, s.currency)}
              plainAmount={knownAmount === null ? null : plainAmount(knownAmount)}
              bank={s.bankDetails}
            />
          </Step>
          <Step n={paysFull && !covered ? 4 : 3} title="Sube tu comprobante">
            <ReceiptUpload file={file} onChange={setFile} disabled={submitting} />
          </Step>
        </>
      )}

      {settling && (
        <>
          {!covered && (
            <Step n={1} title="Dónde enviamos tu pedido" hint="Con estos datos preparamos tu envío.">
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
            </Step>
          )}
          <Step n={covered ? 1 : 2} title="Tu total">
            <dl className="space-y-1 border border-sand bg-paper p-4 text-sm">
              <Row label="Subtotal" value={money(s.subtotal, s.currency)} />
              {s.discountTotal > 0 && <Row label="Descuento" value={`-${money(s.discountTotal, s.currency)}`} />}
              <Row label="Anticipo ya pagado" value={`-${money(s.deposit, s.currency)}`} />
              {s.lateFee > 0 && <Row label="Recargo por días de retraso" value={money(s.lateFee, s.currency)} />}
              <Row
                label="Envío"
                value={covered ? "Ya cubierto" : method ? money(shippingPrice, s.currency) : "Elígelo arriba"}
              />
              <div className="mt-2 border-t border-ink pt-2">
                <Row label="Total a transferir" value={knownAmount === null ? "—" : money(knownAmount, s.currency)} strong />
              </div>
            </dl>
          </Step>
          {showBank && s.bankDetails && (
            <Step n={covered ? 2 : 3} title="Transfiere" hint="Copia el monto y la CLABE en la app de tu banco.">
              <TransferCard
                amount={knownAmount === null ? null : money(knownAmount, s.currency)}
                plainAmount={knownAmount === null ? null : plainAmount(knownAmount)}
                bank={s.bankDetails}
              />
            </Step>
          )}
          <Step n={(showBank ? 4 : 3) - (covered ? 1 : 0)} title="Sube tu comprobante">
            <ReceiptUpload file={file} onChange={setFile} disabled={submitting} />
          </Step>
        </>
      )}

      {actionable && (
        <>
          {/* On desktop the button closes the page; on a phone the bar below does it. */}
          <div className="mt-8 hidden lg:block">
            {(submitError ?? missing) && !submitting && (
              <p role={submitError ? "alert" : "status"} className="mb-3 text-sm text-velvet">{submitError ?? missing}</p>
            )}
            <Button className="w-full" disabled={!canSubmit} onClick={() => void submit()}>
              {submitting ? "Enviando…" : "Enviar comprobante"}
            </Button>
          </div>
          <ApartadoPayBar
            amount={knownAmount === null ? null : money(knownAmount, s.currency)}
            amountLabel={settling ? "Saldo a transferir" : paysFull ? "Total a transferir" : "Anticipo a transferir"}
            message={submitError ?? missing}
            isError={!!submitError}
            busy={submitting}
            disabled={!canSubmit}
            onSubmit={() => void submit()}
          />
        </>
      )}
    </div>
  );
}

/** Envío conjunto: dice con qué pedido sale, y que el otro espera. */
function ShipmentNotice({ group, orderNumber }: { group: OrderLinkShipmentGroup; orderNumber: string }) {
  const me = group.members.find((m) => m.orderNumber === orderNumber);
  const others = group.members.filter((m) => m.orderNumber !== orderNumber);
  if (!others.length) return null;
  const list = others.map((m) => m.orderNumber).join(", ");
  return (
    <p className="mt-6 border border-sand bg-paper p-4 text-sm leading-relaxed text-ink">
      <span className="font-bold">Envío conjunto.</span>{" "}
      {me?.isBase
        ? `Tu pedido sale en el mismo paquete que ${list}, con un solo envío. Esperamos a que todos estén listos y pagados para mandarlos juntos.`
        : `Tu pedido se enviará junto con ${list}, con un solo envío. ${list} espera a que este esté listo y pagado para salir juntos.`}
      {group.shippingCovered
        ? ` El envío ya lo cubre ${group.coveredBy ?? "otro de tus pedidos"}: aquí no necesitas dirección.`
        : " El envío lo pagas una sola vez, con el primero de tus pedidos que liquides."}
    </p>
  );
}

function PlanOption({
  checked,
  onSelect,
  title,
  detail,
  amount,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
  amount: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 border border-sand bg-paper px-4 py-3 text-sm has-[:checked]:border-ink">
      <span className="flex items-start gap-3">
        <input type="radio" name="plan" className="mt-1" checked={checked} onChange={onSelect} />
        <span>
          <span className="block font-medium text-ink">{title}</span>
          <span className="block text-xs text-ink-muted">{detail}</span>
        </span>
      </span>
      <span className="shrink-0 font-medium text-ink">{amount}</span>
    </label>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className={strong ? "font-bold text-ink" : "text-ink-muted"}>{label}</dt>
      <dd className={`text-right ${strong ? "text-lg font-black text-ink" : "font-medium text-ink"}`}>{value}</dd>
    </div>
  );
}
