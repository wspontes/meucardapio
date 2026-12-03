import { useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, Link, useParams } from 'react-router-dom'
import { doc, onSnapshot, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { CheckCircle, Clock, Bike, ChefHat, ShoppingBag, QrCode, AlertTriangle, Copy, Bell, Star } from 'lucide-react'
import { Button } from '@/components/ui'
import { useSettings } from '@/hooks'
import { useStore } from '@/contexts/StoreContext'
import { formatCurrency, formatOrderNumber } from '@/utils'
import { resolveImageUrl } from '@/utils/resolveImageUrl'
import QRCode from 'qrcode'
import { gerarPixCopiaECola, validatePixKey, normalizePixKey, normalizePixName, normalizePixCity } from '@/utils/pix'

const stepOrder = ['waitingPayment', 'received', 'preparing', 'outForDelivery', 'delivered']

const ORDER_ID_KEY = 'cardapio_lastOrderId'

function playStatusBeep() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = 600
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.25, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.3)
  } catch { /* Audio not available */ }
}

export default function OrderConfirmed() {
  const location = useLocation()
  const { slug, orderId: paramOrderId } = useParams<{ slug: string; orderId?: string }>()
  const prefix = slug ? `/${slug}` : ''
  const { store } = useStore()
  const storeName = store?.name || 'MeuCardapio'
  const { settings } = useSettings()
  const initialOrder = (location.state as { order?: Record<string, unknown> })?.order
  const [order, setOrder] = useState<Record<string, unknown> | null>(initialOrder || null)
  const [toast, setToast] = useState<{ msg: string; link?: string; type?: 'info' | 'success' | 'rating' } | null>(null)
  const [pixPayload, setPixPayload] = useState('')
  const [pixQrDataUrl, setPixQrDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const prevStatus = useRef<string>((initialOrder?.status as string) || '')
  const orderIdRef = useRef<string>(paramOrderId || (initialOrder?.id as string) || sessionStorage.getItem(ORDER_ID_KEY) || '')
  const storeNameRef = useRef(storeName)

  const showToast = useCallback((msg: string, opts?: { link?: string; type?: 'info' | 'success' | 'rating'; duration?: number }) => {
    setToast({ msg, link: opts?.link, type: opts?.type || 'info' })
    playStatusBeep()
    setTimeout(() => setToast(null), opts?.duration || 8000)
  }, [])

  useEffect(() => {
    if (paramOrderId) {
      orderIdRef.current = paramOrderId
      sessionStorage.setItem(ORDER_ID_KEY, paramOrderId)
    } else if (initialOrder?.id) {
      orderIdRef.current = initialOrder.id as string
      sessionStorage.setItem(ORDER_ID_KEY, initialOrder.id as string)
    }
  }, [paramOrderId, initialOrder?.id])

  useEffect(() => {
    const oid = paramOrderId || (initialOrder?.id as string) || orderIdRef.current || sessionStorage.getItem(ORDER_ID_KEY) || ''
    if (!oid) return
    orderIdRef.current = oid

    const unsub = onSnapshot(doc(db, 'orders', oid), (snap) => {
      if (snap.exists()) {
        const data = { id: snap.id, ...snap.data() } as Record<string, unknown>
        const newStatus = (data.status as string) || ''
        if (prevStatus.current && prevStatus.current !== newStatus) {
  const statusLabels: Record<string, string> = {
    received: 'Recebido',
    preparing: 'Saiu para produção',
    outForDelivery: isPickup ? 'Pronto para retirada' : 'Saiu para entrega',
    delivered: isPickup ? 'Retirado' : 'Entregue',
    cancelled: 'Cancelado',
  }
          if (newStatus === 'delivered') {
            const oid = (data.id as string) || orderIdRef.current
            showToast(isPickup ? 'Pronto para retirada!' : 'Pedido entregue!', {
              type: 'rating',
              link: `${prefix}/avaliar/${oid}`,
              duration: 15000,
            })
          } else {
            showToast(statusLabels[newStatus] || newStatus)
          }
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(storeNameRef.current, { body: `Seu pedido: ${statusLabels[newStatus] || newStatus}` })
          }
        }
        prevStatus.current = newStatus
        setOrder(data as Record<string, unknown>)
      }
    }, (err) => {
      console.error('onSnapshot error:', err)
    })
 
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }

    return () => unsub()
  }, [paramOrderId, initialOrder?.id, showToast])

  // Fallback: se o onSnapshot não disparar, busca o pedido manualmente
  useEffect(() => {
    const oid = orderIdRef.current
    if (!oid) return
    const timer = setTimeout(() => {
      getDoc(doc(db, 'orders', oid)).then((snap) => {
        if (snap.exists()) {
          setOrder({ id: snap.id, ...snap.data() } as Record<string, unknown>)
        }
      }).catch(() => {})
    }, 3000)
    return () => clearTimeout(timer)
  }, [paramOrderId, initialOrder?.id])

  useEffect(() => {
    if (!order && orderIdRef.current) {
      getDoc(doc(db, 'orders', orderIdRef.current)).then((snap) => {
        if (snap.exists()) {
          setOrder({ id: snap.id, ...snap.data() } as Record<string, unknown>)
        }
      }).catch(() => {})
    }
  }, [order])

  // Gera Pix copia-e-cola com valor exato do pedido
  useEffect(() => {
    if (!order) return
    if ((order.paymentMethod as string) !== 'pix') { setPixPayload(''); setPixQrDataUrl(''); return }
    if ((order.status as string) !== 'waitingPayment') { setPixPayload(''); setPixQrDataUrl(''); return }
    const pixCfg = settings?.paymentMethods?.pix
    const pixKey = pixCfg?.key || ''
    const pixType = (pixCfg?.type || 'cpf') as 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'
    if (!pixKey || !validatePixKey(pixKey, pixType)) return
    const total = Math.round((order.total as number) * 100) / 100
    if (total <= 0) return
    const txid = (order.pixTxid as string) || String(order.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'PIX'
    try {
      const payload = gerarPixCopiaECola({
        chave: normalizePixKey(pixKey, pixType),
        nome: pixCfg?.name || '',
        cidade: pixCfg?.city || '',
        valor: total,
        txid,
      })
      setPixPayload(payload)
      QRCode.toDataURL(payload, { width: 256, margin: 2 }).then((url) => setPixQrDataUrl(url)).catch(() => setPixQrDataUrl(''))
    } catch {
      setPixPayload('')
      setPixQrDataUrl('')
    }
  }, [order, settings])

  if (!order) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <ShoppingBag size={48} className="mx-auto mb-4 text-muted" />
        <p className="text-muted">Nenhum pedido encontrado.</p>
        <Link to={`${prefix}/cardapio`}><Button className="mt-4">Fazer um pedido</Button></Link>
      </div>
    )
  }

  const isPickup = (order.deliveryType as string) === 'pickup'

  const allSteps = [
    { key: 'waitingPayment', icon: QrCode, label: 'Aguardando pagamento' },
    { key: 'received', icon: CheckCircle, label: 'Pedido recebido' },
    { key: 'preparing', icon: ChefHat, label: 'Preparando' },
    { key: 'outForDelivery', icon: Bike, label: isPickup ? 'Pronto para retirada' : 'Saiu para entrega' },
    { key: 'delivered', icon: Clock, label: isPickup ? 'Retirado' : 'Entregue' },
  ]

  const isPix = (order.paymentMethod as string) === 'pix'
  const currentStatus = (order.status as string) || (isPix ? 'waitingPayment' : 'received')
  const currentIdx = stepOrder.indexOf(currentStatus)
  const isPaidOrNotPix = !isPix || currentStatus !== 'waitingPayment'

  const visibleSteps = isPix ? allSteps : allSteps.filter((s) => s.key !== 'waitingPayment')

  const statusLabel = currentStatus === 'waitingPayment' ? 'Aguardando pagamento'
    : currentStatus === 'received' ? 'Recebido'
    : currentStatus === 'preparing' ? 'Preparando'
    : currentStatus === 'outForDelivery' ? (isPickup ? 'Pronto para retirada' : 'Saiu para entrega')
    : currentStatus === 'delivered' ? (isPickup ? 'Retirado' : 'Entregue')
    : currentStatus === 'cancelled' ? 'Cancelado' : ''

  const paymentLabels: Record<string, string> = {
    pix: 'PIX', card: 'Cartão crédito/débito na entrega/retirada', cash: 'Dinheiro',
    credit: 'Cartão de Crédito', debit: 'Cartão de Débito', delivery: 'Pagar na Entrega',
  }

  return (
    <div className="container mx-auto px-4 py-6">
      {toast && (
        <div className="fixed left-1/2 top-4 z-50 -translate-x-1/2 animate-[fadeIn_0.2s_ease-out] w-[90vw] max-w-md">
          <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 shadow-lg backdrop-blur-sm ${
            toast.type === 'rating'
              ? 'border-yellow-500/40 bg-yellow-500/10'
              : 'border-accent/30 bg-accent/10'
          }`}>
            {toast.type === 'rating' ? (
              <Star size={20} className="text-yellow-400 shrink-0" />
            ) : (
              <Bell size={16} className="text-accent shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium text-brand-white">{toast.msg}</span>
              {toast.type === 'rating' && (
                <p className="text-xs text-muted mt-0.5">Gostou? Avalie sua experiência!</p>
              )}
            </div>
            {toast.link && (
              <Link
                to={toast.link}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  toast.type === 'rating'
                    ? 'bg-yellow-500 text-black hover:bg-yellow-400'
                    : 'bg-accent text-white hover:bg-accent/90'
                }`}
              >
                {toast.type === 'rating' ? '⭐ Avaliar' : 'Ver'}
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="mx-auto max-w-lg text-center">
        <div className={`mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full ${isPaidOrNotPix ? 'bg-green-500/10' : 'bg-yellow-500/10'}`}>
          {isPaidOrNotPix ? <CheckCircle size={48} className="text-green-500" /> : <QrCode size={48} className="text-yellow-500" />}
        </div>

        <h1 className="text-xl md:text-2xl font-bold text-brand-white">
          {currentStatus === 'cancelled' ? 'Pedido Cancelado!'
            : currentStatus === 'waitingPayment' ? 'Pedido Registrado!'
            : currentStatus === 'received' || currentStatus === 'accepted' ? 'Pedido Recebido!'
            : currentStatus === 'preparing' ? 'Preparando seu pedido!'
            : currentStatus === 'outForDelivery' ? 'Saiu para entrega!'
            : currentStatus === 'delivered' ? 'Pedido Entregue!'
            : 'Pedido Confirmado!'}
        </h1>
        <p className="mt-2 text-sm md:text-base text-muted">
          {currentStatus === 'waitingPayment'
            ? 'Seu pedido foi registrado e será processado após a confirmação do pagamento.'
            : 'Em breve entraremos em contato com mais detalhes do seu pedido.'}
        </p>

        {currentStatus === 'delivered' && !(order as Record<string, unknown>).rating && (
          <div className="mt-4 rounded-2xl border-2 border-yellow-500/50 bg-yellow-500/10 p-5 shadow-lg shadow-yellow-500/10 animate-[fadeIn_0.3s_ease-out]">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-yellow-500/20">
                <Star size={28} className="fill-yellow-400 text-yellow-400" />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <p className="text-base font-bold text-brand-white">⭐ Gostou do seu pedido?</p>
                <p className="text-xs text-muted mt-0.5">Sua avaliação nos ajuda a melhorar!</p>
              </div>
              <Link to={`${prefix}/avaliar/${order.id as string}`} className="shrink-0">
                <Button variant="primary" className="text-sm px-5 py-2.5 bg-yellow-500 text-black hover:bg-yellow-400 font-bold">
                  Avaliar agora
                </Button>
              </Link>
            </div>
          </div>
        )}

        {currentStatus === 'waitingPayment' && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-yellow-500/10 p-3 text-sm text-yellow-400 text-left">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>Pendente de pagamento. O pedido entra em produção assim que o pagamento for confirmado.</span>
          </div>
        )}

        {isPix && currentStatus === 'waitingPayment' && !pixPayload && (
          <div className="mt-4 rounded-xl border border-green-500/30 bg-green-500/5 p-4 text-left">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-green-400">
              <QrCode size={16} />
              Pagamento PIX
            </h4>
            <p className="text-xs text-muted">Gerando código Pix...</p>
          </div>
        )}

        {(order.paymentMethod as string) === 'pix' && (order.status as string) === 'waitingPayment' && pixPayload && (
          <div className="mt-6 rounded-xl border border-green-500/30 bg-green-500/5 p-4 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-green-400"><QrCode size={16} />Pagamento PIX</h3>
            <p className="text-xs text-muted">Pague no app do seu banco. O valor já vem preenchido.</p>
            <div className="text-center">
              <p className="text-2xl font-bold text-brand-white">{formatCurrency(order.total as number)}</p>
              <p className="text-xs text-muted">Beneficiário: {normalizePixName(settings?.paymentMethods?.pix?.name || '')}</p>
            </div>
            {pixQrDataUrl && (
              <div className="flex justify-center">
                <img src={pixQrDataUrl} alt="QR Code Pix" className="h-48 w-48 rounded-xl border border-border bg-white p-2" />
              </div>
            )}
            <div className="space-y-2">
              <p className="text-xs text-muted">Código copia e cola:</p>
              <div className="rounded-lg bg-surface-hover px-3 py-2">
                <p className="text-xs font-mono text-brand-white break-all select-all">{pixPayload}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full text-sm"
                onClick={async () => {
                  try { await navigator.clipboard.writeText(pixPayload); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch {
                    const ta = document.createElement('textarea'); ta.value = pixPayload; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); setCopied(true); setTimeout(() => setCopied(false), 2000)
                  }
                }}
              >
                {copied ? 'Copiado!' : 'Copiar código'}
              </Button>
            </div>
            {/* Orientação + envio de comprovante; número específico ou fallback WhatsApp */}
            {(settings?.paymentProofNumber || settings?.whatsapp) && (
              <a
                href={`https://wa.me/${(settings?.paymentProofNumber || settings?.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(`Comprovante do pedido #${formatOrderNumber({ id: order.id as string, orderNumber: order.orderNumber as number | undefined, orderSuffix: order.orderSuffix as string | undefined })}. Total: ${formatCurrency(order.total as number)}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block"
                onClick={() => {
                  // marca que cliente avisou envio; NÃO confirma pagamento (admin faz isso)
                  const oid = (order.id as string) || orderIdRef.current
                  if (oid) { void updateDoc(doc(db, 'orders', oid), { paymentProofSentAt: new Date().toISOString() }).catch(() => {}) }
                }}
              >
                <p className="mb-2 text-[11px] text-muted text-left">
                  Depois de pagar, envie o <b>comprovante</b> para o número abaixo. O pedido só entra em produção após a loja <b>confirmar o pagamento</b>. A mensagem já vai com número do pedido e total.
                </p>
                <Button type="button" variant="ghost" className="w-full text-sm text-green-400">Enviar comprovante no WhatsApp</Button>
              </a>
            )}
          </div>
        )}

        <div className="mt-6 rounded-xl border border-border bg-surface p-4 md:p-6 text-left">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs md:text-sm text-muted">Status do pedido</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const oid = orderIdRef.current
                  if (oid) {
                    getDoc(doc(db, 'orders', oid)).then((snap) => {
                      if (snap.exists()) {
                        setOrder({ id: snap.id, ...snap.data() } as Record<string, unknown>)
                      }
                    }).catch(() => {})
                  }
                }}
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:text-brand-white transition-colors"
                title="Atualizar status"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
              </button>
              <span className={`text-xs font-medium ${currentStatus === 'waitingPayment' ? 'text-yellow-400' : currentStatus === 'cancelled' ? 'text-red-400' : 'text-green-400'}`}>
                {statusLabel}
              </span>
              {order.estimatedTimeMin !== undefined && order.estimatedTimeMax !== undefined && (
                <div className="mt-1 text-xs text-muted">
                  {Number(order.estimatedTimeMin)} min a {Number(order.estimatedTimeMax)} min
                </div>
              )}
            </div>
          </div>
          <div className="space-y-4">
            {visibleSteps.map((step) => {
              const stepIdx = stepOrder.indexOf(step.key)
              const done = stepIdx <= currentIdx && currentStatus !== 'waitingPayment'
              return (
                <div key={step.key} className="flex items-center gap-3">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full ${done ? 'bg-green-500/20 text-green-500' : 'bg-surface-hover text-muted'}`}>
                    <step.icon size={16} />
                  </div>
                  <div className="flex-1">
                    <p className={`text-sm ${done ? 'text-green-400 font-medium' : 'text-muted'}`}>{step.label}</p>
                  </div>
                  {done && <CheckCircle size={16} className="text-green-500 shrink-0" />}
                </div>
              )
            })}
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 font-semibold text-brand-white text-sm">Detalhes do Pedido</h3>
          <div className="space-y-1 text-sm">
            <p className="flex justify-between text-muted"><span>Cliente</span><span className="text-brand-white">{order.customerName as string}</span></p>
            {(order.items as Array<{ quantity: number; productName: string; price: number; flavors?: string[]; notes?: string }>)?.map((item, i) => (
              <div key={i} className="space-y-0.5">
                <p className="flex justify-between gap-2 text-muted"><span className="min-w-0 break-words">{item.quantity}x {item.productName}</span><span className="text-brand-white shrink-0">{formatCurrency(item.price * item.quantity)}</span></p>
                {item.flavors?.length && (
                  <p className="text-[10px] text-accent font-medium ml-1">Sabores: {item.flavors.join(', ')}</p>
                )}
                {item.notes && (
                  <p className="text-[10px] text-muted ml-1">{item.notes}</p>
                )}
              </div>
            ))}
            <div className="border-t border-border mt-2 pt-2 space-y-1">
              <p className="flex justify-between text-muted"><span>Subtotal</span><span className="text-brand-white">{formatCurrency(order.subtotal as number)}</span></p>
              {(order.discount as number) > 0 && <p className="flex justify-between text-green-400"><span>Desconto</span><span>-{formatCurrency(order.discount as number)}</span></p>}
              {(order.deliveryFee as number) > 0 && <p className="flex justify-between text-muted"><span>Entrega</span><span className="text-brand-white">{formatCurrency(order.deliveryFee as number)}</span></p>}
              <p className="flex justify-between font-semibold text-brand-white pt-1 border-t border-border"><span>Total</span><span className="text-accent">{formatCurrency(order.total as number)}</span></p>
            </div>
            <p className="flex justify-between text-muted"><span>Pagamento</span><span className="text-brand-white">
              {paymentLabels[order.paymentMethod as string] || (order.paymentMethod as string)}
            </span></p>
          </div>
        </div>

        {currentStatus === 'delivered' && !!(order as Record<string, unknown>).rating && (
          <div className="mt-6 rounded-xl border border-green-500/30 bg-green-500/5 p-4 text-center">
            <Star size={24} className="mx-auto mb-2 text-yellow-400" />
            <p className="text-sm text-green-400">Você já avaliou este pedido. Obrigado!</p>
          </div>
        )}

        <div className="mt-8 flex flex-col gap-3">
          <Link to={`${prefix}/cardapio`}><Button variant="primary" className="w-full">Fazer novo pedido</Button></Link>
          <Link to={prefix || '/'}><Button variant="ghost" className="w-full">Voltar ao início</Button></Link>
        </div>
      </div>
    </div>
  )
}
