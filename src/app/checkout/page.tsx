"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import type { Appearance } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { useCart } from "@/context/cart-context";
import { useAuth } from "@/context/auth-context";
import { useAuthModal } from "@/context/auth-modal-context";
import { orderService } from "@/services/order-service";
import { shippingService } from "@/services/shipping-service";
import { addressService } from "@/services/address-service";
import { productService } from "@/services/product-service";
import { userService } from "@/services/user-service";
import { locationService } from "@/services/location-service";
import { getErrorMessage } from "@/lib/get-error-message";
import { ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format-currency";
import { cartItemKey } from "@/lib/cart-item-key";
import { formatVariantMeta } from "@/lib/format-variant-meta";
import { formatShippingMethodCode } from "@/lib/shipping-method-label";
import { clearPendingOrder, savePendingOrder } from "@/lib/pending-order";
import { confirmOrderPayment } from "@/lib/confirm-order-payment";
import { cardBrandLabel } from "@/lib/card-brand-label";
import { usePurchaseWindow } from "@/lib/use-purchase-window";
import { describeOpenDays, formatCountdown } from "@/lib/purchase-window";
import { EMAIL_MISMATCH_MESSAGE, emailsMatch } from "@/lib/emails-match";
import { FormField } from "@/components/ui/FormField";
import { ConfirmEmailField } from "@/components/ui/ConfirmEmailField";
import { buttonClasses } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import type { CreateOrderResult, ShippingAddress } from "@/types/order";
import type { ShippingMethod } from "@/types/shipping";
import type { UserAddress } from "@/types/address";
import type { MxState } from "@/types/mx-state";
import type { CouponInvalidReason, CouponPreview } from "@/types/coupon";
import type { PaymentMethod } from "@/types/user";
import { getLeadTime } from "@/lib/lead-time";

const COUPON_REASON_LABELS: Record<CouponInvalidReason, string> = {
  NOT_FOUND: "No encontramos ese cupón.",
  DISABLED: "Este cupón ya no está disponible.",
  NOT_STARTED: "Este cupón todavía no está activo.",
  EXPIRED: "Este cupón ya expiró.",
  USAGE_LIMIT_REACHED: "Este cupón alcanzó su límite de usos.",
  BELOW_MINIMUM_AMOUNT: "Tu compra no alcanza el mínimo para aplicar este cupón.",
};

const EMPTY_ADDRESS: ShippingAddress = {
  fullName: "",
  phone: "",
  street: "",
  extNumber: "",
  intNumber: "",
  suburb: "",
  city: "",
  stateCode: "",
  postalCode: "",
  country: "MX",
  reference: "",
};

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

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotal, clear, removeItem, setQuantity } = useCart();
  const { user, isAuthenticated } = useAuth();
  const { open: openAuthModal } = useAuthModal();
  const purchaseWindow = usePurchaseWindow();

  const [address, setAddress] = useState<ShippingAddress>(EMPTY_ADDRESS);
  const [guestEmail, setGuestEmail] = useState("");
  // A guest types their email twice (the order's tracking and every email go
  // there, and nothing else proves it's right). Not sent to the API.
  const [confirmGuestEmail, setConfirmGuestEmail] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [savePaymentMethod, setSavePaymentMethod] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<CreateOrderResult | null>(null);
  const [savedMethods, setSavedMethods] = useState<PaymentMethod[] | null>(null);
  const [postalCodeNotFound, setPostalCodeNotFound] = useState(false);
  const [mxStates, setMxStates] = useState<MxState[] | null>(null);
  const [suburbOptions, setSuburbOptions] = useState<string[]>([]);
  const [shippingMethods, setShippingMethods] = useState<ShippingMethod[] | null>(null);
  const [shippingMethodsError, setShippingMethodsError] = useState(false);
  const [shippingMethodCode, setShippingMethodCode] = useState<string | null>(null);
  const selectedShipping =
    shippingMethods?.find((method) => method.code === shippingMethodCode) ?? null;
  const hasMadeToOrderItems = items.some((item) => item.product.madeToOrder);
  const leadTime = getLeadTime();

  const [savedAddresses, setSavedAddresses] = useState<UserAddress[] | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("new");
  const usingSavedAddress =
    isAuthenticated && !!savedAddresses && savedAddresses.length > 0 && selectedAddressId !== "new";

  // The shipping catalog is admin-editable and priced server-side, so it has
  // to come from the API on every visit — there's no safe local copy to fall
  // back to, and `POST /orders` 400s without a valid code from this list.
  useEffect(() => {
    let cancelled = false;
    shippingService
      .getMethods()
      .then((methods) => {
        if (cancelled) return;
        setShippingMethods(methods);
        // Preselect Express by default (client's preference) — falls back to
        // the cheapest option if the catalog ever stops having an EXPRESS
        // code (it's admin-editable, not a fixed enum).
        const preferred =
          methods.find((method) => method.code.toUpperCase() === "EXPRESS") ??
          [...methods].sort((a, b) => a.price - b.price)[0];
        setShippingMethodCode(preferred ? preferred.code : null);
      })
      .catch(() => {
        if (!cancelled) setShippingMethodsError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetched once here (not re-fetched in the payment step) so the "guardar
  // tarjeta" checkbox below can hide itself for a shopper who already has a
  // saved card — showing "save this card" before they've even reached the
  // card form is exactly what read as broken.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    userService
      .getPaymentMethods()
      .then((methods) => {
        if (!cancelled) setSavedMethods(methods);
      })
      .catch(() => {
        // Best-effort — worst case the checkbox just stays visible.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Same idea as saved cards: an address picker only makes sense once we
  // know whether any are saved. `GET /me/addresses` already sorts the
  // default address first, so preselecting index 0 picks the default.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    addressService
      .getAll()
      .then((addresses) => {
        if (cancelled) return;
        setSavedAddresses(addresses);
        if (addresses.length > 0) setSelectedAddressId(addresses[0].id);
      })
      .catch(() => {
        // Best-effort — worst case the shopper just types the address in.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Prefills from the shipping address of the user's most recent order, but
  // only while the form is still untouched — an address the shopper already
  // started editing (even to a blank field) should never be clobbered by a
  // fetch that resolves later.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    orderService
      .getMyOrders()
      .then((orders) => {
        if (cancelled || orders.length === 0) return;
        const mostRecent = [...orders].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )[0];
        // Built as an explicit allow-list, not a spread of
        // `mostRecent.shippingAddress` — that response includes `state` (the
        // full name, derived server-side from `stateCode`), which `POST
        // /orders` rejects if it's sent back (`forbidNonWhitelisted`).
        // Nullable columns with no historical backfill (`intNumber`,
        // `reference`) also come back as JSON `null`, not omitted — coerce to
        // "" or React warns about a controlled input receiving `null`.
        setAddress((prev) => {
          if (prev !== EMPTY_ADDRESS) return prev;
          const source = mostRecent?.shippingAddress;
          // A transfer order doesn't carry an address until it's settled.
          if (!source) return prev;
          return {
            fullName: source.fullName,
            phone: source.phone ?? "",
            street: source.street,
            extNumber: source.extNumber,
            intNumber: source.intNumber ?? "",
            suburb: source.suburb,
            city: source.city,
            stateCode: source.stateCode,
            postalCode: source.postalCode,
            country: source.country,
            reference: source.reference ?? "",
          };
        });
      })
      .catch(() => {
        // Best-effort — the shopper just types the address manually if this fails.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // The state-code catalog is Enviatodo's own (not SEPOMEX/CFDI — they
  // differ in 7 states), so it has to come from the API rather than a
  // hardcoded list.
  useEffect(() => {
    let cancelled = false;
    locationService
      .getMxStates()
      .then((states) => {
        if (!cancelled) setMxStates(states);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Autofills city/state/colonia from the postal code once it's a complete
  // 5-digit CP, so a typo there gets caught by "that doesn't look like a
  // real Mexican postal code" instead of silently reaching the courier.
  // Never overwrites a field the shopper already typed themselves.
  useEffect(() => {
    const postalCode = address.postalCode;
    if (!/^\d{5}$/.test(postalCode)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets derived lookup state when the CP stops being a full 5 digits
      setPostalCodeNotFound(false);
      setSuburbOptions([]);
      return;
    }
    let cancelled = false;
    locationService.lookupPostalCode(postalCode).then((result) => {
      if (cancelled) return;
      if (!result) {
        setPostalCodeNotFound(true);
        setSuburbOptions([]);
        return;
      }
      setPostalCodeNotFound(false);
      setSuburbOptions(result.suburbs);
      setAddress((prev) =>
        prev.postalCode === postalCode
          ? {
              ...prev,
              city: prev.city || result.city,
              stateCode: prev.stateCode || result.stateCode,
              suburb:
                prev.suburb || (result.suburbs.length === 1 ? result.suburbs[0] : prev.suburb),
            }
          : prev
      );
    });
    return () => {
      cancelled = true;
    };
  }, [address.postalCode]);

  if (items.length === 0 && !order) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center sm:px-6">
        <h1 className="text-2xl font-black uppercase tracking-tight text-ink">
          Tu carrito está vacío
        </h1>
        <Link href="/tienda" className={`${buttonClasses("solid")} mt-8`}>
          Ir a la tienda
        </Link>
      </div>
    );
  }

  // Which days checkout is open is admin-configurable (`GET /store/status`,
  // see use-purchase-window.ts) — the cart itself stays editable any day
  // (see /carrito), this is the one place purchases are actually gated.
  // Never blocks once `order` exists (mid-payment): a shopper who already
  // created the order shouldn't get locked out just because the window
  // happened to close while they were paying.
  if (purchaseWindow && !purchaseWindow.isOpen && !order) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center sm:px-6">
        <h1 className="text-2xl font-black uppercase tracking-tight text-ink">
          Pedidos cerrados por hoy
        </h1>
        <p className="mt-3 text-sm text-ink-muted">
          Procesamos pedidos {describeOpenDays(purchaseWindow.closedDays)}. Tu carrito te está
          esperando — vuelve en ese horario para completar tu compra.
        </p>
        <p className="mt-6 text-2xl font-black tracking-tight text-velvet tabular-nums">
          {formatCountdown(purchaseWindow.secondsRemaining ?? 0)}
        </p>
        <Link href="/carrito" className={`${buttonClasses("solid")} mt-8`}>
          Volver al carrito
        </Link>
      </div>
    );
  }

  function updateAddress<K extends keyof ShippingAddress>(key: K, value: string) {
    setAddress((prev) => ({ ...prev, [key]: value }));
  }

  async function handleCreateOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedShipping) {
      setError("Elige un método de envío para continuar.");
      return;
    }
    // The field already blocks the submit through the browser's validation;
    // this covers a submit that gets past it.
    if (!isAuthenticated && !emailsMatch(guestEmail, confirmGuestEmail)) {
      setError(EMAIL_MISMATCH_MESSAGE);
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await orderService.createOrder({
        guestEmail: isAuthenticated ? undefined : guestEmail,
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          ...(item.selections
            ? {
                selections: item.selections.map(({ componentId, size, color }) => ({
                  componentId,
                  size,
                  color,
                })),
              }
            : { size: item.size, color: item.color }),
        })),
        ...(usingSavedAddress
          ? { shippingAddressId: selectedAddressId }
          : { shippingAddress: address }),
        shippingMethod: selectedShipping.code,
        couponCode: couponCode || undefined,
        savePaymentMethod: isAuthenticated ? savePaymentMethod : undefined,
      });
      setOrder(result);
    } catch (err) {
      // Two different 404s can come out of this call — a shipping method
      // retired/repriced away, or (new) a saved address deleted from another
      // tab/device between page load and submit. Neither raw English string
      // is worth showing a Spanish-speaking shopper, and they need different
      // fixes (reload the catalog vs. pick another address), so tell them
      // apart by message content rather than lumping both under one status.
      const isAddressNotFound =
        err instanceof ApiError && /shipping address/i.test(err.message);
      setError(
        getErrorMessage(err, "No se pudo crear el pedido.", {
          404: isAddressNotFound
            ? "Esa dirección ya no está disponible. Elige otra o agrega una nueva."
            : "El método de envío que elegiste ya no está disponible. Recarga la página para ver las opciones actuales.",
          // Belt-and-suspenders: the client-side gate above should already
          // keep a shopper from reaching this call while closed, but a
          // stale fetch or an admin closing the store mid-checkout can still
          // race past it — the backend has the final word either way.
          403: "La tienda no está aceptando pedidos en este momento. Recarga la página para ver el horario actual.",
        })
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleValidateCoupon() {
    const code = couponCode.trim();
    if (!code) return;
    setIsValidatingCoupon(true);
    setCouponPreview(null);
    try {
      const result = await productService.validateCoupon(
        code,
        items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          ...(item.size ? { size: item.size, color: item.color } : {}),
        }))
      );
      setCouponPreview(result);
    } catch {
      setCouponPreview({
        valid: false,
        reason: "NOT_FOUND",
        message: "No se pudo validar el cupón.",
        code,
      });
    } finally {
      setIsValidatingCoupon(false);
    }
  }

  if (order) {
    return (
      <PaymentStep
        order={order}
        savedMethods={savedMethods}
        onSuccess={(orderNumber) => {
          clear();
          router.push(
            isAuthenticated
              ? `/cuenta/pedidos/${order.id}`
              : `/checkout/confirmacion?order=${encodeURIComponent(orderNumber)}`
          );
        }}
        onEditAddress={() => setOrder(null)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6 sm:pt-14 lg:pb-14">
      <h1 className="text-[26px] font-black uppercase leading-none tracking-tight text-ink sm:text-3xl">
        Finalizar compra
      </h1>

      <div className="mt-6 grid gap-6 sm:mt-8 lg:grid-cols-[1.5fr_1fr] lg:items-start lg:gap-16">
        <form id="checkout-form" onSubmit={handleCreateOrder} className="flex min-w-0 flex-col gap-8 lg:order-1">
          <section>
            <div className="mb-4 flex items-center justify-between gap-4">
              <SectionTitle step={1} label="Contacto" />
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => openAuthModal("login")}
                  className="text-xs font-medium uppercase tracking-[0.16em] text-ink underline underline-offset-2 transition-colors hover:text-velvet"
                >
                  Iniciar sesión
                </button>
              )}
            </div>
            {!isAuthenticated && (
              <div className="flex flex-col gap-4">
                <FormField
                  id="guestEmail"
                  label="Correo electrónico"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                />
                <ConfirmEmailField
                  id="confirmGuestEmail"
                  email={guestEmail}
                  value={confirmGuestEmail}
                  onChange={setConfirmGuestEmail}
                />
              </div>
            )}
            {isAuthenticated && user && (
              <p className="text-sm text-ink-muted">
                Se usará el correo de tu cuenta: <span className="text-ink">{user.email}</span>
              </p>
            )}
          </section>

          <section>
            <SectionTitle step={2} label="Dirección de envío" />

            {isAuthenticated && savedAddresses && savedAddresses.length > 0 && (
              <SavedAddressPicker
                addresses={savedAddresses}
                selectedId={selectedAddressId}
                onSelect={setSelectedAddressId}
              />
            )}

            {!usingSavedAddress && (
              <div
                className={
                  isAuthenticated && savedAddresses && savedAddresses.length > 0
                    ? "mt-4 flex flex-col gap-4"
                    : "flex flex-col gap-4"
                }
              >
                <FormField
                  id="fullName"
                  label="Nombre completo"
                  autoComplete="name"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  required
                  value={address.fullName}
                  onChange={(e) => updateAddress("fullName", e.target.value)}
                />
                <FormField
                  id="phone"
                  label="Teléfono"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="next"
                  required
                  value={address.phone}
                  onChange={(e) => updateAddress("phone", e.target.value)}
                />
                <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
                  <FormField
                    id="street"
                    label="Calle"
                    autoComplete="address-line1"
                    enterKeyHint="next"
                    required
                    value={address.street}
                    onChange={(e) => updateAddress("street", e.target.value)}
                  />
                  <FormField
                    id="extNumber"
                    label="Núm. exterior"
                    autoComplete="off"
                    enterKeyHint="next"
                    required
                    value={address.extNumber}
                    onChange={(e) => updateAddress("extNumber", e.target.value)}
                  />
                </div>
                <FormField
                  id="intNumber"
                  label="Núm. interior / depto (opcional)"
                  autoComplete="address-line2"
                  enterKeyHint="next"
                  value={address.intNumber}
                  onChange={(e) => updateAddress("intNumber", e.target.value)}
                />
                <FormField
                  id="postalCode"
                  label="Código postal"
                  required
                  autoComplete="postal-code"
                  enterKeyHint="next"
                  inputMode="numeric"
                  pattern="\d{5}"
                  maxLength={5}
                  value={address.postalCode}
                  onChange={(e) =>
                    updateAddress("postalCode", e.target.value.replace(/\D/g, "").slice(0, 5))
                  }
                />
                {postalCodeNotFound && (
                  <p className="-mt-2 text-xs text-ink-muted">
                    No encontramos ese código postal — verifica que sea correcto.
                  </p>
                )}
                {suburbOptions.length > 1 ? (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="suburb"
                      className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted"
                    >
                      Colonia
                    </label>
                    <select
                      id="suburb"
                      required
                      autoComplete="address-level3"
                      value={address.suburb}
                      onChange={(e) => updateAddress("suburb", e.target.value)}
                      className="h-[54px] border border-sand bg-paper px-3 text-base text-ink outline-none transition-all duration-200 focus:border-ink focus:shadow-[0_0_0_3px_rgba(75,21,48,0.08)]"
                    >
                      <option value="" disabled>
                        Selecciona una colonia
                      </option>
                      {suburbOptions.map((suburb) => (
                        <option key={suburb} value={suburb}>
                          {suburb}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <FormField
                    id="suburb"
                    label="Colonia"
                    autoComplete="address-level3"
                    enterKeyHint="next"
                    required
                    value={address.suburb}
                    onChange={(e) => updateAddress("suburb", e.target.value)}
                  />
                )}
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    id="city"
                    label="Ciudad"
                    autoComplete="address-level2"
                    enterKeyHint="next"
                    required
                    value={address.city}
                    onChange={(e) => updateAddress("city", e.target.value)}
                  />
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="stateCode"
                      className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted"
                    >
                      Estado
                    </label>
                    <select
                      id="stateCode"
                      required
                      autoComplete="address-level1"
                      value={address.stateCode}
                      onChange={(e) => updateAddress("stateCode", e.target.value)}
                      className="h-[54px] border border-sand bg-paper px-3 text-base text-ink outline-none transition-all duration-200 focus:border-ink focus:shadow-[0_0_0_3px_rgba(75,21,48,0.08)]"
                    >
                      <option value="" disabled>
                        {mxStates ? "Selecciona un estado" : "Cargando…"}
                      </option>
                      {mxStates?.map((state) => (
                        <option key={state.code} value={state.code}>
                          {state.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <FormField
                  id="reference"
                  label="Referencia / entre calles (opcional)"
                  autoComplete="off"
                  enterKeyHint="done"
                  value={address.reference}
                  onChange={(e) => updateAddress("reference", e.target.value)}
                />
                {isAuthenticated && (
                  <p className="-mt-2 text-xs text-ink-muted">
                    Esta dirección se guardará en tu cuenta para tu próxima compra.
                  </p>
                )}
              </div>
            )}
          </section>

          <section>
            <SectionTitle step={3} label="Método de envío" />
            {shippingMethodsError || shippingMethods?.length === 0 ? (
              <p className="text-sm text-velvet">
                No pudimos cargar los métodos de envío. Recarga la página para
                intentar de nuevo.
              </p>
            ) : !shippingMethods ? (
              <p className="text-sm text-ink-muted">Cargando opciones de envío…</p>
            ) : (
              <div className="flex flex-col gap-3">
                {shippingMethods.map((method) => (
                  <label
                    key={method.code}
                    className={`flex min-h-[68px] cursor-pointer items-center justify-between gap-4 border px-4 py-3 transition-colors ${
                      shippingMethodCode === method.code
                        ? "border-ink bg-cream-soft"
                        : "border-sand hover:border-ink"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="shippingMethod"
                        value={method.code}
                        checked={shippingMethodCode === method.code}
                        onChange={() => setShippingMethodCode(method.code)}
                        className="h-5 w-5 accent-velvet"
                      />
                      <div>
                        <p className="text-sm text-ink">{formatShippingMethodCode(method.code)}</p>
                        <p className="text-xs text-ink-muted">
                          {method.description ?? method.code}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm font-medium text-ink">
                      {formatCurrency(method.price)}
                    </p>
                  </label>
                ))}
              </div>
            )}

            {hasMadeToOrderItems && (
              <div className="mt-4 border border-sand bg-cream-soft px-4 py-3.5 text-sm text-ink">
                <p className="font-medium">Tu pedido incluye piezas hechas sobre pedido.</p>
                <p className="mt-1 text-ink-muted">
                  Antes de que salga, considera {leadTime.weeks} de elaboración
                  {leadTime.reason ? ` (${leadTime.reason})` : ""}
                  {selectedShipping?.description
                    ? ` — más el tiempo de envío (${selectedShipping.description})`
                    : ", además del tiempo de envío"}
                  . El tiempo de envío empieza a contar hasta que tu pedido esté listo.
                </p>
              </div>
            )}
          </section>

          {isAuthenticated && savedMethods && savedMethods.length === 0 && (
            <label className="flex items-center gap-2 text-sm text-ink-muted">
              <input
                type="checkbox"
                checked={savePaymentMethod}
                onChange={(e) => setSavePaymentMethod(e.target.checked)}
              />
              Guardar la tarjeta que use en el siguiente paso para mis próximas compras
            </label>
          )}

          {error && <p className="text-sm text-velvet">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting || !selectedShipping}
            className={`${buttonClasses("solid")} h-14 max-lg:hidden`}
          >
            {isSubmitting ? "Procesando…" : "Continuar al pago"}
          </button>
        </form>

        <OrderSummary
          className="order-first lg:sticky lg:top-[calc(var(--sticky-top)+1.5rem)] lg:order-2"
          totalLabel={formatCurrency(subtotal + (selectedShipping?.price ?? 0))}
          lines={items.map((item) => {
            const key = cartItemKey(item);
            return {
              key,
              href: `/producto/${item.product.slug}`,
              image: item.product.images[0],
              name: item.product.name,
              meta: formatVariantMeta(item.size, item.selections, item.color),
              amount: formatCurrency(item.product.price * item.quantity),
              quantity: item.quantity,
              onQuantityChange: (quantity: number) => setQuantity(key, quantity),
              onRemove: () => removeItem(key),
            };
          })}
          couponSlot={
            <CouponField
              code={couponCode}
              onCodeChange={(value) => {
                setCouponCode(value);
                setCouponPreview(null);
              }}
              onValidate={handleValidateCoupon}
              isValidating={isValidatingCoupon}
              preview={couponPreview}
            />
          }
          rows={[
            { label: "Subtotal", value: formatCurrency(subtotal) },
            {
              label: selectedShipping
                ? `Envío (${formatShippingMethodCode(selectedShipping.code)})`
                : "Envío",
              value: selectedShipping ? formatCurrency(selectedShipping.price) : "—",
            },
            {
              label: "Total estimado",
              value: formatCurrency(subtotal + (selectedShipping?.price ?? 0)),
              strong: true,
            },
          ]}
          note="El total final (con descuentos o cupón aplicado) se calcula en el siguiente paso."
        />
      </div>

      <PayBar
        formId="checkout-form"
        totalLabel="Total estimado"
        total={formatCurrency(subtotal + (selectedShipping?.price ?? 0))}
        disabled={isSubmitting || !selectedShipping}
        busy={isSubmitting}
        label="Continuar al pago"
        busyLabel="Procesando…"
      />
    </div>
  );
}

function SectionTitle({ step, label }: { step: number; label: string }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] font-semibold text-cream-soft">
        {step}
      </span>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-ink">{label}</p>
    </div>
  );
}

function OrderSummary({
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
function PayBar({
  formId,
  total,
  totalLabel,
  label,
  busyLabel,
  disabled,
  busy,
}: {
  formId: string;
  total: string;
  totalLabel: string;
  label: string;
  busyLabel: string;
  disabled: boolean;
  busy: boolean;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3.5 border-t border-sand bg-paper/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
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
  );
}

function CouponField({
  code,
  onCodeChange,
  onValidate,
  isValidating,
  preview,
}: {
  code: string;
  onCodeChange: (value: string) => void;
  onValidate: () => void;
  isValidating: boolean;
  preview: CouponPreview | null;
}) {
  return (
    <div>
      <label htmlFor="couponCode" className="sr-only">
        Código de cupón o tarjeta de regalo
      </label>
      <div className="flex overflow-hidden rounded-lg border border-ink transition-shadow duration-200 focus-within:shadow-[0_0_0_3px_rgba(75,21,48,0.08)]">
        <input
          id="couponCode"
          placeholder="Cupón o tarjeta de regalo"
          value={code}
          onChange={(e) => onCodeChange(e.target.value.toUpperCase())}
          className="h-12 min-w-0 flex-1 bg-paper px-4 text-base text-ink outline-none placeholder:text-ink-muted"
        />
        <button
          type="button"
          onClick={onValidate}
          disabled={!code.trim() || isValidating}
          className="h-12 shrink-0 border-l border-ink px-5 text-xs font-semibold uppercase tracking-wide text-ink-muted transition-colors enabled:hover:text-ink disabled:cursor-not-allowed disabled:text-ink-muted/40"
        >
          {isValidating ? "Validando…" : "Aplicar"}
        </button>
      </div>

      {preview && preview.valid && (
        <p className="mt-2 text-sm text-ink">
          Cupón aplicado
          {preview.discountAmount !== undefined && (
            <>
              : <span className="font-medium">-{formatCurrency(preview.discountAmount)}</span>
            </>
          )}
        </p>
      )}
      {preview && !preview.valid && (
        <p className="mt-2 text-sm text-velvet">{COUPON_REASON_LABELS[preview.reason]}</p>
      )}
    </div>
  );
}

function PaymentStep({
  order,
  savedMethods,
  onSuccess,
  onEditAddress,
}: {
  order: CreateOrderResult;
  savedMethods: PaymentMethod[] | null;
  onSuccess: (orderNumber: string) => void;
  onEditAddress: () => void;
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
    () => loadStripe(order.publishableKey),
    [order.publishableKey]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6 sm:pt-14 lg:pb-14">
      <h1 className="text-[26px] font-black uppercase leading-none tracking-tight text-ink sm:text-3xl">Pago</h1>

      <div className="mt-6 grid gap-6 sm:mt-8 lg:grid-cols-[1.5fr_1fr] lg:items-start lg:gap-16">
        <div className="lg:order-1">
          <SectionTitle step={4} label="Pago" />

          <div className="border border-sand bg-paper p-5">
            <Elements
              stripe={stripePromise}
              options={{ clientSecret: order.clientSecret, appearance: STRIPE_APPEARANCE }}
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
      setError(stripeError.message ?? "No se pudo procesar el pago.");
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
    setError("No se pudo confirmar el pago. Intenta de nuevo.");
    setIsPaying(false);
  }

  if (isConfirming) {
    return <ConfirmingPayment />;
  }

  return (
    <form id="payment-form" onSubmit={handlePay} className="flex flex-col gap-5">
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
      />
    </form>
  );
}

function SavedAddressPicker({
  addresses,
  selectedId,
  onSelect,
}: {
  addresses: UserAddress[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {addresses.map((addr) => (
        <label
          key={addr.id}
          className={`flex cursor-pointer items-start gap-3 border px-4 py-3 text-sm transition-colors ${
            selectedId === addr.id ? "border-ink" : "border-sand hover:border-ink"
          }`}
        >
          <input
            type="radio"
            name="savedAddress"
            checked={selectedId === addr.id}
            onChange={() => onSelect(addr.id)}
            className="mt-0.5 accent-ink"
          />
          <div>
            <p className="text-ink">
              {addr.fullName}
              {addr.isDefault && (
                <span className="ml-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-velvet">
                  Predeterminada
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {addr.street} {addr.extNumber}
              {addr.intNumber ? `, Int. ${addr.intNumber}` : ""}, {addr.suburb}, {addr.city},{" "}
              {addr.state} {addr.postalCode}
            </p>
          </div>
        </label>
      ))}
      <label
        className={`flex cursor-pointer items-center gap-3 border px-4 py-3 text-sm transition-colors ${
          selectedId === "new" ? "border-ink" : "border-sand hover:border-ink"
        }`}
      >
        <input
          type="radio"
          name="savedAddress"
          checked={selectedId === "new"}
          onChange={() => onSelect("new")}
          className="accent-ink"
        />
        <span className="text-ink">Usar otra dirección</span>
      </label>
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
