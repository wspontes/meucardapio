import { useState } from 'react'
import { Printer, Copy, Check, XCircle } from 'lucide-react'
import { Button } from '@/components/ui'
import { PrintArea } from '@/components/shared/PrintArea'
import { useSettings } from '@/hooks'
import type { Order } from '@/types'
import { buildDaySummaryText, printTextViaRawBt, PRINT_COLS, PRINT_COLS_80 } from '@/utils/receipt'

interface Props {
  /** Pedidos do período aplicado (já filtrados). */
  orders: Order[]
  storeName?: string
  periodLabel?: string
  rangeLabel?: string
  onClose: () => void
}

/** RawBT é um app Android: no PC o botão não faz sentido. */
const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

/**
 * Prévia visual + impressão do "relatório do dia" (fechamento).
 * Mesmo fluxo da comanda: `PrintArea`, `window.print`, 58/80mm, RawBT.
 */
export function PrintDaySummaryModal({ orders, storeName = 'MeuCardapio', periodLabel, rangeLabel, onClose }: Props) {
  const { settings } = useSettings()
  const [copied, setCopied] = useState(false)

  const cols = settings?.paperWidth === '80' ? PRINT_COLS_80 : PRINT_COLS
  const text = buildDaySummaryText(orders, storeName, { periodLabel, rangeLabel }, cols)

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Printer size={18} className="text-accent" />
            Resumo do dia
          </h3>
          <button onClick={onClose} className="text-muted transition-colors hover:text-white">
            <XCircle size={18} />
          </button>
        </div>

        {/* Prévia visual */}
        <pre className="mb-4 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-black p-3 font-mono text-xs leading-7 text-white">
          {text}
        </pre>

        {/* Área de impressão isolada (mesmo fluxo da comanda) */}
        <PrintArea tickets={[text]} />

        <div className="flex flex-col gap-2">
          {isAndroid ? (
            <>
              <Button onClick={() => printTextViaRawBt(text)} className="w-full text-sm">
                <Printer size={16} />
                Imprimir via RawBT
              </Button>
              <Button variant="outline" onClick={() => window.print()} className="w-full text-sm">
                Imprimir pelo navegador
              </Button>
            </>
          ) : (
            <Button onClick={() => window.print()} className="w-full text-sm" title="Imprime somente o resumo">
              <Printer size={16} />
              Imprimir resumo
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={copyText} className="flex-1 text-sm">
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copiado!' : 'Copiar texto'}
            </Button>
          </div>
          <p className="mt-1 text-[10px] text-muted">
            {isAndroid ? (
              <>
                Precisa do app <b>RawBT</b> instalado e a impressora pareada no Bluetooth.
              </>
            ) : (
              <>
                &quot;Imprimir resumo&quot; abre o diálogo do navegador: escolha a impressora térmica e o papel
                &quot;Printer Paper(58 x 210mm)&quot;. Margens já são automáticas. Só pedidos entregues contam.
              </>
            )}{' '}
            Sem impressora? Confira a prévia acima.
          </p>
        </div>
      </div>
    </div>
  )
}
