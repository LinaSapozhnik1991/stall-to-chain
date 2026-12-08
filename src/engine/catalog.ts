import type { StageId } from './types'

export interface Product {
  id: string
  name: string
  emoji: string
  /** Закупочная цена у поставщика за штуку, ₽ */
  cost: number
  /** Розничная цена по умолчанию, ₽ */
  price: number
  /** Базовая популярность: доля покупателей, которые берут этот товар */
  popularity: number
  /** С какого этапа товар появляется в ассортименте */
  stage: StageId
}

export const PRODUCTS: Product[] = [
  { id: 'water', name: 'Вода', emoji: '💧', cost: 20, price: 35, popularity: 1.0, stage: 'stall' },
  { id: 'coffee', name: 'Кофе', emoji: '☕', cost: 40, price: 80, popularity: 0.8, stage: 'stall' },
  { id: 'snack', name: 'Снеки', emoji: '🍫', cost: 30, price: 55, popularity: 0.9, stage: 'stall' },
  { id: 'bread', name: 'Хлеб', emoji: '🍞', cost: 25, price: 45, popularity: 1.0, stage: 'shop' },
  { id: 'milk', name: 'Молоко', emoji: '🥛', cost: 50, price: 85, popularity: 0.8, stage: 'shop' },
  { id: 'fruit', name: 'Фрукты', emoji: '🍎', cost: 60, price: 110, popularity: 0.6, stage: 'shop' },
  { id: 'cheese', name: 'Сыр', emoji: '🧀', cost: 150, price: 260, popularity: 0.4, stage: 'chain' },
  { id: 'detergent', name: 'Бытовая химия', emoji: '🧴', cost: 120, price: 210, popularity: 0.35, stage: 'chain' },
]

export const PRODUCT_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]))

export interface StageConfig {
  id: StageId
  name: string
  emoji: string
  /** Максимальный запас одного товара в одной точке */
  capacity: number
  /** Аренда и коммуналка одной точки в день, ₽ */
  rentPerDay: number
  /** Сколько покупателей приходит в одну точку за день */
  customers: [number, number]
  /** Доступны ли правила автоматизации */
  automation: boolean
  /** Сколько точек можно иметь */
  maxStores: number
  description: string
}

export const STAGE_ORDER: StageId[] = ['stall', 'shop', 'chain']

export const STAGES: Record<StageId, StageConfig> = {
  stall: {
    id: 'stall',
    name: 'Ларёк',
    emoji: '🏪',
    capacity: 40,
    rentPerDay: 30,
    customers: [6, 12],
    automation: false,
    maxStores: 1,
    description: '3 товара, до 40 штук каждого, всё заказываете вручную.',
  },
  shop: {
    id: 'shop',
    name: 'Магазин',
    emoji: '🏬',
    capacity: 150,
    rentPerDay: 120,
    customers: [18, 30],
    automation: true,
    maxStores: 1,
    description: '6 товаров, склад до 150 штук, больше покупателей, правила автозаказа.',
  },
  chain: {
    id: 'chain',
    name: 'Торговая сеть',
    emoji: '🏙️',
    capacity: 150,
    rentPerDay: 120,
    customers: [18, 30],
    automation: true,
    maxStores: 4,
    description: '8 товаров, до 4 магазинов со своими остатками и историей, отчёты по каждой точке.',
  },
}

/** Условия перехода на следующий этап. Цена перехода списывается из кассы. */
export const UPGRADE = {
  shop: { cost: 3000, minSoldUnits: 150, minDay: 5 },
  chain: { cost: 6000, minSoldUnits: 1200, minResult: 8000 },
} as const

/** Цена открытия каждого следующего магазина сети */
export const NEW_STORE_COST = 9000

export const START_CASH = 600

export const STORE_NAMES = ['Центральный', 'У вокзала', 'Спальный район', 'Торговый центр']

export function productsForStage(stage: StageId): Product[] {
  const level = STAGE_ORDER.indexOf(stage)
  return PRODUCTS.filter((p) => STAGE_ORDER.indexOf(p.stage) <= level)
}

export function formatMoney(value: number): string {
  return `${value < 0 ? '−' : ''}${Math.abs(Math.round(value)).toLocaleString('ru-RU')} ₽`
}
