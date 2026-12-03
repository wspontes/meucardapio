import { where, orderBy, runTransaction, doc, collection } from 'firebase/firestore'
import { FirestoreService } from './firestore'
import { getCurrentStoreId } from './store-context'
import { db } from '@/firebase/config'
import type { Order } from '@/types'

class OrdersService extends FirestoreService<Order> {
  constructor() {
    super('orders')
  }

  /**
   * Cria pedido com `orderNumber` SEQUENCIAL POR LOJA, começando em 100 ("#100X").
   * `orderSuffix` = letra maiúscula ALEATÓRIA no fim (ex.: #101B). `orderNumber` é number.
   * Atômico via runTransaction num doc contador `counters/orders-{storeId}`.
   * Não renumera pedidos antigos; `id` (doc Firestore) permanece aleatório.
   */
  async create(data: Partial<Order>): Promise<Order & { id: string }> {
    const storeId = (data.storeId as string | undefined) || getCurrentStoreId() || 'default'
    const orderRef = doc(collection(db, 'orders'))
    const counterRef = doc(db, 'counters', `orders-${storeId}`)

    // limpa undefined (igual FirestoreService.create)
    const clean = JSON.parse(JSON.stringify({ ...data, storeId })) as Record<string, unknown>

    return runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef)
      // início em 100; counter persistido = orderNumber atual. `99` => próximo `100`.
      const current = snap.exists() && typeof snap.data().seq === 'number' ? snap.data().seq : 99
      const orderNumber = current + 1
      const orderSuffix = randomUppercaseLetter() // A-Z

      const orderData: Record<string, unknown> = { ...clean, storeId, orderNumber, orderSuffix }
      tx.set(orderRef, orderData)
      tx.set(counterRef, { seq: orderNumber }, { merge: true })

      return { id: orderRef.id, ...orderData } as Order & { id: string }
    })
  }

  /** Pedidos da loja atual criados dentro de [startISO, endISO). */
  async getByDateRange(startISO: string, endISO: string) {
    return this.getAll([
      where('createdAt', '>=', startISO),
      where('createdAt', '<', endISO),
      orderBy('createdAt', 'asc'),
    ])
  }

  async getByCustomer(customerId: string) {
    return this.getAll([
      where('customerId', '==', customerId),
      orderBy('createdAt', 'desc'),
    ])
  }

  async getByStatus(status: string) {
    return this.getAll([
      where('status', '==', status),
      orderBy('createdAt', 'desc'),
    ])
  }

  async getPending() {
    return this.getAll([
      where('status', 'in', ['received', 'accepted']),
      orderBy('createdAt', 'asc'),
    ])
  }

  async getToday() {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    return this.getAll([
      where('createdAt', '>=', today.toISOString()),
      where('createdAt', '<', tomorrow.toISOString()),
      orderBy('createdAt', 'asc'),
    ])
  }
}

function randomUppercaseLetter(): string {
  return String.fromCharCode(65 + Math.floor(Math.random() * 26)) // A-Z
}

export const ordersService = new OrdersService()
