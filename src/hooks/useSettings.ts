import { useState, useEffect } from 'react'
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { getCurrentStoreId, onStoreIdChange } from '@/services'
import type { BusinessSettings } from '@/services/settings'

interface SettingsState {
  settings: BusinessSettings | null
  loading: boolean
}

/**
 * Cache compartilhado no nível do módulo: 1 único listener de settings por aba.
 * Antes cada componente abria o seu próprio onSnapshot (~80 por visita do
 * cardápio), o que multiplicava leituras a cada edição de configuração.
 * A API do hook permanece idêntica para os consumidores.
 */
let sharedState: SettingsState = { settings: null, loading: true }
let unsub: Unsubscribe | null = null
let subscribedStoreId: string | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(state: SettingsState) => void>()

function publish(next: SettingsState) {
  sharedState = next
  listeners.forEach((listener) => listener(next))
}

function subscribe() {
  const storeId = getCurrentStoreId()
  if (!storeId) {
    // Loja ainda não resolvida (StoreContext carrega async) — tenta de novo.
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null
        subscribe()
      }, 100)
    }
    return
  }
  if (unsub && subscribedStoreId === storeId) return // já ativo para esta loja

  if (unsub) {
    unsub()
    unsub = null
  }
  subscribedStoreId = storeId
  publish({ settings: null, loading: true })

  unsub = onSnapshot(
    doc(db, 'settings', storeId),
    (snap) => {
      publish({ settings: snap.exists() ? (snap.data() as BusinessSettings) : null, loading: false })
    },
    () => {
      publish({ ...sharedState, loading: false })
    }
  )
}

function unsubscribeIfIdle() {
  if (listeners.size > 0) return
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  if (unsub) {
    unsub()
    unsub = null
  }
  subscribedStoreId = null
}

export function useSettings() {
  const [state, setState] = useState<SettingsState>(sharedState)

  useEffect(() => {
    const listener = (next: SettingsState) => setState(next)
    listeners.add(listener)
    subscribe()
    setState(sharedState) // sincroniza se mudou entre render e effect
    const stopWatchingStore = onStoreIdChange(() => {
      if (listeners.size > 0) subscribe()
    })
    return () => {
      listeners.delete(listener)
      stopWatchingStore()
      unsubscribeIfIdle()
    }
  }, [])

  return { settings: state.settings, loading: state.loading }
}
