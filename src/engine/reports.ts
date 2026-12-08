import { PRODUCT_BY_ID } from './catalog'
import type { GameState, Operation } from './types'

export interface PeriodFilter {
  fromDay: number
  toDay: number
  storeId: string | 'all'
}

export interface PeriodReport {
  revenue: number
  purchases: number
  rent: number
  expansion: number
  /** Результат за период = выручка − закупки − аренда − расширение */
  result: number
  withdrawals: number
  /** Себестоимость проданного по закупочным ценам и наценка — для понимания, сколько приносит сам товар */
  costOfSold: number
  margin: number
  unitsSold: number
  unitsLost: number
  receipts: number
  cashStart: number
  cashEnd: number
  /** Сходится ли: деньги на начало + результат − забрано себе = деньги на конец */
  balanced: boolean
}

function inPeriod(op: Operation, f: PeriodFilter) {
  return op.day >= f.fromDay && op.day <= f.toDay && (f.storeId === 'all' || op.storeId === f.storeId)
}

export function periodReport(state: GameState, filter: PeriodFilter): PeriodReport {
  const r: PeriodReport = {
    revenue: 0,
    purchases: 0,
    rent: 0,
    expansion: 0,
    result: 0,
    withdrawals: 0,
    costOfSold: 0,
    margin: 0,
    unitsSold: 0,
    unitsLost: 0,
    receipts: 0,
    cashStart: state.startCash,
    cashEnd: 0,
    balanced: true,
  }
  let periodCashChange = 0
  for (const op of state.ops) {
    const matchesStore = filter.storeId === 'all' || op.storeId === filter.storeId
    if (op.day < filter.fromDay && matchesStore) r.cashStart += op.amount
    if (!inPeriod(op, filter)) continue
    periodCashChange += op.amount
    switch (op.type) {
      case 'sale':
        r.revenue += op.amount
        r.receipts++
        for (const l of op.lines) {
          r.unitsSold += l.qty
          r.costOfSold += l.qty * PRODUCT_BY_ID[l.productId].cost
        }
        break
      case 'purchase':
        r.purchases += -op.amount
        break
      case 'rent':
        r.rent += -op.amount
        break
      case 'upgrade':
      case 'open_store':
        r.expansion += -op.amount
        break
      case 'withdrawal':
        r.withdrawals += -op.amount
        break
      case 'stockout':
        for (const l of op.lines) r.unitsLost += l.qty
        break
    }
  }
  if (filter.storeId !== 'all') r.cashStart -= state.startCash
  r.result = r.revenue - r.purchases - r.rent - r.expansion
  r.margin = r.revenue - r.costOfSold
  r.cashEnd = r.cashStart + periodCashChange
  r.balanced = r.cashStart + r.result - r.withdrawals === r.cashEnd
  return r
}

export interface Check {
  label: string
  explain: string
  expected: string
  actual: string
  ok: boolean
}

/** Сверка: всё, что хранится в состоянии игры, пересчитывается заново из журнала операций. */
export function reconcile(state: GameState): Check[] {
  const checks: Check[] = []
  const fmt = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} ₽`

  const cashFromOps = state.ops.reduce((sum, op) => sum + op.amount, state.startCash)
  checks.push({
    label: 'Деньги магазина',
    explain: 'Стартовый капитал + сумма всех операций',
    expected: fmt(cashFromOps),
    actual: fmt(state.cash),
    ok: cashFromOps === state.cash,
  })

  let broken = 0
  let prev = state.startCash
  for (const op of state.ops) {
    if (op.cashBefore !== prev || op.cashAfter !== op.cashBefore + op.amount) broken++
    prev = op.cashAfter
  }
  checks.push({
    label: 'Цепочка операций',
    explain: '«Деньги после» каждой операции = «деньги до» следующей',
    expected: '0 разрывов',
    actual: `${broken} разрывов`,
    ok: broken === 0,
  })

  const withdrawn = state.ops.filter((op) => op.type === 'withdrawal').reduce((sum, op) => sum - op.amount, 0)
  checks.push({
    label: 'Забрано себе',
    explain: 'Сумма операций «вывод денег» = ваш кошелёк',
    expected: fmt(withdrawn),
    actual: fmt(state.ownerWallet),
    ok: withdrawn === state.ownerWallet,
  })

  let stockMismatches = 0
  let stockPositions = 0
  for (const store of state.stores) {
    const fromOps: Record<string, number> = {}
    for (const op of state.ops) {
      if (op.storeId !== store.id) continue
      for (const l of op.lines) {
        const delta = op.type === 'purchase' ? l.qty : op.type === 'sale' ? -l.qty : 0
        fromOps[l.productId] = (fromOps[l.productId] ?? 0) + delta
        if (l.stockAfter - l.stockBefore !== delta) stockMismatches++
      }
    }
    for (const productId of Object.keys(store.inventory)) {
      stockPositions++
      if ((fromOps[productId] ?? 0) !== store.inventory[productId]) stockMismatches++
    }
  }
  checks.push({
    label: 'Остатки товаров',
    explain: 'Поставки − продажи по каждому товару в каждой точке = остаток на складе',
    expected: `${stockPositions} позиций сходятся`,
    actual: `${stockPositions - Math.min(stockMismatches, stockPositions)} сходятся, расхождений: ${stockMismatches}`,
    ok: stockMismatches === 0,
  })

  const soldFromOps = state.ops
    .filter((op) => op.type === 'sale')
    .reduce((sum, op) => sum + op.lines.reduce((s, l) => s + l.qty, 0), 0)
  checks.push({
    label: 'Продано, шт',
    explain: 'Сумма штук во всех чеках = счётчик для условий развития',
    expected: soldFromOps.toLocaleString('ru-RU'),
    actual: state.soldUnits.toLocaleString('ru-RU'),
    ok: soldFromOps === state.soldUnits,
  })

  const negative = state.stores.flatMap((s) => Object.values(s.inventory)).filter((v) => v < 0).length
  checks.push({
    label: 'Нет отрицательных остатков',
    explain: 'Нельзя продать товар, которого нет',
    expected: '0',
    actual: String(negative),
    ok: negative === 0,
  })
  return checks
}

export const OP_TYPE_LABELS: Record<Operation['type'], string> = {
  purchase: 'Поставка',
  sale: 'Продажа',
  stockout: 'Нет товара',
  order_failed: 'Заказ не прошёл',
  rent: 'Аренда',
  upgrade: 'Переход на этап',
  open_store: 'Новый магазин',
  withdrawal: 'Забрано себе',
  price_change: 'Смена цены',
}

export const SOURCE_LABELS: Record<Operation['source'], string> = {
  player: 'Игрок',
  customer: 'Покупатель',
  auto: 'Автоматизация',
  system: 'Система',
}
