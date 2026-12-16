"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PaymentStep } from "@/components/checkout/PaymentStep";
import { buttonClasses } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Spinner } from "@/components/ui/Spinner";
import { useAuth } from "@/context/auth-context";
import { useCart } from "@/context/cart-context";
import { cartItemKey } from "@/lib/cart-item-key";
import { getErrorMessage } from "@/lib/get-error-message";
import { readResumeEmail, resumeCopy } from "@/lib/resume-payment";
import { orderService } from "@/services/order-service";
import type { Order, ResumePaymentResult } from "@/types/order";

// Where the «Completar pago» link lands (failed-payment email, order screens):
// pays the order that already exists instead of placing another one.
export default function CompletarPagoPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CompletarPago />
    </Suspense>
  );
}

type Answer = { email: string; result?: ResumePaymentResult; error?: string };

const noSubscription = () => () => {};

function CompletarPago() {
  const router = useRouter();
  const folio = (useSearchParams().get("pedido") ?? "").trim().toUpperCase();
  const { user } = useAuth();
  const { items, removeItem } = useCart();
  const [typed, setTyped] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const known = useSyncExternalStore(
    noSubscription,
    () => readResumeEmail(folio) ?? user?.email ?? null,
    () => null
  );
  const email = submitted ?? known;

  useEffect(() => {
    if (!folio || !email) return;
    let cancelled = false;
    orderService
      .resumePayment(folio, email)
      .then((result) => {
        if (!cancelled) setAnswer({ email, result });
      })
      .catch((err) => {
        if (cancelled) return;
        const error = getErrorMessage(err, "No pudimos abrir tu pedido. Intenta de nuevo.", {
          404: "No encontramos un pedido con ese número y ese correo.",
          429: "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
        });
        setAnswer({ email, error });
      });
    return () => {
      cancelled = true;
    };
  }, [folio, email, attempt]);

  // What she just paid shouldn't stay in the bag, where a failed checkout left it.
  function removeFromCart(order: Order) {
    for (const line of items) {
      const paid = order.items.some(
        (item) =>
          item.productId === line.product.id &&
          (line.selections ||
            (item.size === line.size && (item.color ?? "") === (line.color ?? "")))
      );
      if (paid) removeItem(cartItemKey(line));
    }
  }

  if (!folio) {
    return (
      <Panel title="Completa tu pago">
        <p className="mt-3 text-sm text-ink-muted">
          Abre el enlace que te llegó por correo o busca tu pedido con su número.
        </p>
        <Link href="/rastrear-pedido" className={`${buttonClasses("solid")} mt-8`}>
          Buscar mi pedido
        </Link>
      </Panel>
    );
  }

  const current = email && answer?.email === email ? answer : null;

  if (!email || current?.error) {
    return (
      <Panel title="Completa tu pago">
        <p className="mt-3 text-sm text-ink-muted">
          Escribe el correo con el que hiciste el pedido {folio}.
        </p>
        <form
          className="mt-6 flex w-full flex-col gap-3 text-left"
          onSubmit={(event) => {
            event.preventDefault();
            setAnswer(null);
            setSubmitted(typed.trim());
            setAttempt((n) => n + 1);
          }}
        >
          <FormField
            label="Correo"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          {current?.error && (
            <p role="alert" className="text-sm text-velvet">
              {current.error}
            </p>
          )}
          <button type="submit" className={`${buttonClasses("solid")} h-14`}>
            Continuar
          </button>
        </form>
      </Panel>
    );
  }

  const result = current?.result;
  if (!result) return <Loading />;

  if (result.state === "PAYABLE" && result.clientSecret && result.publishableKey) {
    return (
      <PaymentStep
        resumed
        order={{
          ...result.order,
          clientSecret: result.clientSecret,
          publishableKey: result.publishableKey,
          returnUrl: result.returnUrl ?? "",
        }}
        savedMethods={null}
        onSuccess={(orderNumber) => {
          removeFromCart(result.order);
          router.push(`/checkout/confirmacion?order=${encodeURIComponent(orderNumber)}`);
        }}
      />
    );
  }

  const paid = result.state === "PAID";
  const copy = paid
    ? { title: "Tu pedido ya está pagado", text: `Número de pedido: ${result.order.orderNumber}.` }
    : resumeCopy(result.state, result.payableUntil);

  return (
    <Panel title={copy.title}>
      {copy.text && <p className="mt-3 text-sm text-ink-muted">{copy.text}</p>}
      <Link href="/tienda" className={`${buttonClasses("solid")} mt-8`}>
        Ver la tienda
      </Link>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center sm:px-6">
      <h1 className="text-2xl font-black uppercase tracking-tight text-ink">{title}</h1>
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div className="flex justify-center py-24">
      <Spinner className="h-9 w-9 border-sand border-t-ink" />
    </div>
  );
}
