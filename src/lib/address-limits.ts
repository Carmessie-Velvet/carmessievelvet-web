/**
 * La API guarda el número exterior y el interior en columnas de 20 caracteres y
 * no lo valida: uno más largo hace fallar la creación del pedido o de la
 * dirección con un 500, así que el límite se pone en el campo.
 */
export const ADDRESS_NUMBER_MAX_LENGTH = 20;
