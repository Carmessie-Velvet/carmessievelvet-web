"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buttonClasses } from "@/components/ui/Button";
import { resumeCopy, saveResumeAccess } from "@/lib/resume-payment";
import { orderService } from "@/services/order-service";
import type { Order, ResumePaymentResult } from "@/types/order";

/**
 * On an order still pending of payment: says it did not go through and, when it
 * can still be paid, takes her to finish it. The API decides (it asks Stripe),
 * so an OXXO voucher waiting to be paid is not announced as a failure. Shows
 * nothing if that answer can't be had.
 */
export function PendingPaymentNotice({
  order,
  onOrderUpdate,
}: {
  order: Order;
  onOrderUpdate: (order: Order) => void;
}) {
  const router = useRouter();
  const [result, setResult] = useState<ResumePaymentResult | null>(null);
  const { orderNumber, email } = order;

  useEffect(() => {
    if (!email) return;
    let cancelled = false;
    orderService
      .resumePayment(orderNumber, email)
      .then((answer) => {
        if (cancelled) return;
        // The charge had gone through after all: the answer carries the paid order.
        if (answer.state === "PAID") onOrderUpdate(answer.order);
        else setResult(answer);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [orderNumber, email, onOrderUpdate]);

  if (!result || !email || result.order.id !== order.id) return null;
  const copy = resumeCopy(result.state, result.payableUntil);

  return (
    <div role="status" className="mt-4 border-2 border-velvet bg-velvet/5 p-4">
      <p className="text-base font-black uppercase tracking-tight text-velvet">{copy.title}</p>
      {copy.text && <p className="mt-1 text-sm text-ink">{copy.text}</p>}
      {result.state === "PAYABLE" && (
        <button
          type="button"
          onClick={() => {
            saveResumeAccess(orderNumber, email);
            router.push(`/checkout/completar?pedido=${encodeURIComponent(orderNumber)}`);
          }}
          className={`${buttonClasses("solid")} mt-3 w-full`}
        >
          Completar pago
        </button>
      )}
      {result.state === "EXPIRED" && (
        <Link href="/tienda" className={`${buttonClasses("solid")} mt-3 w-full`}>
          Ver la tienda
        </Link>
      )}
    </div>
  );
}
