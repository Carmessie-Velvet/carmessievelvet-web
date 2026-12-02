import { apiFetch } from "@/lib/api-client";
import type { OrderLinkSummary, SubmitBalanceInput } from "@/types/order-link";

/**
 * The buyer's personal reservation page (bank-transfer orders). The token in
 * the URL is the only credential; the API answers a generic 404 for a wrong,
 * replaced or finished link. Contract: TRANSFER-ORDERS-HANDOFF.md §4.1.
 */
export interface OrderLinkService {
  get(token: string): Promise<OrderLinkSummary>;
  submitDepositReceipt(token: string, file: File): Promise<OrderLinkSummary>;
  submitBalance(token: string, input: SubmitBalanceInput): Promise<OrderLinkSummary>;
}

const base = (token: string) => `/store/orders/link/${encodeURIComponent(token)}`;

export class RestOrderLinkService implements OrderLinkService {
  get(token: string) {
    return apiFetch<OrderLinkSummary>(base(token));
  }

  submitDepositReceipt(token: string, file: File) {
    const body = new FormData();
    body.append("file", file);
    return apiFetch<OrderLinkSummary>(`${base(token)}/deposit-receipt`, {
      method: "POST",
      body,
    });
  }

  submitBalance(token: string, input: SubmitBalanceInput) {
    const body = new FormData();
    body.append("file", input.file);
    // A form cannot nest objects: the API reads the address as a JSON string.
    // `state` is response-only (the API derives it from `stateCode`).
    const address = { ...input.shippingAddress };
    delete address.state;
    body.append("shippingAddress", JSON.stringify(address));
    body.append("shippingMethod", input.shippingMethod);
    if (input.email) body.append("email", input.email);
    return apiFetch<OrderLinkSummary>(`${base(token)}/balance`, {
      method: "POST",
      body,
    });
  }
}

export const orderLinkService: OrderLinkService = new RestOrderLinkService();
