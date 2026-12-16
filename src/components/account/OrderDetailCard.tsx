"use client";

import { useState } from "react";
import Image from "next/image";
import { OrderStatusChip } from "./OrderStatusChip";
import { formatCurrency } from "@/lib/format-currency";
import { formatVariantMeta } from "@/lib/format-variant-meta";
import { formatShippingMethodCode } from "@/lib/shipping-method-label";
import { OrderStatusStepper } from "./OrderStatusStepper";
import { OrderReturnRequestSection } from "./OrderReturnRequestSection";
import { PendingPaymentNotice } from "./PendingPaymentNotice";
import type { Order } from "@/types/order";

// Shared between the standalone /cuenta/pedidos/[id] page (mobile, and any
// direct link) and the desktop master-detail panel on /cuenta/pedidos —
// same card, two places it gets mounted.
export function OrderDetailCard({ order: orderProp }: { order: Order }) {
  // Local copy so submitting a return request right here can update the
  // card in place — kept in sync if the parent later passes fresher data
  // (e.g. a refetch), but otherwise this component owns its own updates.
  const [order, setOrder] = useState(orderProp);
  // Re-sync during render (React's "adjust state when a prop changes" pattern)
  // instead of in an effect, which would paint one stale frame first.
  const [syncedProp, setSyncedProp] = useState(orderProp);
  if (syncedProp !== orderProp) {
    setSyncedProp(orderProp);
    setOrder(orderProp);
  }
  const address = order.shippingAddress;

  return (
    <div className="border border-sand bg-paper p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-ink">
            {order.orderNumber}
          </h1>
          <p className="mt-1 text-xs uppercase tracking-[0.1em] text-ink-muted">
            {new Date(order.createdAt).toLocaleDateString("es-MX", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <OrderStatusChip status={order.status} className="shrink-0" />
      </div>

      {order.trackingNumber && (
        <p className="mt-3 text-sm text-ink-muted">
          Número de rastreo: <span className="text-ink">{order.trackingNumber}</span>
          {order.carrier && (
            <>
              {" "}
              · <span className="text-ink">{order.carrier}</span>
            </>
          )}
        </p>
      )}

      {order.status === "PENDING" && (
        <PendingPaymentNotice order={order} onOrderUpdate={setOrder} />
      )}

      <OrderStatusStepper status={order.status} createdAt={order.createdAt} />
      <OrderReturnRequestSection order={order} onOrderUpdate={setOrder} />

      <ul className="mt-8 flex flex-col divide-y divide-sand border-t border-sand">
        {order.items.map((item) => (
          <li key={item.id} className="flex gap-4 py-4">
            <div className="relative h-20 w-16 shrink-0 overflow-hidden bg-sand">
              <Image
                src={item.productImage}
                alt={item.productName}
                fill
                sizes="64px"
                className="object-cover"
              />
            </div>
            <div className="flex flex-1 items-center justify-between">
              <div>
                <p className="text-sm text-ink">{item.productName}</p>
                <p className="mt-1 text-xs uppercase tracking-[0.1em] text-ink-muted">
                  {formatVariantMeta(item.size, item.selections, item.color)} · Cant. {item.quantity}
                </p>
              </div>
              <p className="text-sm font-medium text-ink">
                {formatCurrency(item.lineTotal, order.currency.toUpperCase())}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-col gap-1.5 border-t border-sand pt-6 text-sm">
        <div className="flex justify-between text-ink-muted">
          <span>Subtotal</span>
          <span>{formatCurrency(order.subtotal, order.currency.toUpperCase())}</span>
        </div>
        {order.discountTotal > 0 && (
          <div className="flex justify-between text-ink-muted">
            <span>Descuento{order.couponCode ? ` (${order.couponCode})` : ""}</span>
            <span>−{formatCurrency(order.discountTotal, order.currency.toUpperCase())}</span>
          </div>
        )}
        <div className="flex justify-between text-ink-muted">
          <span>
            {order.shippingMethod
              ? `Envío: ${formatShippingMethodCode(order.shippingMethod)}${
                  order.shippingMethodDescription ? ` (${order.shippingMethodDescription})` : ""
                }`
              : "Envío"}
          </span>
          <span>
            {order.shippingMethod
              ? formatCurrency(order.shippingTotal, order.currency.toUpperCase())
              : "Se define al liquidar"}
          </span>
        </div>
        <div className="flex justify-between font-medium text-ink">
          <span>Total</span>
          <span>{formatCurrency(order.total, order.currency.toUpperCase())}</span>
        </div>
      </div>

      <div className="mt-8 border-t border-sand pt-6">
        <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
          Dirección de envío
        </h2>
        {address ? (
          <>
            <p className="mt-2 text-sm text-ink">{address.fullName}</p>
            <p className="text-sm text-ink-muted">
              {address.street} {address.extNumber}
              {address.intNumber ? `, Int. ${address.intNumber}` : ""}
              {address.suburb ? `, ${address.suburb}` : ""}
            </p>
            <p className="text-sm text-ink-muted">
              {address.city}, {address.state} {address.postalCode}
            </p>
          </>
        ) : (
          // Transfer reservations capture the address only when the balance is settled.
          <p className="mt-2 text-sm text-ink-muted">
            Se captura al liquidar tu pedido.
          </p>
        )}
      </div>
    </div>
  );
}
