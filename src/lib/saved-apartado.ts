/**
 * El enlace personal de un apartado (`/apartado/<token>`) solo le llega a la
 * clienta una vez, por correo o WhatsApp. Si toca el logo o cualquier otro
 * enlace del sitio, perdía el camino de regreso. Aquí se recuerda en este
 * navegador (no es un secreto nuevo: es el mismo enlace que ya tiene) para
 * ofrecerle «Mi apartado» en el encabezado.
 */
const KEY = "carmessie-apartado-link";

export function saveApartadoLink(token: string): void {
  try {
    window.localStorage.setItem(KEY, `/apartado/${token}`);
  } catch {
    /* sin almacenamiento (modo privado): solo se pierde el atajo */
  }
}

export function clearApartadoLink(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* igual que arriba */
  }
}

export function readApartadoLink(): string | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value && /^\/apartado\/[A-Za-z0-9_-]+$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
