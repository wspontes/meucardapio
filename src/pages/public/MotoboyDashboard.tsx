import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import { doc, getDoc, updateDoc, onSnapshot, collection, query, where, runTransaction } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { Bike, Phone, MapPin, CheckCircle, LogOut, Navigation, Route, Loader2, AlertTriangle, Package, Clock, Banknote, Coins, XCircle, Bell, Hand } from 'lucide-react'
import { Button } from '@/components/ui'
import { useStore } from '@/contexts/StoreContext'
import { useSettings } from '@/hooks'
import { formatCurrency, formatOrderNumber } from '@/utils'
import { getPeriodRange } from '@/utils/dashboardMetrics'
import { filterDelivered, summarizeDeliveries } from '@/utils/deliveryStats'
import { calculateOptimizedRoute, buildWazeUrl, type RouteStop, type LatLng } from '@/utils/routeOptimizer'
import type { Order, Motoboy } from '@/types'

const MOTOBOW_KEY = 'meucardapio_motoboy_session'

function playBeep() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = 880
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.35, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.3)
  } catch { /* Audio not available */ }
}

function normalizePhone(p: string): string {
  return p.replace(/\D/g, '')
}

export default function MotoboyDashboard() {
  const { slug } = useParams<{ slug: string }>()
  const prefix = slug ? `/${slug}` : ''
  const { store } = useStore()
  const { settings } = useSettings()
  const storeName = store?.name || 'MeuCardapio'

  const [motoboy, setMotoboy] = useState<Motoboy | null>(null)
  const [loginPhone, setLoginPhone] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [dateRange, setDateRange] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [newCount, setNewCount] = useState(0)
  const [claimingId, setClaimingId] = useState<string | null>(null)

  // Route optimization state
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeStops, setRouteStops] = useState<RouteStop[]>([])
  const [routeMapsUrl, setRouteMapsUrl] = useState('')
  const [routeError, setRouteError] = useState('')
  const [showRoute, setShowRoute] = useState(false)

  const prevOrderIds = useRef<Set<string>>(new Set())
  const audioWarmed = useRef(false)
  const initialized = useRef(false)
  // Ids de pedidos novos disponíveis já notificados e ainda não reconhecidos/saídos
  const unackedRef = useRef<Set<string>>(new Set())

  // Warm audio on first interaction
  useEffect(() => {
    const warm = () => {
      if (audioWarmed.current) return
      audioWarmed.current = true
      try {
        const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
        void ctx.resume()
      } catch { /* ignore */ }
    }
    window.addEventListener('pointerdown', warm, { once: true })
    return () => window.removeEventListener('pointerdown', warm)
  }, [])

  // Restore session
  useEffect(() => {
    const saved = localStorage.getItem(MOTOBOW_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Motoboy
        setMotoboy(parsed)
      } catch {
        localStorage.removeItem(MOTOBOW_KEY)
      }
    }
  }, [])

  // Load orders when motoboy is set
  useEffect(() => {
    if (!motoboy || !store?.id) return
    setLoading(true)
    const q = query(collection(db, 'orders'), where('storeId', '==', store.id))
    const unsub = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Order))
      const sorted = data.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

      // Detect NEW available orders for claiming (outForDelivery + unassigned).
      // Pedidos JÁ atribuídos a este motoboy (ex.: saiu p/ entrega) NÃO notificam (Opção A).
      const currentIds = new Set(
        sorted
          .filter((o) => o.status === 'outForDelivery' && !o.motoboyId && o.deliveryType !== 'pickup')
          .map((o) => o.id)
      )
      const newOnes = [...currentIds].filter((id) => !prevOrderIds.current.has(id))
      if (newOnes.length > 0 && initialized.current) {
        playBeep()
        try { navigator.vibrate?.([200, 100, 200]) } catch { /* ignore */ }
        for (const id of newOnes) unackedRef.current.add(String(id))
      }
      // Zerar/baixar: remover ids que não estão mais disponíveis (pegos por você / saiu / entregue / cancelado / removido)
      for (const id of [...unackedRef.current]) {
        if (!currentIds.has(id)) unackedRef.current.delete(id)
      }
      setNewCount(unackedRef.current.size)
      if (!initialized.current) initialized.current = true
      prevOrderIds.current = currentIds

      setOrders(sorted)
      setLoading(false)
    })
    return () => unsub()
  }, [motoboy, store?.id])

  // Update document title
  useEffect(() => {
    if (newCount > 0) {
      document.title = `(${newCount}) Novo pedido! - Motoboy`
    } else {
      document.title = 'Motoboy - MeuCardapio'
    }
  }, [newCount])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError('')
    const phone = normalizePhone(loginPhone)
    if (phone.length < 10) {
      setLoginError('Digite um telefone válido com DDD')
      return
    }
    setLoginLoading(true)
    try {
      const { getDocs, collection: col } = await import('firebase/firestore')
      const snap = await getDocs(col(db, 'motoboys'))
      const found = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Motoboy))
        .find((m) => normalizePhone(m.phone || '') === phone && (!m.storeId || m.storeId === store?.id))

      if (!found) {
        setLoginError('Motoboy não cadastrado. Contate o administrador.')
        return
      }
      if (!found.active) {
        setLoginError('Motoboy inativo. Contate o administrador.')
        return
      }
      if (!found.storeId && store?.id) {
        try {
          const { doc: d, updateDoc } = await import('firebase/firestore')
          await updateDoc(d(db, 'motoboys', found.id), { storeId: store.id })
          found.storeId = store.id
        } catch { /* ignore */ }
      }
      setMotoboy(found)
      localStorage.setItem(MOTOBOW_KEY, JSON.stringify(found))
      unackedRef.current.clear()
      setNewCount(0)
    } catch {
      setLoginError('Erro ao buscar motoboy. Tente novamente.')
    } finally {
      setLoginLoading(false)
    }
  }

  const handleLogout = () => {
    setMotoboy(null)
    setOrders([])
    localStorage.removeItem(MOTOBOW_KEY)
    unackedRef.current.clear()
    setNewCount(0)
    prevOrderIds.current = new Set()
    initialized.current = false
  }

  const claimOrder = async (orderId: string) => {
    if (!motoboy) return
    setClaimingId(orderId)
    try {
      const ref = doc(db, 'orders', orderId)
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(ref)
        if (!snap.exists()) throw new Error('Pedido não encontrado')
        const data = snap.data() as Order
        if (data.deliveryType === 'pickup') {
          throw new Error('pickup-not-for-motoboy')
        }
        if (data.motoboyId && data.motoboyId !== motoboy.id) {
          throw new Error('already-taken')
        }
        transaction.update(ref, {
          motoboyId: motoboy.id,
          motoboyName: motoboy.name,
          claimedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          // Status não muda aqui. O admin controla quando avança para 'outForDelivery'
        })
      })
      try { navigator.vibrate?.([100]) } catch { /* ignore */ }
    } catch (err) {
      try { console.error('[claimOrder]', err) } catch { /* ignore */ }
      const msg = err instanceof Error && err.message === 'already-taken'
        ? 'Este pedido já foi pego por outro motoboy.'
        : err instanceof Error && err.message === 'pickup-not-for-motoboy'
          ? 'Pedido de retirada não vai para motoboy.'
          : 'Erro ao pegar o pedido. Tente novamente.'
      alert(msg)
    } finally {
      setClaimingId(null)
    }
  }

  const markDelivered = async (orderId: string) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'delivered',
        deliveredAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      try { navigator.vibrate?.([100]) } catch { /* ignore */ }
    } catch {
      alert('Erro ao marcar como entregue. Tente novamente.')
    }
  }

  // Filter orders: exclude delivered/cancelled/pickup so they never appear as pending
  // Motoboy screen only shows DELIVERY orders (not retirada/pickup)
  // Show outForDelivery if unassigned or assigned to this motoboy
  // Show accepted/preparing if unassigned (available for claim) or assigned to this motoboy
  const activeOrders = orders.filter((o) => {
    if (o.deliveryType === 'pickup') return false
    if (o.status === 'delivered' || o.status === 'cancelled') return false
    if (o.status === 'outForDelivery') {
      // outForDelivery: mostra se não tem motoboy OU se é do motoboy logado
      return !o.motoboyId || o.motoboyId === motoboy?.id
    }
    // Para accepted e preparing: mostra se nǜo tem motoboy (disponível para claim)
    // ou se já for deste motoboy
    return !o.motoboyId || o.motoboyId === motoboy?.id
  })
  const historyOrders = orders.filter((o) =>
    (o.status === 'delivered' || o.status === 'cancelled') && o.motoboyId === motoboy?.id && o.deliveryType !== 'pickup'
  )

  // Entregas DO MOTOBoy no período selecionado (só delivery; soma apenas o frete = valor dele)
  const periodRange = getPeriodRange(
    dateRange,
    new Date(),
    0,
    dateRange === 'custom' && customStart && customEnd
      ? { start: new Date(customStart + 'T00:00:00'), end: new Date(customEnd + 'T23:59:59') }
      : undefined,
  )
  const myDeliveries = summarizeDeliveries(
    filterDelivered(orders, periodRange).filter((o) => o.motoboyId === motoboy?.id),
  )

  const handleOptimizeRoute = async () => {
    if (activeOrders.length < 2) return
    setRouteLoading(true)
    setRouteError('')
    setShowRoute(true)
    try {
      let origin: LatLng
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, enableHighAccuracy: true })
        })
        origin = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      } catch {
        if (settings?.address) {
          const { geocodeAddress } = await import('@/utils/routeOptimizer')
          const geo = await geocodeAddress(settings.address)
          if (geo) origin = geo
          else throw new Error('Não foi possível obter localização')
        } else {
          throw new Error('Permissão de localização negada')
        }
      }

      const stops = activeOrders.map((o) => {
        const addr = o.deliveryAddress
        const addressStr = addr
          ? `${addr.street}, ${addr.number} - ${addr.neighborhood}, ${addr.city}`
          : ''
        return { id: o.id, address: addressStr }
      }).filter((s) => s.address)

      const { calculateOptimizedRoute } = await import('@/utils/routeOptimizer')
      const result = await calculateOptimizedRoute(origin, stops)

      setRouteStops(result.stops)
      setRouteMapsUrl(result.googleMapsUrl)
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'Erro ao calcular rota')
    } finally {
      setRouteLoading(false)
    }
  }

  // Auto-recalculate route when active orders change (if route is shown)
  useEffect(() => {
    if (!showRoute || activeOrders.length < 2) return
    handleOptimizeRoute()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrders.length])

  // Login screen
  if (!motoboy) {
    return (
      <div className="min-h-screen bg-brand-black flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-accent/10">
              <Bike size={32} className="text-accent" />
            </div>
            <h1 className="text-2xl font-bold text-brand-white">Área do Motoboy</h1>
            <p className="text-muted text-sm mt-1">{storeName}</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-medium text-brand-white">Seu telefone (WhatsApp)</label>
              <input
                type="tel"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder="(11) 99999-8888"
                className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-brand-white placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {loginError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">
                {loginError}
              </div>
            )}

            <Button type="submit" className="w-full gap-2" disabled={loginLoading}>
              {loginLoading && <Loader2 size={16} className="animate-spin" />}
              {loginLoading ? 'Entrando...' : 'Entrar'}
            </Button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-brand-black px-4 py-6">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <Bike size={20} />
          </div>
          <div>
            <h1 className="text-lg md:text-xl font-bold text-brand-white">Olá, {motoboy.name}</h1>
            <p className="text-xs text-muted">{storeName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {activeOrders.length >= 2 && (
            <Button
              size="sm"
              onClick={handleOptimizeRoute}
              disabled={routeLoading}
              className="text-xs"
            >
              {routeLoading ? <Loader2 size={14} className="animate-spin" /> : <Route size={14} />}
              {routeLoading ? 'Calculando...' : 'Rota otimizada'}
            </Button>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-red-500/10 hover:text-red-400"
          >
            <LogOut size={14} />
            Sair
          </button>
        </div>
      </div>

      {newCount > 0 && (
        <div className="mb-4 flex items-center gap-2 rounded-lg bg-accent/10 border border-accent/30 px-4 py-3">
          <Bell size={16} className="text-accent shrink-0" />
          <span className="text-sm font-medium text-brand-white">{newCount} novo(s) pedido(s)!</span>
          <button onClick={() => { unackedRef.current.clear(); setNewCount(0) }} className="ml-auto text-xs text-muted hover:text-brand-white">OK</button>
        </div>
      )}

      {/* Período das entregas (mesmo padrão do Dashboard) */}
      <div className="mb-3 flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1" role="group" aria-label="Período das entregas">
        {([
          { key: 'today', label: 'Hoje' },
          { key: 'yesterday', label: 'Ontem' },
          { key: 'week', label: 'Semana' },
          { key: 'month', label: 'Mês' },
          { key: 'custom', label: 'Período' },
        ] as const).map((opt) => (
          <button
            key={opt.key}
            onClick={() => setDateRange(opt.key)}
            aria-pressed={dateRange === opt.key}
            className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              dateRange === opt.key ? 'bg-accent text-white' : 'text-muted hover:bg-surface-hover hover:text-brand-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {dateRange === 'custom' && (
        <div className="mb-3 flex items-center gap-2">
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-brand-white"
          />
          <span className="text-xs text-muted">até</span>
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-brand-white"
          />
        </div>
      )}

      {/* Stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4 cursor-pointer hover:border-accent/50 transition-colors" onClick={() => setShowHistory(!showHistory)}>
          <p className="text-xs text-muted mb-1">Entregas no período</p>
          <p className="text-2xl font-bold text-green-400">{myDeliveries.count}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted mb-1">Valor das entregas</p>
          <p className="text-2xl font-bold text-green-400">{formatCurrency(myDeliveries.totalFee)}</p>
          <p className="text-[10px] text-muted mt-0.5">Frete — seu por entrega</p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted mb-1">Pendentes</p>
          <p className="text-2xl font-bold text-accent">{activeOrders.length}</p>
        </div>
      </div>

      {/* Route optimization result */}
      {showRoute && (
        <div className="mb-6 rounded-xl border border-border bg-surface p-4 md:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-brand-white">
              <Navigation size={18} className="text-accent" />
              Rota otimizada
            </h2>
            <button onClick={() => setShowRoute(false)} className="text-muted hover:text-brand-white transition-colors">
              <XCircle size={18} />
            </button>
          </div>

          {routeLoading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={24} className="animate-spin text-accent" />
              <span className="ml-2 text-sm text-muted">Calculando rota...</span>
            </div>
          )}

          {routeError && (
            <div className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">{routeError}</div>
          )}

          {!routeLoading && !routeError && routeStops.length > 0 && (
            <>
              <div className="space-y-2 mb-4">
                {routeStops.map((stop, idx) => {
                  const order = activeOrders.find((o) => o.id === stop.orderId)
                  return (
                    <div key={stop.orderId} className="flex items-start gap-3 rounded-lg bg-surface-hover p-3">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-white text-xs font-bold">
                        {idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-brand-white truncate">{order?.customerName}</p>
                        <p className="text-xs text-muted truncate">{stop.address}</p>
                        {stop.latLng && (
                          <p className="text-xs text-accent mt-0.5">{stop.distanceFromPrev.toFixed(1)} km da parada anterior</p>
                        )}
                        {!stop.latLng && (
                          <p className="text-xs text-red-400 mt-0.5">Endereço não localizado</p>
                        )}
                      </div>
                      {stop.latLng && (
                        <a
                          href={buildWazeUrl(stop.latLng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 rounded-lg bg-surface px-2 py-1 text-xs text-muted hover:text-brand-white transition-colors"
                        >
                          Waze
                        </a>
                      )}
                    </div>
                  )
                })}
              </div>

              {routeMapsUrl && (
                <a href={routeMapsUrl} target="_blank" rel="noopener noreferrer" className="block">
                  <Button variant="primary" className="w-full text-sm">
                    <Navigation size={16} />
                    Abrir rota completa no Google Maps
                  </Button>
                </a>
              )}
            </>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        </div>
      ) : activeOrders.length === 0 && !showHistory ? (
        <div className="rounded-xl border border-border bg-surface p-10 text-center mt-4">
          <Package size={48} className="mx-auto mb-4 text-muted" />
          <p className="text-muted">Nenhuma entrega disponível no momento.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {activeOrders.length > 0 && (
            <div>
              <h2 className="mb-3 text-sm font-semibold text-accent">Entregas disponíveis ({activeOrders.length})</h2>
              <div className="space-y-3">
                {activeOrders.map((order) => (
                  <DeliveryCard
                    key={order.id}
                    order={order}
                    motoboyId={motoboy.id}
                    onClaim={claimOrder}
                    onDeliver={markDelivered}
                    claiming={claimingId === order.id}
                  />
                ))}
              </div>
            </div>
          )}

          {historyOrders.length > 0 && (
            <div>
              <button
                onClick={() => setShowHistory(!showHistory)}
                className="mb-3 text-sm font-semibold text-muted hover:text-brand-white transition-colors"
              >
                {showHistory ? 'Ocultar' : 'Mostrar'} histórico ({historyOrders.length})
              </button>
              {showHistory && (
                <div className="space-y-3 opacity-60">
                  {historyOrders.map((order) => (
                    <DeliveryCard key={order.id} order={order} motoboyId={motoboy.id} readonly />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function DeliveryCard({
  order,
  motoboyId,
  onClaim,
  onDeliver,
  claiming,
  readonly,
}: {
  order: Order
  motoboyId: string
  onClaim?: (id: string) => void
  onDeliver?: (id: string) => void
  claiming?: boolean
  readonly?: boolean
}) {
  const isPickup = order.deliveryType === 'pickup'
  const addr = order.deliveryAddress
  const payLabel = order.paymentMethod === 'pix' ? 'PIX' : order.paymentMethod === 'cash' ? 'Dinheiro' : order.paymentMethod === 'card' ? 'Cartão' : order.paymentMethod
  const isMine = order.motoboyId === motoboyId
  const isAvailable = !order.motoboyId && order.deliveryType !== 'pickup'

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <p className="text-sm font-medium text-brand-white">{order.customerName}</p>
          <p className="text-xs text-muted">#{formatOrderNumber(order)}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={"shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium " + (
            order.status === 'delivered' ? 'bg-green-500/10 text-green-400' :
            order.status === 'cancelled' ? 'bg-red-500/10 text-red-400' :
            isMine ? 'bg-accent/10 text-accent' :
            'bg-blue-500/10 text-blue-400'
          )}>
            {order.status === 'delivered' ? (isPickup ? 'Retirado' : 'Entregue') : order.status === 'cancelled' ? 'Cancelado' : isMine ? 'Seu pedido' : isAvailable ? 'Disponivel' : ('Atribuido a ' + (order.motoboyName || 'outro'))}
          </span>
        </div>
      </div>

      <div className="space-y-1 text-sm mb-3">
        {(order.items as Array<{ quantity: number; productName: string }>)?.map((item, i) => (
          <p key={i} className="text-muted">{item.quantity}x {item.productName}</p>
        ))}
      </div>

      {addr && (
        <div className="rounded-lg bg-surface-hover p-3 mb-3 text-sm">
          <p className="font-bold text-brand-white">{addr.street}, {addr.number}</p>
          {addr.complement && <p className="text-xs text-muted">{addr.complement}</p>}
          {addr.reference && <p className="text-xs text-muted">Ref: {addr.reference}</p>}
          <p className="text-sm font-semibold text-brand-white mt-1">{addr.neighborhood}</p>
          <p className="text-xs text-muted">{addr.city}</p>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${addr.street}, ${addr.number} - ${addr.neighborhood}, ${addr.city}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-xs text-accent hover:underline"
          >
            <MapPin size={12} /> Abrir no Maps
          </a>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted mb-3">
        <span className="flex items-center gap-1"><Phone size={11} />{order.customerPhone}</span>
        <span className="flex items-center gap-1"><Banknote size={11} />{payLabel}</span>
        {order.paymentMethod === 'cash' && order.changeNeeded && order.changeFor && (
          <span className="text-green-400">Troco: {formatCurrency(order.changeFor - order.total)}</span>
        )}
        <span className="text-brand-white font-semibold ml-auto">{formatCurrency(order.total)}</span>
      </div>

      {!readonly && isAvailable && (
        <Button
          onClick={() => onClaim?.(order.id)}
          disabled={claiming}
          className="w-full text-sm bg-blue-600 hover:bg-blue-700"
        >
          {claiming ? <Loader2 size={16} className="animate-spin" /> : <Hand size={16} />}
          {claiming ? 'Pegando...' : 'Pegar este pedido'}
        </Button>
      )}
      {!readonly && isMine && order.status === 'outForDelivery' && (
        <Button
          onClick={() => onDeliver?.(order.id)}
          className="w-full text-sm bg-green-600 hover:bg-green-700"
        >
          <CheckCircle size={16} />
          Marcar como Entregue
        </Button>
      )}
    </div>
  )
}