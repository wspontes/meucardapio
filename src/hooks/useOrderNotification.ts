import { useEffect, useRef } from 'react'
import { onSnapshot, collection, query, where, type QuerySnapshot, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { getCurrentStoreId } from '@/services'
import { useToast } from '@/contexts/ToastContext'
import { useSettings } from './useSettings'
import type { Order } from '@/types'

// Som recorrente: repete até o pedido ser atendido
const REPEAT_INTERVAL_MS = 2000
// Título da aba piscando
const FLASH_INTERVAL_MS = 1000
// Status que indicam "ainda precisa de atenção" do admin
const PENDING_STATUSES = new Set(['received', 'waitingPayment'])

function isPending(o: Order): boolean {
  return PENDING_STATUSES.has(o.status as string)
}

export function useOrderNotification() {
  const prevIds = useRef<Set<string>>(new Set())
  const initialized = useRef(false)
  const { showToast } = useToast()
  const { settings } = useSettings()
  const notifSettingsRef = useRef(settings?.notificationSettings || { enabled: true, sound: 'bell' as const, volume: 0.5 })
  // Keep notifSettings ref updated without re-triggering the subscription
  notifSettingsRef.current = settings?.notificationSettings || { enabled: true, sound: 'bell' as const, volume: 0.5 }
  const audioCtxRef = useRef<AudioContext | null>(null)

  // Ids de pedidos novos ainda NÃO atendidos -> mantém som recorrente tocando
  const alertingRef = useRef<Set<string>>(new Set())
  const repeatTimerRef = useRef<number | null>(null)
  const flashTimerRef = useRef<number | null>(null)
  const originalTitleRef = useRef<string>('')
  const flashOnRef = useRef(false)

  const createAudio = () => {
    if (audioCtxRef.current) return
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      audioCtxRef.current = new Ctx()
    } catch {
      // Áudio indisponível
    }
  }

  const resumeAudio = async () => {
    createAudio()
    try {
      const ctx = audioCtxRef.current
      if (ctx && ctx.state === 'suspended') await ctx.resume()
    } catch {
      // ignore
    }
  }

  // Toca o som escolhido UMA vez (mantém sons atuais: bell/chime/buzzer/beep)
  const playOnce = () => {
    const ns = notifSettingsRef.current
    try {
      if (!audioCtxRef.current) createAudio()
      const ctx = audioCtxRef.current
      if (ctx && ctx.state === 'suspended') { void ctx.resume().catch(() => {}) }
      playNotificationSound(ctx, ns.sound, ns.volume)
    } catch {
      //
    }
  }

  const stopRepeating = () => {
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current)
      repeatTimerRef.current = null
    }
  }

  const startRepeating = () => {
    if (repeatTimerRef.current !== null) return
    // toca imediatamente
    playOnce()
    repeatTimerRef.current = window.setInterval(() => {
      if (alertingRef.current.size === 0) { stopRepeating(); return }
      playOnce()
    }, REPEAT_INTERVAL_MS)
  }

  const stopFlashingTitle = () => {
    if (flashTimerRef.current !== null) {
      window.clearInterval(flashTimerRef.current)
      flashTimerRef.current = null
    }
    flashOnRef.current = false
    if (originalTitleRef.current) {
      document.title = originalTitleRef.current
      originalTitleRef.current = ''
    }
  }

  const startFlashingTitle = () => {
    if (flashTimerRef.current !== null) return
    if (!originalTitleRef.current) originalTitleRef.current = document.title
    flashTimerRef.current = window.setInterval(() => {
      if (alertingRef.current.size === 0) { stopFlashingTitle(); return }
      const n = alertingRef.current.size
      flashOnRef.current = !flashOnRef.current
      document.title = flashOnRef.current
        ? `(${n}) NOVO PEDIDO! • ${originalTitleRef.current}`
        : `(${n}) NOVO PEDIDO • ${originalTitleRef.current}`
    }, FLASH_INTERVAL_MS)
  }

  const syncAlert = () => {
    const has = alertingRef.current.size > 0
    if (has) {
      void resumeAudio()
      startRepeating()
      startFlashingTitle()
    } else {
      stopRepeating()
      stopFlashingTitle()
    }
  }

  // Parada manual (exposta), embora o stop principal seja ao atender o pedido
  const stopAlert = () => {
    alertingRef.current.clear()
    stopRepeating()
    stopFlashingTitle()
  }

  // Parada manual também via evento global (botão "Parar som" em qualquer tela)
  useEffect(() => {
    window.addEventListener('stop-order-alert', stopAlert)
    return () => window.removeEventListener('stop-order-alert', stopAlert)
  }, [])

  // Aquece áudio na primeira interação do usuário + pede permissão de Notification
  useEffect(() => {
    const warm = () => {
      void resumeAudio()
      try {
        if ('Notification' in window && Notification.permission === 'default') {
          void Notification.requestPermission()
        }
      } catch { /* ignore */ }
    }
    window.addEventListener('pointerdown', warm, { once: true })
    return () => window.removeEventListener('pointerdown', warm)
  }, [])

  // Se a aba voltar ao foco, retoma o áudio (navegadores suspendem em background)
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') void resumeAudio() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    let unsub: (() => void) | null = null
    let cancelled = false

    function subscribe() {
      if (cancelled) return
      const storeId = getCurrentStoreId()
      if (!storeId) {
        setTimeout(subscribe, 100)
        return
      }

      // Reduzir leituras: só a loja atual (não todas as lojas); sem orderBy (filtra no cliente)
      const q = query(collection(db, 'orders'), where('storeId', '==', storeId))
      unsub = onSnapshot(q, (snapshot: QuerySnapshot<DocumentData>) => {
        const data: Order[] = snapshot.docs.map((d: QueryDocumentSnapshot<DocumentData>) => ({ id: d.id, ...d.data() } as Order))
        const scoped: Order[] = data.filter((o: Order) => o.storeId === storeId)
        const currentIds = new Set<string>(scoped.map((o: Order) => o.id))
        const newIds = [...currentIds].filter((id: string) => !prevIds.current.has(id))

        // Primeira carga: apenas popula o prevIds, não toca som
        if (!initialized.current) {
          initialized.current = true
          prevIds.current = currentIds
          return
        }

        const ns = notifSettingsRef.current

        if (ns.enabled) {
          // --- Agrupamento: vários pedidos novos => UM alerta ---
          const newOrders: Order[] = scoped.filter((o: Order) => newIds.includes(o.id))
          if (newOrders.length > 0) {
            // adiciona novos pedidos pendentes ao conjunto de alerta
            for (const o of newOrders) {
              if (isPending(o)) alertingRef.current.add(o.id)
            }

            // --- Notificação do sistema (OS) ---
            try {
              if ('Notification' in window && Notification.permission === 'granted') {
                const body = newOrders.length === 1
                  ? `Novo pedido de ${newOrders[0].customerName}!`
                  : `${newOrders.length} novos pedidos!`
                new Notification(`${newOrders.length > 1 ? `(${newOrders.length}) ` : ''}Novo pedido!`, {
                  body,
                  tag: 'novo-pedido',
                  requireInteraction: true,
                  silent: false,
                })
              }
            } catch { /* ignore */ }

            // --- Toast (agrupado) ---
            if (newOrders.length === 1) {
              showToast(`Novo pedido de ${newOrders[0].customerName}!`, 'success')
            } else {
              showToast(`${newOrders.length} novos pedidos!`, 'success')
            }
          }

          // --- Parar ao atender o pedido: remove ids que não estão mais pendentes ---
          const scopedById = new Map<string, Order>(scoped.map((o: Order) => [o.id, o] as [string, Order]))
          for (const id of [...alertingRef.current]) {
            const o = scopedById.get(id)
            if (!o || !isPending(o)) alertingRef.current.delete(id) // atendido/cancelado/removido
          }

          syncAlert()
        } else {
          // notificações desativadas: garante que não fica som tocando
          stopAlert()
        }

        prevIds.current = currentIds
      })
    }

    subscribe()

    return () => {
      cancelled = true
      if (unsub) unsub()
    }
  }, [showToast])

  // Limpa timers ao desmontar
  useEffect(() => {
    return () => {
      stopRepeating()
      stopFlashingTitle()
    }
  }, [])

  return { stopAlert }
}

function playNotificationSound(ctx: AudioContext | null, sound: string, volume: number) {
  try {
    if (!ctx) return
    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    gain.gain.setValueAtTime(volume, ctx.currentTime)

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
      gain.gain.setValueAtTime(volume, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4)
      osc.start(ctx.currentTime)
      osc.stop(ctx.currentTime + 0.4)
    }
  } catch {
    //
  }
}
