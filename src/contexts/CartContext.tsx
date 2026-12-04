import { createContext, useContext, useReducer, useEffect, type ReactNode } from 'react'
import type { OrderItem } from '@/types'

interface CartState {
  items: OrderItem[]
  couponCode?: string
  couponDiscount: number
  couponType?: 'percentage' | 'fixed'
  couponValue?: number
  deliveryFee: number
}

type CartAction =
  | { type: 'ADD_ITEM'; payload: OrderItem }
  | { type: 'REMOVE_ITEM'; payload: { lineId: string } }
  | { type: 'UPDATE_QUANTITY'; payload: { lineId: string; quantity: number } }
  | { type: 'APPLY_COUPON'; payload: { code: string; type: 'percentage' | 'fixed'; value: number } }
  | { type: 'SET_DELIVERY_FEE'; payload: number }
  | { type: 'CLEAR_CART' }

interface CartContextType {
  state: CartState
  addItem: (item: OrderItem) => void
  removeItem: (lineId: string) => void
  updateQuantity: (lineId: string, quantity: number) => void
  applyCoupon: (code: string, type: 'percentage' | 'fixed', value: number) => void
  setDeliveryFee: (fee: number) => void
  clearCart: () => void
  subtotal: number
  discount: number
  total: number
}

const STORAGE_KEY = 'cardapio_cart'

function newLineId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch { /* fallback abaixo */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Chave da linha: lineId (novo) ou productId (carrinho antigo salvo no localStorage). */
const lineKey = (i: OrderItem): string => i.lineId ?? i.productId

/** Mesma linha do carrinho: mesmo produto E mesmas personalizações/observação. */
function isSameLine(i: OrderItem, p: OrderItem): boolean {
  return (
    i.productId === p.productId &&
    (i.size ?? '') === (p.size ?? '') &&
    (i.notes ?? '') === (p.notes ?? '') &&
    JSON.stringify(i.flavors ?? []) === JSON.stringify(p.flavors ?? []) &&
    JSON.stringify(i.extras ?? []) === JSON.stringify(p.extras ?? []) &&
    JSON.stringify(i.removedIngredients ?? []) === JSON.stringify(p.removedIngredients ?? [])
  )
}

function loadCart(): CartState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as CartState
      // Normaliza carrinhos antigos: atribui lineId às linhas que não têm.
      return { ...parsed, items: (parsed.items ?? []).map((i) => (i.lineId ? i : { ...i, lineId: newLineId() })) }
    }
  } catch { /* silent */ }
  return { items: [], couponDiscount: 0, deliveryFee: 0 }
}

const CartContext = createContext<CartContextType | undefined>(undefined)

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_ITEM': {
      const existing = state.items.find((i) => isSameLine(i, action.payload))
      if (existing) {
        return {
          ...state,
          items: state.items.map((i) =>
            isSameLine(i, action.payload)
              ? { ...i, quantity: i.quantity + action.payload.quantity }
              : i
          ),
        }
      }
      return { ...state, items: [...state.items, action.payload] }
    }
    case 'REMOVE_ITEM': {
      const newItems = state.items.filter((i) => lineKey(i) !== action.payload.lineId)
      if (newItems.length === 0) return { items: [], couponDiscount: 0, couponType: undefined, couponValue: undefined, couponCode: undefined, deliveryFee: 0 }
      return { ...state, items: newItems }
    }
    case 'UPDATE_QUANTITY':
      return {
        ...state,
        items: state.items.map((i) =>
          lineKey(i) === action.payload.lineId
            ? { ...i, quantity: action.payload.quantity }
            : i
        ),
      }
    case 'APPLY_COUPON':
      return {
        ...state,
        couponCode: action.payload.code,
        couponType: action.payload.type,
        couponValue: action.payload.value,
        couponDiscount: action.payload.type === 'percentage' ? 0 : action.payload.value,
      }
    case 'SET_DELIVERY_FEE':
      return { ...state, deliveryFee: action.payload }
    case 'CLEAR_CART':
      return { items: [], couponDiscount: 0, deliveryFee: 0 }
    default:
      return state
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, loadCart)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const subtotal = state.items.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0
  )

  let calculatedDiscount = 0
  if (state.couponCode && state.couponType && state.couponValue !== undefined) {
    calculatedDiscount = state.couponType === 'percentage'
      ? (subtotal * state.couponValue) / 100
      : state.couponValue
  }

  const total = subtotal - calculatedDiscount + state.deliveryFee

  const addItem = (item: OrderItem) =>
    dispatch({ type: 'ADD_ITEM', payload: item.lineId ? item : { ...item, lineId: newLineId() } })
  const removeItem = (lineId: string) =>
    dispatch({ type: 'REMOVE_ITEM', payload: { lineId } })
  const updateQuantity = (lineId: string, quantity: number) =>
    dispatch({ type: 'UPDATE_QUANTITY', payload: { lineId, quantity } })
  const applyCoupon = (code: string, type: 'percentage' | 'fixed', value: number) =>
    dispatch({ type: 'APPLY_COUPON', payload: { code, type, value } })
  const setDeliveryFee = (fee: number) =>
    dispatch({ type: 'SET_DELIVERY_FEE', payload: fee })
  const clearCart = () => dispatch({ type: 'CLEAR_CART' })

  return (
    <CartContext.Provider
      value={{
        state,
        addItem,
        removeItem,
        updateQuantity,
        applyCoupon,
        setDeliveryFee,
        clearCart,
        subtotal,
        discount: calculatedDiscount,
        total,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) {
    throw new Error('useCart must be used within a CartProvider')
  }
  return context
}
