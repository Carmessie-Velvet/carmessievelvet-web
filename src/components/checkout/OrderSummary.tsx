"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Spinner } from "@/components/ui/Spinner";

// The pieces of the checkout that the payment step shares with its first step.

export function SectionTitle({ step, label }: { step: number; label: string }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] font-semibold text-cream-soft">
        {step}
      </span>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-ink">{label}</p>
    </div>
  );
}

export function OrderSummary({
  lines,
  rows,
  note,
  className = "",
  totalLabel,
  couponSlot,
  addressSummary,
  onEditAddress,
}: {
  lines: {
    key: string;
    href?: string;
    image: { src: string; alt: string };
    name: string;
    meta: string;
    amount: string;
    quantity?: number;
    onQuantityChange?: (quantity: number) => void;
    onRemove?: () => void;
  }[];
  rows: { label: string; value: string; strong?: boolean }[];
  note?: string;
  className?: string;
  /** The order total, shown in the phone's collapsed header. */
  totalLabel: string;
  couponSlot?: React.ReactNode;
  /** One-line shipping-address recap — only passed on the payment step, so a
   * shopper double-checking their card details can still catch (and fix) a
   * wrong address without abandoning the order entirely. */
  addressSummary?: string;
  onEditAddress?: () => void;
}) {
  // On a phone the summary sits above the form, collapsed to one line with the
  // total (it used to push the form a full screen down); from `lg` up it is
  // the always-open column beside the form.
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
    <button
      type="button"
      onClick={() => setOpen((value) => !value)}
      aria-expanded={open}
      className="flex min-h-14 w-full items-center gap-2.5 border border-sand bg-cream-soft px-4 text-left text-xs font-bold uppercase tracking-[0.12em] text-ink lg:hidden"
    >
      <span className="flex-1">Resumen del pedido</span>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className={`h-[18px] w-[18px] text-velvet transition-transform duration-500 ease-[var(--ease-soft)] ${open ? "rotate-180" : ""}`}
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
      <b className="text-base tracking-normal">{totalLabel}</b>
    </button>
    <div
      className={`grid transition-[grid-template-rows] duration-500 ease-[var(--ease-soft)] lg:grid-rows-[1fr] ${
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      }`}
    >
    <div className="min-h-0 overflow-hidden lg:overflow-visible">
    <div className="border border-t-0 border-sand bg-cream-soft p-5 sm:p-6 lg:border-t">
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
        Tu pedido
      </p>
      <ul className="mt-3 flex flex-col divide-y divide-sand">
        {lines.map((line) => (
          <li key={line.key} className="flex gap-3 py-3 first:pt-0">
            {line.href ? (
              <Link
                href={line.href}
                className="relative h-24 w-20 shrink-0 overflow-hidden bg-sand"
              >
                <Image src={line.image.src} alt={line.image.alt} fill sizes="80px" className="object-cover" />
              </Link>
            ) : (
              <div className="relative h-24 w-20 shrink-0 overflow-hidden bg-sand">
                <Image src={line.image.src} alt={line.image.alt} fill sizes="80px" className="object-cover" />
              </div>
            )}
            <div className="flex flex-1 justify-between gap-2">
              <div className="flex flex-col justify-between">
                <div>
                  {line.href ? (
                    <Link href={line.href} className="text-sm text-ink hover:text-velvet">
                      {line.name}
                    </Link>
                  ) : (
                    <p className="text-sm text-ink">{line.name}</p>
                  )}
                  <p className="mt-0.5 text-xs uppercase tracking-[0.1em] text-ink-muted">{line.meta}</p>
                </div>
                {line.onQuantityChange && line.quantity !== undefined && (
                  <div className="flex w-fit items-center self-start border border-sand">
                    <button
                      type="button"
                      aria-label="Disminuir cantidad"
                      onClick={() => line.onQuantityChange!(line.quantity! - 1)}
                      className="flex h-9 w-9 items-center justify-center text-ink hover:bg-paper"
                    >
                      −
                    </button>
                    <span className="w-7 text-center text-xs">{line.quantity}</span>
                    <button
                      type="button"
                      aria-label="Aumentar cantidad"
                      onClick={() => line.onQuantityChange!(line.quantity! + 1)}
                      className="flex h-9 w-9 items-center justify-center text-ink hover:bg-paper"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end justify-between">
                {line.onRemove ? (
                  <button
                    type="button"
                    onClick={line.onRemove}
                    aria-label="Quitar del pedido"
                    className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted transition-colors hover:text-velvet"
                  >
                    <RemoveIcon />
                  </button>
                ) : (
                  <span />
                )}
                <p className="shrink-0 text-sm font-medium text-ink">{line.amount}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {addressSummary && (
        <div className="mt-4 border-t border-sand pt-4">
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">
              Dirección de envío
            </p>
            {onEditAddress && (
              <button
                type="button"
                onClick={onEditAddress}
                className="shrink-0 text-xs font-medium uppercase tracking-[0.1em] text-ink-muted underline-offset-2 hover:text-velvet hover:underline"
              >
                Editar
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-ink">{addressSummary}</p>
        </div>
      )}

      {couponSlot && <div className="mt-4">{couponSlot}</div>}

      <div className="mt-4 flex flex-col gap-1.5 border-t border-sand pt-4 text-sm">
        {rows.map((row) => (
          <div
            key={row.label}
            className={`flex justify-between ${row.strong ? "text-base font-semibold text-ink" : "text-ink-muted"}`}
          >
            <span>{row.label}</span>
            <span className={row.strong ? "text-ink" : "text-ink"}>{row.value}</span>
          </div>
        ))}
      </div>

      {note && <p className="mt-3 text-xs text-ink-muted">{note}</p>}

      <div className="mt-5 flex items-center gap-2 border-t border-sand pt-4 text-xs text-ink-muted">
        <LockIcon />
        Pago 100% seguro y encriptado
      </div>
    </div>
    </div>
    </div>
    </div>
  );
}

/**
 * Phone-only bar pinned to the bottom with the total and the button that
 * submits the form above (through the `form` attribute, so it needs no extra
 * logic). On desktop the button stays at the end of the form.
 */
export function PayBar({
  formId,
  total,
  totalLabel,
  label,
  busyLabel,
  disabled,
  busy,
  message = null,
}: {
  /** What just went wrong, said right above the button. */
  message?: string | null;
  formId: string;
  total: string;
  totalLabel: string;
  label: string;
  busyLabel: string;
  disabled: boolean;
  busy: boolean;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-sand bg-paper/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
      {message && !busy && (
        <p className="mb-2 text-center text-xs font-bold text-velvet">{message}</p>
      )}
    <div className="flex items-center gap-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">{totalLabel}</p>
        <p className="text-xl font-black leading-tight text-ink">{total}</p>
      </div>
      <button
        type="submit"
        form={formId}
        disabled={disabled}
        className="flex h-[52px] shrink-0 basis-[56%] items-center justify-center gap-2.5 bg-ink px-3 text-xs font-bold uppercase tracking-[0.16em] text-cream-soft transition-colors hover:bg-velvet disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy && <Spinner className="border-cream-soft/40 border-t-cream-soft" />}
        {busy ? busyLabel : label}
      </button>
    </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <rect x="4" y="10" width="16" height="10" rx="1" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function RemoveIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
