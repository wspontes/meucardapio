import type { Order } from '@/types'
import { aggregateProducts, groupByType, groupByHour } from './dashboardMetrics'
import { orderLabel } from './orderNumber'

export const RECEIPT_COLS = 32
export const RECEIPT_COLS_80 = 48

/**
 * Colunas da impressão via navegador.
 * Menos colunas de propósito: papel de 58mm tem só 47,9mm imprimíveis;
 * menos colunas deixam cada caractere ~25% maior (mais "forte" no papel).
 */
export const PRINT_COLS = 26
export const PRINT_COLS_80 = 40

/** Retorna as colunas corretas para a largura de papel configurada. */
export function getCols(paperWidth?: '58' | '80'): { receipt: number; print: number } {
  if (paperWidth === '80') return { receipt: RECEIT_COLS_80, print: PRINT_COLS_80 }
  return { receipt: RECEIPT_COLS, print: PRINT_COLS }
}

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

function line(text = '', cols = RECEIPT_COLS): string {
  return `${text.slice(0, cols)}\n`
}

function sep(char = '-', cols = RECEIPT_COLS): string {
  return `${char.repeat(cols)}\n`
}

function center(text: string, cols = RECEIPT_COLS): string {
  const t = text.slice(0, cols)
  const pad = Math.max(0, Math.floor((cols - t.length) / 2))
  return `${' '.repeat(pad)}${t}\n`
}

function leftRight(left: string, right: string, cols = RECEIPT_COLS): string {
  const r = right.slice(0, cols)
  const space = Math.max(1, cols - left.length - r.length)
  return `${left.slice(0, cols - r.length - 1)}${' '.repeat(space)}${r}\n`
}

function wrap(text: string, prefix = '', cols = RECEIPT_COLS): string {
  const width = cols - prefix.length
  const words = text.split(' ')
  let out = ''
  let current = ''
  for (const w of words) {
    const next = current ? `${current} ${w}` : w
    if (next.length > width) { out.push(`${prefix}${current}\n`); current = w }
    else cur = next
  }
  if (cur) out.push(`${prefix}${cur}\n`)
  return out
}

function money(v: number): string {
  return `R$ ${v.toFixed(2).replace('.', ',')}`
}

function paymentLabel(method: string): string {
  if (method === 'pix') return 'PIX'
  if (method === 'cash') return 'Dinheiro'
  if (method === 'credit') return 'Credito'
  if (method === 'debit') return 'Debito'
  if (method === 'card') return 'Cartao'
  if (method === 'delivery') return 'Na entrega'
  return method
}

/** Pix é pré-pago. Cartão/dinheiro pagam na entrega ou retirada. */
function deliveryPaymentLine(order: Order): string {
  if (order.paymentMethod === 'pix') return 'PIX - PAGO'
  const where = order.deliveryType === 'pickup' ? 'NA RETIRADA' : 'NA ENTREGA'
  return `${paymentLabel(order.paymentMethod)} - PAGAR ${where}`
}

function formatShortDate(d: Date): string {
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

function itemsBlock(order: Order, withDetails: boolean, withItemNotes = false, cols = RECEIPT_COLS): string {
  let out = ''
  for (const item of order.items) {
    out += wrap(`${item.quantity}x ${item.productName}`, '', cols)
    if (item.notes && (withDetails || withItemNotes)) out += wrap(`Obs: ${item.notes}`, '  ', cols)
    if (!withDetails) continue
    if (item.size) out += wrap(`Tam: ${item.size}`, '  ', cols)
    if (item.flavors?.length) out += wrap(item.flavors.join(' + '), '  ', cols)
    if (item.extras?.length) out += wrap(`Extra: ${item.extras.join(', ')}`, '  ', cols)
    if (item.removedIngredients?.length) out += wrap(`S/ ${item.removedIngredients.join(', ')}`, '  ', cols)
  }
  return out
}

/** Cupom 1 — cozinha: sem endereço, sem valores. Foco no preparo. */
export function buildKitchenText(order: Order, storeName = 'MeuCardapio', cols = RECEIPT_COLS): string {
  const dt = new Date(order.createdAt)
  const kind = order.deliveryType === 'pickup' ? 'RETIRADA' : 'ENTREGA'
  const count = order.items.reduce((n, i) => n + i.quantity, 0)
  let out = ''
  out += center(storeName.toUpperCase(), cols)
  out += sep('-', cols)
  out += center(`CUPOM COZINHA - ${kind}`, cols)
  out += sep('-', cols)
  out += line('', cols)
  out += line(`Pedido ${orderLabel(order)}`, cols)
  out += line(formatShortDate(dt), cols)
  out += line(`Cliente: ${order.customerName}`.slice(0, cols), cols)
  out += line('', cols)
  out += sep('-', cols)
  out += itemsBlock(order, true, false, cols)
  if (order.notes?.trim()) out += wrap(`Obs: ${order.notes.trim()}`, '', cols)
  out += line('', cols)
  out += sep('-', cols)
  out += center(`*** ${count} ${count === 1 ? 'item' : 'itens'} ***`, cols)
  out += line('', cols)
  out += line('', cols)
  return out
}

/** Cupom da churrasqueira: igual à cozinha (sem endereço/valores, foco no preparo). */
export function buildChurrasqueiraText(order: Order, storeName = 'MeuCardapio', cols = RECEIPT_COLS): string {
  const dt = new Date(order.createdAt)
  const kind = order.deliveryType === 'pickup' ? 'RETIRADA' : 'ENTREGA'
  const count = order.items.reduce((n, i) => n + i.quantity, 0)
  let out = ''
  out += center(storeName.toUpperCase(), cols)
  out += sep('-', cols)
  out += center(`CUPOM CHURRASQUEIRA - ${kind}`, cols)
  out += sep('-', cols)
  out += line('', cols)
  out += center(`>>> ${orderLabel(order)} <<<`, cols)
  out += line(formatShortDate(dt), cols)
  out += line(`Cliente: ${order.customerName}`.slice(0, cols), cols)
  out += line('', cols)
  out += sep('-', cols)
  out += itemsBlock(order, true, false, cols)
  if (order.notes?.trim()) out += wrap(`Obs: ${order.notes.trim()}`, '', cols)
  out += line('', cols)
  out += sep('-', cols)
  out += center(`*** ${count} ${count === 1 ? 'item' : 'itens'} ***`, cols)
  out += line('', cols)
  out += line('', cols)
  return out
}

/** Cupom 2 — entrega/motoboy: endereço, pagamento e total. */
export function buildDeliveryText(order: Order, storeName = 'MeuCardapio', motoboy = '', cols = RECEIPT_COLS): string {
  const dt = new Date(order.createdAt)
  const isPickup = order.deliveryType === 'pickup'
  let out = ''
  out += center(storeName.toUpperCase(), cols)
  out += sep('-', cols)
  out += center(isPickup ? 'DADOS DE RETIRADA' : 'DADOS DE ENTREGA', cols)
  out += sep('-', cols)
  out += line('', cols)
  out += center(`>>> ${orderLabel(order)} <<<`, cols)
  out += line(formatShortDate(dt), cols)
  out += line(`Cliente: ${order.customerName}`.slice(0, cols), cols)
  out += line(`Fone: ${order.customerPhone}`.slice(0, cols), cols)
  if (!isPickup && motoboy.trim()) out += line(`Motoboy: ${motoboy.trim()}`.slice(0, cols), cols)
  if (!isPickup && order.deliveryAddress) {
    const a = order.deliveryAddress
    out += line('', cols)
    out += sep('-', cols)
    out += wrap(`${a.street}, ${a.number}`, '', cols)
    if (a.complement) out += wrap(`Compl.: ${a.complement}`, '', cols)
    if (a.reference) out += wrap(`Ref: ${a.reference}`, '', cols)
    out += wrap(`${a.neighborhood} - ${a.city}`, '', cols)
  }
  out += line('', cols)
  out += sep('-', cols)
  out += itemsBlock(order, false, true, cols)
  out += line('', cols)
  out += sep('-', cols)
  out += wrap(deliveryPaymentLine(order), '', cols)
  out += leftRight('TOTAL', money(order.total), cols)
  if (order.paymentMethod === 'cash' && order.changeNeeded && order.changeFor) {
    out += line(`Troco p/ ${money(order.changeFor)}`, cols)
    out += leftRight('Troco', money(order.changeFor - order.total), cols)
  }
  if (order.couponCode) out += line(`Cupom: ${order.couponCode}`)
  if (order.notes) out += wrap(`Obs: ${order.notes}`, '', cols)
  out += line('', cols)
  out += center('Obrigado pela preferencia!', cols)
  out += line('', cols)
  out += line('', cols)
  return out
}

/** Os dois cupons em sequência para uma única impressão (rasgar no meio). */
export function buildBothText(order: Order, storeName = 'MeuCardapio', motoboy = '', cols = RECEIPT_COLS): string {
  return buildKitchenText(order, storeName, cols) + buildDeliveryText(order, storeName, motoboy, cols)
}

export function buildBothAscii(order: Order, storeName = 'MeuCardapio', motoboy = ''): string {
  return stripAccents(buildBothText(order, storeName, motoboy)).replace(/[^ -~\n]/g, '')
}

function asciiBytes(s: string): number[] {
  const bytes: number[] = []
  for (const ch of s) bytes.push(ch.charCodeAt(0) & 0xff)
  return bytes
}

function bytesToBase64(bytes: number[]): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** Pacote ESC/POS mínimo: INIT + texto + avanço + corte. */
export function buildEscPosBase64(order: Order, storeName = 'MeuCardapio'): string {
  const text = buildBothAscii(order, storeName)
  const bytes = [0x1b, 0x40, ...asciiBytes(text), 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x00]
  const url = `rawbt:base64,${bytesToBase64(bytes)}`
  window.location.href = url
  return url
}

export function buildRawBtUrl(order: Order, storeName = 'MeuCardapio'): string {
  return `rawbt:base64,${buildEscPosBase64(order, storeName)}`
}

/** Abre o RawBT. Precisa ser chamado de um clique do usuário. */
export function printViaRawBt(order: Order, storeName = 'MeuCardapio'): string {
  const url = buildRawBtUrl(order, storeName)
  window.location.href = url
  return url
}

/** Imprime os dois cupons via RawBT. */
export function printBothViaRawBt(order: Order, storeName = 'MeuCardapio', motoboy = ''): string {
  const url = `rawbt:base64,${buildBothEscPosBase64(order, storeName, motoboy)}`
  window.location.href = url
  return url
}

/** Imprime todos os targets via RawBT. */
export function printAllViaRawBt(order: Order, storeName = 'MeuCardapio', motoboy = '', targets: ('kitchen' | 'churrasqueira' | 'delivery')[] = ['kitchen', 'delivery'], cols?: number): string {
  const c = cols ?? RECEIPT_COLS
  const texts = targets.map((t) => {
    if (t === 'kitchen') return buildKitchenText(order, storeName, c)
    if (t === 'churrasqueira') return buildChurrasqueiraText(order, storeName, c)
    return buildDeliveryText(order, storeName, motoboy, c)
  })
  const text = texts.join('')
  const ascii = stripAccents(text).replace(/[^ -~\n]/g, '')
  const bytes = [0x1b, 0x40, ...asciiBytes(ascii), 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x00]
  const url = `rawbt:base64,${bytesToBase64(bytes)}`
  window.location.href = url
  return url
}

/** Texto sem acentos para impressora SPP barata via base64. */
export function buildBothEscPosBase64(order: Order, storeName = 'MeuCardapio', motoboy = ''): string {
  const text = buildBothAscii(order, storeName)
  const bytes = [0x1b, 0x40, ...asciiBytes(text), 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x00]
  const url = `rawbt:base64,${bytesToBase64(bytes)}`
  window.location.href = url
  return url
}

/** Builder único de cupom de pedido (cozinha/churrasqueira/entrega unificados). */
export function buildOrderReceiptText(order: Order, storeName = 'MeuCardapio', cols = RECEIPT_COLS): string {
  const dt = new Date(order.createdAt)
  const isPickup = order.deliveryType === 'pickup'
  const items = order.items || []
  const subtotal = order.subtotal ?? items.reduce((s, i) => s + (i.price * i.quantity), 0)
  const deliveryFee = order.deliveryFee ?? (isPickup ? 0 : 0)
  const discount = order.discount ?? 0
  const total = order.total ?? (subtotal - discount + deliveryFee)

  const out: string[] = []
  const line = (text = '') => out.push(text.slice(0, cols))
  const sep = (char = '-') => out.push(char.repeat(cols))
  const center = (text: string) => {
    const t = text.slice(0, cols)
    const pad = Math.max(0, Math.floor((cols - t.length) / 2))
    out.push(' '.repeat(pad) + t)
  }
  const leftRight = (left: string, right: string) => {
    const r = right.slice(0, cols)
    const space = Math.max(1, cols - left.length - r.length)
    out.push(`${left.slice(0, cols - r.length - 1)}${' '.repeat(space)}${r}`)
  }
  const wrap = (text: string, prefix = '') => {
    const width = cols - prefix.length
    const words = text.split(' ')
    let cur = ''
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w
      if (next.length > width) { out.push(`${prefix}${cur}\n`); cur = w }
      else cur = next
    }
    if (cur) out.push(`${prefix}${cur}\n`)
  }

  // Header
  out += center(storeName.toUpperCase(), cols)
  out += sep('=', cols)
  out += center(`***  ${orderLabel(order)}  ***`, cols)
  out += line(formatShortDate(dt), cols)
  if (order.estimatedTimeMin || order.estimatedTimeMax) {
    const min = order.estimatedTimeMin
    const max = order.estimatedTimeMax
    out += line(`Previsão: ${min}${max ? ` a ${max}` : ''} min`, cols)
  }
  out += sep('-', cols)

  // Cliente
  out += line(order.customerName.slice(0, cols), cols)
  if (!isPickup && order.deliveryAddress) {
    const a = order.deliveryAddress
    out += wrap(`${a.street}, ${a.number}`, '', cols)
    if (a.complement) out += wrap(`Compl.: ${a.complement}`, '', cols)
    if (a.reference) out += wrap(`Ref: ${a.reference}`, '', cols)
    out += wrap(`${a.neighborhood} - ${a.city}`, '', cols)
  } else if (isPickup) {
    out += line('Retirada no local', cols)
  }
  out += sep('-', cols)

  // Itens
  for (const item of items) {
    out += wrap(`${item.quantity}x ${item.productName}`, '', cols)
    out += leftRight('', money(item.price * item.quantity), cols)
    if (item.flavors?.length) out += wrap(item.flavors.join(' + '), '  ', cols)
    if (item.notes) out += wrap(`Obs: ${item.notes}`, '  ', cols)
  }
  out += sep('-', cols)

  // Pagamento
  const isPaid = order.paymentStatus === 'paid' || order.paymentStatus === 'approved'
  out += line(`Pagamento: ${paymentLabel(order.paymentMethod)} - ${isPaid ? 'PAGO' : 'PENDENTE'}`, cols)
  out += sep('-', cols)

  // Resumo financeiro
  out += leftRight('Subtotal', money(subtotal), cols)
  if (!isPickup) out += leftRight('Entrega', money(deliveryFee), cols)
  if (discount > 0) out += leftRight('Desconto', `-${money(discount)}`, cols)
  out += leftRight('TOTAL', money(total), cols)
  out += leftRight('Valor a cobrar', money(total - (order.paymentStatus === 'paid' || order.paymentStatus === 'approved' ? total : 0)), cols)
  out += sep('-', cols)

  out += center('Obrigado pela preferência!', cols)
  out += line('', cols)
  out += line('', cols)
  return out.join('\n')
}

/** Metadados do relatório diário. */
export interface DaySummaryMeta {
  /** Rótulo do período, ex.: 'Hoje', 'Semana', 'Mês'. */
  periodLabel?: string
  /** Intervalo formatado, ex.: '02/12/2026 00:00 - 02/12/2026 23:59'. */
  rangeLabel?: string
  /** Data/hora de geração (padrão: agora). */
  generatedAt?: Date
}

/**
 * Relatório "como foi o dia" (fechamento) para impressão.
 *
 * - Só pedidos ENTREGUES (status 'delivered') contam como vendas (produtos + faturamento).
 * - `orders` já deve vir filtrado por período/loja (ex.: `filteredOrders` do Dashboard).
 * - `cancelled` NÃO conta como venda; é só informativo ("Cancelados").
 * - Produtos ordenados por quantidade, todos, sem limite; sem detalhes por pedido.
 * - Mesma estética da comanda (PrintArea), `cols` 58/80mm.
 */
export function buildDaySummaryText(orders: Order[], storeName = 'MeuCardapio', meta: DaySummaryMeta = {}, cols = RECEIPT_COLS): string {
  const list = orders || []
  const delivered = list.filter((o) => o.status === 'delivered')
  const cancelledCount = list.filter((o) => o.status === 'cancelled').length

  const count = delivered.length
  const subtotalSum = delivered.reduce((s, o) => s + (o.subtotal || 0), 0)
  const deliverySum = delivered.reduce((s, o) => s + (o.deliveryFee || 0), 0)
  const discountSum = delivered.reduce((s, o) => s + (o.discount || 0), 0)
  const totalSum = delivered.reduce((s, o) => s + (o.total || 0), 0)
  const avg = count > 0 ? totalSum / count : 0
  const totalItems = delivered.reduce((s, o) => s + (o.items || []).reduce((n, i) => n + (i.quantity || 0), 0), 0)

  const generated = meta.generatedAt ?? new Date()
  const generatedStr = `${generated.toLocaleDateString('pt-BR')} ${generated.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`

  // Formas de pagamento (entregues): count + % + valor
  const payCounts: Record<string, number> = {}
  const payTotals: Record<string, number> = {}
  for (const o of delivered) {
    const m = o.paymentMethod || 'outro'
    payCounts[m] = (payCounts[m] || 0) + 1
    payTotals[m] = (payTotals[m] || 0) + (o.total || 0)
  }
  const payKeys = Object.keys(payCounts).sort((a, b) => payCounts[b] - payCounts[a])

  // Tipo de pedido
  const typeAgg = groupByType(delivered)
  const typeTotal = typeAgg.delivery + typeAgg.pickup

  // Pico de horário (pedidos entregues por hora SP)
  const hours = groupByHour(delivered)
  let peakHour = 0
  for (let i = 1; i < hours.length; i++) if (hours[i] > hours[peakHour]) peakHour = i
  const hasOrders = hours.some((v) => v > 0)

  // Produtos vendidos (só entregues, ignora cancelados internamente), ordenado por quantidade, todos
  const products = [...aggregateProducts(delivered)].sort((a, b) => (b.qty - a.qty) || (b.revenue - a.revenue) || a.name.localeCompare(b.name))

  // Motoboy: entregas concluídas por motoboy (não retirada)
  const motoboyAgg: Record<string, { name: string; count: number; total: number }> = {}
  for (const o of delivered) {
    if (o.deliveryType === 'pickup') continue
    const name = (o.motoboyName || '').trim() || (o.motoboyId || '').trim()
    if (!name) continue
    if (!motoboyAgg[name]) motoboyAgg[name] = { name, count: 0, total: 0 }
    motoboyAgg[name].count += 1
    motoboyAgg[name].total += o.total || 0
  }
  const motoboys = Object.values(motoboyAgg).sort((a, b) => b.count - a.count || b.total - a.total)

  let out = ''
  out += center(storeName.toUpperCase(), cols)
  out += sep('=', cols)
  out += center('RELATORIO DO DIA', cols)
  out += center('FECHAMENTO', cols)
  out += sep('-', cols)
  if (meta.periodLabel) out += line(`Periodo: ${meta.periodLabel}`, cols)
  if (meta.rangeLabel) out += wrap(meta.rangeLabel, '', cols)
  out += line(`Gerado em: ${generatedStr}`, cols)
  out += sep('-', cols)

  // RESUMO
  out += line('RESUMO', cols)
  out += leftRight('Pedidos entregues', String(count), cols)
  out += leftRight('Cancelados', String(cancelledCount), cols)
  out += leftRight('Ticket medio', money(avg), cols)
  out += leftRight('Itens vendidos', String(totalItems), cols)
  out += sep('-', cols)

  // FATURAMENTO
  out += line('FATURAMENTO', cols)
  out += leftRight('Subtotal', money(subtotalSum), cols)
  out += leftRight('Entrega', money(deliverySum), cols)
  out += leftRight('Desconto', `-${money(discountSum)}`, cols)
  out += leftRight('TOTAL', money(totalSum), cols)
  out += sep('-', cols)

  // FORMAS DE PAGAMENTO
  out += line('FORMAS DE PAGAMENTO', cols)
  if (payKeys.length === 0) {
    out += line('Nenhum pagamento no periodo', cols)
  } else {
    for (const m of payKeys) {
      const c = payCounts[m]
      const pct = count > 0 ? Math.round((c / count) * 100) : 0
      out += leftRight(`${paymentLabel(m)} ${c} (${pct}%)`, money(payTotals[m]), cols)
    }
  }
  out += sep('-', cols)

  // TIPO DE PEDIDO
  out += line('TIPO DE PEDIDO', cols)
  out += leftRight('Entrega', `${typeAgg.delivery}${typeTotal ? ` (${Math.round((typeAgg.delivery / typeTotal) * 100)}%)` : ''}`, cols)
  out += leftRight('Retirada', `${typeAgg.pickup}${typeTotal ? ` (${Math.round((typeAgg.pickup / typeTotal) * 100)}%)` : ''}`, cols)
  if (hasOrders) out += line(`Pico de horario: ${peakHour}h`, cols)
  out += sep('-', cols)

  // PRODUTOS VENDIDOS (todos, por quantidade)
  out += line('PRODUTOS VENDIDOS', cols)
  if (products.length === 0) {
    out += line('Nenhum produto vendido', cols)
  } else {
    for (const p of products) {
      out += wrap(`${p.qty}x ${p.name}`, '', cols)
      out += leftRight('', money(p.revenue), cols)
    }
    out += sep('-', cols)
    out += leftRight('Total itens', String(totalItems), cols)
  }
  out += sep('-', cols)

  // MOTOBOY
  if (motoboys.length > 0) {
    out += line('MOTOBOY', cols)
    for (const m of motoboys) {
      out += leftRight(`${m.name} ${m.count}`.slice(0, cols - 10), money(m.total), cols)
    }
    out += sep('-', cols)
  }

  out += center('Fim do relatorio', cols)
  out += line('', cols)
  out += line('', cols)
  return out
}

/** Pacote ESC/POS mínimo para texto arbitrário (INIT + texto + avanço + corte). ASCII sem acentos. */
export function printTextViaRawBt(text: string): string {
  const ascii = stripAccents(text).replace(/[^ -~\n]/g, '')
  const bytes = [0x1b, 0x40, ...asciiBytes(ascii), 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x00]
  const url = `rawbt:base64,${bytesToBase64(bytes)}`
  window.location.href = url
  return url
}

/** Cupom único (recibo) para impressão via navegador. */
export function buildReceiptText(order: Order, storeName = 'MeuCardapio'): string {
  let out = ''
  out += center(storeName.toUpperCase())
  out += center(`>>> ${orderLabel(order)} <<<`)
  out += sep()
  const dt = new Date(order.createdAt)
  const dateStr = `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  out += leftRight(order.deliveryType === 'pickup' ? 'RETIRADA' : 'DELIVERY', dateStr.slice(0, 16))
  out += line(order.customerName.slice(0, RECEIPT_COLS))
  out += line(order.customerPhone)
  if (order.deliveryType !== 'pickup' && order.deliveryAddress) {
    const a = order.deliveryAddress
    out += wrap(`${a.street}, ${a.number}${a.complement ? ` ${a.complement}` : ''}`, '')
    out += wrap(`${a.neighborhood} - ${a.city}`, '')
    if (a.reference) out += wrap(`Ref: ${a.reference}`, '')
  }
  out += sep()
  for (const item of order.items) {
    out += leftRight(`${item.quantity}x ${item.productName}`.slice(0, 22), money(item.price * item.quantity).slice(0, 9))
    if (item.size) out += line(`  Tam: ${item.size}`.slice(0, RECEIPT_COLS))
    if (item.flavors?.length) out += wrap(item.flavors.join(' + '), '  ')
    if (item.extras?.length) out += line(`  Extra: ${item.extras.join(', ')}`.slice(0, RECEIPT_COLS))
    if (item.removedIngredients?.length) out += line(`  S/ ${item.removedIngredients.join(', ')}`.slice(0, RECEIPT_COLS))
    if (item.notes) out += wrap(`Obs: ${item.notes}`, '  ')
  }
  out += sep()
  out += leftRight('Subtotal', money(order.subtotal))
  if (order.deliveryType !== 'pickup') out += leftRight('Entrega', money(order.deliveryFee))
  if (order.discount > 0) out += leftRight('Desconto', `-${money(order.discount)}`)
  out += leftRight('TOTAL', money(order.total))
  out += sep()
  out += line(`Pagto: ${paymentLabel(order.paymentMethod)}`)
  if (order.paymentMethod === 'cash' && order.changeNeeded && order.changeFor) {
    out += line(`Troco p/ ${money(order.changeFor)}`)
    out += leftRight('Troco', money(order.changeFor - order.total))
  }
  if (order.couponCode) out += line(`Cupom: ${order.couponCode}`)
  if (order.notes) out += wrap(`Obs: ${order.notes}`, '')
  out += sep()
  out += center('Obrigado pela preferencia!')
  out += line('')
  out += line('')
  return out
}
