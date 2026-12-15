import { CopyButton } from "@/components/apartado/CopyButton";
import type { OrderLinkBankDetails } from "@/types/order-link";

function BankRow({
  label,
  value,
  copyLabel,
  mono = false,
}: {
  label: string;
  value: string;
  /** Adds a «Copiar» button next to the value. */
  copyLabel?: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">{label}</dt>
        <dd className={`mt-0.5 break-all text-sm font-medium text-ink ${mono ? "font-mono tracking-wide" : ""}`}>{value}</dd>
      </div>
      {copyLabel && <CopyButton value={value} label={copyLabel} />}
    </div>
  );
}

/**
 * The one block she needs open while she is in her banking app: the exact amount
 * and the account, each with its «Copiar» so nothing is retyped.
 */
export function TransferCard({
  amount,
  plainAmount,
  bank,
}: {
  /** Formatted amount, or `null` while it can't be known yet (shipping not chosen). */
  amount: string | null;
  /** Bare number for the banking app («1655.00»); `null` together with `amount`. */
  plainAmount: string | null;
  bank: OrderLinkBankDetails;
}) {
  return (
    <div className="border border-ink bg-paper">
      <div className="flex items-center justify-between gap-3 border-b border-sand bg-cream-soft p-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">Monto exacto</p>
          <p className="mt-0.5 text-2xl font-black text-ink">{amount ?? "Elige tu envío"}</p>
        </div>
        {plainAmount && <CopyButton value={plainAmount} label="Copiar monto" />}
      </div>
      <dl className="divide-y divide-sand">
        <BankRow label="Banco" value={bank.bank} />
        <BankRow label="Titular" value={bank.accountHolder} />
        <BankRow label="CLABE" value={bank.clabe} copyLabel="Copiar CLABE" mono />
        {bank.concept && <BankRow label="Concepto" value={bank.concept} copyLabel="Copiar concepto" />}
      </dl>
    </div>
  );
}
