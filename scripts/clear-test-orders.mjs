/**
 * Limpar pedidos de teste até um pedido referência, por loja. DESTRUTIVO.
 *
 * Uso:
 *   1) npm i -D firebase-admin
 *   2) firebase login            # OU export GOOGLE_APPLICATION_CREDENTIALS=service-account.json
 *   3) export FIREBASE_PROJECT_ID=meucardapio-digital
 *
 *   # PRIMEIRO: dry-run (não apaga nada) + backup em backup-orders.json
 *   node scripts/clear-test-orders.mjs pit-stop-espetus c2joWhG9 --dry-run
 *
 *   # DEPOIS: apagar inclusivo + renumerar restantes #0001 + resetar counters
 *   node scripts/clear-test-orders.mjs pit-stop-espetus c2joWhG9
 *
 * Args: [storeId] [orderIdPrefix] [--dry-run] [--no-renumber]
 */
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const storeId = args[0] || 'pit-stop-espetus'
const orderIdPrefix = (args[1] || 'c2joWhG9').replace(/^#/, '')
const dryRun = args.includes('--dry-run')
const renumber = !args.includes('--no-renumber')
const inclusive = !args.includes('--exclusive')

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  console.error('ERRO: defina GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT_JSON.')
  process.exit(1)
}

const credential = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON))
  : undefined

initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || 'meucardapio-digital', ...(credential ? { credential } : {}) })
const db = getFirestore()

const ordersSnap = await db.collection('orders').where('storeId', '==', storeId).get()
const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
const backup = orders
writeFileSync(`backup-orders-${storeId}.json`, JSON.stringify(backup, null, 2))
console.log(`Backup salvo: backup-orders-${storeId}.json (${orders.length} pedidos)`)

const target = orders.find((o) => o.id === orderIdPrefix || o.id.startsWith(orderIdPrefix))
if (!target) { console.error(`Referência não encontrada: ${orderIdPrefix}`); process.exit(1) }
const cutoff = new Date(target.createdAt).getTime()
console.log('Referência #' + orderIdPrefix + ' | id=' + target.id + ' | createdAt=' + target.createdAt + ' | orderNumber=' + (target.orderNumber ?? 'undefined'))

const toDelete = orders.filter((o) => {
  const t = new Date(o.createdAt).getTime()
  return inclusive ? t <= cutoff : t < cutoff
}).map((o) => o.id)

const deleteSet = new Set(toDelete)
const remaining = orders.filter((o) => !deleteSet.has(o.id)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))

console.log(`storeId=${storeId} total=${orders.length} apagar=${toDelete.length} restantes=${remaining.length} inclusive=${inclusive} dryRun=${dryRun}`)

if (dryRun) {
  console.log('DRY-RUN. Nada apagado. Rode sem --dry-run para executar.')
} else {
  // apagar em batches <=500
  for (let i = 0; i < toDelete.length; i += 500) {
    const batch = db.batch()
    for (const id of toDelete.slice(i, i + 500)) batch.delete(db.collection('orders').doc(id))
    await batch.commit()
  }
  // renumerar restantes + resetar counters
  if (renumber) {
    for (let i = 0; i < remaining.length; i += 500) {
      const batch = db.batch()
      for (let j = i; j < Math.min(i + 500, remaining.length); j++) {
        batch.update(db.collection('orders').doc(remaining[j].id), { orderNumber: j + 1 })
      }
      await batch.commit()
    }
    await db.collection('counters').doc(`orders-${storeId}`).set({ seq: remaining.length }, { merge: true })
    console.log(`Renumerados restantes #0001... + counters/orders-${storeId}.seq=${remaining.length}`)
  }
  console.log(`OK. apagados=${toDelete.length} restantes=${remaining.length}`)
}
