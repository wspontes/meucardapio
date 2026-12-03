/**
 * Número do pedido: sequencial por loja começando em 100 + letra maiúscula aleatória no fim.
 * `orderNumber=101`, `orderSuffix='B'` -> "#101B". Sem padding. `orderNumber` numérico separado de `orderSuffix`.
 */
export function formatOrderNumber(o: { id?: string; orderNumber?: number | null; orderSuffix?: string | null }): string {
  if (o.orderNumber !== undefined && o.orderNumber !== null) {
    const num = String(o.orderNumber)
    const suffix = (o.orderSuffix ?? '').trim()
    return suffix ? `${num}${suffix}` : num
  }
  // pedidos antigos (sem orderNumber) mantêm o id curto anterior
  return (o.id ?? '').slice(0, 8)
}

/** `#101B` (ou fallback `#51qKOun3` para pedidos antigos). */
export function orderLabel(o: { id?: string; orderNumber?: number | null; orderSuffix?: string | null }): string {
  return `#${formatOrderNumber(o)}`
}
