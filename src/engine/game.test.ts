import { describe, expect, it } from 'vitest'
import { PRODUCT_BY_ID, STAGES, UPGRADE } from './catalog'
import {
  baseForecast,
  buy,
  createGame,
  expand,
  forecastFor,
  nextStep,
  resetAdaptation,
  saveRule,
  setPrice,
  simulateDays,
  withdraw,
  type ActionResult,
} from './game'
import { periodReport, reconcile } from './reports'
import type { GameState, Rule } from './types'

function ok(result: ActionResult): GameState {
  expect(result.error).toBeUndefined()
  return result.state
}

/** Простая стратегия: держать запас, развиваться, как только можно, и включить автозаказ */
function playUntilChain(seed: number, maxDays = 200): GameState {
  let s = createGame(seed)
  for (let day = 0; day < maxDays && s.stores.length < 2; day++) {
    for (const store of s.stores) {
      for (const productId of Object.keys(store.inventory)) {
        const need = Math.min(15, STAGES[s.stage].capacity) - store.inventory[productId]
        if (need > 0 && need * PRODUCT_BY_ID[productId].cost <= s.cash) s = ok(buy(s, store.id, productId, need))
      }
    }
    if (nextStep(s)?.ready) s = ok(expand(s))
    if (s.stage !== 'stall' && s.rules.length === 0) s = ok(saveRule(s, autoRule()))
    s = ok(simulateDays(s, 1))
  }
  return s
}

function autoRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: 'r1',
    name: 'Пополнение',
    enabled: true,
    storeId: 'all',
    productId: 'all',
    trigger: { kind: 'forecast_days', days: 2 },
    order: { kind: 'cover_days', days: 4 },
    ...overrides,
  }
}

describe('поставки и продажи', () => {
  it('поставка увеличивает запас и уменьшает деньги', () => {
    const s0 = createGame(1)
    const s1 = ok(buy(s0, 's1', 'water', 10))
    expect(s1.stores[0].inventory.water).toBe(10)
    expect(s1.cash).toBe(s0.cash - 10 * PRODUCT_BY_ID.water.cost)
    const op = s1.ops.at(-1)!
    expect(op).toMatchObject({ type: 'purchase', amount: -200, cashBefore: s0.cash, cashAfter: s1.cash })
    expect(op.lines[0]).toMatchObject({ productId: 'water', qty: 10, stockBefore: 0, stockAfter: 10 })
  })

  it('продажа уменьшает запас и увеличивает деньги, а без товара продажи нет', () => {
    let s = ok(buy(createGame(2), 's1', 'water', 5))
    s = ok(simulateDays(s, 3))
    const sales = s.ops.filter((op) => op.type === 'sale')
    expect(sales.length).toBeGreaterThan(0)
    for (const op of sales) {
      expect(op.amount).toBe(op.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0))
      for (const l of op.lines) expect(l.stockAfter).toBe(l.stockBefore - l.qty)
    }
    // Воду продали не больше, чем завезли; кофе и снеки не завозили — их не продали ни разу
    const soldWater = sales.flatMap((op) => op.lines).filter((l) => l.productId === 'water').reduce((n, l) => n + l.qty, 0)
    expect(soldWater).toBeLessThanOrEqual(5)
    expect(sales.flatMap((op) => op.lines).some((l) => l.productId !== 'water')).toBe(false)
    expect(s.ops.some((op) => op.type === 'stockout')).toBe(true)
    expect(Object.values(s.stores[0].inventory).every((v) => v >= 0)).toBe(true)
  })

  it('без денег заказ не проходит и ничего не меняет', () => {
    const s0 = createGame(3)
    const result = buy(s0, 's1', 'coffee', 40)
    expect(result.error).toMatch(/Не хватает денег/)
    expect(result.state).toBe(s0)
    expect(s0.ops).toHaveLength(0)
  })

  it('нельзя заказать больше вместимости склада', () => {
    const s0 = { ...createGame(4), cash: 100000, startCash: 100000 }
    expect(buy(s0, 's1', 'water', STAGES.stall.capacity + 1).error).toMatch(/помещается/)
  })
})

describe('деньги игрока', () => {
  it('забранное себе учитывается отдельно и не уменьшает результат бизнеса', () => {
    let s = ok(buy(createGame(5), 's1', 'snack', 10))
    s = ok(simulateDays(s, 5))
    const resultBefore = periodReport(s, { fromDay: 0, toDay: s.day, storeId: 'all' }).result
    const cashBefore = s.cash
    s = ok(withdraw(s, 100))
    expect(s.ownerWallet).toBe(100)
    expect(s.cash).toBe(cashBefore - 100)
    const report = periodReport(s, { fromDay: 0, toDay: s.day, storeId: 'all' })
    expect(report.result).toBe(resultBefore)
    expect(report.withdrawals).toBe(100)
    expect(report.balanced).toBe(true)
    expect(withdraw(s, s.cash + 1).error).toBeDefined()
  })
})

describe('развитие, автоматизация и большой поток операций', () => {
  it('простая стратегия доходит до сети, и все итоги сходятся с журналом', () => {
    const s = playUntilChain(42)
    expect(s.stage).toBe('chain')
    expect(s.stores).toHaveLength(2)
    expect(s.day).toBeLessThan(120)

    const big = ok(simulateDays(s, 60))
    expect(big.ops.length).toBeGreaterThan(3000)
    for (const check of reconcile(big)) expect(check, check.label).toMatchObject({ ok: true })

    const report = periodReport(big, { fromDay: 0, toDay: big.day, storeId: 'all' })
    expect(report.cashEnd).toBe(big.cash)
    expect(report.balanced).toBe(true)
    // Отчёты по точкам в сумме дают отчёт по всей сети
    const perStore = big.stores.map((st) => periodReport(big, { fromDay: 0, toDay: big.day, storeId: st.id }))
    expect(perStore.reduce((sum, r) => sum + r.revenue, 0)).toBe(report.revenue)
    expect(perStore.reduce((sum, r) => sum + r.result, 0)).toBe(report.result)
  })

  it('автоматизация срабатывает, пишет правило и причину, а без денег — сокращает или пропускает заказ', () => {
    let s: GameState = createGame(7)
    s = { ...s, stage: 'shop', cash: 50000, startCash: 50000 }
    s = ok(saveRule(s, autoRule({ trigger: { kind: 'below', units: 3 }, order: { kind: 'fixed', units: 20 } })))
    s = ok(simulateDays(s, 2))
    const autoOps = s.ops.filter((op) => op.source === 'auto')
    expect(autoOps.length).toBeGreaterThan(0)
    expect(autoOps.every((op) => op.ruleId === 'r1' && op.note.includes('Пополнение'))).toBe(true)

    // Почти пустая касса: правило не может заказать и честно это записывает
    const broke = ok(simulateDays({ ...s, cash: 0, startCash: s.startCash - s.cash }, 1))
    const failed = broke.ops.filter((op) => op.day === broke.day && op.type === 'order_failed')
    const bought = broke.ops.filter((op) => op.day === broke.day && op.type === 'purchase')
    expect(failed.length + bought.length).toBeGreaterThan(0)
    expect(broke.feed.some((f) => f.kind === 'auto')).toBe(true)
  })

  it('автоматизация недоступна в ларьке', () => {
    expect(saveRule(createGame(8), autoRule()).error).toMatch(/после переезда/)
  })

  it('переход на этап требует условий и списывает деньги', () => {
    const s0 = createGame(9)
    expect(expand(s0).error).toBeDefined()
    const rich = { ...s0, day: UPGRADE.shop.minDay, soldUnits: UPGRADE.shop.minSoldUnits, cash: 5000, startCash: 5000 }
    const s1 = ok(expand(rich))
    expect(s1.stage).toBe('shop')
    expect(s1.cash).toBe(5000 - UPGRADE.shop.cost)
    expect(Object.keys(s1.stores[0].inventory)).toContain('milk')
  })
})

describe('адаптация', () => {
  it('прогноз учится на продажах, влияет только на будущее и сбрасывается', () => {
    let s = createGame(11)
    for (const id of ['water', 'coffee', 'snack']) s = ok(buy(s, 's1', id, 6))
    s = ok(simulateDays(s, 20))
    const learned = forecastFor(s, 's1', 'water')
    expect(learned).not.toBe(baseForecast('stall', 'water'))
    expect(s.adaptation.history.length).toBe(20 * 3)

    const opsSnapshot = JSON.stringify(s.ops)
    const reset = ok(resetAdaptation(s))
    expect(forecastFor(reset, 's1', 'water')).toBe(baseForecast('stall', 'water'))
    expect(reset.adaptation.history).toHaveLength(0)
    expect(JSON.stringify(reset.ops)).toBe(opsSnapshot)
  })

  it('прогноз выявляет настоящий спрос района', () => {
    let s: GameState = { ...createGame(13), stage: 'shop', cash: 200000, startCash: 200000 }
    s = ok(saveRule(s, autoRule()))
    s = ok(simulateDays(s, 60))
    const store = s.stores[0]
    for (const productId of Object.keys(store.inventory)) {
      const learned = forecastFor(s, store.id, productId)
      // Настоящий средний спрос района = ожидаемый спрос магазина × скрытый вкус района
      const truth = baseForecast('shop', productId) * store.taste[productId]
      expect(Math.abs(learned - truth) / truth).toBeLessThan(0.4)
    }
  })
})

describe('цены', () => {
  it('смена цены записывается в журнал без движения денег', () => {
    const s = ok(setPrice(createGame(12), 's1', 'coffee', 100))
    expect(s.stores[0].prices.coffee).toBe(100)
    expect(s.ops.at(-1)).toMatchObject({ type: 'price_change', amount: 0 })
    expect(setPrice(s, 's1', 'coffee', 0).error).toBeDefined()
  })
})
