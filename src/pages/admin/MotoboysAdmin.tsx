import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { ArrowLeft, Bike, Plus, Trash2, Phone, ExternalLink, Package, Coins } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { motoboysService, ordersService } from '@/services'
import { db } from '@/firebase/config'
import { useToast } from '@/contexts/ToastContext'
import { useStoreGuard } from '@/components/shared/StoreGuard'
import { formatCurrency } from '@/utils'
import { getPeriodRange } from '@/utils/dashboardMetrics'
import { filterDelivered, summarizeDeliveries, groupDeliveriesByMotoboy } from '@/utils/deliveryStats'
import type { Motoboy, Order } from '@/types'

export default function MotoboysAdmin() {
  const { slug } = useParams<{ slug: string }>()
  const prefix = slug ? `/${slug}` : ''
  const { store } = useStoreGuard()
  const [motoboys, setMotoboys] = useState<Motoboy[]>([])
  const [loading, setLoading] = useState(true)
  const [formMode, setFormMode] = useState<'list' | 'create' | 'edit'>('list')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Partial<Motoboy>>({ name: '', phone: '', active: true })
  const [saving, setSaving] = useState(false)
  const [dateRange, setDateRange] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [periodOrders, setPeriodOrders] = useState<Order[]>([])
  const [ordersLoading, setOrdersLoading] = useState(true)
  const { showToast } = useToast()

  // Pedidos do período (1 consulta pontual por troca de período, igual ao Dashboard)
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setOrdersLoading(true)
      try {
        const now = new Date()
        const custom = dateRange === 'custom' && customStart && customEnd
          ? { start: new Date(customStart + 'T00:00:00'), end: new Date(customEnd + 'T23:59:59') }
          : undefined
        const cur = getPeriodRange(dateRange, now, 0, custom)
        const prev = dateRange === 'custom'
          ? { start: new Date(0), end: new Date(0) }
          : getPeriodRange(dateRange, now, -1)
        let scoped: Order[]
        try {
          scoped = await ordersService.getByDateRange(prev.start.toISOString(), cur.end.toISOString())
        } catch {
          // Fallback enquanto o índice composto (storeId + createdAt) não é criado.
          const all = await ordersService.getAll()
          scoped = all.filter((o) => {
            const t = new Date(o.createdAt).getTime()
            return t >= prev.start.getTime() && t < cur.end.getTime()
          })
        }
        if (!cancelled) setPeriodOrders(scoped)
      } catch {
        if (!cancelled) setPeriodOrders([])
      } finally {
        if (!cancelled) setOrdersLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [dateRange, customStart, customEnd])

  const loadMotoboys = async () => {
    setLoading(true)
    try {
      const { getDocs, collection } = await import('firebase/firestore')
      const snap = await getDocs(collection(db, 'motoboys'))
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Motoboy))
      // migração: motoboys sem storeId são atribuídos à loja atual
      const migrated = await Promise.all(all.map(async (m) => {
        if (!m.storeId && store?.id) {
          try {
            await motoboysService.update(m.id, { storeId: store.id })
            m.storeId = store.id
          } catch { /* ignore */ }
        }
        return m
      }))
      const scoped = store?.id ? migrated.filter((m) => m.storeId === store.id) : migrated
      setMotoboys(scoped.sort((a, b) => (a.name || '').localeCompare(b.name || '')))
    } catch { setMotoboys([]) } finally { setLoading(false) }
  }

  useEffect(() => {
    loadMotoboys()
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editingId) {
        await motoboysService.update(editingId, {
          name: form.name,
          phone: form.phone,
          active: form.active ?? true,
          storeId: store?.id,
        })
      } else {
        await motoboysService.create({
          name: form.name || '',
          phone: form.phone || '',
          active: form.active ?? true,
          createdAt: new Date().toISOString(),
        })
      }
      setFormMode('list')
      setEditingId(null)
      setForm({ name: '', phone: '', active: true })
      await loadMotoboys()
      showToast('Motoboy salvo com sucesso!')
    } catch {
      showToast('Erro ao salvar motoboy')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este motoboy?')) return
    try {
      await motoboysService.delete(id)
      await loadMotoboys()
      showToast('Motoboy excluído')
    } catch {
      showToast('Erro ao excluir motoboy')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    )
  }

  // Stats de entregas do período (somente delivery, com ou sem motoboy no card total)
  const now = new Date()
  const custom = dateRange === 'custom' && customStart && customEnd
    ? { start: new Date(customStart + 'T00:00:00'), end: new Date(customEnd + 'T23:59:59') }
    : undefined
  const curRange = getPeriodRange(dateRange, now, 0, custom)
  const deliveredInPeriod = filterDelivered(periodOrders, curRange)
  const totals = summarizeDeliveries(deliveredInPeriod)
  const byMotoboy = groupDeliveriesByMotoboy(deliveredInPeriod)
  const unassignedCount = (byMotoboy.get('') || []).length

  return (
    <div className="pb-20">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <button onClick={() => setFormMode('list')} className="text-muted hover:text-brand-white transition-colors">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-xl md:text-2xl font-bold text-brand-white">
            {formMode === 'list' ? 'Motoboys' : editingId ? 'Editar Motoboy' : 'Novo Motoboy'}
          </h1>
          <p className="text-xs md:text-sm text-muted mt-0.5">
            {formMode === 'list' ? 'Gerencie os entregadores da sua loja' : 'Preencha os dados do motoboy'}
          </p>
        </div>
        {formMode === 'list' && (
          <div className="flex items-center gap-2">
            <a href={`${prefix}/motoboy`} target="_blank" rel="noopener noreferrer">
              <Button variant="outline">
                <ExternalLink size={16} /> Tela do Motoboy
              </Button>
            </a>
            <Button onClick={() => { setFormMode('create'); setForm({ name: '', phone: '', active: true }) }}>
              <Plus size={16} /> Novo Motoboy
            </Button>
          </div>
        )}
      </div>

      {formMode === 'list' && (
        <>
          {/* Filtro de período (mesmo padrão do Dashboard) */}
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex w-full gap-1 rounded-lg border border-border bg-surface p-1 sm:w-auto" role="group" aria-label="Período das entregas">
              {([
                { key: 'today', label: 'Hoje' },
                { key: 'yesterday', label: 'Ontem' },
                { key: 'week', label: 'Semana' },
                { key: 'month', label: 'Mês' },
                { key: 'custom', label: 'Personalizado' },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setDateRange(opt.key)}
                  aria-pressed={dateRange === opt.key}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:flex-none ${
                    dateRange === opt.key ? 'bg-accent text-white' : 'text-muted hover:bg-surface-hover hover:text-brand-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {dateRange === 'custom' && (
              <div className="flex items-center gap-2">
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
          </div>

          {/* Card resumo: total de entregas + valor no período */}
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-muted">
                <Package size={14} className="text-accent" />
                <span className="text-xs font-medium uppercase tracking-wide">Entregas no período</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold text-brand-white">
                {ordersLoading ? '…' : totals.count}
              </p>
              {unassignedCount > 0 && (
                <p className="mt-0.5 text-[11px] text-muted">{unassignedCount} sem motoboy atribuído</p>
              )}
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-muted">
                <Coins size={14} className="text-green-400" />
                <span className="text-xs font-medium uppercase tracking-wide">Valor das entregas</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold text-green-400">
                {ordersLoading ? '…' : formatCurrency(totals.totalFee)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">Somatório do frete — 100% do motoboy</p>
            </div>
          </div>
        </>
      )}

      {formMode === 'list' && (
        <div className="space-y-3">
          {motoboys.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-10 text-center mt-4">
              <p className="text-muted">Nenhum motoboy cadastrado</p>
            </div>
          ) : (
            motoboys.map((m) => {
              const stats = summarizeDeliveries(byMotoboy.get(m.id) || [])
              return (
              <div key={m.id} className="rounded-xl border border-border bg-surface p-3.5 md:p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <Bike size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-brand-white truncate">{m.name}</p>
                      <p className="text-xs text-muted truncate flex items-center gap-1">
                        <Phone size={12} /> {m.phone}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:block text-right">
                      <p className="text-sm font-semibold text-brand-white">
                        {ordersLoading ? '…' : `${stats.count} ${stats.count === 1 ? 'entrega' : 'entregas'}`}
                      </p>
                      <p className="text-xs font-medium text-green-400">{formatCurrency(stats.totalFee)}</p>
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${m.active ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {m.active ? 'Ativo' : 'Inativo'}
                    </span>
                    <button onClick={() => { setForm({ name: m.name, phone: m.phone, active: m.active }); setEditingId(m.id); setFormMode('edit') }} className="text-accent hover:text-accent/80 transition-colors text-xs">Editar</button>
                    <button onClick={() => handleDelete(m.id)} className="text-red-400 hover:text-red-300 transition-colors text-xs">Excluir</button>
                  </div>
                </div>
                {/* Stats no mobile (coluna da direita é oculta em telas pequenas) */}
                <div className="mt-2 flex items-center gap-3 text-xs sm:hidden">
                  <span className="flex items-center gap-1 text-brand-white">
                    <Package size={12} className="text-accent" />
                    {ordersLoading ? '…' : `${stats.count} ${stats.count === 1 ? 'entrega' : 'entregas'}`}
                  </span>
                  <span className="flex items-center gap-1 font-medium text-green-400">
                    <Coins size={12} />
                    {formatCurrency(stats.totalFee)}
                  </span>
                </div>
              </div>
              )
            })
          )}
        </div>
      )}

      {(formMode === 'create' || formMode === 'edit') && (
        <form onSubmit={handleSave} className="rounded-xl border border-border bg-surface p-6 max-w-md">
          <div className="space-y-4">
            <Input label="Nome do motoboy" placeholder="Ex: João Silva" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Input label="Telefone (WhatsApp)" placeholder="11999999999" type="tel" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })} required />
            <div className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.active ?? true} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
              <span className="text-sm text-brand-white">Motoboy ativo</span>
            </div>
          </div>
          <div className="flex gap-3 mt-6">
            <Button type="submit" loading={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
            <Button type="button" variant="ghost" onClick={() => { setFormMode('list'); setEditingId(null); setForm({ name: '', phone: '', active: true }) }}>Cancelar</Button>
          </div>
        </form>
      )}
    </div>
  )
}
