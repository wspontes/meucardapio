import { ProductModal } from './ProductModal'
import { JuiceSelectionModal } from './JuiceSelectionModal'
import { AccompanimentSelectionModal } from './AccompanimentSelectionModal'
import { isJuiceProduct, isAccompanimentProduct } from '@/utils'
import type { Product } from '@/types'

interface ProductDetailModalProps {
  product: Product
  onClose: () => void
}

/**
 * Abre o modal adequado ao tipo de produto: sucos/jarras escolhem base e
 * sabores; acompanhamentos escolhem opções; os demais usam o modal genérico.
 * Garante que clicar na imagem do produto tenha o mesmo fluxo do botão
 * "Escolher" (evita adicionar suco sem sabores/base).
 */
export function ProductDetailModal({ product, onClose }: ProductDetailModalProps) {
  if (isJuiceProduct(product.name)) {
    return <JuiceSelectionModal product={product} onClose={onClose} />
  }
  if (isAccompanimentProduct(product)) {
    return <AccompanimentSelectionModal product={product} onClose={onClose} />
  }
  return <ProductModal product={product} onClose={onClose} />
}
