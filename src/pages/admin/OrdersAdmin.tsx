import { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { ChefHat, XCircle, ArrowLeft, MessageSquare, CheckCircle, Search, User as UserIcon, Clock, Banknote, Bell, ChevronDown, ChevronUp, AlertTriangle, Bike, Monitor, Printer, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui'
import { PrintOrderModal } from '@/components/shared/PrintOrderModal'
import { ordersService, motoboysService } from '@/services'
import { onSnapshot, collection, query, where } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { useSettings } from '@/hooks'
import { useStoreGuard } from '@/components/shared/StoreGuard'
import type { Motoboy, Order } from '@/types'
import { formatCurrency, formatTime } from '@/utils'

const statusConfig: Record<string, { label: string; color: string }> = {
  waitingPayment: { label: 'Aguard. Pagamento', color: 'bg-yellow-500/10 text-yellow-400' },
  received: { label: 'Recebido', color: 'bg-blue-500/10 text-blue-400' },
  accepted: { label: 'Aceito', color: 'bg-green-500/10 text-green-400' },
  preparing: { label: 'Preparando', color: 'bg-orange-500/10 text-orange-400' },
  outForDelivery: { label: 'Saiu para entrega', color: 'bg-purple-500/10 text-purple-400' },
  delivered: { label: 'Entregue', color: 'bg-green-500/10 text-green-400' },
  cancelled: { label: 'Cancelado', color: 'bg-red-500/10 text-red-400' },
}

const statuses = ['waitingPayment', 'received', 'accepted', 'preparing', 'outForDelivery', 'delivered'] as const

const sectionOrder = ['waitingPayment', 'received', 'accepted', 'preparing', 'outForDelivery'] as const
const doneStatus = 'delivered'
const cancelledStatus = 'cancelled'

const WA_DESKTOP_KEY = 'meucardapio_whatsapp_desktop'

function abrirWhatsApp(phone: string, message: string, useDesktop: boolean) {
  const digits = phone.replace(/\D/g, '')
  const fullPhone = digits.length <= 11 ? `55${digits}` : digits
  const text = encodeURIComponent(message)
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  if (isMobile) {
    window.open(`https://wa.me/${fullPhone}?text=${text}`, '_blank')
    return
  }

  if (useDesktop) {
    // abre o app WhatsApp Desktop direto, sem criar aba no navegador
    window.location.href = `whatsapp://send?phone=${fullPhone}&text=${text}`
    return
  }

  window.open(`https://web.whatsapp.com/send?phone=${fullPhone}&text=${text}`, '_blank')
}

export default function OrdersAdmin() {
  const { slug } = useParams<{ slug: string }>()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [whatsappModal, setWhatsappModal] = useState<{ phone: string; name: string; message: string } | null>(null)
  const [motoboyModalOrder, setMotoboyModalOrder] = useState<Order | null>(null)
  const [motoboyList, setMotoboyList] = useState<Motoboy[]>([])
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [cancelConfirm, setCancelConfirm] = useState<string | null>(null)
  const [confirmPaymentModal, setConfirmPaymentModal] = useState<{ orderId: string; operator: string } | null>(null)
  const [hasMotoboys, setHasMotoboys] = useState(true)
  const [printOrder, setPrintOrder] = useState<Order | null>(null)
  const [waDesktop, setWaDesktop] = useState<boolean>(() => {
    try { return localStorage.getItem(WA_DESKTOP_KEY) === '1' } catch { return false }
  })
  const toggleWaDesktop = (value: boolean) => {
    setWaDesktop(value)
    try { localStorage.setItem(WA_DESKTOP_KEY, value ? '1' : '0') } catch { /* ignore */ }
  }
  const { settings } = useSettings()
  const { store } = useStoreGuard()

  useEffect(() => {
    motoboysService.getAll()
      .then((list) => setHasMotoboys(list.filter((m) => m.active).length > 0))
      .catch(() => setHasMotoboys(false))
  }, [])

  useEffect(() => {
    const storeId = store?.id
    // Reduzir leituras: só a loja atual; sem orderBy server-side (ordena no cliente)
    const q = storeId ? query(collection(db, 'orders'), where('storeId', '==', storeId)) : query(collection(db, 'orders'))
    const unsub = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Order))
      // Isola por loja: evita vazamento de pedidos entre estabelecimentos.
      const scoped = (storeId ? data.filter((o) => o.storeId === storeId) : data)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      setOrders(scoped)
      setLoading(false)
    })
    return () => unsub()
  }, [store?.id])

  const advanceStatus = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId)
    if (!order) return
    const currentIndex = statuses.indexOf(order.status as typeof statuses[number])
    if (currentIndex >= statuses.length - 1) return
    const nextStatus = statuses[currentIndex + 1]
    const updateData: Record<string, unknown> = { status: nextStatus }
    if (nextStatus === 'received') updateData.paymentStatus = 'paid'
    await ordersService.update(orderId, updateData as Partial<Order>)
    if (nextStatus === 'accepted') {
      const msgAccepted = `Olá ${order.customerName}! Seu pedido foi ACEITO e já está em preparação. Obrigado por escolher!`
      abrirWhatsApp(order.customerPhone, msgAccepted, waDesktop)
    } else if (nextStatus === 'outForDelivery') {
      const isPickup = order.deliveryType === 'pickup'
      setWhatsappModal({
        phone: order.customerPhone,
        name: order.customerName,
        message: isPickup
          ? `Olá ${order.customerName}! Seu pedido está PRONTO para retirada! Pode buscar no estabelecimento.`
          : `Olá ${order.customerName}! Seu pedido SAIU PARA ENTREGA. Fique atento ao seu celular!`
      })
    } else if (nextStatus === 'delivered') {
      const storeSlug = store?.slug || slug
      const ratingLink = `${window.location.origin}/${storeSlug}/avaliar/${order.id}`
      setWhatsappModal({
        phone: order.customerPhone,
        name: order.customerName,
        message: `Olá ${order.customerName}! Seu pedido foi ENTREGUE. Obrigado por escolher! Avalie sua experiência: ${ratingLink}`
      })
    }
  }

  const confirmPayment = async (orderId: string, operator: string) => {
    const name = operator.trim()
    if (!name) return
    try {
      localStorage.setItem('meucardapio_last_operator', name)
    } catch { /* ignore */ }
    await ordersService.update(orderId, {
      status: 'received',
      paymentStatus: 'paid',
      paymentConfirmedBy: name,
      paymentConfirmedAt: new Date().toISOString(),
    } as Partial<Order>)
  }

  const openMotoboyModal = async (order: Order) => {
    setMotoboyModalOrder(order)
    try {
      const list = await motoboysService.getAll()
      setMotoboyList(list.filter((m) => m.active).sort((a, b) => (a.name || '').localeCompare(b.name || '')))
    } catch {
      setMotoboyList([])
    }
  }

  const buildMotoboyMessage = (order: Order) => {
    const addr = order.deliveryAddress
    let payment = getPaymentLabel(order.paymentMethod)
    if (order.paymentMethod === 'cash') {
      if (order.changeNeeded && order.changeFor) payment += ` — levar troco para ${formatCurrency(order.changeFor)}`
      else payment += ' — valor exato'
    }
    const lines = [
      '*Nova entrega — MeuCardapio*',
      '',
      `Pedido #${order.orderNumber !== undefined ? String(order.orderNumber).padStart(4, '0') : order.id.slice(0, 8)}`,
      `Cliente: ${order.customerName} — ${order.customerPhone}`,
      '',
      'Itens:',
      ...order.items.map((item) => `• ${item.quantity}x ${item.productName}`),
      '',
      `Total: ${formatCurrency(order.total)} (${payment})`,
      '',
      'Endereço:',
      `${addr?.street || ''}, ${addr?.number || ''}${addr?.complement ? ` - ${addr.complement}` : ''}`,
      `${addr?.neighborhood || ''}${addr?.city ? ` - ${addr.city}` : ''}${addr?.reference ? ` (Ref.: ${addr.reference})` : ''}`,
      '',
      `Rota: https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${addr?.street || ''}, ${addr?.number || ''} - ${addr?.neighborhood || ''}${addr?.city ? `, ${addr.city}` : ''}`)}`,
    ]
    return lines.join('\n')
  }

  const assignMotoboy = async (motoboy: Motoboy) => {
    if (!motoboyModalOrder) return
    const order = motoboyModalOrder
    await ordersService.update(order.id, { motoboyId: motoboy.id, motoboyName: motoboy.name, claimedAt: new Date().toISOString() } as Partial<Order>)
    setMotoboyModalOrder(null)
    const digits = motoboy.phone.replace(/\D/g, '')
    const fullPhone = digits.length <= 11 ? `55${digits}` : digits
    const motoboyLink = `${window.location.origin}/${slug}/motoboy`
    const msg = buildMotoboyMessage(order) + `\n\nAcesse sua tela de entregas: ${motoboyLink}`
    setWhatsappModal({ phone: fullPhone, name: motoboy.name, message: msg })
  }

  const backStatus = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId)
    if (!order) return
    const currentIndex = statuses.indexOf(order.status as typeof statuses[number])
    if (currentIndex <= 0) return
    const prevStatus = statuses[currentIndex - 1]
    await ordersService.update(orderId, { status: prevStatus } as Partial<Order>)
  }

  const cancelOrder = async (orderId: string) => {
    setCancelConfirm(null)
    await ordersService.update(orderId, { status: 'cancelled' } as Partial<Order>)
  }

  const getPaymentLabel = (method: string) => {
    if (method === 'pix') return 'PIX'
    if (method === 'card') return 'Cartão crédito/débito na entrega/retirada'
    if (method === 'cash') return 'Dinheiro'
    if (method === 'credit') return 'Cartão Crédito'
    if (method === 'debit') return 'Cartão Débito'
    if (method === 'delivery') return 'Pagar na Entrega'
    return method
  }

  const toggleSection = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const filtered = orders.filter((o) => !search || o.customerName.toLowerCase().includes(search.toLowerCase()) || o.id.includes(search))

  const activeOrders = filtered.filter((o) => (sectionOrder as readonly string[]).includes(o.status))
  const doneOnes = filtered.filter((o) => o.status === doneStatus)
  const cancelledOnes = filtered.filter((o) => o.status === cancelledStatus)

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="pb-20">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-brand-white">Pedidos</h1>
          <p className="text-xs md:text-sm text-muted mt-0.5">{orders.length} pedidos no total</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('stop-order-alert'))}
            title="Parar som de notificação"
            className="flex shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-brand-white transition-colors hover:bg-surface-hover"
          >
            <VolumeX size={16} className="text-accent" />
            <span className="hidden sm:inline">Parar som</span>
          </button>
          <a href={`/${slug}/cozinha`} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-brand-white transition-colors hover:bg-surface-hover">
            <Monitor size={16} className="text-accent" />
            <span className="hidden sm:inline">Tela Cozinha</span>
          </a>
        </div>
      </div>

      <div className="mb-4">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="text" placeholder="Buscar por nome ou ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-lg border border-border bg-surface pl-9 pr-3 py-2.5 text-sm text-brand-white placeholder:text-muted transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-10 text-center mt-4">
          <p className="text-sm md:text-base text-muted">Nenhum pedido encontrado</p>
        </div>
      ) : (
        <div className="space-y-6">
          {activeOrders.length > 0 && (
            <div>
              <button onClick={() => toggleSection('ativos')} className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-white hover:text-accent transition-colors">
                <Bell size={14} />
                Em Andamento ({activeOrders.length})
                {collapsed.has('ativos') ? <ChevronDown size={14} className="text-muted" /> : <ChevronUp size={14} className="text-muted" />}
              </button>
              {!collapsed.has('ativos') && (
                <div className="space-y-3">
                  {activeOrders.map((order) => <OrderCard key={order.id} order={order} {...{ advanceStatus, confirmPayment, onConfirmPayment: (id) => setConfirmPaymentModal({ orderId: id, operator: (typeof window !== 'undefined' ? (localStorage.getItem('meucardapio_last_operator') || '') : '') }), backStatus, cancelOrder: (id: string) => setCancelConfirm(id), setWhatsappModal, onSendMotoboy: openMotoboyModal, onPrint: setPrintOrder, hasMotoboys, statusConfig, getPaymentLabel, formatCurrency, formatTime }} />)}
                </div>
              )}
            </div>
          )}

          {doneOnes.length > 0 && (
            <div>
              <button onClick={() => toggleSection('entregues')} className="mb-3 flex items-center gap-2 text-sm font-semibold text-green-400 hover:text-green-300 transition-colors">
                <CheckCircle size={14} />
                Entregues ({doneOnes.length})
                {collapsed.has('entregues') ? <ChevronDown size={14} className="text-muted" /> : <ChevronUp size={14} className="text-muted" />}
              </button>
              {!collapsed.has('entregues') && (
                <div className="space-y-3">
                  {doneOnes.map((order) => <OrderCard key={order.id} order={order} {...{ advanceStatus, confirmPayment, onConfirmPayment: (id) => setConfirmPaymentModal({ orderId: id, operator: (typeof window !== 'undefined' ? (localStorage.getItem('meucardapio_last_operator') || '') : '') }), backStatus, cancelOrder: () => {}, setWhatsappModal, onSendMotoboy: openMotoboyModal, onPrint: setPrintOrder, hasMotoboys, statusConfig, getPaymentLabel, formatCurrency, formatTime }} />)}
                </div>
              )}
            </div>
          )}

          {cancelledOnes.length > 0 && (
            <div>
              <button onClick={() => toggleSection('cancelados')} className="mb-3 flex items-center gap-2 text-sm font-semibold text-red-400 hover:text-red-300 transition-colors">
                <XCircle size={14} />
                Cancelados ({cancelledOnes.length})
                {collapsed.has('cancelados') ? <ChevronDown size={14} className="text-muted" /> : <ChevronUp size={14} className="text-muted" />}
              </button>
              {!collapsed.has('cancelados') && (
                <div className="space-y-3">
                  {cancelledOnes.map((order) => <OrderCard key={order.id} order={order} {...{ advanceStatus, confirmPayment, onConfirmPayment: (id) => setConfirmPaymentModal({ orderId: id, operator: (typeof window !== 'undefined' ? (localStorage.getItem('meucardapio_last_operator') || '') : '') }), backStatus, cancelOrder: () => {}, setWhatsappModal, onSendMotoboy: openMotoboyModal, onPrint: setPrintOrder, hasMotoboys, statusConfig, getPaymentLabel, formatCurrency, formatTime }} />)}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {whatsappModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setWhatsappModal(null)}>
          <div className="w-full max-w-md rounded-xl border border-border bg-surface p-5 md:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                <MessageSquare size={18} className="text-green-500" />
                WhatsApp
              </h3>
              <button onClick={() => setWhatsappModal(null)} className="text-muted hover:text-brand-white transition-colors">
                <XCircle size={18} />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted">Enviar mensagem para <span className="text-brand-white font-medium">{whatsappModal.name}</span></p>
            <textarea className="mb-4 w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white" rows={4} value={whatsappModal.message} onChange={(e) => setWhatsappModal({ ...whatsappModal, message: e.target.value })} />
            <label className="mb-4 hidden md:flex cursor-pointer items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={waDesktop} onChange={(e) => toggleWaDesktop(e.target.checked)} />
              Abrir no app WhatsApp Desktop (sem abrir nova aba)
            </label>
            <div className="flex gap-2 flex-col sm:flex-row">
              <Button className="flex-1 text-sm h-10" onClick={() => { abrirWhatsApp(whatsappModal.phone, whatsappModal.message, waDesktop); setWhatsappModal(null) }}>
                <MessageSquare size={16} />
                Enviar via WhatsApp
              </Button>
              <Button variant="ghost" className="text-sm h-10" onClick={() => setWhatsappModal(null)}>Cancelar</Button>
            </div>
          </div>
        </div>
      )}

      {motoboyModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setMotoboyModalOrder(null)}>
          <div className="w-full max-w-md rounded-xl border border-border bg-surface p-5 md:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                <Bike size={18} className="text-accent" />
                Enviar ao motoboy
              </h3>
              <button onClick={() => setMotoboyModalOrder(null)} className="text-muted hover:text-brand-white transition-colors">
                <XCircle size={18} />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted">Quem vai fazer a entrega para <span className="text-brand-white font-medium">{motoboyModalOrder.customerName}</span>?</p>
            {motoboyList.length === 0 ? (
              <div className="rounded-lg bg-surface-hover p-4 text-center">
                <p className="text-sm text-muted mb-1">Nenhum motoboy ativo encontrado.</p>
                <p className="text-xs text-muted">Cadastre em Configurações &rsaquo; Motoboys</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto scrollbar-thin">
                {motoboyList.map((m) => (
                  <button key={m.id} onClick={() => assignMotoboy(m)} className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-left transition-colors hover:border-accent/50">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <Bike size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-brand-white">{m.name}</p>
                      <p className="text-xs text-muted">{m.phone}</p>
                    </div>
                    <MessageSquare size={14} className="shrink-0 text-green-500" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {printOrder && <PrintOrderModal order={printOrder} storeName={store?.name} onClose={() => setPrintOrder(null)} />}

      {cancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setCancelConfirm(null)}>
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 md:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/10">
                <XCircle size={28} className="text-red-400" />
              </div>
            </div>
            <h3 className="mb-2 text-center text-base font-semibold text-brand-white">Cancelar pedido?</h3>
            <p className="mb-5 text-center text-sm text-muted">Tem certeza que deseja cancelar este pedido? Esta ação não pode ser desfeita.</p>
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1 text-sm h-10" onClick={() => setCancelConfirm(null)}>
                Voltar
              </Button>
              <Button className="flex-1 text-sm h-10 bg-red-600 hover:bg-red-700" onClick={() => cancelOrder(cancelConfirm)}>
                <XCircle size={15} />
                Sim, cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {confirmPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setConfirmPaymentModal(null)}>
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 md:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-500/10">
                <CheckCircle size={28} className="text-green-400" />
              </div>
            </div>
            <h3 className="mb-2 text-center text-base font-semibold text-brand-white">Confirmar pagamento</h3>
            <p className="mb-4 text-center text-sm text-muted">Quem está confirmando o pagamento?</p>
            <input
              type="text"
              value={confirmPaymentModal.operator}
              onChange={(e) => setConfirmPaymentModal({ ...confirmPaymentModal, operator: e.target.value })}
              placeholder="Nome da operadora"
              autoFocus
              className="mb-4 w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1 text-sm h-10" onClick={() => setConfirmPaymentModal(null)}>
                Cancelar
              </Button>
              <Button
                className="flex-1 text-sm h-10 bg-green-600 hover:bg-green-700"
                disabled={!confirmPaymentModal.operator.trim()}
                onClick={async () => {
                  await confirmPayment(confirmPaymentModal.orderId, confirmPaymentModal.operator)
                  setConfirmPaymentModal(null)
                }}
              >
                <CheckCircle size={15} />
                Confirmar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function OrderCard({ order, advanceStatus, confirmPayment, onConfirmPayment, backStatus, cancelOrder, setWhatsappModal, onSendMotoboy, onPrint, hasMotoboys, statusConfig, getPaymentLabel, formatCurrency, formatTime }: {
  order: Order
  advanceStatus: (id: string) => void
  confirmPayment: (id: string, operator: string) => void
  onConfirmPayment: (id: string) => void
  backStatus: (id: string) => void
  cancelOrder: (id: string) => void
  setWhatsappModal: (data: { phone: string; name: string; message: string }) => void
  onSendMotoboy: (order: Order) => void
  onPrint: (order: Order) => void
  hasMotoboys: boolean
  statusConfig: Record<string, { label: string; color: string }>
  getPaymentLabel: (method: string) => string
  formatCurrency: (n: number) => string
  formatTime: (d: Date) => string
}) {
  const isPickup = order.deliveryType === 'pickup'
  const status = isPickup && order.status === 'outForDelivery'
    ? { label: 'Pronto, aguardando retirada', color: 'bg-purple-500/10 text-purple-400' }
    : statusConfig[order.status] || statusConfig.waitingPayment
  const nextStatusKey = statuses[statuses.indexOf(order.status as typeof statuses[number]) + 1]
  const nextActionLabels: Record<string, string> = {
    received: 'Confirmar pagamento',
    accepted: 'Aceitar pedido',
    preparing: 'Iniciar preparo',
    outForDelivery: isPickup ? 'Pronto p/ retirada' : 'Saiu p/ entrega',
    delivered: isPickup ? 'Pedido retirado' : 'Pedido entregue',
  }
  const nextStatusLabel = nextStatusKey ? nextActionLabels[nextStatusKey] : undefined
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 md:p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 md:h-12 md:w-12 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
          <UserIcon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-brand-white truncate">{order.customerName}</p>
              <p className="text-xs text-muted mt-0.5">#{order.orderNumber !== undefined ? String(order.orderNumber).padStart(4, '0') : order.id.slice(0, 8)}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${status.color}`}>
              {status.label}
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            {order.items.map((item, idx) => (
              <div key={idx} className="space-y-0.5">
                <p className="text-xs text-muted">{item.quantity}x {item.productName}</p>
                {item.flavors?.length && (
                  <p className="text-[10px] text-accent font-medium">Sabores: {item.flavors.join(', ')}</p>
                )}
                {item.notes && (
                  <p className="text-[10px] text-muted">{item.notes}</p>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1"><Clock size={11} />{formatTime(new Date(order.createdAt))}</span>
            <span className="flex items-center gap-1"><Banknote size={11} />{getPaymentLabel(order.paymentMethod)}</span>
            {order.paymentMethod === 'pix' && order.pixTxid && (
              <span className="text-[10px] text-muted font-mono">txid: {order.pixTxid}</span>
            )}
            {order.paymentMethod === 'pix' && (
              <span className={`text-[10px] font-medium ${order.paymentStatus === 'paid' ? 'text-green-400' : 'text-yellow-400'}`}>
                {order.paymentStatus === 'paid' ? 'Pago' : 'Aguardando confirmação'}
              </span>
            )}
            {order.paymentConfirmedBy && (
              <span className="text-[10px] text-muted">
                Confirmado por: <span className="text-brand-white font-medium">{order.paymentConfirmedBy}</span>
                {order.paymentConfirmedAt && <span className="ml-1">({new Date(order.paymentConfirmedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})</span>}
              </span>
            )}
            {order.status === 'outForDelivery' && !isPickup && (
              order.motoboyName ? (
                <span className="flex items-center gap-1 text-accent font-medium">
                  <Bike size={11} />{order.motoboyName}
                  {order.claimedAt && <span className="text-[10px] text-muted ml-1">· {new Date(order.claimedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-yellow-400 font-medium">
                  <Bike size={11} />Disponível
                </span>
              )
            )}
            {order.status !== 'outForDelivery' && order.motoboyName && (
              <span className="flex items-center gap-1 text-accent font-medium"><Bike size={11} />{order.motoboyName}</span>
            )}
            {order.paymentMethod === 'cash' && order.changeNeeded && order.changeFor && (
              <span className="text-green-400">Troco: {formatCurrency(order.changeFor - order.total)}</span>
            )}
            <span className="text-brand-white font-semibold ml-auto">{formatCurrency(order.total)}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {order.status === 'waitingPayment' && (
          <div className="w-full space-y-1">
            {order.paymentProofSentAt && (
              <p className="text-[10px] text-accent">Cliente informou envio de comprovante ({new Date(order.paymentProofSentAt).toLocaleString('pt-BR')}). Confira antes de confirmar.</p>
            )}
            <Button size="sm" onClick={() => onConfirmPayment(order.id)} className="bg-green-600 hover:bg-green-700 text-xs">
              <CheckCircle size={13} />
              Confirmar Pagamento
            </Button>
          </div>
        )}
        {order.status !== 'waitingPayment' && order.status !== 'delivered' && order.status !== 'cancelled' && (
          <>
            {order.status !== 'received' && (
              <Button size="sm" variant="ghost" onClick={() => backStatus(order.id)} className="h-8 w-8 md:h-9 md:w-9 p-0">
                <ArrowLeft size={15} />
              </Button>
            )}
            <Button size="sm" onClick={() => advanceStatus(order.id)} className="text-xs">
              <ChefHat size={13} />
              {nextStatusLabel || 'Avançar'}
            </Button>
            {order.status === 'outForDelivery' && !isPickup && hasMotoboys && (
              <Button size="sm" variant="outline" onClick={() => onSendMotoboy(order)} className="text-xs">
                <Bike size={13} />
                Motoboy
              </Button>
            )}
          </>
        )}
        {order.status !== 'delivered' && order.status !== 'cancelled' && (
          <Button size="sm" variant="ghost" onClick={() => cancelOrder(order.id)} className="h-8 w-8 md:h-9 md:w-9 p-0">
            <XCircle size={15} />
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onPrint(order)} className="h-8 w-8 md:h-9 md:w-9 p-0" title="Imprimir comanda">
          <Printer size={15} />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setWhatsappModal({ phone: order.customerPhone, name: order.customerName, message: `Olá ${order.customerName}!` })} className="h-8 w-8 md:h-9 md:w-9 p-0 text-green-500 hover:text-green-400 hover:bg-green-500/10 ml-auto">
          <MessageSquare size={15} />
        </Button>
      </div>
    </div>
  )
}
