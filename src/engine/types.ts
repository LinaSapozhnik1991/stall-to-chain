export type StageId = 'stall' | 'shop' | 'chain'

export type OpType =
  | 'purchase' // поставка: запас растёт, деньги уменьшаются
  | 'sale' // продажа: запас уменьшается, деньги растут
  | 'stockout' // покупатель не нашёл товар: ни денег, ни запаса не меняет
  | 'order_failed' // автозаказ не прошёл: не хватило денег
  | 'rent' // аренда точки за день
  | 'upgrade' // переход на новый этап
  | 'open_store' // открытие нового магазина сети
  | 'withdrawal' // игрок забрал деньги себе
  | 'price_change' // смена розничной цены

export type OpSource = 'player' | 'customer' | 'auto' | 'system'

export interface OpLine {
  productId: string
  qty: number
  unitPrice: number
  stockBefore: number
  stockAfter: number
}

export interface Operation {
  id: number
  day: number
  type: OpType
  storeId: string
  source: OpSource
  ruleId?: string
  lines: OpLine[]
  /** Изменение денег магазина: + приход, − расход */
  amount: number
  cashBefore: number
  cashAfter: number
  note: string
}

export interface Store {
  id: string
  name: string
  openedDay: number
  inventory: Record<string, number>
  prices: Record<string, number>
  /** Скрытые вкусы района: настоящий спрос отличается от ожиданий, и адаптация его «узнаёт» */
  taste: Record<string, number>
}

export interface Rule {
  id: string
  name: string
  enabled: boolean
  storeId: string | 'all'
  productId: string | 'all'
  /** Когда срабатывает: остаток ≤ числа штук, или остаток меньше прогноза на N дней */
  trigger: { kind: 'below'; units: number } | { kind: 'forecast_days'; days: number }
  /** Сколько заказать: фиксированно или до запаса на N дней по прогнозу */
  order: { kind: 'fixed'; units: number } | { kind: 'cover_days'; days: number }
}

export interface ForecastPoint {
  day: number
  storeId: string
  productId: string
  demand: number
  before: number
  after: number
}

export interface Adaptation {
  /** Скорость обучения прогноза (0..1): насколько сильно последний день сдвигает прогноз */
  alpha: number
  /** Прогноз спроса, шт/день: storeId → productId → значение */
  forecast: Record<string, Record<string, number>>
  /** Сколько дней данных учтено в прогнозе */
  learnedDays: Record<string, number>
  history: ForecastPoint[]
}

export interface FeedEvent {
  id: number
  day: number
  kind: 'auto' | 'stockout' | 'stage' | 'adaptation' | 'money' | 'info'
  text: string
}

export interface GameState {
  version: 1
  rngState: number
  day: number
  stage: StageId
  startCash: number
  cash: number
  /** Деньги, которые игрок забрал себе. Хранятся отдельно от денег магазина. */
  ownerWallet: number
  stores: Store[]
  rules: Rule[]
  ops: Operation[]
  nextOpId: number
  adaptation: Adaptation
  feed: FeedEvent[]
  nextFeedId: number
  soldUnits: number
}
