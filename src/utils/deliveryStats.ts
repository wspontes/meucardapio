import { inPeriod, type PeriodRange } from './dashboardMetrics'
import type { Order } from '@/types'

/**
 * Data de entrega do pedido: `deliveredAt` (gravação nova), com fallback
 * para `updatedAt` (pedidos antigos) e `createdAt` (último recurso).
 * Usada para filtrar stats por período sem depender de índice do Firestore.
 */
export function deliveryDate(order: Order): string {
  return order.deliveredAt || order.updatedAt || order.createdAt
}

/**
 * Pedidos que contam como "entrega de motoboy" no período:
 * - status `delivered`;
 * - NÃO é retirada (pickup);
 * - data de entrega dentro do intervalo [start, end).
 */
export function filterDelivered(orders: Order[], range: PeriodRange): Order[] {
  return orders.filter(
    (o) =>
      o.status === 'delivered' &&
      o.deliveryType !== 'pickup' &&
      inPeriod(deliveryDate(o), range),
  )
}

export interface DeliverySummary {
  /** Quantidade de entregas no período. */
  count: number
  /** Somatório APENAS do valor de entrega (deliveryFee) — 100% é do motoboy. */
  totalFee: number
}

/** Agrega quantidade de entregas e somatório do frete. Soma apenas `deliveryFee` (não o total do pedido). */
export function summarizeDeliveries(orders: Order[]): DeliverySummary {
  let count = 0
  let totalFee = 0
  for (const o of orders) {
    count++
    totalFee += o.deliveryFee || 0
  }
  return { count, totalFee }
}

/** Agrupa as entregas por `motoboyId`. Entregas sem motoboy vão para a chave `''`. */
export function groupDeliveriesByMotoboy(orders: Order[]): Map<string, Order[]> {
  const map = new Map<string, Order[]>()
  for (const o of orders) {
    const key = o.motoboyId || ''
    const list = map.get(key)
    if (list) list.push(o)
    else map.set(key, [o])
  }
  return map
}
