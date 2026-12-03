import { collection, query, where, getDocs, writeBatch, doc, setDoc } from 'firebase/firestore'
import { db } from '@/firebase/config'
import type { Order } from '@/types'

export interface ClearTestOrdersResult {
  /** pedido referência localizado */
  target: Order | null
  cutoffISO: string
  /** ids que SERIAM apagados (ou foram apagados) */
  toDeleteIds: string[]
  deletedCount: number
  /** pedidos restantes (não cancelados... todos) ordenados por createdAt */
  remaining: Order[]
  renumbered: { id: string; orderNumber: number }[]
  /** snapshot de backup ANTES de apagar */
  backup: Order[]
  dryRun: boolean
}

/**
 * Apaga pedidos da loja com `createdAt <= createdAt(order referência)`, INCLUSIVE a referência.
 * `orderIdPrefix` = id completo ou prefixo de 8 (ex. 'c2joWhG9', o `#c2joWhG9`).
 * Depois, se `renumber`, renumera os RESTANTES `orderNumber` sequencial por `createdAt` começando em 1 ("0001")
 * e reseta `counters/orders-{storeId}.seq`. `order.id` (doc Firestore) NÃO muda.
 *
 * DESTRUTIVO. Use `dryRun: true` primeiro; faça backup (`backup` retornado / exporte).
 */
export async function clearTestOrdersUpTo(
  storeId: string,
  orderIdPrefix: string,
  opts: { inclusive?: boolean; dryRun?: boolean; renumber?: boolean } = {},
): Promise<ClearTestOrdersResult> {
  const inclusive = opts.inclusive ?? true
  const dryRun = opts.dryRun ?? true
  const renumber = opts.renumber ?? true
  const prefix = orderIdPrefix.replace(/^#/, '')

  // 1) ler todos os pedidos da loja
  const snap = await getDocs(query(collection(db, 'orders'), where('storeId', '==', storeId)))
  const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order))

  // backup completo antes
  const backup = orders.map((o) => ({ ...o }))

  // 2) localizar referência `#c2joWhG9` (id completo ou prefixo de 8)
  const target = orders.find((o) => o.id === prefix || o.id.startsWith(prefix)) ?? null
  if (!target) {
    throw new Error(`Pedido de referência não encontrado na loja ${storeId}: ${orderIdPrefix}`)
  }

  const cutoff = new Date(target.createdAt).getTime()
  if (Number.isNaN(cutoff)) throw new Error(`createdAt inválido no pedido de referência: ${target.createdAt}`)

  // 3) selecionar até `createdAt <= cutoff`, INCLUSIVE
  const toDelete = orders.filter((o) => {
    const t = new Date(o.createdAt).getTime()
    if (Number.isNaN(t)) return false
    return inclusive ? t <= cutoff : t < cutoff
  })

  const toDeleteIds = toDelete.map((o) => o.id)
  const deleteSet = new Set(toDeleteIds)
  const remaining = orders
    .filter((o) => !deleteSet.has(o.id))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  // 4) apagar em batch (Firestore max 500/batch)
  if (!dryRun && toDeleteIds.length > 0) {
    for (let i = 0; i < toDeleteIds.length; i += 500) {
      const batch = writeBatch(db)
      for (const id of toDeleteIds.slice(i, i + 500)) batch.delete(doc(db, 'orders', id))
      await batch.commit()
    }
  }

  // 5) renumerar restantes começando em 1 ("0001") + resetar contador por loja
  const renumbered: { id: string; orderNumber: number }[] = []
  if (!dryRun && renumber) {
    for (let i = 0; i < remaining.length; i += 500) {
      const batch = writeBatch(db)
      for (let j = i; j < Math.min(i + 500, remaining.length); j++) {
        const o = remaining[j]
        const orderNumber = j + 1
        batch.update(doc(db, 'orders', o.id), { orderNumber })
        renumbered.push({ id: o.id, orderNumber })
      }
      await batch.commit()
    }
    // resetar `counters/orders-{storeId}.seq` para total restante
    await setDoc(doc(db, 'counters', `orders-${storeId}`), { seq: remaining.length }, { merge: true })
  }

  return {
    target,
    cutoffISO: new Date(cutoff).toISOString(),
    toDeleteIds,
    deletedCount: dryRun ? 0 : toDeleteIds.length,
    remaining,
    renumbered,
    backup,
    dryRun,
  }
}
