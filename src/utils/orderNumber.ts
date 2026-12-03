/** Número sequencial por loja, 4 dígitos. `orderNumber=1` -> "0001". */
export function formatOrderNumber(o: { id?: string; orderNumber?: number | null }): string {
  if (o.orderNumber !== undefined && o.orderNumber !== null) {
    return String(o.orderNumber).padStart(4, '0')
  }
  // pedidos antigos (sem orderNumber) mantêm o id curto anterior
  return (o.id ?? '').slice(0, 8)
}

/** `#0001` (ou fallback `#51qKOun3` para pedidos antigos). */
export function orderLabel(o: { id?: string; orderNumber?: number | null }): string {
  return `#${formatOrderNumber(o)}`
}
