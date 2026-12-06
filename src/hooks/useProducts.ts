import { useState, useEffect, useMemo } from 'react'
import { onSnapshot, collection, query, where, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { productsService, getCurrentStoreId, onStoreIdChange } from '@/services'
import type { Product } from '@/types'

interface UseProductsResult {
  products: Product[]
  loading: boolean
  error: string | null
}

interface ProductsState {
  products: Product[]
  loading: boolean
  error: string | null
}

/**
 * Cache compartilhado no nível do módulo: 1 único listener de produtos por aba
 * (antes: Menu e HomeBoard abriam 2, baixando o catálogo inteiro — todas as
 * lojas — em toda visita). Filtra por loja + ativo no servidor e ordena uma
 * vez; cada consumidor aplica o seu categoryId no cliente (índice simples).
 */
let sharedState: ProductsState = { products: [], loading: true, error: null }
let unsub: Unsubscribe | null = null
let subscribedStoreId: string | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(state: ProductsState) => void>()

function publish(next: ProductsState) {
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
  publish({ products: [], loading: true, error: null })

  // Real-time: escuta mudanças (incluindo soldOut) sem precisar recarregar a página.
  // Filtro por loja + ativo (2 igualdades — atendidas por índice simples, como
  // já acontece em MyOrders com storeId + customerPhone).
  const q = query(
    collection(db, 'products'),
    where('storeId', '==', storeId),
    where('active', '==', true)
  )

  unsub = onSnapshot(
    q,
    (snapshot) => {
      const all = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Product))
      const sorted = all.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name))
      publish({ products: sorted, loading: false, error: null })
    },
    (err) => {
      publish({ ...sharedState, loading: false, error: err instanceof Error ? err.message : 'Erro ao carregar produtos' })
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

export function useProducts(categoryId?: string): UseProductsResult {
  const [state, setState] = useState<ProductsState>(sharedState)

  useEffect(() => {
    const listener = (next: ProductsState) => setState(next)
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

  const products = useMemo(() => {
    if (!categoryId) return state.products
    return state.products.filter((p) => p.categoryId === categoryId)
  }, [state.products, categoryId])

  return { products, loading: state.loading, error: state.error }
}

export function useSectionProducts(section: 'featured' | 'new' | 'promotion', limit = 8): UseProductsResult {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true

    async function fetch() {
      try {
        setLoading(true)
        const all = await productsService.getActiveProducts()
        const filtered = all.slice(0, limit)
        if (mounted) {
          setProducts(filtered)
          setError(null)
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar produtos')
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetch()
    return () => { mounted = false }
  }, [section, limit])

  return { products, loading, error }
}
