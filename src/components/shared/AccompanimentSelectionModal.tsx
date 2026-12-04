import { useState } from 'react'
import { X, CheckCircle, ArrowLeft } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useToast } from '@/contexts/ToastContext'
import { useBusinessStatus } from '@/hooks'
import { formatCurrency } from '@/utils'
import { resolveImageUrl } from '@/utils/resolveImageUrl'
import { Button } from '@/components/ui'
import { OperatingHoursModal } from './OperatingHoursModal'
import type { Product } from '@/types'
import { getAccompanimentOptions } from '@/utils/is-accompaniment-product'

interface AccompanimentSelectionModalProps {
  product: Product
  onClose: () => void
}

export function AccompanimentSelectionModal({ product, onClose }: AccompanimentSelectionModalProps) {
  const { addItem } = useCart()
  const { showToast } = useToast()
  const { status } = useBusinessStatus()
  const [showHoursModal, setShowHoursModal] = useState(false)
  const [step, setStep] = useState<'acompanhamento' | 'confirmar'>('acompanhamento')
  const [selectedAccompaniments, setSelectedAccompaniments] = useState<string[]>([])
  const [notes, setNotes] = useState('')

  const price = product.discountPrice && product.discountPrice > 0 ? product.discountPrice : product.price
  const options = getAccompanimentOptions(product)

  const totalPrice = price + selectedAccompaniments.reduce((acc, id) => {
    const opt = options.find((o) => o.id === id)
    return acc + (opt?.price ?? 0)
  }, 0)

  const toggleAccompaniment = (id: string) => {
    setSelectedAccompaniments((prev) => {
      if (prev.includes(id)) {
        return prev.filter((i) => i !== id)
      }
      return [...prev, id]
    })
  }

  const isSelected = (id: string) => selectedAccompaniments.includes(id)

  const handleAddToCart = () => {
    if (!status.isOpen) {
      setShowHoursModal(true)
      return
    }

    const accompanimentNames = selectedAccompaniments.map(
      (id) => options.find((o) => o.id === id)?.name ?? id
    )

    const autoNotes = `Acompanhamento: ${accompanimentNames.length > 0 ? accompanimentNames.join(', ') : 'Sem acompanhamento'}`
    const obs = notes.trim()

    addItem({
      productId: product.id,
      productName: product.name,
      quantity: 1,
      price: totalPrice,
      flavors: accompanimentNames,
      notes: obs ? `${autoNotes} | Obs: ${obs}` : autoNotes,
    })
    showToast('Adicionado ao carrinho!')
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-surface shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
        >
          <X size={18} />
        </button>

        {product.image ? (
          <img
            src={resolveImageUrl(product.image)}
            alt={product.name}
            className="w-full max-h-[320px] object-contain bg-surface-hover"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        ) : (
          <div className="flex h-64 w-full items-center justify-center bg-surface-hover">
            <CheckCircle size={48} className="text-muted" />
          </div>
        )}

        <div className="p-5">
          <h2 className="text-lg font-bold text-brand-white">{product.name}</h2>
          <p className="mt-2 text-sm text-muted leading-relaxed">{product.description}</p>

          {step === 'acompanhamento' && (
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium text-brand-white">
                  Escolha o acompanhamento
                </p>
                <span className="text-xs text-muted">
                  {selectedAccompaniments.length} selecionado{selectedAccompaniments.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid gap-2">
                {options.map((option) => {
                  const selected = isSelected(option.id)
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => toggleAccompaniment(option.id)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left transition-all ${selected
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border bg-surface-hover text-muted hover:text-brand-white hover:border-accent'
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full border shrink-0 ${selected ? 'bg-accent text-white' : 'bg-transparent'} flex items-center justify-center`}
                      >
                        {selected && <CheckCircle size={14} className="text-white" />}
                      </div>
                      <span className="text-sm font-medium">{option.name}</span>
                      {(option.price ?? 0) > 0 && (
                        <span className="text-xs text-accent ml-auto">
                          +{formatCurrency(option.price ?? 0)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              <div className="mt-6 flex justify-end">
                <Button
                  onClick={() => setStep('confirmar')}
                  disabled={selectedAccompaniments.length === 0}
                  className="w-40"
                >
                  Próximo <ArrowLeft size={16} className="ml-1 rotate-180" />
                </Button>
              </div>
            </div>
          )}

          {step === 'confirmar' && (
            <div className="mt-6 space-y-4">
              <p className="text-sm font-bold text-brand-white">Resumo</p>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">Produto</span>
                  <span className="text-brand-white font-medium truncate">{product.name}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">Acompanhamento</span>
                  <span className="text-brand-white font-medium truncate">
                    {selectedAccompaniments.length > 0
                      ? selectedAccompaniments
                          .map((id) => options.find((o) => o.id === id)?.name ?? id)
                          .join(', ')
                      : 'Sem acompanhamento'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm font-bold pt-2 border-t border-border/50">
                  <span className="text-muted">Total</span>
                  <span className="text-accent">{formatCurrency(totalPrice)}</span>
                </div>
              </div>

              <div>
                <label htmlFor="acc-notes" className="mb-1 block text-xs font-medium text-muted">
                  Observações (opcional)
                </label>
                <textarea
                  id="acc-notes"
                  rows={2}
                  maxLength={200}
                  placeholder="Ex.: sem cebola, ponto da carne..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white placeholder:text-muted transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              <div className="flex justify-between mt-6">
                <Button variant="ghost" onClick={() => setStep('acompanhamento')} className="w-40">
                  <ArrowLeft size={16} className="mr-1" /> Editar
                </Button>
                <Button
                  onClick={handleAddToCart}
                  className="w-40"
                >
                  <CheckCircle size={16} className="mr-1" />
                  Confirmar
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-end justify-between px-5 pb-4">
          <span className="text-xl font-bold text-accent">{formatCurrency(totalPrice)}</span>
        </div>
      </div>
      <OperatingHoursModal isOpen={showHoursModal} onClose={() => setShowHoursModal(false)} message={status.message} />
    </div>
  )
}
