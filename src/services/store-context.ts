let currentStoreId: string | null = null
const storeIdListeners = new Set<(id: string | null) => void>()

export function setCurrentStoreId(id: string | null) {
  if (currentStoreId === id) return
  currentStoreId = id
  storeIdListeners.forEach((listener) => listener(id))
}

export function getCurrentStoreId(): string | null {
  return currentStoreId
}

/**
 * Observa trocas de loja (ex.: navegar de /loja-a/cardapio para /loja-b/cardapio).
 * Usado pelos caches compartilhados de settings/produtos para reassinar.
 */
export function onStoreIdChange(listener: (id: string | null) => void): () => void {
  storeIdListeners.add(listener)
  return () => {
    storeIdListeners.delete(listener)
  }
}
