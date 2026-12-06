import { where } from 'firebase/firestore'
import { FirestoreService } from './firestore'
import type { Coupon } from '@/types'

class CouponsService extends FirestoreService<Coupon> {
  constructor() {
    super('coupons')
  }

  /** Busca um cupom pelo código exato (1 leitura em vez de baixar todos). */
  async getByCode(code: string): Promise<(Coupon & { id: string }) | null> {
    const data = await this.getAll([where('code', '==', code)])
    return data[0] ?? null
  }
}

export const couponsService = new CouponsService()
