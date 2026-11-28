import { useState, useEffect } from 'react'
import { onSnapshot, collection, query, where } from 'firebase/firestore'
import { db } from '@/firebase/config'
import { productsService } from '@/services'
import type { Product } from '@/types'

interface UseProductsResult {
  products: Product[]
  loading: boolean
  error: string | null
}

export function useProducts(categoryId?: string): UseProductsResult {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    setLoading(true)

    // Real-time: escuta mudanças (incluindo soldOut) sem precisar recarregar a página.
    // Filtra apenas por active (índice simples) e aplica categoryId no cliente para evitar
    // índice composto ausente no Firestore.
    const q = query(collection(db, 'products'), where('active', '==', true))

    const unsub = onSnapshot(q, (snapshot) => {
      if (!mounted) return
      let all = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Product))
      if (categoryId) all = all.filter((p) => p.categoryId === categoryId)
      const sorted = all.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name))
      setProducts(sorted)
      setError(null)
      setLoading(false)
    }, (err) => {
      if (mounted) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar produtos')
        setLoading(false)
      }
    })

    return () => {
      mounted = false
      unsub()
    }
  }, [categoryId])

  return { products, loading, error }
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
