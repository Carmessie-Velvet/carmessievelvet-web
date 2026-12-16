"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import type { Appearance } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { OrderSummary, PayBar, SectionTitle } from "@/components/checkout/OrderSummary";
import { buttonClasses } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useAuth } from "@/context/auth-context";
import { cardBrandLabel } from "@/lib/card-brand-label";
import { confirmOrderPayment } from "@/lib/confirm-order-payment";
import { formatCurrency } from "@/lib/format-currency";
import { formatVariantMeta } from "@/lib/format-variant-meta";
import { clearPendingOrder, savePendingOrder } from "@/lib/pending-order";
import { formatShippingMethodCode } from "@/lib/shipping-method-label";
import type { CreateOrderResult } from "@/types/order";
import type { PaymentMethod } from "@/types/user";

// Keeps Stripe's own PaymentElement UI from reading as a foreign, default-
// white widget dropped into an otherwise sharp-cornered, cream/ink/velvet
// page — themed straight from the brand's own tokens (see globals.css).
const STRIPE_APPEARANCE: Appearance = {
  theme: "stripe",
  variables: {
    colorPrimary: "#2a1f1c",
    colorBackground: "#fffdfb",
    colorText: "#2a1f1c",
    colorTextSecondary: "#6b5d52",
    colorDanger: "#4b1530",
    fontFamily: "Archivo, system-ui, sans-serif",
    borderRadius: "0px",
    spacingUnit: "4px",
  },
  rules: {
    ".Label": {
      fontSize: "11px",
      fontWeight: "600",
      letterSpacing: "0.16em",
      textTransform: "uppercase",
      color: "#6b5d52",
    },
    ".Input": {
      border: "1px solid #dccfbf",
      boxShadow: "none",
    },
    ".Input:focus": {
      border: "1px solid #2a1f1c",
      boxShadow: "0 0 0 3px rgba(75,21,48,0.08)",
    },
    ".Tab": { border: "1px solid #dccfbf", boxShadow: "none" },
    ".Tab:hover": { border: "1px solid #2a1f1c" },
    ".Tab--selected": { border: "1px solid #2a1f1c", boxShadow: "none" },
  },
};

// Latin American Spanish for the card form and for Stripe's own decline
// reasons, whatever language the phone is in.
const STRIPE_LOCALE = "es-419";

export function PaymentStep({
  order,
  savedMethods,
  onSuccess,
  onEditAddress,
  resumed = false,
}: {
  order: CreateOrderResult;
  savedMethods: PaymentMethod[] | null;
  onSuccess: (orderNumber: string) => void;
  /** Absent when resuming: the order already exists with that address. */
  onEditAddress?: () => void;
  /** Finishing an order whose payment did not go through (/checkout/completar). */
  resumed?: boolean;
}) {
  // A checkout order is always a Stripe one, which always has its address;
  // the fallback only keeps the type honest (it's optional for transfers).
  const address = order.shippingAddress;
  const addressSummary = address
    ? `${address.fullName} — ${address.street} ${address.extNumber}${
        address.intNumber ? `, Int. ${address.intNumber}` : ""
      }, ${address.suburb}, ${address.city}, ${address.state} ${address.postalCode}`
    : "";

  const stripePromise = useMemo(
    () => loadStripe(order.publishableKey, { locale: STRIPE_LOCALE }),
    [order.publishableKey]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6 sm:pt-14 lg:pb-14">
      <h1 className="text-[26px] font-black uppercase leading-none tracking-tight text-ink sm:text-3xl">{resumed ? "Tu pago no se realizó" : "Pago"}</h1>
      {resumed && (
        <p className="mt-3 text-sm text-ink-muted">
          Completa el pago de tu pedido {order.orderNumber}.
        </p>
      )}

      <div className="mt-6 grid gap-6 sm:mt-8 lg:grid-cols-[1.5fr_1fr] lg:items-start lg:gap-16">
        <div className="lg:order-1">
          {!resumed && <SectionTitle step={4} label="Pago" />}

          <div className="border border-sand bg-paper p-5">
            <Elements
              stripe={stripePromise}
              options={{
                clientSecret: order.clientSecret,
                appearance: STRIPE_APPEARANCE,
                locale: STRIPE_LOCALE,
              }}
            >
              <PaymentForm
                order={order}
                savedMethods={savedMethods}
                onSuccess={onSuccess}
                total={formatCurrency(order.total, order.currency.toUpperCase())}
              />
            </Elements>
          </div>
        </div>

        <OrderSummary
          className="order-first lg:sticky lg:top-[calc(var(--sticky-top)+1.5rem)] lg:order-2"
          totalLabel={formatCurrency(order.total, order.currency.toUpperCase())}
          lines={order.items.map((item) => ({
            key: item.id,
            href: `/producto/${item.productSku.toLowerCase()}`,
            image: { src: item.productImage, alt: item.productName },
            name: item.productName,
            meta: `${formatVariantMeta(item.size, item.selections, item.color)} · Cant. ${item.quantity}`,
            amount: formatCurrency(item.lineTotal, order.currency.toUpperCase()),
          }))}
          addressSummary={addressSummary}
          onEditAddress={onEditAddress}
          rows={[
            { label: "Subtotal", value: formatCurrency(order.subtotal, order.currency.toUpperCase()) },
            ...(order.discountTotal > 0
              ? [
                  {
                    label: `Descuento${order.couponCode ? ` (${order.couponCode})` : ""}`,
                    value: `−${formatCurrency(order.discountTotal, order.currency.toUpperCase())}`,
                  },
                ]
              : []),
            // Shipping is a real, non-zero amount now that the backend prices
            // it from the shipping-method catalog — without this row the total
            // jumps past the subtotal with nothing to explain the difference.
            {
              label: `Envío: ${formatShippingMethodCode(order.shippingMethod ?? "")}${
                order.shippingMethodDescription ? ` (${order.shippingMethodDescription})` : ""
              }`,
              value: formatCurrency(order.shippingTotal, order.currency.toUpperCase()),
            },
            { label: "Total", value: formatCurrency(order.total, order.currency.toUpperCase()), strong: true },
          ]}
        />
      </div>
    </div>
  );
}

function PaymentForm({
  order,
  savedMethods,
  onSuccess,
  total,
}: {
  order: CreateOrderResult;
  savedMethods: PaymentMethod[] | null;
  onSuccess: (orderNumber: string) => void;
  total: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const { isAuthenticated } = useAuth();
  const [isPaying, setIsPaying] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The charge did not go through (as opposed to a card field still missing).
  const [failure, setFailure] = useState<string | null>(null);
  const hasSavedMethods = !!savedMethods && savedMethods.length > 0;
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    hasSavedMethods ? savedMethods![0].id : "new"
  );
  const usingNewCard = !hasSavedMethods || selectedMethodId === "new";

  async function handlePay(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe) return;
    if (usingNewCard && !elements) return;
    setError(null);
    setFailure(null);
    setIsPaying(true);

    // Some payment methods (3-D Secure challenges, OXXO, SPEI) leave the page
    // entirely — this is the only state that survives that round trip, read
    // back by /checkout/retorno once Stripe sends the shopper home.
    savePendingOrder({
      orderId: order.id,
      orderNumber: order.orderNumber,
      email: order.email ?? "",
      isAuthenticated,
      publishableKey: order.publishableKey,
    });

    // Paying with an already-saved card skips the Payment Element entirely —
    // confirmCardPayment against an existing PaymentMethod id (no card data
    // to collect) instead of the elements-bound confirmPayment used for a
    // freshly-entered card.
    const { error: stripeError, paymentIntent } = usingNewCard
      ? await stripe.confirmPayment({
          elements: elements!,
          redirect: "if_required",
          confirmParams: {
            // The backend hands us the canonical return URL, but it arrives
            // as "" when its own env var isn't set — Stripe requires a real
            // one, so fall back to this origin's /checkout/retorno.
            return_url: order.returnUrl || `${window.location.origin}/checkout/retorno`,
          },
        })
      : await stripe.confirmCardPayment(order.clientSecret, {
          payment_method: selectedMethodId,
        });

    if (stripeError) {
      clearPendingOrder();
      // An incomplete card field is already pointed out inside the card form:
      // nothing was attempted, so it isn't announced as a failed payment.
      if (stripeError.type === "validation_error") {
        setError(stripeError.message ?? "Revisa los datos de tu tarjeta.");
      } else {
        setFailure(stripeError.message ?? "");
      }
      setIsPaying(false);
      return;
    }

    if (
      paymentIntent &&
      (paymentIntent.status === "succeeded" || paymentIntent.status === "processing")
    ) {
      clearPendingOrder();
      // Stripe confirming client-side isn't the same as the order being
      // PAID, and the webhook that does that rarely beats us to this screen.
      // So the "confirmando pago" step asks the API to settle it against
      // Stripe right now and hands back the official CM- folio — no polling,
      // no fixed wait. If that call fails we still move on with the TMP- one.
      setIsConfirming(true);
      const confirmed = await confirmOrderPayment(order.orderNumber, order.email ?? "");
      onSuccess(confirmed?.orderNumber ?? order.orderNumber);
      return;
    }

    clearPendingOrder();
    setFailure("");
    setIsPaying(false);
  }

  if (isConfirming) {
    return <ConfirmingPayment />;
  }

  return (
    <form id="payment-form" onSubmit={handlePay} className="flex flex-col gap-5">
      {failure !== null && <PaymentFailedAlert reason={failure} />}
      {hasSavedMethods && (
        <SavedCardPicker
          methods={savedMethods!}
          selectedId={selectedMethodId}
          onSelect={setSelectedMethodId}
        />
      )}
      {usingNewCard && <PaymentElement />}
      {error && <p className="text-sm text-velvet">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || isPaying}
        className={`${buttonClasses("solid")} h-14 gap-2.5 max-lg:hidden`}
      >
        {isPaying && <Spinner className="border-cream-soft/40 border-t-cream-soft" />}
        {isPaying ? "Procesando pago…" : `Pagar ${total}`}
      </button>
      <PayBar
        formId="payment-form"
        totalLabel="Total"
        total={total}
        disabled={!stripe || isPaying}
        busy={isPaying}
        label={`Pagar ${total}`}
        busyLabel="Procesando pago…"
        message={failure !== null ? "Tu pago no se realizó" : null}
      />
    </form>
  );
}

/**
 * Takes the whole width of the payment box and scrolls itself into view: on a
 * phone the button is in a bar at the bottom, far from where a small line under
 * the card fields would have appeared.
 */
function PaymentFailedAlert({ reason }: { reason: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [reason]);

  return (
    <div ref={ref} role="alert" className="border-2 border-velvet bg-velvet/5 px-4 py-4">
      <p className="text-base font-black uppercase tracking-tight text-velvet">
        Tu pago no se realizó
      </p>
      {reason && <p className="mt-1 text-sm text-ink">{reason}</p>}
    </div>
  );
}

function SavedCardPicker({
  methods,
  selectedId,
  onSelect,
}: {
  methods: PaymentMethod[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
        Método de pago
      </p>
      <div className="mt-2.5 flex flex-col gap-2">
        {methods.map((method) => (
          <label
            key={method.id}
            className={`flex cursor-pointer items-center gap-3 border px-4 py-3 text-sm transition-colors ${
              selectedId === method.id ? "border-ink" : "border-sand hover:border-ink"
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              checked={selectedId === method.id}
              onChange={() => onSelect(method.id)}
              className="accent-ink"
            />
            <span className="text-ink">
              {cardBrandLabel(method.brand)} •••• {method.last4}
            </span>
            <span className="ml-auto text-xs text-ink-muted">
              exp. {String(method.expMonth).padStart(2, "0")}/{method.expYear}
            </span>
          </label>
        ))}
        <label
          className={`flex cursor-pointer items-center gap-3 border px-4 py-3 text-sm transition-colors ${
            selectedId === "new" ? "border-ink" : "border-sand hover:border-ink"
          }`}
        >
          <input
            type="radio"
            name="paymentMethod"
            checked={selectedId === "new"}
            onChange={() => onSelect("new")}
            className="accent-ink"
          />
          <span className="text-ink">Usar otra tarjeta</span>
        </label>
      </div>
    </div>
  );
}

function ConfirmingPayment() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <Spinner className="h-9 w-9 border-sand border-t-ink" />
      <div>
        <p className="text-sm font-medium text-ink">Confirmando tu pago…</p>
        <p className="mt-1 text-xs text-ink-muted">No cierres ni recargues esta página.</p>
      </div>
    </div>
  );
}
