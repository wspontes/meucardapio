import { useState, useEffect, useRef } from 'react'
import { validatePixKey, normalizePixName, normalizePixCity } from '@/utils/pix'
import { useNavigate, Link, useParams } from 'react-router-dom'
import { ArrowLeft, CreditCard, Banknote, QrCode, MapPin, User, AlertTriangle, Coins, Hash, Truck, Store } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { useCart } from '@/contexts/CartContext'
import { useCustomer } from '@/contexts/CustomerContext'
import { useSettings, useBusinessStatus } from '@/hooks'
import { OperatingHoursModal } from '@/components/shared/OperatingHoursModal'
import { ordersService, couponsService } from '@/services'
import { formatCurrency } from '@/utils'

const paymentIcons = {
  pix: QrCode,
  card: CreditCard,
  cash: Banknote,
} as const

const paymentDescriptions: Record<string, string> = {
  pix: 'Pagamento via QR Code',
  card: 'Pague com cartão na entrega',
  cash: 'Pague com dinheiro',
}

export default function Checkout() {
  const navigate = useNavigate()
  const { slug } = useParams<{ slug: string }>()
  const prefix = slug ? `/${slug}` : ''
  const { state, subtotal, discount, total, clearCart, setDeliveryFee } = useCart()
  const { settings } = useSettings()
  const { status } = useBusinessStatus()
  const { customer, isLoggedIn, login } = useCustomer()
  const [showHoursModal, setShowHoursModal] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<string>('')
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery')
  const pm = settings?.paymentMethods
  const pixCfg = pm?.pix
  const pixKey = pixCfg?.key || ''
  const pixType = (pixCfg?.type || 'cpf') as 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'
  const pixConfigured = !!pixKey && validatePixKey(pixKey, pixType)
  const pixName = pixCfg?.name || ''
  const pixCity = pixCfg?.city || ''
  const orderTotal = deliveryType === 'pickup' ? subtotal - discount : total
  const [changeNeeded, setChangeNeeded] = useState(false)
  const [changeFor, setChangeFor] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const isSubmittingRef = useRef(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    name: customer?.name || '',
    lastName: '',
    whatsappDigits: customer?.phone ? customer.phone.replace(/^\+?55/, '') : '',
    zipCode: '',
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: 'São Paulo',
    reference: '',
    timeMin: '',
    timeMax: '',
  })
  const [cepLoading, setCepLoading] = useState(false)

  // Define o frete padrão ao carregar o checkout para delivery
  useEffect(() => {
    if (deliveryType === 'delivery' && settings?.defaultDeliveryFee !== undefined && state.deliveryFee === 0) {
      setDeliveryFee(settings.defaultDeliveryFee)
    }
  }, [deliveryType, settings, state.deliveryFee, setDeliveryFee])

  // Resolve taxa + tempo do bairro de forma SÍNCRONA (sem efeitos colaterais).
  // Usado pelo onBlur do campo Bairro e revalidado no submit, para garantir que
  // o frete gravado sempre corresponda ao bairro FINAL digitado pelo cliente.
  const resolveNeighborhood = (neighborhood: string): { fee: number; timeMin: string; timeMax: string } | null => {
    const match = settings?.neighborhoods?.find((n) => n.name.toLowerCase() === (neighborhood || '').toLowerCase())
    if (match) {
      return { fee: match.fee, timeMin: String(match.estimatedTimeMin ?? ''), timeMax: String(match.estimatedTimeMax ?? '') }
    }
    if (settings?.defaultDeliveryFee !== undefined) {
      // Tempo padrão quando o bairro não está na lista
      return { fee: settings.defaultDeliveryFee, timeMin: '30', timeMax: '60' }
    }
    return null
  }

  // Aplica taxa + tempo estimado de um bairro cadastrado (ou padrão). Reutilizado no CEP,
  // na edição manual do Bairro (onBlur) e ao voltar p/ entrega.
  const applyNeighborhoodMatch = (neighborhood: string) => {
    const resolved = resolveNeighborhood(neighborhood)
    if (!resolved) return
    setDeliveryFee(resolved.fee)
    setForm((prev) => ({ ...prev, timeMin: resolved.timeMin, timeMax: resolved.timeMax }))
  }

  // Troca Entrega/Retirada. Voltar p/ entrega RESTAURA taxa+tempo; retirada zera frete SEM limpar endereço/tempo.
  const changeDeliveryType = (mode: 'delivery' | 'pickup') => {
    setDeliveryType(mode)
    if (mode === 'pickup') {
      setDeliveryFee(0) // não limpa form.timeMin/timeMax nem endereço
    } else {
      applyNeighborhoodMatch(form.neighborhood)
    }
  }

  // Pix: código é exibido na tela de confirmação do pedido (OrderConfirmed)

  const handleCepLookup = async (cep: string) => {
    const clean = cep.replace(/\D/g, '')
    setForm((prev) => ({ ...prev, zipCode: cep }))
    if (clean.length !== 8) return
    setCepLoading(true)
    try {
      const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`)
      const data = await res.json()
      if (!data.erro) {
        setForm((prev) => ({
          ...prev,
          street: data.logradouro || prev.street,
          neighborhood: data.bairro || prev.neighborhood,
          city: data.localidade || prev.city,
        }))
        applyNeighborhoodMatch(data.bairro || '')
      }
    } catch { /* silent */ } finally {
      setCepLoading(false)
    }
  }

  if (state.items.length === 0 && !submitted) {
    navigate(`${prefix}/carrinho`, { replace: true })
    return null
  }

  const availableMethods = [
    pm?.pix?.enabled && pixConfigured && { id: 'pix', label: 'PIX', desc: `Chave: ${pixKey}` } as const,
    pm?.credit?.enabled && { id: 'card', label: 'Cartão crédito/débito na entrega/retirada', desc: paymentDescriptions.card } as const,
    pm?.cash?.enabled && { id: 'cash', label: 'Dinheiro', desc: paymentDescriptions.cash } as const,
  ].filter(Boolean) as { id: string; label: string; desc: string }[]

  if (availableMethods.length === 0) {
    availableMethods.push(
      { id: 'pix', label: 'PIX', desc: paymentDescriptions.pix },
      { id: 'card', label: 'Cartão crédito/débito na entrega/retirada', desc: paymentDescriptions.card },
      { id: 'cash', label: 'Dinheiro', desc: paymentDescriptions.cash },
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    // Evita envio duplo caso o cliente clique várias vezes (bloqueio síncrono imediato)
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    setSubmitting(true)
    setSubmitted(true)
    if (!status.isOpen) {
      setShowHoursModal(true)
      return
    }
    if (!paymentMethod) { setError('Selecione uma forma de pagamento'); return }
    // Verifica se algum produto do carrinho ficou esgotado
    try {
      const { productsService } = await import('@/services')
      const fresh = await productsService.getActiveProducts()
      const soldOutItem = state.items.find((it) => fresh.find((p) => p.id === it.productId)?.soldOut)
      if (soldOutItem) {
        setError(`O produto "${soldOutItem.productName}" está esgotado. Remova-o do carrinho para continuar.`)
        return
      }
    } catch { /* ignore */ }
    setSubmitting(true)

    setSubmitted(true)
    try {
      // Revalida frete + tempo pelo bairro FINAL digitado: fecha o caso de o cliente
      // consultar um CEP e depois editar o bairro/endereço manualmente sem o cálculo
      // ser refeito (ex.: #189D, frete do CEP antigo persistia no pedido).
      const resolved = deliveryType === 'delivery' ? resolveNeighborhood(form.neighborhood) : null
      const finalFee = deliveryType === 'pickup' ? 0 : (resolved?.fee ?? state.deliveryFee)
      if (resolved) setForm((prev) => ({ ...prev, timeMin: resolved.timeMin, timeMax: resolved.timeMax }))
      if (finalFee !== state.deliveryFee) setDeliveryFee(finalFee)

      const orderData = {
        customerName: form.lastName ? `${form.name} ${form.lastName}` : form.name,
        customerPhone: '+55' + form.whatsappDigits,
        deliveryType,
        deliveryAddress: deliveryType === 'delivery' ? {
          street: form.street,
          number: form.number,
          complement: form.complement || '',
          neighborhood: form.neighborhood,
          city: form.city,
          reference: form.reference || '',
        } : undefined,
        items: state.items.map(({ lineId: _omit, ...rest }) => rest),
        subtotal,
        deliveryFee: finalFee,
        discount,
        total: deliveryType === 'pickup' ? subtotal - discount : subtotal - discount + finalFee,
        paymentMethod: paymentMethod as 'pix' | 'card' | 'cash',
        paymentStatus: paymentMethod === 'pix' ? 'pending' as const : 'paid' as const,
        status: paymentMethod === 'pix' ? 'waitingPayment' as const : 'received' as const,
        estimatedTimeMin: (resolved?.timeMin || form.timeMin) || undefined,
        estimatedTimeMax: (resolved?.timeMax || form.timeMax) || undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      const firestoreData: Record<string, unknown> = { ...orderData }
      if (paymentMethod === 'cash') {
        firestoreData.changeNeeded = changeNeeded
        if (changeNeeded && changeFor) firestoreData.changeFor = parseFloat(changeFor)
      }
      if (state.couponCode) firestoreData.couponCode = state.couponCode

      const cleanUndefined = (obj: Record<string, unknown>): Record<string, unknown> => {
        const clean: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(obj)) {
          if (v === undefined) continue
          if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
            clean[k] = cleanUndefined(v as Record<string, unknown>)
          } else if (Array.isArray(v)) {
            clean[k] = v.map((item) => typeof item === 'object' && item !== null ? cleanUndefined(item as Record<string, unknown>) : item)
          } else {
            clean[k] = v
          }
        }
        return clean
      }

      const saved = await ordersService.create(cleanUndefined(firestoreData))
      if (paymentMethod === 'pix') {
        const txid = String(saved.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'PIX'
        await ordersService.update(saved.id, { pixTxid: txid })
        ;(orderData as Record<string, unknown>).pixTxid = txid
      }

      if (!isLoggedIn && form.name && form.whatsappDigits) {
        login(form.lastName ? `${form.name} ${form.lastName}` : form.name, form.whatsappDigits)
      }

      if (state.couponCode) {
        try {
          const coupon = await couponsService.getByCode(state.couponCode)
          if (coupon) {
            await couponsService.update(coupon.id, { usedCount: (coupon.usedCount || 0) + 1 })
          }
        } catch { /* silent */ }
      }

      clearCart()
      navigate(`${prefix}/pedido/confirmacao`, { state: { order: { ...orderData, couponCode: state.couponCode, id: saved.id } } })
      isSubmittingRef.current = false
      setSubmitting(false)
    } catch (err) {
      console.error('Erro ao criar pedido:', err)
      setError(err instanceof Error ? err.message : 'Erro ao finalizar pedido. Tente novamente.')
      setSubmitting(false)
      isSubmittingRef.current = false
    }
  }

  return (
    <div className="container mx-auto px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <Link to={`${prefix}/carrinho`} className="text-muted transition-colors hover:text-brand-white">
          <ArrowLeft size={20} />
        </Link>
        <h1 className="text-xl md:text-2xl font-bold text-brand-white">Finalizar Pedido</h1>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
              <h2 className="mb-4 flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                <User size={18} className="text-accent" />
                Seus Dados
              </h2>
              <div className="grid gap-4">
                <Input label="Nome *" name="name" placeholder="Seu nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                <Input label="Sobrenome *" name="lastName" placeholder="Seu sobrenome" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
                <Input label="WhatsApp *" name="whatsapp" placeholder="11999999999" value={form.whatsappDigits} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setForm({ ...form, whatsappDigits: v }) }} required />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
              <h2 className="mb-4 flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                <Truck size={18} className="text-accent" />
                Tipo de Pedido
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => changeDeliveryType('delivery')} className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${deliveryType === 'delivery' ? 'border-accent bg-accent/10' : 'border-border bg-surface-hover hover:border-accent/50'}`}>
                  <Truck size={22} className={deliveryType === 'delivery' ? 'text-accent' : 'text-muted'} />
                  <div>
                    <p className={`text-sm font-medium ${deliveryType === 'delivery' ? 'text-brand-white' : 'text-muted'}`}>Entrega</p>
                    <p className="text-xs text-muted">Receba em casa</p>
                  </div>
                </button>
                <button type="button" onClick={() => changeDeliveryType('pickup')} className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${deliveryType === 'pickup' ? 'border-accent bg-accent/10' : 'border-border bg-surface-hover hover:border-accent/50'}`}>
                  <Store size={22} className={deliveryType === 'pickup' ? 'text-accent' : 'text-muted'} />
                  <div>
                    <p className={`text-sm font-medium ${deliveryType === 'pickup' ? 'text-brand-white' : 'text-muted'}`}>Retirada</p>
                    <p className="text-xs text-muted">Retire no local</p>
                  </div>
                </button>
              </div>
            </div>

            {deliveryType === 'delivery' ? (
              <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
                <h2 className="mb-4 flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                  <MapPin size={18} className="text-accent" />
                  Endereço de Entrega
                </h2>
                <div className="space-y-4">
                  <div className="relative">
                    <Input label="CEP" name="zipCode" placeholder="00000-000" value={form.zipCode} onChange={(e) => handleCepLookup(e.target.value)} icon={<Hash size={16} />} />
                    {cepLoading && <span className="absolute right-3 top-9 text-xs text-amber-400 animate-pulse">Buscando...</span>}
                  </div>
                  <div className="grid gap-4">
                    <Input label="Rua *" name="street" placeholder="Nome da rua" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} required />
                    <Input label="Número *" name="number" placeholder="N°" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} required />
                  </div>
                  <div className="grid gap-4">
                    <Input label="Complemento" name="complement" placeholder="Apto, Bloco..." value={form.complement} onChange={(e) => setForm({ ...form, complement: e.target.value })} />
                    <Input label="Bairro" name="neighborhood" placeholder="Seu bairro" value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} onBlur={() => applyNeighborhoodMatch(form.neighborhood)} required />
                    <Input label="Cidade" name="city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
                  </div>
                  <Input label="Ponto de referência" name="reference" placeholder="Próximo a..." value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
                <h2 className="mb-4 flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                  <Store size={18} className="text-accent" />
                  Retirada no Local
                </h2>
                {settings?.address ? (
                  <div className="rounded-lg bg-surface-hover p-4">
                    <p className="text-sm font-medium text-brand-white">{settings.address}</p>
                    <p className="mt-1 text-xs text-muted">Retire seu pedido neste endereço</p>
                  </div>
                ) : (
                  <p className="text-sm text-muted">Endereço não configurado. Entre em contato após o pedido.</p>
                )}
              </div>
            )}

            <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
              <h2 className="mb-4 flex items-center gap-2 text-base md:text-lg font-semibold text-brand-white">
                <Banknote size={18} className="text-accent" />
                Forma de Pagamento
              </h2>
              <div className="grid gap-3">
                {availableMethods.length === 0 ? (
                  <p className="text-sm text-muted">Nenhuma forma de pagamento disponível</p>
                ) : (
                  availableMethods.map((method) => {
                    const Icon = paymentIcons[method.id as keyof typeof paymentIcons]
                    const selected = paymentMethod === method.id
                    return (
                      <button key={method.id} type="button" onClick={() => setPaymentMethod(method.id)} className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${selected ? 'border-accent bg-accent/10' : 'border-border bg-surface-hover hover:border-accent/50'}`}>
                        <Icon size={24} className={selected ? 'text-accent' : 'text-muted'} />
                        <div>
                          <p className={`text-sm font-medium ${selected ? 'text-brand-white' : 'text-muted'}`}>{method.label}</p>
                          <p className="text-xs text-muted">{method.desc}</p>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>

              {paymentMethod === 'cash' && (
                <div className="mt-4 rounded-xl border border-border bg-surface-hover p-4">
                  <div className="flex items-center gap-3">
                    <Coins size={20} className="text-muted" />
                    <label className="flex cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={changeNeeded} onChange={(e) => setChangeNeeded(e.target.checked)} className="h-4 w-4 accent-red-600" />
                      <span className="text-sm text-brand-white">Vai precisar de troco?</span>
                    </label>
                  </div>
                  {changeNeeded && (
                    <div className="mt-3 ml-7">
                      <Input type="number" label="Troco para quanto?" placeholder="Ex: 100" value={changeFor} onChange={(e) => setChangeFor(e.target.value)} min={0} step="0.01" />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 font-semibold text-brand-white text-sm">Resumo do Pedido</h3>
              <div className="mb-3 max-h-48 space-y-2 overflow-y-auto scrollbar-thin">
                {state.items.map((item) => (
                  <div key={`${item.productId}-${item.size}`} className="flex justify-between text-sm">
                    <span className="text-muted truncate mr-2">{item.quantity}x {item.productName}</span>
                    <span className="text-brand-white shrink-0">{formatCurrency(item.price * item.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2 border-t border-border pt-3 text-sm">
                <div className="flex justify-between text-muted"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                {discount > 0 && <div className="flex justify-between text-green-400"><span>Desconto</span><span>-{formatCurrency(discount)}</span></div>}
                {state.deliveryFee > 0 && (
                  <>
                    <div className="flex justify-between text-muted">
                      <span>Entrega</span>
                      <span className="text-brand-white">{formatCurrency(state.deliveryFee)}</span>
                    </div>
                    {form.timeMin && form.timeMax && (
                      <div className="flex justify-between text-muted">
                        <span>Tempo estimado</span>
                        <span>~{form.timeMin} min a {form.timeMax} min</span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex justify-between font-semibold text-brand-white pt-2 border-t border-border"><span>Total</span><span>{formatCurrency(orderTotal)}</span></div>
              </div>
            </div>

            {paymentMethod === 'pix' && pixConfigured && (
              <div className="rounded-xl border border-green-500/30 bg-green-500/5 p-4">
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-green-400"><QrCode size={16} />Pagamento PIX</h4>
                <p className="text-xs text-muted">Após confirmar o pedido, você verá o QR Code e o código copia e cola com o valor exato.</p>
                <p className="mt-2 text-xs text-muted">Beneficiário: {normalizePixName(pixName)} — {normalizePixCity(pixCity)}</p>
              </div>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <Button type="submit" className="w-full" size="lg" disabled={isSubmittingRef.current || submitting || submitted || !status.isOpen || !paymentMethod || !form.name || !form.lastName || form.whatsappDigits.length < 10 || (deliveryType === 'delivery' && (!form.street || !form.number || !form.neighborhood))} loading={submitting}>
              {submitting ? 'Finalizando...' : `Confirmar Pedido - ${formatCurrency(orderTotal)}`}
            </Button>
          </div>
        </div>
      </form>
      {!status.isOpen && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-yellow-500/10 p-3 text-sm text-yellow-400">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{status.message}</span>
        </div>
      )}
      <OperatingHoursModal isOpen={showHoursModal} onClose={() => setShowHoursModal(false)} message={status.message} />
    </div>
  )
}
