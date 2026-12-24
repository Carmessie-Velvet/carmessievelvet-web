import { ApiError } from "./api-client";
import type { CartItem } from "@/types/cart";

/**
 * Por qué no se pudo crear el pedido, en palabras de la clienta. La API
 * contesta en inglés y con varios motivos bajo un mismo estado (un 404 puede
 * ser el cupón, una pieza que ya no existe, el método de envío o la
 * dirección), así que se distinguen por el texto del mensaje. Un motivo que no
 * está aquí enseña el número del error, para poder reportarlo.
 */
export function getOrderErrorMessage(err: unknown, items: CartItem[]): string {
  const fallback = "No pudimos crear tu pedido. Inténtalo de nuevo en un momento.";
  if (!(err instanceof ApiError)) return fallback;
  const { message, status } = err;

  // Sin conexión: el mensaje ya viene en español.
  if (status === 0) return message;
  if (status === 429) {
    return "Hiciste demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.";
  }
  if (status === 403) {
    return "La tienda no está aceptando pedidos en este momento. Recarga la página para ver el horario actual.";
  }
  if (/coupon/i.test(message)) {
    return "El cupón no es válido. Borra el código del campo de cupón para continuar.";
  }
  if (/shipping address/i.test(message)) {
    return "Esa dirección ya no está disponible. Elige otra o agrega una nueva.";
  }
  if (/shipping method/i.test(message)) {
    return "El método de envío que elegiste ya no está disponible. Recarga la página para ver las opciones actuales.";
  }

  // El nombre más largo primero: «SET MIRANDA NEGRO» antes que «SET MIRANDA».
  const named = [...items]
    .sort((a, b) => b.product.name.length - a.product.name.length)
    .find((item) => message.includes(item.product.id) || message.includes(item.product.name));
  const piece = named ? `«${named.product.name}»` : "Una pieza de tu pedido";

  if (/sold out|insufficient stock/i.test(message)) {
    return `${piece} se agotó. Quítala de tu pedido para continuar.`;
  }
  if (/not found or unavailable|is not available|has no component|requires a selection|set product|more than one color/i.test(message)) {
    return `${piece} ya no está disponible como la elegiste. Quítala de tu pedido y vuelve a agregarla.`;
  }
  return `${fallback} (Error ${status})`;
}
