"use client";

import { useEffect, useState } from "react";
import { ADDRESS_NUMBER_MAX_LENGTH } from "@/lib/address-limits";
import { FormField } from "@/components/ui/FormField";
import { formatCurrency } from "@/lib/format-currency";
import { locationService } from "@/services/location-service";
import { shippingService } from "@/services/shipping-service";
import type { MxState } from "@/types/mx-state";
import type { ShippingAddress } from "@/types/order";
import type { ShippingMethod } from "@/types/shipping";

export const EMPTY_ADDRESS: ShippingAddress = {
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

interface BalanceFormProps {
  address: ShippingAddress;
  onAddressChange: (address: ShippingAddress) => void;
  shippingMethod: string;
  onShippingMethodChange: (code: string, method: ShippingMethod | null) => void;
  /** Collected only when the order was created without an email. */
  needsEmail: boolean;
  email: string;
  onEmailChange: (email: string) => void;
}

/** Address + shipping method the buyer fills in when she settles the balance. */
export function BalanceForm({
  address,
  onAddressChange,
  shippingMethod,
  onShippingMethodChange,
  needsEmail,
  email,
  onEmailChange,
}: BalanceFormProps) {
  const [states, setStates] = useState<MxState[]>([]);
  const [methods, setMethods] = useState<ShippingMethod[]>([]);
  const [suburbs, setSuburbs] = useState<string[]>([]);
  const [cpNotFound, setCpNotFound] = useState(false);

  useEffect(() => {
    locationService.getMxStates().then(setStates).catch(() => setStates([]));
    shippingService.getMethods().then(setMethods).catch(() => setMethods([]));
  }, []);

  function update<K extends keyof ShippingAddress>(key: K, value: ShippingAddress[K]) {
    onAddressChange({ ...address, [key]: value });
  }

  // Autofill city/state/colonia from the postal code, never overwriting what
  // the buyer already typed (same behaviour as the checkout).
  useEffect(() => {
    const cp = address.postalCode;
    if (!/^\d{5}$/.test(cp)) return;
    let cancelled = false;
    locationService.lookupPostalCode(cp).then((result) => {
      if (cancelled) return;
      if (!result) {
        setCpNotFound(true);
        setSuburbs([]);
        return;
      }
      setCpNotFound(false);
      setSuburbs(result.suburbs);
      onAddressChange({
        ...address,
        city: address.city || result.city,
        stateCode: address.stateCode || result.stateCode,
        suburb: address.suburb || (result.suburbs.length === 1 ? result.suburbs[0] : address.suburb),
      });
    });
    return () => {
      cancelled = true;
    };
    // Only re-run when the postal code itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address.postalCode]);

  return (
    <div className="flex flex-col gap-4">
      <FormField id="fullName" label="Nombre completo" autoComplete="name" required value={address.fullName} onChange={(e) => update("fullName", e.target.value)} />
      <FormField id="phone" label="Teléfono" type="tel" inputMode="tel" autoComplete="tel" required value={address.phone} onChange={(e) => update("phone", e.target.value)} />
      {needsEmail && (
        <FormField id="email" label="Correo electrónico (para tu guía de envío)" type="email" autoComplete="email" required value={email} onChange={(e) => onEmailChange(e.target.value)} />
      )}
      <FormField id="postalCode" label="Código postal" inputMode="numeric" maxLength={5} autoComplete="postal-code" required value={address.postalCode} error={cpNotFound && /^\d{5}$/.test(address.postalCode) ? "No encontramos ese código postal." : undefined} onChange={(e) => update("postalCode", e.target.value.replace(/\D/g, ""))} />
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
        <FormField id="street" label="Calle" autoComplete="address-line1" required value={address.street} onChange={(e) => update("street", e.target.value)} />
        <FormField id="extNumber" maxLength={ADDRESS_NUMBER_MAX_LENGTH} label="Núm. exterior" required value={address.extNumber} onChange={(e) => update("extNumber", e.target.value)} />
      </div>
      <FormField id="intNumber" maxLength={ADDRESS_NUMBER_MAX_LENGTH} hint="Máximo 20 caracteres. Lo demás va en Referencia." label="Núm. interior / depto (opcional)" value={address.intNumber ?? ""} onChange={(e) => update("intNumber", e.target.value)} />
      <FormField id="suburb" label="Colonia" list="suburb-options" required value={address.suburb} onChange={(e) => update("suburb", e.target.value)} />
      <datalist id="suburb-options">
        {(/^\d{5}$/.test(address.postalCode) ? suburbs : []).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <FormField id="city" label="Ciudad / municipio" autoComplete="address-level2" required value={address.city} onChange={(e) => update("city", e.target.value)} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="stateCode" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">Estado</label>
        <select id="stateCode" required value={address.stateCode} onChange={(e) => update("stateCode", e.target.value)} className="h-[54px] w-full border border-sand bg-paper px-4 text-base text-ink outline-none focus:border-ink">
          <option value="">Selecciona…</option>
          {states.map((s) => (
            <option key={s.code} value={s.code}>{s.name}</option>
          ))}
        </select>
      </div>
      <FormField id="reference" label="Referencias (opcional)" value={address.reference ?? ""} onChange={(e) => update("reference", e.target.value)} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-medium uppercase tracking-[0.16em] text-ink-muted">Método de envío</legend>
        {methods.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-center justify-between gap-3 border border-sand bg-paper px-4 py-3 text-sm has-[:checked]:border-ink">
            <span className="flex items-center gap-3">
              <input type="radio" name="shippingMethod" value={m.code} checked={shippingMethod === m.code} onChange={() => onShippingMethodChange(m.code, m)} />
              {m.description ?? m.code}
            </span>
            <span className="font-medium">{formatCurrency(m.price)}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
