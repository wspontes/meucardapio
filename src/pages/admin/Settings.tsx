import { useState, useEffect, useRef } from 'react'
import { Clock, MapPin, CreditCard, Image, Plus, Phone, Trash2, Sparkles, Eye, EyeOff, Palette, GripVertical, ChevronLeft, ChevronRight, Check, Bell, Volume2, Smartphone, History, RotateCcw, Printer } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { ImageUpload, ProductCard, ThemeColorPicker } from '@/components/shared'
import { settingsService, productsService, setCurrentStoreId } from '@/services'
import { type BusinessSettings, type SettingsBackup } from '@/services/settings'
import { useToast } from '@/contexts/ToastContext'
import { useStoreGuard } from '@/components/shared/StoreGuard'
import type { Product } from '@/types'
import { resolveImageUrl } from '@/utils/resolveImageUrl'
import { THEMES, DEFAULT_THEME_ID, CUSTOM_THEME_ID, getThemeById, type ThemeColors } from '@/config/themes'

export default function Settings() {
  const { showToast } = useToast()
  const { store } = useStoreGuard()
  const [saving, setSaving] = useState(false)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [hours, setHours] = useState([
    { day: 'Domingo', open: '18:00', close: '22:00', closed: false },
    { day: 'Segunda-feira', open: '18:00', close: '23:00', closed: false },
    { day: 'Terça-feira', open: '18:00', close: '23:00', closed: false },
    { day: 'Quarta-feira', open: '18:00', close: '23:00', closed: false },
    { day: 'Quinta-feira', open: '18:00', close: '23:00', closed: false },
    { day: 'Sexta-feira', open: '18:00', close: '00:00', closed: false },
    { day: 'Sábado', open: '18:00', close: '00:00', closed: false },
  ])

  const [neighborhoods, setNeighborhoods] = useState<{ name: string; fee: number; estimatedTimeMin?: number; estimatedTimeMax?: number; active: boolean }[]>([
    { name: 'Centro', fee: 5.00, estimatedTimeMin: 30, estimatedTimeMax: 60, active: true },
  ])
  const [newNb, setNewNb] = useState({ name: '', fee: '', timeMin: '', timeMax: '' })
  const [editingNb, setEditingNb] = useState<number | null>(null)
  const [editNb, setEditNb] = useState({ name: '', fee: '', timeMin: '', timeMax: '', active: true })
  const [nbCepLoading, setNbCepLoading] = useState(false)
  const [nbZipForLookup, setNbZipForLookup] = useState('')
  const [defaultDeliveryFee, setDefaultDeliveryFee] = useState('')
  const [pixKey, setPixKey] = useState('')
  const [pixQrCode, setPixQrCode] = useState('')
  const [pixType, setPixType] = useState<'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'>('cpf')
  const [pixName, setPixName] = useState('')
  const [pixCity, setPixCity] = useState('')
  const [acceptCard, setAcceptCard] = useState(true)
  const [acceptCash, setAcceptCash] = useState(true)
  const [banners, setBanners] = useState<NonNullable<BusinessSettings['banners']>>({
    items: [
      { title: 'A melhor opção da cidade', subtitle: 'Ingredientes selecionados e muito amor.', align: 'left', textColor: '#ffffff', opacity: 20 },
    ],
    active: true,
    scrollStyle: 'dots',
  })
  const [products, setProducts] = useState<Product[]>([])
  const [editingBanner, setEditingBanner] = useState<number | null>(null)
  const [whatsapp, setWhatsapp] = useState('')
  const [paymentProofNumber, setPaymentProofNumber] = useState('')
  const [instagram, setInstagram] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [businessHoursEnabled, setBusinessHoursEnabled] = useState(true)
  const [themeLogo, setThemeLogo] = useState('')
  const [selectedThemeId, setSelectedThemeId] = useState(DEFAULT_THEME_ID)
  const [customColors, setCustomColors] = useState<ThemeColors>({
    brandBlack: '#0a0a0a',
    surface: '#1a1a1a',
    surfaceHover: '#262626',
    border: 'transparent',
    muted: '#a3a3a3',
    accent: '#dc2626',
    button: '#dc2626',
    text: '#fafafa',
    textMuted: '#a3a3a3',
  })
  const [notifEnabled, setNotifEnabled] = useState(true)
  const [notifSound, setNotifSound] = useState<'bell' | 'chime' | 'buzzer' | 'beep'>('bell')
  const [notifVolume, setNotifVolume] = useState(0.5)
  const [printKitchen, setPrintKitchen] = useState(true)
  const [printChurrasqueira, setPrintChurrasqueira] = useState(false)
  const [printDelivery, setPrintDelivery] = useState(true)
  const [paperWidth, setPaperWidth] = useState<'58' | '80'>('58')
  const audioCtxRef = useRef<AudioContext | null>(null)

  const createAudio = () => {
    if (audioCtxRef.current) return
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      audioCtxRef.current = new Ctx()
    } catch {
      // Áudio indisponível
    }
  }

  const playSound = (sound: 'bell' | 'chime' | 'buzzer' | 'beep') => {
    if (!audioCtxRef.current) createAudio()
    if (!audioCtxRef.current) return
    try {
      const ctx = audioCtxRef.current
      const gain = ctx.createGain()
      gain.connect(ctx.destination)
      gain.gain.setValueAtTime(notifVolume, ctx.currentTime)

      if (sound === 'bell') {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(1200, ctx.currentTime)
        osc.frequency.setValueAtTime(800, ctx.currentTime + 0.1)
        osc.connect(gain)
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3)
        osc.start(ctx.currentTime)
        osc.stop(ctx.currentTime + 0.3)
      } else if (sound === 'chime') {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(880, ctx.currentTime)
        osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.12)
        osc.connect(gain)
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5)
        osc.start(ctx.currentTime)
        osc.stop(ctx.currentTime + 0.5)
      } else if (sound === 'buzzer') {
        const osc = ctx.createOscillator()
        osc.type = 'square'
        osc.frequency.value = 220
        osc.connect(gain)
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6)
        osc.start(ctx.currentTime)
        osc.stop(ctx.currentTime + 0.6)
      } else {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = 800
        osc.connect(gain)
        gain.gain.setValueAtTime(notifVolume, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4)
        osc.start(ctx.currentTime)
        osc.stop(ctx.currentTime + 0.4)
      }
    } catch {
      //
    }
  }
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [backups, setBackups] = useState<SettingsBackup[]>([])
  const [backupsLoading, setBackupsLoading] = useState(false)
  const [restoringId, setRestoringId] = useState<string | null>(null)

  // Quadro da Home
  const [homeBoardTitle, setHomeBoardTitle] = useState('Hoje no Pit Stop')
  const [homeBoardIds, setHomeBoardIds] = useState<string[]>([])
  const [homeBoardSearch, setHomeBoardSearch] = useState('')

  const loadBackups = async () => {
    setBackupsLoading(true)
    try {
      setBackups(await settingsService.listBackups(undefined, 10))
    } catch {
      // Histórico é opcional: falha na leitura não deve travar a tela.
    } finally {
      setBackupsLoading(false)
    }
  }

  const handleRestore = async (backup: SettingsBackup) => {
    const when = new Date(backup.createdAt).toLocaleString('pt-BR')
    if (!window.confirm(`Restaurar as configurações de ${when}?\n\nO estado atual será salvo como backup antes da restauração.`)) return

    setRestoringId(backup.id)
    try {
      await settingsService.restoreBackup(backup.id)
      window.location.reload()
    } catch (err) {
      alert('Erro ao restaurar: ' + (err instanceof Error ? err.message : 'Erro desconhecido'))
      setRestoringId(null)
    }
  }

  const backupLabel = (backup: SettingsBackup) =>
    backup.data.theme?.themeId === CUSTOM_THEME_ID
      ? 'Personalizado'
      : getThemeById(backup.data.theme?.themeId || DEFAULT_THEME_ID)?.name ?? 'Padrão'

  useEffect(() => {
    if (!store?.id) return
    setCurrentStoreId(store.id)
    let cancelled = false

    setSettingsLoaded(false)
    settingsService.get().then((data) => {
      if (cancelled) return
      if (data) {
        if (data.neighborhoods?.length) setNeighborhoods(data.neighborhoods)
        if (data.businessHours?.length) {
          const dayNames = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
          setHours(data.businessHours.map((h) => ({
            day: dayNames[h.dayOfWeek] || `Dia ${h.dayOfWeek}`,
            open: h.open,
            close: h.close,
            closed: h.closed,
          })))
        }
        if (data.businessHoursEnabled !== undefined) setBusinessHoursEnabled(data.businessHoursEnabled)
        if (data.paymentMethods) {
          const pm = data.paymentMethods
          if (pm.pix) {
            setPixKey(pm.pix.key || '')
            setPixQrCode(pm.pix.qrCode || '')
            if (pm.pix.type) setPixType(pm.pix.type)
            if (pm.pix.name) setPixName(pm.pix.name)
            if (pm.pix.city) setPixCity(pm.pix.city)
          }
          if (pm.credit) setAcceptCard(pm.credit.enabled)
          if (pm.cash) setAcceptCash(pm.cash.enabled)
        }
        if (data.banners) {
          setBanners(data.banners)
        }
        if (data.whatsapp) setWhatsapp(data.whatsapp)
        if (data.paymentProofNumber) setPaymentProofNumber(data.paymentProofNumber)
        if (data.instagram) setInstagram(data.instagram)
        if (data.phone) setPhone(data.phone)
        if (data.address) setAddress(data.address)
        if (data.defaultDeliveryFee !== undefined) setDefaultDeliveryFee(String(data.defaultDeliveryFee))
        if (data.theme) {
          if (data.theme.logo) setThemeLogo(data.theme.logo)
          if (data.theme.themeId) setSelectedThemeId(data.theme.themeId)
          if (data.theme.customColors) setCustomColors(data.theme.customColors)
        }
        if (data.notificationSettings) {
          const ns = data.notificationSettings
          setNotifEnabled(ns.enabled)
          setNotifSound(ns.sound)
          setNotifVolume(ns.volume)
        }
        if (data.printTargets) {
          const pt = data.printTargets
          if (pt.kitchen !== undefined) setPrintKitchen(pt.kitchen)
          if (pt.churrasqueira !== undefined) setPrintChurrasqueira(pt.churrasqueira)
          if (pt.delivery !== undefined) setPrintDelivery(pt.delivery)
        }
        if (data.paperWidth) setPaperWidth(data.paperWidth)
        if (data.productViewMode) setViewMode(data.productViewMode)
        if (data.homeBoard) {
          if (data.homeBoard.title) setHomeBoardTitle(data.homeBoard.title)
          if (Array.isArray(data.homeBoard.productIds)) setHomeBoardIds(data.homeBoard.productIds)
        }
      }
      if (!cancelled) setSettingsLoaded(true)
    }).catch(() => {
      if (!cancelled) {
        showToast('Não foi possível carregar as configurações.')
        setSettingsLoaded(false)
      }
    })
    productsService.getActiveProducts().then((p) => {
      if (!cancelled) setProducts(p)
    }).catch(() => {})
    loadBackups()
    return () => { cancelled = true }
  }, [store?.id])

  const handleSave = async () => {
    if (!store?.id || !settingsLoaded) {
      showToast('Aguarde o carregamento das configurações antes de salvar.')
      return
    }
    setCurrentStoreId(store.id)
    const hbValidation = settingsService.validateHomeBoard(homeBoardIds)
    if (!hbValidation.ok) {
      showToast(hbValidation.error || 'Configuração do quadro inválida')
      return
    }

    setSaving(true)
    try {
      const data: BusinessSettings = {
        businessHours: hours.map((h, i) => ({
          dayOfWeek: i,
          open: h.open,
          close: h.close,
          closed: h.closed,
        })),
        businessHoursEnabled,
        neighborhoods,
        defaultDeliveryFee: defaultDeliveryFee !== '' ? Number(defaultDeliveryFee) : undefined,
        paymentMethods: {
          pix: { enabled: true, key: pixKey, qrCode: pixQrCode, type: pixType, name: pixName, city: pixCity },
          credit: { enabled: acceptCard },
          cash: { enabled: acceptCash },
        },
        banners,
        whatsapp,
        paymentProofNumber: paymentProofNumber.replace(/\D/g, '') || undefined,
        instagram,
        phone,
        address,
        theme: {
          logo: themeLogo || undefined,
          themeId: selectedThemeId,
          ...(selectedThemeId === CUSTOM_THEME_ID ? { customColors } : {}),
        },
        productViewMode: viewMode,
        homeBoard: {
          title: homeBoardTitle.trim() || 'Hoje no Pit Stop',
          productIds: homeBoardIds,
        },
        notificationSettings: {
          enabled: notifEnabled,
          sound: notifSound,
          volume: notifVolume,
        },
        printTargets: {
          kitchen: printKitchen,
          churrasqueira: printChurrasqueira,
          delivery: printDelivery,
        },
        paperWidth,
      }
      await settingsService.save(JSON.parse(JSON.stringify(data)))
      await loadBackups()
      showToast('Configurações salvas com sucesso!')
    } catch (err) {
      showToast('Erro ao salvar: ' + (err instanceof Error ? err.message : 'Erro desconhecido'))
    } finally {
      setSaving(false)
    }
  }

  const toggleDay = (index: number) => {
    setHours((prev) => prev.map((d, i) => i === index ? { ...d, closed: !d.closed } : d))
  }

  const addNeighborhood = () => {
    if (!newNb.name.trim() || !newNb.fee || !newNb.timeMin || !newNb.timeMax) return
    setNeighborhoods((prev) => [...prev, { name: newNb.name, fee: Number(newNb.fee), estimatedTimeMin: Number(newNb.timeMin), estimatedTimeMax: Number(newNb.timeMax), active: true }])
    setNewNb({ name: '', fee: '', timeMin: '', timeMax: '' })
    setNbZipForLookup('')
  }

  const startEditNb = (index: number) => {
    const n = neighborhoods[index]
    const min = n.estimatedTimeMin
    const max = n.estimatedTimeMax
    setEditNb({ name: n.name, fee: String(n.fee), timeMin: String(min ?? ''), timeMax: String(max ?? ''), active: n.active })
    setEditingNb(index)
  }

  const saveEditNb = () => {
    if (editingNb === null) return
    setNeighborhoods((prev) => prev.map((n, i) => i === editingNb ? { ...n, name: editNb.name, fee: Number(editNb.fee), estimatedTimeMin: Number(editNb.timeMin), estimatedTimeMax: Number(editNb.timeMax), active: editNb.active } : n))
    setEditingNb(null)
  }

  const handleNbCepLookup = async (cep: string) => {
    const clean = cep.replace(/\D/g, '')
    setNbZipForLookup(cep)
    if (clean.length !== 8) return
    setNbCepLoading(true)
    try {
      const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`)
      const data = await res.json()
      if (!data.erro && data.bairro) {
        setNewNb((prev) => ({ ...prev, name: data.bairro }))
      }
    } catch { /* silent */ } finally {
      setNbCepLoading(false)
    }
  }

  const removeNeighborhood = (index: number) => {
    setNeighborhoods((prev) => prev.filter((_, i) => i !== index))
  }

  return (
    <div className="w-full">
      <div className="mb-4">
        <h1 className="text-xl md:text-2xl font-bold text-brand-white">Configurações</h1>
        <p className="text-xs md:text-sm text-muted">Gerencie as configurações do estabelecimento</p>
      </div>

      <div className="space-y-6">
        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Image size={18} className="text-accent" />
            Banner Principal
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <label className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors" style={{ backgroundColor: banners.active ? '#22c55e' : '#374151' }}>
                  <input type="checkbox" checked={banners.active} onChange={(e) => setBanners((prev) => ({ ...prev, active: e.target.checked }))} className="sr-only" />
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${banners.active ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
                </label>
                <span className="text-sm text-brand-white">{banners.active ? 'Banners ativos' : 'Banners inativos'}</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted mr-1">Estilo:</label>
                {(['dots', 'arrows', 'none'] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setBanners((prev) => ({ ...prev, scrollStyle: style }))}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      banners.scrollStyle === style ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-surface-hover text-muted hover:text-brand-white'
                    }`}
                  >
                    {style === 'dots' ? 'Pontos' : style === 'arrows' ? 'Setas' : 'Nenhum'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {banners.items.map((item, idx) => {
                const isOpen = editingBanner === idx
                return (
                  <div key={idx} className="rounded-xl border border-border bg-surface-hover overflow-hidden">
                    <div
                      className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-surface transition-colors"
                      onClick={() => setEditingBanner(isOpen ? null : idx)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <GripVertical size={16} className="text-muted shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-brand-white truncate">{item.title || 'Sem título'}</p>
                          <p className="text-[11px] text-muted truncate">{item.subtitle || 'Sem subtítulo'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.image && <img src={resolveImageUrl(item.image)} alt="" className="h-8 w-12 rounded object-cover" />}
                        {item.linkProductId && (
                          <span className="text-[10px] text-accent font-medium">Vinculado</span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setBanners((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))
                            if (editingBanner === idx) setEditingBanner(null)
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-red-500/10 hover:text-red-400 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="border-t border-border px-4 py-4 space-y-4">
                        <div className="relative overflow-hidden rounded-xl bg-surface min-h-[160px] flex">
                          {item.image && (
                            <>
                              <img
                                src={resolveImageUrl(item.image)}
                                alt=""
                                className="absolute inset-0 h-full w-full object-cover"
                                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                              />
                              <div className="absolute inset-0 bg-black/70" />
                              <div className="absolute inset-0 w-1/2 left-1/2 z-10">
                                <img
                                  src={resolveImageUrl(item.image)}
                                  alt=""
                                  className="h-full w-full object-cover object-right"
                                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                                />
                              </div>
                            </>
                          )}
                          {!item.image && (
                            <div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-surface to-surface" />
                          )}
                          <div className="relative z-20 flex w-full items-center justify-center px-4 py-6" style={{ textAlign: item.align || 'left' }}>
                            <div className={item.align === 'center' ? 'mx-auto' : 'w-full'}>
                              <p className="text-lg md:text-xl font-extrabold leading-tight drop-shadow-lg" style={{ color: item.textColor || '#ffffff' }}>
                                {item.title || 'Título do banner'}
                              </p>
                              <p className="mt-1 text-xs md:text-sm leading-relaxed max-w-md" style={{ color: item.textColor || '#ffffff', opacity: 0.85 }}>
                                {item.subtitle || 'Subtítulo do banner'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input label="Título" value={item.title} onChange={(e) => {
                            const updated = [...banners.items]
                            updated[idx] = { ...updated[idx], title: e.target.value }
                            setBanners((prev) => ({ ...prev, items: updated }))
                          }} placeholder="Ex: A melhor opção da cidade" />
                          <Input label="Subtítulo" value={item.subtitle} onChange={(e) => {
                            const updated = [...banners.items]
                            updated[idx] = { ...updated[idx], subtitle: e.target.value }
                            setBanners((prev) => ({ ...prev, items: updated }))
                          }} placeholder="Ex: Massa artesanal, ingredientes frescos" />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <ImageUpload value={item.image || ''} onChange={(val) => {
                            const updated = [...banners.items]
                            updated[idx] = { ...updated[idx], image: val }
                            setBanners((prev) => ({ ...prev, items: updated }))
                          }} label="Imagem de fundo" />
                          <Input label="Ou cole uma URL" placeholder="https://..." value={item.image?.startsWith('data:') ? '' : (item.image || '')} onChange={(e) => {
                            const updated = [...banners.items]
                            updated[idx] = { ...updated[idx], image: e.target.value }
                            setBanners((prev) => ({ ...prev, items: updated }))
                          }} />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-brand-white">Vincular a um produto</label>
                            <select
                              value={item.linkProductId || ''}
                              onChange={(e) => {
                                const updated = [...banners.items]
                                updated[idx] = { ...updated[idx], linkProductId: e.target.value || undefined }
                                setBanners((prev) => ({ ...prev, items: updated }))
                              }}
                              className="w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                            >
                              <option value="">Nenhum</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-brand-white">Alinhamento do texto</label>
                            <div className="flex gap-1.5">
                              {(['left', 'center', 'right'] as const).map((align) => (
                                <button
                                  key={align}
                                  type="button"
                                  onClick={() => {
                                    const updated = [...banners.items]
                                    updated[idx] = { ...updated[idx], align }
                                    setBanners((prev) => ({ ...prev, items: updated }))
                                  }}
                                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                                    (item.align || 'left') === align ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-surface-hover text-muted hover:text-brand-white'
                                  }`}
                                >
                                  {align === 'left' ? 'Esquerda' : align === 'center' ? 'Centro' : 'Direita'}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-brand-white">Cor do texto</label>
                            <div className="flex items-center gap-2">
                              <input type="color" value={item.textColor || '#ffffff'} onChange={(e) => {
                                const updated = [...banners.items]
                                updated[idx] = { ...updated[idx], textColor: e.target.value }
                                setBanners((prev) => ({ ...prev, items: updated }))
                              }} className="h-9 w-9 cursor-pointer rounded-lg border border-border bg-transparent" />
                              <span className="text-xs text-muted">{item.textColor || '#ffffff'}</span>
                            </div>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1.5 block text-sm font-medium text-brand-white">Opacidade do banner</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min="10"
                              max="100"
                              step="5"
                              value={item.opacity || 50}
                              onChange={(e) => {
                                const updated = [...banners.items]
                                updated[idx] = { ...updated[idx], opacity: Number(e.target.value) }
                                setBanners((prev) => ({ ...prev, items: updated }))
                              }}
                              className="w-full h-2 appearance-none cursor-pointer rounded-full bg-surface-hover accent-accent"
                            />
                            <span className="text-xs text-brand-white w-6 shrink-0 tabular-nums">{item.opacity || 50}%</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <Button variant="ghost" size="sm" onClick={() => {
              setBanners((prev) => ({
                ...prev,
                items: [...prev.items, { title: '', subtitle: '', align: 'left', textColor: '#ffffff', opacity: 20 }],
              }))
              setEditingBanner(banners.items.length)
            }}>
              <Plus size={14} />
              Adicionar banner
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <CreditCard size={18} className="text-accent" />
            Métodos de Pagamento
          </h2>
          <div className="space-y-4">
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-brand-white">Tipo da chave Pix</label>
                <select
                  value={pixType}
                  onChange={(e) => setPixType(e.target.value as 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria')}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-brand-white"
                >
                  <option value="cpf">CPF</option>
                  <option value="cnpj">CNPJ</option>
                  <option value="email">E-mail</option>
                  <option value="telefone">Telefone</option>
                  <option value="aleatoria">Chave aleatória (UUID)</option>
                </select>
              </div>
              <Input label="Chave PIX" placeholder="CNPJ, CPF, email ou telefone" value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
              <Input label="Nome do beneficiário (até 25)" placeholder="Ex: João da Silva" value={pixName} onChange={(e) => setPixName(e.target.value)} />
              <Input label="Cidade (até 15)" placeholder="Ex: São Paulo" value={pixCity} onChange={(e) => setPixCity(e.target.value)} />
              <ImageUpload value={pixQrCode} onChange={setPixQrCode} label="QR Code PIX (opcional)" />
              <Input label="Ou cole uma URL" placeholder="Google Drive ou outro link" value={pixQrCode.startsWith('data:') ? '' : pixQrCode} onChange={(e) => setPixQrCode(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 cursor-pointer rounded-lg border border-border bg-surface-hover p-3">
                <input type="checkbox" checked={acceptCard} onChange={(e) => setAcceptCard(e.target.checked)} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
                <span className="text-sm text-brand-white">Cartão crédito/débito na entrega/retirada</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer rounded-lg border border-border bg-surface-hover p-3">
                <input type="checkbox" checked={acceptCash} onChange={(e) => setAcceptCash(e.target.checked)} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
                <span className="text-sm text-brand-white">Dinheiro</span>
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Clock size={18} className="text-accent" />
            Horários de Funcionamento
          </h2>
          <div className="flex items-center justify-between rounded-lg bg-surface-hover px-4 py-3 mb-4">
            <div>
              <p className="text-sm font-medium text-brand-white">Restrição de horário</p>
              <p className="text-xs text-muted mt-0.5">{businessHoursEnabled ? 'Pedidos bloqueados fora do horário' : 'Pedidos aceitos em qualquer horário'}</p>
            </div>
            <button
              onClick={() => setBusinessHoursEnabled(!businessHoursEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${businessHoursEnabled ? 'bg-accent' : 'bg-surface-hover border border-border'}`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${businessHoursEnabled ? 'translate-x-5.5 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5 ml-0.5'}`} />
            </button>
          </div>
          <div className="space-y-2">
            {hours.map((day, index) => (
              <div key={day.day} className="flex flex-wrap items-center gap-2 md:gap-3">
                <span className="w-20 md:w-28 text-xs md:text-sm text-brand-white shrink-0">{day.day}</span>
                {day.closed ? (
                  <span className="text-xs md:text-sm text-red-400 font-medium">Fechado</span>
                ) : (
                  <div className="flex items-center gap-1.5 md:gap-2 flex-1 min-w-0">
                    <input type="time" value={day.open} onChange={(e) => setHours((prev) => prev.map((d, i) => i === index ? { ...d, open: e.target.value } : d))} className="w-24 md:w-auto rounded-lg border border-border bg-surface-hover px-2 md:px-3 py-1.5 text-xs md:text-sm text-brand-white" />
                    <span className="text-muted text-xs md:text-sm">às</span>
                    <input type="time" value={day.close} onChange={(e) => setHours((prev) => prev.map((d, i) => i === index ? { ...d, close: e.target.value } : d))} className="w-24 md:w-auto rounded-lg border border-border bg-surface-hover px-2 md:px-3 py-1.5 text-xs md:text-sm text-brand-white" />
                  </div>
                )}
                <button onClick={() => toggleDay(index)} className={`ml-auto shrink-0 rounded-full px-2.5 md:px-3 py-1 text-[10px] md:text-xs font-medium transition-colors ${day.closed ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20' : 'bg-red-500/10 text-red-400 hover:bg-red-500/20'}`}>
                  {day.closed ? 'Abrir' : 'Fechar'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Phone size={18} className="text-accent" />
            Contato do Estabelecimento
          </h2>
          <div className="space-y-4">
            <Input label="WhatsApp" placeholder="5511999999999" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ''))} />
            <Input label="Número para comprovante Pix" placeholder="5511999999999 (vazio = usa o WhatsApp)" value={paymentProofNumber} onChange={(e) => setPaymentProofNumber(e.target.value.replace(/\D/g, ''))} />
            <Input label="Telefone" placeholder="(11) 99999-9999" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label="Instagram" placeholder="@seuestabelecimento" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
            <p className="text-xs text-muted">URL ou @ do Instagram que aparece no rodapé do site</p>
            <Input label="Endereço" placeholder="Rua, número - Bairro, Cidade" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <MapPin size={18} className="text-accent" />
            Bairros Atendidos
          </h2>
          <div className="mb-4 rounded-lg bg-surface-hover p-3">
            <Input label="Taxa padrão (bairros não cadastrados)" placeholder="R$ 0,00" type="number" step="0.50" value={defaultDeliveryFee} onChange={(e) => setDefaultDeliveryFee(e.target.value)} />
            <p className="mt-1 text-[11px] text-muted">Valor cobrado quando o bairro do cliente não está na lista acima</p>
          </div>
          <div className="mb-4 grid gap-3 grid-cols-2 sm:grid-cols-4">
            <Input placeholder="Bairro" value={newNb.name} onChange={(e) => setNewNb({ ...newNb, name: e.target.value })} className="col-span-2 sm:col-span-1" />
            <div className="relative">
              <Input placeholder="CEP (auto-preenche bairro)" value={nbZipForLookup} onChange={(e) => handleNbCepLookup(e.target.value)} />
              {nbCepLoading && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-amber-400 animate-pulse">...</span>}
            </div>
            <Input placeholder="Taxa R$" type="number" value={newNb.fee} onChange={(e) => setNewNb({ ...newNb, fee: e.target.value })} />
            <Input placeholder="Mín (min)" type="number" value={newNb.timeMin} onChange={(e) => setNewNb({ ...newNb, timeMin: e.target.value })} />
            <Input placeholder="Máx (min)" type="number" value={newNb.timeMax} onChange={(e) => setNewNb({ ...newNb, timeMax: e.target.value })} />
            <Button onClick={addNeighborhood} className="col-span-2 sm:col-span-1"><Plus size={16} />Adicionar</Button>
          </div>
          <div className="space-y-2">
            {neighborhoods.map((n, index) => (
              editingNb === index ? (
                <div key={index} className="rounded-lg bg-surface-hover border border-accent/30 p-3 space-y-2">
                  <input type="text" value={editNb.name} onChange={(e) => setEditNb({ ...editNb, name: e.target.value })} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-brand-white" placeholder="Bairro" />
                  <div className="grid grid-cols-3 gap-2">
                    <input type="number" value={editNb.fee} onChange={(e) => setEditNb({ ...editNb, fee: e.target.value })} className="col-span-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-brand-white" placeholder="Taxa R$" step="0.50" />
                    <input type="number" value={editNb.timeMin} onChange={(e) => setEditNb({ ...editNb, timeMin: e.target.value })} className="col-span-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-brand-white" placeholder="Mín" step="0.50" />
                    <input type="number" value={editNb.timeMax} onChange={(e) => setEditNb({ ...editNb, timeMax: e.target.value })} className="col-span-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-brand-white" placeholder="Máx" step="0.50" />
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setEditNb({ ...editNb, active: !editNb.active })} className={`text-xs font-medium px-2 py-1 rounded-full transition-colors ${editNb.active ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {editNb.active ? 'Ativo' : 'Inativo'}
                    </button>
                    <div className="ml-auto flex gap-2">
                      <button onClick={() => setEditingNb(null)} className="text-xs text-muted hover:text-brand-white transition-colors px-2 py-1">Cancelar</button>
                      <button onClick={saveEditNb} className="text-xs text-accent hover:text-accent/80 font-medium transition-colors px-2 py-1">Salvar</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div key={index} className="flex items-center justify-between gap-2 rounded-lg bg-surface-hover px-3 md:px-4 py-2.5">
                  <div className="min-w-0">
                    <span className={`text-sm font-medium truncate block ${n.active ? 'text-brand-white' : 'text-muted line-through'}`}>{n.name}</span>
                  </div>
                  <div className="flex items-center gap-2 md:gap-3 text-xs md:text-sm text-muted shrink-0">
                    <span>R$ {n.fee.toFixed(2)}</span>
                    {n.estimatedTimeMin !== undefined && n.estimatedTimeMax !== undefined ? (
                      <span>~{n.estimatedTimeMin} min a {n.estimatedTimeMax} min</span>
                    ) : (
                      <span>~{'0min'}</span>
                    )}
                    <button onClick={() => startEditNb(index)} className="text-accent hover:text-accent/80 transition-colors text-xs">Editar</button>
                    <button onClick={() => removeNeighborhood(index)} className="text-red-400 hover:text-red-300 transition-colors text-xs">Remover</button>
                  </div>
                </div>
              )
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Palette size={18} className="text-accent" />
            Aparência
          </h2>
          <p className="mb-4 text-xs text-muted">Personalize o visual do seu estabelecimento.</p>
          <div className="space-y-6">
            <ImageUpload value={themeLogo} onChange={setThemeLogo} label="Logo do estabelecimento" />
            <Input label="Ou cole a URL do logo" placeholder="https://..." value={themeLogo.startsWith('data:') ? '' : themeLogo} onChange={(e) => setThemeLogo(e.target.value)} />
            <div>
              <label className="mb-3 block text-sm font-medium text-brand-white">Tema de cores</label>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setSelectedThemeId(theme.id)}
                    className={`relative rounded-xl border-2 p-4 text-left transition-all ${
                      selectedThemeId === theme.id
                        ? 'border-accent ring-1 ring-accent/30'
                        : 'border-border hover:border-muted'
                    }`}
                  >
                    {selectedThemeId === theme.id && (
                      <div className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white">
                        <Check size={12} />
                      </div>
                    )}
                    <div className="mb-3 flex gap-1.5">
                      <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: theme.preview.bg }} />
                      <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: theme.preview.surface }} />
                      <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: theme.preview.accent }} />
                      <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: theme.preview.button }} />
                    </div>
                    <p className="text-sm font-medium text-brand-white">{theme.name}</p>
                    <p className="text-xs text-muted">{theme.description}</p>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedThemeId(CUSTOM_THEME_ID)}
                  className={`relative rounded-xl border-2 p-4 text-left transition-all ${
                    selectedThemeId === CUSTOM_THEME_ID
                      ? 'border-accent ring-1 ring-accent/30 bg-accent/5'
                      : 'border-border hover:border-muted'
                  }`}
                >
                  {selectedThemeId === CUSTOM_THEME_ID && (
                    <div className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white">
                      <Check size={12} />
                    </div>
                  )}
                  <div className="mb-3 flex gap-1.5">
                    <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: customColors.brandBlack }} />
                    <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: customColors.surface }} />
                    <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: customColors.accent }} />
                    <div className="h-6 w-6 rounded-full border border-white/10" style={{ backgroundColor: customColors.button }} />
                  </div>
                  <p className="text-sm font-medium text-brand-white">Personalizado</p>
                  <p className="text-xs text-muted">Escolha suas próprias cores</p>
                </button>
              </div>

              {/* Preview e seletores de cor */}
              <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
                {selectedThemeId === CUSTOM_THEME_ID ? (
                  <ThemeColorPicker
                    colors={customColors}
                    onChange={setCustomColors}
                    editable
                  />
                ) : (
                  <ThemeColorPicker
                    colors={getThemeById(selectedThemeId)?.colors ?? customColors}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Bell size={18} className="text-accent" />
            Notificação de Pedidos
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg bg-surface-hover px-4 py-3">
              <div>
                <p className="text-sm font-medium text-brand-white">Notificação sonora</p>
                <p className="text-xs text-muted mt-0.5">Tocar som ao receber novo pedido</p>
              </div>
              <button
                onClick={() => setNotifEnabled(!notifEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${notifEnabled ? 'bg-accent' : 'bg-surface-hover border border-border'}`}
              >
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${notifEnabled ? 'translate-x-5.5 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5 ml-0.5'}`} />
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-brand-white">Som da notificação</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['bell', 'chime', 'buzzer', 'beep'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setNotifSound(s)
                      playSound(s)
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors ${
                      notifSound === s
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border bg-surface-hover text-muted hover:text-brand-white'
                    }`}
                  >
                    {s === 'bell' ? 'Campainha' : s === 'chime' ? 'Chime' : s === 'buzzer' ? 'Buzina' : 'Beep'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block flex items-center gap-2 text-sm font-medium text-brand-white">
                <Volume2 size={14} className="text-accent" />
                Volume
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={notifVolume}
                  onChange={(e) => setNotifVolume(Number(e.target.value))}
                  className="w-full h-2 appearance-none cursor-pointer rounded-full bg-surface-hover accent-accent"
                />
                <span className="text-sm text-brand-white w-8 shrink-0 tabular-nums">{Math.round(notifVolume * 100)}%</span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Printer size={18} className="text-accent" />
            Impressão de Comandas
          </h2>
          <p className="mb-4 text-xs text-muted">
            Escolha quem recebe impressão ao imprimir um pedido. Útil para estabelecimentos com setores diferentes (cozinha, churrasqueira, entrega).
          </p>
          <div className="space-y-2">
            <label className="flex items-center gap-3 rounded-lg bg-surface-hover px-4 py-3 cursor-pointer">
              <input type="checkbox" checked={printKitchen} onChange={(e) => setPrintKitchen(e.target.checked)} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
              <div>
                <p className="text-sm font-medium text-brand-white">Cozinha</p>
                <p className="text-xs text-muted">Imprime cupom com itens e observações para preparo</p>
              </div>
            </label>
            <label className="flex items-center gap-3 rounded-lg bg-surface-hover px-4 py-3 cursor-pointer">
              <input type="checkbox" checked={printChurrasqueira} onChange={(e) => setPrintChurrasqueira(e.target.checked)} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
              <div>
                <p className="text-sm font-medium text-brand-white">Churrasqueira</p>
                <p className="text-xs text-muted">Imprime cupom para o setor de churrasqueira</p>
              </div>
            </label>
            <label className="flex items-center gap-3 rounded-lg bg-surface-hover px-4 py-3 cursor-pointer">
              <input type="checkbox" checked={printDelivery} onChange={(e) => setPrintDelivery(e.target.checked)} className="h-4 w-4 rounded border-border bg-surface text-accent focus:ring-accent" />
              <div>
                <p className="text-sm font-medium text-brand-white">Entrega</p>
                <p className="text-xs text-muted">Imprime cupom com endereço, pagamento e total</p>
              </div>
            </label>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-sm font-medium text-brand-white">Largura do papel da impressora</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaperWidth('58')}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  paperWidth === '58'
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border bg-surface-hover text-muted hover:text-brand-white'
                }`}
              >
                58 mm (padrão)
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('80')}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  paperWidth === '80'
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border bg-surface-hover text-muted hover:text-brand-white'
                }`}
              >
                80 mm
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-muted">
              Escolha conforme a impressora térmica da loja. Afeta o número de colunas do cupom.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Smartphone size={18} className="text-accent" />
            Visualização de Produtos
          </h2>
          <p className="mb-4 text-xs text-muted">
            Escolha como os produtos serão exibidos aos clientes no cardápio.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`rounded-xl border p-6 text-left transition-all ${viewMode === 'grid' ? 'border-accent bg-accent/10 ring-1 ring-accent/30' : 'border-border hover:border-muted'}`}
            >
              <div className="mb-3 flex gap-2">
                <div className="h-8 w-8 rounded border border-white/10" style={{ backgroundColor: '#f4ede0' }} />
                <div className="h-8 w-8 rounded border border-white/10" style={{ backgroundColor: '#f4ede0' }} />
              </div>
              <p className="text-sm font-medium text-brand-white">Grade</p>
              <p className="text-[10px] text-muted">Produtos em cartões lado a lado</p>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded-xl border p-6 text-left transition-all ${viewMode === 'list' ? 'border-accent bg-accent/10 ring-1 ring-accent/30' : 'border-border hover:border-muted'}`}
            >
              <div className="mb-3 flex gap-2">
                <div className="h-8 w-8 rounded border border-white/10" style={{ backgroundColor: '#f4ede0' }} />
                <div className="h-4 w-24 rounded border border-white/10 mt-1" style={{ backgroundColor: '#f4ede0' }} />
              </div>
              <p className="text-sm font-medium text-brand-white">Lista</p>
              <p className="text-[10px] text-muted">Produtos em linhas, foto à esquerda e preço à direita</p>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-white">
            <Sparkles size={18} className="text-accent" />
            Quadro da Home
          </h2>
          <p className="mb-4 text-xs text-muted">
            Escolha até 4 produtos para exibir no quadro "Hoje no Pit Stop" da home do cliente. A ordem aqui é a ordem de exibição.
          </p>

          <div className="mb-4">
            <Input
              label="Título do quadro"
              value={homeBoardTitle}
              onChange={(e) => setHomeBoardTitle(e.target.value)}
              placeholder="Hoje no Pit Stop"
            />
          </div>

          <div className="mb-4">
            <label className="mb-1.5 block text-sm font-medium text-brand-white">Adicionar produto</label>
            <Input
              placeholder="Buscar produto ativo..."
              value={homeBoardSearch}
              onChange={(e) => setHomeBoardSearch(e.target.value)}
              disabled={homeBoardIds.length >= 4}
            />
            {homeBoardIds.length >= 4 && (
              <p className="mt-1 text-xs text-amber-400">Máximo de 4 produtos.</p>
            )}
            {homeBoardIds.length < 4 && homeBoardSearch.trim().length > 0 && (
              <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-border bg-surface-hover">
                {products
                  .filter((p) => p.active && !homeBoardIds.includes(p.id))
                  .filter((p) => p.name.toLowerCase().includes(homeBoardSearch.trim().toLowerCase()))
                  .slice(0, 20)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => { setHomeBoardIds((prev) => [...prev, p.id]); setHomeBoardSearch('') }}
                      className="flex w-full items-center justify-between gap-3 border-b border-border/50 px-3 py-2 text-left text-sm transition-colors last:border-0 hover:bg-surface"
                    >
                      <span className="truncate text-brand-white">{p.name}</span>
                      <span className="shrink-0 text-xs text-muted">
                        R$ {(p.discountPrice && p.discountPrice > 0 ? p.discountPrice : p.price).toFixed(2).replace('.', ',')}
                      </span>
                    </button>
                  ))}
                {products.filter((p) => p.active && !homeBoardIds.includes(p.id) && p.name.toLowerCase().includes(homeBoardSearch.trim().toLowerCase())).length === 0 && (
                  <p className="px-3 py-2 text-xs text-muted">Nenhum produto encontrado.</p>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-brand-white">Produtos selecionados ({homeBoardIds.length}/4)</label>
            {homeBoardIds.length === 0 ? (
              <p className="rounded-lg bg-surface-hover px-3 py-2 text-xs text-muted">Nenhum produto selecionado.</p>
            ) : (
              <div className="space-y-1">
                {homeBoardIds.map((id, idx) => {
                  const p = products.find((x) => x.id === id)
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-hover px-3 py-2">
                      <span className="truncate text-sm text-brand-white">
                        {idx + 1}. {p?.name || id}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (idx === 0) return
                            const next = [...homeBoardIds]
                            ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
                            setHomeBoardIds(next)
                          }}
                          disabled={idx === 0}
                          className="rounded px-2 py-1 text-xs text-muted transition-colors hover:text-brand-white disabled:opacity-30"
                          aria-label="Subir"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (idx === homeBoardIds.length - 1) return
                            const next = [...homeBoardIds]
                            ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
                            setHomeBoardIds(next)
                          }}
                          disabled={idx === homeBoardIds.length - 1}
                          className="rounded px-2 py-1 text-xs text-muted transition-colors hover:text-brand-white disabled:opacity-30"
                          aria-label="Descer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => setHomeBoardIds((prev) => prev.filter((x) => x !== id))}
                          className="rounded px-2 py-1 text-xs text-red-400 transition-colors hover:text-red-300"
                          aria-label="Remover"
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 md:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-white">
                <History size={18} className="text-accent" />
                Backups
              </h2>
              <p className="mt-1 text-xs text-muted">
                Um backup é criado automaticamente antes de cada salvamento. Guardamos os 30 últimos.
              </p>
            </div>
            <button
              type="button"
              onClick={loadBackups}
              disabled={backupsLoading}
              className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-brand-white disabled:opacity-50"
            >
              {backupsLoading ? 'Carregando...' : 'Atualizar'}
            </button>
          </div>

          {backups.length === 0 ? (
            <p className="rounded-lg bg-surface-hover px-4 py-3 text-xs text-muted">
              Nenhum backup ainda. O primeiro será criado no próximo salvamento.
            </p>
          ) : (
            <div className="space-y-1">
              {backups.map((backup) => (
                <div
                  key={backup.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-surface-hover px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-brand-white">
                      {new Date(backup.createdAt).toLocaleString('pt-BR')}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      Tema: {backupLabel(backup)}
                      {backup.data.productViewMode === 'list' ? ' · Lista' : ' · Grade'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(backup)}
                    disabled={restoringId !== null}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-brand-white transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                  >
                    <RotateCcw size={13} />
                    {restoringId === backup.id ? 'Restaurando...' : 'Restaurar'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave} loading={saving} disabled={!settingsLoaded}>Salvar Configurações</Button>
        </div>
      </div>
    </div>
  )
}
