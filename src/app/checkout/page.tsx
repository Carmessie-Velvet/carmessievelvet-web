"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
import { usePurchaseWindow } from "@/lib/use-purchase-window";
import { describeOpenDays, formatCountdown } from "@/lib/purchase-window";
import { EMAIL_MISMATCH_MESSAGE, emailsMatch } from "@/lib/emails-match";
import { FormField } from "@/components/ui/FormField";
import { ConfirmEmailField } from "@/components/ui/ConfirmEmailField";
import { buttonClasses } from "@/components/ui/Button";
import { OrderSummary, PayBar, SectionTitle } from "@/components/checkout/OrderSummary";
import { PaymentStep } from "@/components/checkout/PaymentStep";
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
                    maxLength={100}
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
                  // No `address-line2`: el navegador metía ahí la colonia o la
                  // referencia, casi siempre más larga que un número interior.
                  autoComplete="off"
                  maxLength={100}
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
