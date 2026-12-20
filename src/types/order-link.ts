import type { OrderItem, OrderStatus, ShippingAddress } from "@/types/order";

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

/** Envío conjunto: los pedidos de la misma clienta que salen en un solo paquete. */
export interface OrderLinkShipmentGroup {
  members: { orderNumber: string; pieces: number; isBase: boolean; paid: boolean }[];
  pieces: number;
  maxPieces: number;
  /** Otro pedido del paquete ya pagó el envío: aquí no se pide dirección ni se cobra envío. */
  shippingCovered: boolean;
  coveredBy?: string;
  allPaid: boolean;
}

/** `GET /store/orders/link/:token` (amounts in decimal pesos). */
export interface OrderLinkSummary {
  orderNumber: string;
  status: OrderStatus;
  customerName?: string;
  /** False when the order was taken without an email: the balance form then asks for one. */
  hasEmail: boolean;
  currency: string;
  /** Same lines as an order's (`OrderItemDto`): `productName`/`productImage`, `size`/`color`, or `selections` for a set. */
  items: OrderItem[];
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
  /** True once her approved transfers cover items + shipping (she paid everything up front). */
  fullyPaid: boolean;
  /** `null` (o ausente, con una API anterior) cuando el pedido sale solo. */
  shipment?: OrderLinkShipmentGroup | null;
}

/** What she pays with her first transfer: the deposit, or everything with the shipping included. */
export type FirstPaymentPlan = "DEPOSIT" | "FULL";

export interface SubmitDepositInput {
  file: File;
  plan: FirstPaymentPlan;
  /** Only with `plan: "FULL"`. */
  shippingAddress?: ShippingAddress;
  shippingMethod?: string;
  email?: string;
}

export interface SubmitBalanceInput {
  file: File;
  /** Se omiten cuando el envío ya lo cubre otro pedido del paquete. */
  shippingAddress?: ShippingAddress;
  shippingMethod?: string;
  email?: string;
}
