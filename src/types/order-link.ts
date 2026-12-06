import type { OrderStatus, ShippingAddress } from "@/types/order";

export interface OrderLinkItem {
  name: string;
  quantity: number;
  size?: string;
  color?: string;
  unitPrice: number;
  lineTotal: number;
  image?: string;
}

export interface OrderLinkPayment {
  kind: "DEPOSIT" | "BALANCE";
  status: "UNDER_REVIEW" | "APPROVED" | "REJECTED";
  amount: number;
  submittedAt: string;
  rejectionReason?: string | null;
}

export interface OrderLinkBankDetails {
  bank: string;
  accountHolder: string;
  clabe: string;
  concept?: string;
}

/** Rules come from the API settings — never hardcode the days or the fee. */
export interface OrderLinkRules {
  depositPercent: number;
  balanceGraceDays: number;
  lateFeePerUnit: number;
  forfeitAfterDays: number;
}

/** `GET /store/orders/link/:token` (amounts in decimal pesos). */
export interface OrderLinkSummary {
  orderNumber: string;
  status: OrderStatus;
  customerName?: string;
  /** False when the order was taken without an email: the balance form then asks for one. */
  hasEmail: boolean;
  currency: string;
  items: OrderLinkItem[];
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  total: number;
  deposit: number;
  lateFee: number;
  /** What to transfer next, for the current status. */
  amountDue: number;
  readyAt?: string | null;
  balanceDueAt?: string | null;
  forfeitAt?: string | null;
  bankDetails: OrderLinkBankDetails | null;
  rules: OrderLinkRules;
  payments: OrderLinkPayment[];
}

export interface SubmitBalanceInput {
  file: File;
  shippingAddress: ShippingAddress;
  shippingMethod: string;
  email?: string;
}
