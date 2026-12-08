import {
  NEW_STORE_COST,
  PRODUCT_BY_ID,
  STAGES,
  STAGE_ORDER,
  START_CASH,
  STORE_NAMES,
  UPGRADE,
  formatMoney,
  productsForStage,
} from './catalog'
import { nextRandom, randomInt } from './rng'
import type { GameState, OpLine, OpSource, OpType, Rule, StageId, Store } from './types'

export interface ActionResult {
  state: GameState
  error?: string
}

const HISTORY_LIMIT = 4000
const FEED_LIMIT = 120
/** Вероятность покупки товара одним покупателем при популярности 1 и обычной цене */
const BUY_CHANCE = 0.35
/** Средний размер покупки одного товара (1 шт — 60 %, 2 — 30 %, 3 — 10 %) */
const AVG_QTY = 1.5
/** Насколько спрос чувствителен к цене: при цене ×2 спрос падает примерно в 2,8 раза */
const PRICE_ELASTICITY = 1.5
export const DEFAULT_ALPHA = 0.3

// ---------- создание игры ----------

export function createGame(seed = Date.now()): GameState {
  const state: GameState = {
    version: 1,
    rngState: seed | 0,
    day: 0,
    stage: 'stall',
    startCash: START_CASH,
    cash: START_CASH,
    ownerWallet: 0,
    stores: [],
    rules: [],
    ops: [],
    nextOpId: 1,
    adaptation: { alpha: DEFAULT_ALPHA, forecast: {}, learnedDays: {}, history: [] },
    feed: [],
    nextFeedId: 1,
    soldUnits: 0,
  }
  addStore(state, 0)
  pushFeed(state, 'info', 'Вы открыли ларёк. Закажите товар у поставщика и начните первый день.')
  return state
}

/** Копия состояния, которую действия могут менять. Операции не копируются по одной: они неизменяемы. */
function draft(state: GameState): GameState {
  return {
    ...state,
    stores: state.stores.map((s) => ({
      ...s,
      inventory: { ...s.inventory },
      prices: { ...s.prices },
      taste: { ...s.taste },
    })),
    rules: state.rules.map((r) => ({ ...r })),
    ops: state.ops.slice(),
    feed: state.feed.slice(),
    adaptation: {
      ...state.adaptation,
      forecast: Object.fromEntries(
        Object.entries(state.adaptation.forecast).map(([k, v]) => [k, { ...v }]),
      ),
      learnedDays: { ...state.adaptation.learnedDays },
      history: state.adaptation.history.slice(),
    },
  }
}

function addStore(state: GameState, index: number): Store {
  const store: Store = {
    id: `s${index + 1}`,
    name: STORE_NAMES[index] ?? `Магазин ${index + 1}`,
    openedDay: state.day,
    inventory: {},
    prices: {},
    taste: {},
  }
  state.stores.push(store)
  state.adaptation.forecast[store.id] = {}
  state.adaptation.learnedDays[store.id] = 0
  stockAssortment(state, store)
  return store
}

/** Добавляет в точку товары, доступные на текущем этапе */
function stockAssortment(state: GameState, store: Store) {
  for (const product of productsForStage(state.stage)) {
    if (store.inventory[product.id] !== undefined) continue
    store.inventory[product.id] = 0
    store.prices[product.id] = product.price
    // Вкусы района: от 0,5 до 1,8 от ожидаемого спроса. Игрок их не видит, их выявляет адаптация.
    store.taste[product.id] = Math.round((0.5 + nextRandom(state) * 1.3) * 100) / 100
    state.adaptation.forecast[store.id][product.id] = baseForecast(state.stage, product.id)
  }
}

// ---------- спрос ----------

/** Ожидаемый спрос в штуках в день без знания вкусов района: стартовое значение прогноза */
export function baseForecast(stage: StageId, productId: string): number {
  const [min, max] = STAGES[stage].customers
  const product = PRODUCT_BY_ID[productId]
  const value = ((min + max) / 2) * Math.min(1, product.popularity * BUY_CHANCE) * AVG_QTY
  return Math.round(value * 100) / 100
}

function priceFactor(productId: string, price: number): number {
  const ratio = PRODUCT_BY_ID[productId].price / Math.max(1, price)
  return Math.min(2, Math.max(0.15, ratio ** PRICE_ELASTICITY))
}

export function forecastFor(state: GameState, storeId: string, productId: string): number {
  return state.adaptation.forecast[storeId]?.[productId] ?? baseForecast(state.stage, productId)
}

// ---------- журнал ----------

function record(
  state: GameState,
  op: {
    type: OpType
    storeId: string
    source: OpSource
    lines?: OpLine[]
    amount?: number
    ruleId?: string
    note: string
  },
) {
  const amount = op.amount ?? 0
  const cashBefore = state.cash
  state.cash = cashBefore + amount
  state.ops.push({
    id: state.nextOpId++,
    day: state.day,
    type: op.type,
    storeId: op.storeId,
    source: op.source,
    ruleId: op.ruleId,
    lines: op.lines ?? [],
    amount,
    cashBefore,
    cashAfter: state.cash,
    note: op.note,
  })
}

function pushFeed(state: GameState, kind: GameState['feed'][number]['kind'], text: string) {
  state.feed.push({ id: state.nextFeedId++, day: state.day, kind, text })
  if (state.feed.length > FEED_LIMIT) state.feed.splice(0, state.feed.length - FEED_LIMIT)
}

function findStore(state: GameState, storeId: string): Store {
  const store = state.stores.find((s) => s.id === storeId)
  if (!store) throw new Error(`Unknown store ${storeId}`)
  return store
}

// ---------- действия игрока ----------

/** Заказ у поставщика. Поставка приходит сразу: запас растёт, деньги уменьшаются. */
export function buy(state: GameState, storeId: string, productId: string, qty: number): ActionResult {
  const next = draft(state)
  const error = purchase(next, storeId, productId, qty, 'player')
  return error ? { state, error } : { state: next }
}

function purchase(
  state: GameState,
  storeId: string,
  productId: string,
  qty: number,
  source: OpSource,
  rule?: Rule,
  note?: string,
): string | undefined {
  const store = findStore(state, storeId)
  const product = PRODUCT_BY_ID[productId]
  if (!Number.isInteger(qty) || qty <= 0) return 'Количество должно быть целым числом больше нуля.'
  if (store.inventory[productId] === undefined) return `${product.name} ещё не продаётся на этом этапе.`
  const stock = store.inventory[productId]
  const capacity = STAGES[state.stage].capacity
  if (stock + qty > capacity) {
    return `На складе помещается до ${capacity} шт. Сейчас ${stock}, можно заказать ещё ${capacity - stock}.`
  }
  const total = qty * product.cost
  if (total > state.cash) {
    return `Не хватает денег: заказ стоит ${formatMoney(total)}, в кассе ${formatMoney(state.cash)}. Заказ не оформлен — ни деньги, ни остатки не изменились.`
  }
  store.inventory[productId] = stock + qty
  record(state, {
    type: 'purchase',
    storeId,
    source,
    ruleId: rule?.id,
    amount: -total,
    lines: [{ productId, qty, unitPrice: product.cost, stockBefore: stock, stockAfter: stock + qty }],
    note: note ?? `Поставка: ${product.name} × ${qty}`,
  })
  return undefined
}

export function setPrice(state: GameState, storeId: string, productId: string, price: number): ActionResult {
  const product = PRODUCT_BY_ID[productId]
  if (!Number.isInteger(price) || price < 1) return { state, error: 'Цена должна быть целым числом от 1 ₽.' }
  if (price > product.cost * 5) return { state, error: `Слишком высокая цена: максимум ${formatMoney(product.cost * 5)}.` }
  const next = draft(state)
  const store = findStore(next, storeId)
  const old = store.prices[productId]
  if (old === price) return { state }
  store.prices[productId] = price
  const stock = store.inventory[productId]
  record(next, {
    type: 'price_change',
    storeId,
    source: 'player',
    lines: [{ productId, qty: 0, unitPrice: price, stockBefore: stock, stockAfter: stock }],
    note: `Цена «${product.name}»: ${formatMoney(old)} → ${formatMoney(price)}`,
  })
  return { state: next }
}

/** Игрок забирает деньги себе. Это не расход магазина, а вывод прибыли: учитывается отдельно. */
export function withdraw(state: GameState, amount: number, storeId?: string): ActionResult {
  if (!Number.isInteger(amount) || amount <= 0) return { state, error: 'Сумма должна быть целым числом больше нуля.' }
  if (amount > state.cash) return { state, error: `В кассе только ${formatMoney(state.cash)}.` }
  const next = draft(state)
  next.ownerWallet += amount
  record(next, {
    type: 'withdrawal',
    storeId: storeId ?? next.stores[0].id,
    source: 'player',
    amount: -amount,
    note: `Вы забрали себе ${formatMoney(amount)}`,
  })
  pushFeed(next, 'money', `Вы забрали себе ${formatMoney(amount)}. Это ваши деньги, они не участвуют в обороте.`)
  return { state: next }
}

// ---------- развитие ----------

export interface Requirement {
  label: string
  current: number
  target: number
  ok: boolean
  money?: boolean
}

export interface NextStep {
  title: string
  action: 'upgrade_shop' | 'open_chain' | 'open_store'
  cost: number
  requirements: Requirement[]
  unlocks: string[]
  ready: boolean
}

export function nextStep(state: GameState): NextStep | null {
  const result = businessResult(state)
  if (state.stage === 'stall') {
    const req: Requirement[] = [
      { label: 'Прошло дней', current: state.day, target: UPGRADE.shop.minDay, ok: state.day >= UPGRADE.shop.minDay },
      { label: 'Продано товаров, шт', current: state.soldUnits, target: UPGRADE.shop.minSoldUnits, ok: state.soldUnits >= UPGRADE.shop.minSoldUnits },
      { label: 'Деньги в кассе на переезд', current: state.cash, target: UPGRADE.shop.cost, ok: state.cash >= UPGRADE.shop.cost, money: true },
    ]
    return {
      title: 'Переехать в магазин',
      action: 'upgrade_shop',
      cost: UPGRADE.shop.cost,
      requirements: req,
      unlocks: ['Хлеб, молоко и фрукты', 'Склад до 150 шт каждого товара', '18–30 покупателей в день вместо 6–12', 'Правила автозаказа', 'Аренда вырастет до 120 ₽ в день'],
      ready: req.every((r) => r.ok),
    }
  }
  if (state.stage === 'shop') {
    const req: Requirement[] = [
      { label: 'Продано товаров, шт', current: state.soldUnits, target: UPGRADE.chain.minSoldUnits, ok: state.soldUnits >= UPGRADE.chain.minSoldUnits },
      { label: 'Результат бизнеса за всё время', current: result, target: UPGRADE.chain.minResult, ok: result >= UPGRADE.chain.minResult, money: true },
      { label: 'Деньги в кассе на второй магазин', current: state.cash, target: UPGRADE.chain.cost, ok: state.cash >= UPGRADE.chain.cost, money: true },
    ]
    return {
      title: 'Открыть второй магазин и стать сетью',
      action: 'open_chain',
      cost: UPGRADE.chain.cost,
      requirements: req,
      unlocks: ['Сыр и бытовая химия', 'До 4 магазинов, у каждого свои остатки, цены и история', 'Отчёты и сверка по каждой точке', 'Правила автозаказа для отдельных магазинов'],
      ready: req.every((r) => r.ok),
    }
  }
  if (state.stores.length < STAGES.chain.maxStores) {
    const req: Requirement[] = [
      { label: 'Деньги в кассе на новую точку', current: state.cash, target: NEW_STORE_COST, ok: state.cash >= NEW_STORE_COST, money: true },
    ]
    return {
      title: `Открыть магазин «${STORE_NAMES[state.stores.length]}»`,
      action: 'open_store',
      cost: NEW_STORE_COST,
      requirements: req,
      unlocks: ['Ещё 18–30 покупателей в день', 'Свой район со своими вкусами — прогноз спроса начнёт учиться с нуля', 'Ещё одна аренда 120 ₽ в день'],
      ready: req.every((r) => r.ok),
    }
  }
  return null
}

export function expand(state: GameState): ActionResult {
  const step = nextStep(state)
  if (!step) return { state, error: 'Сеть уже максимального размера.' }
  if (!step.ready) return { state, error: 'Не все условия выполнены.' }
  const next = draft(state)
  if (step.action === 'upgrade_shop') {
    record(next, { type: 'upgrade', storeId: next.stores[0].id, source: 'player', amount: -step.cost, note: 'Переезд из ларька в магазин' })
    next.stage = 'shop'
    stockAssortment(next, next.stores[0])
    pushFeed(next, 'stage', '🏬 Теперь у вас магазин: новые товары, больше покупателей и правила автозаказа.')
  } else {
    const index = next.stores.length
    if (step.action === 'open_chain') {
      next.stage = 'chain'
      for (const store of next.stores) stockAssortment(next, store)
    }
    const store = addStore(next, index)
    record(next, { type: 'open_store', storeId: store.id, source: 'player', amount: -step.cost, note: `Открытие магазина «${store.name}»` })
    pushFeed(
      next,
      'stage',
      step.action === 'open_chain'
        ? `🏙️ Вы — торговая сеть! Открыт магазин «${store.name}». Закажите в него товар.`
        : `🏙️ Открыт магазин «${store.name}». Закажите в него товар.`,
    )
  }
  return { state: next }
}

// ---------- правила автоматизации ----------

export function saveRule(state: GameState, rule: Rule): ActionResult {
  if (!STAGES[state.stage].automation) return { state, error: 'Автоматизация откроется после переезда в магазин.' }
  if (!rule.name.trim()) return { state, error: 'Дайте правилу название.' }
  const next = draft(state)
  const index = next.rules.findIndex((r) => r.id === rule.id)
  if (index >= 0) next.rules[index] = { ...rule }
  else next.rules.push({ ...rule })
  return { state: next }
}

export function deleteRule(state: GameState, ruleId: string): ActionResult {
  const next = draft(state)
  next.rules = next.rules.filter((r) => r.id !== ruleId)
  return { state: next }
}

function ruleMatches(rule: Rule, storeId: string, productId: string) {
  return rule.enabled && (rule.storeId === 'all' || rule.storeId === storeId) && (rule.productId === 'all' || rule.productId === productId)
}

/** Правила проверяются в конце дня. На один товар в точке срабатывает первое подходящее правило. */
function runAutomation(state: GameState) {
  if (!STAGES[state.stage].automation) return
  const capacity = STAGES[state.stage].capacity
  for (const store of state.stores) {
    for (const productId of Object.keys(store.inventory)) {
      const rule = state.rules.find((r) => ruleMatches(r, store.id, productId))
      if (!rule) continue
      const stock = store.inventory[productId]
      const forecast = forecastFor(state, store.id, productId)
      const threshold = rule.trigger.kind === 'below' ? rule.trigger.units : Math.ceil(forecast * rule.trigger.days)
      if (stock > threshold) continue

      const wanted = rule.order.kind === 'fixed' ? rule.order.units : Math.ceil(forecast * rule.order.days) - stock
      const qty = Math.min(wanted, capacity - stock)
      if (qty <= 0) continue

      const product = PRODUCT_BY_ID[productId]
      const why = rule.trigger.kind === 'below' ? `остаток ${stock} ≤ ${threshold}` : `остаток ${stock} ≤ прогноз ${forecast.toFixed(1)} шт/день × ${rule.trigger.days} дн. = ${threshold}`
      const affordable = Math.max(0, Math.floor(state.cash / product.cost))
      if (affordable === 0) {
        record(state, {
          type: 'order_failed',
          storeId: store.id,
          source: 'auto',
          ruleId: rule.id,
          lines: [{ productId, qty, unitPrice: product.cost, stockBefore: stock, stockAfter: stock }],
          note: `Правило «${rule.name}»: ${why}, но в кассе ${formatMoney(state.cash)} — не хватает даже на 1 шт. Заказ не оформлен.`,
        })
        pushFeed(state, 'auto', `⚠️ ${store.name}: правило «${rule.name}» не смогло заказать «${product.name}» — нет денег.`)
        continue
      }
      const bought = Math.min(qty, affordable)
      const partial = bought < qty ? ` Заказано ${bought} из ${qty}: на остальное не хватило денег.` : ''
      const cashBefore = state.cash
      purchase(state, store.id, productId, bought, 'auto', rule, `Правило «${rule.name}»: ${why} → заказ ${bought} шт.${partial}`)
      pushFeed(
        state,
        'auto',
        `🤖 ${store.name}: «${rule.name}» заказало ${product.emoji} ${product.name} × ${bought}. Остаток ${stock} → ${stock + bought}, деньги ${formatMoney(cashBefore)} → ${formatMoney(state.cash)}.${partial}`,
      )
    }
  }
}

// ---------- адаптация ----------

/** Прогноз спроса учится на каждом прошедшем дне: экспоненциальное сглаживание
 *  прогноз = прогноз + α × (фактический спрос − прогноз). Фактический спрос — проданное плюс то,
 *  что покупатели хотели, но не нашли. Прошлые операции не меняются: прогноз влияет только на
 *  будущие автозаказы и подсказки. */
function learn(state: GameState, demand: Record<string, Record<string, number>>) {
  const { alpha } = state.adaptation
  let biggest: { store: Store; productId: string; before: number; after: number } | null = null
  for (const store of state.stores) {
    for (const productId of Object.keys(store.inventory)) {
      const actual = demand[store.id]?.[productId] ?? 0
      const before = forecastFor(state, store.id, productId)
      const after = Math.round((before + alpha * (actual - before)) * 100) / 100
      state.adaptation.forecast[store.id][productId] = after
      state.adaptation.history.push({ day: state.day, storeId: store.id, productId, demand: actual, before, after })
      const change = Math.abs(after - before) / Math.max(before, 1)
      if (change >= 0.2 && (!biggest || change > Math.abs(biggest.after - biggest.before) / Math.max(biggest.before, 1))) {
        biggest = { store, productId, before, after }
      }
    }
    state.adaptation.learnedDays[store.id] = (state.adaptation.learnedDays[store.id] ?? 0) + 1
  }
  if (state.adaptation.history.length > HISTORY_LIMIT) {
    state.adaptation.history.splice(0, state.adaptation.history.length - HISTORY_LIMIT)
  }
  if (biggest) {
    const p = PRODUCT_BY_ID[biggest.productId]
    const arrow = biggest.after > biggest.before ? '↑' : '↓'
    pushFeed(state, 'adaptation', `📈 ${biggest.store.name}: прогноз «${p.name}» ${arrow} ${biggest.before.toFixed(1)} → ${biggest.after.toFixed(1)} шт/день.`)
  }
}

export function setAlpha(state: GameState, alpha: number): ActionResult {
  if (!(alpha > 0 && alpha <= 1)) return { state, error: 'Скорость обучения — число от 0,05 до 1.' }
  const next = draft(state)
  next.adaptation.alpha = Math.round(alpha * 100) / 100
  return { state: next }
}

export function resetAdaptation(state: GameState): ActionResult {
  const next = draft(state)
  for (const store of next.stores) {
    for (const productId of Object.keys(store.inventory)) {
      next.adaptation.forecast[store.id][productId] = baseForecast(next.stage, productId)
    }
    next.adaptation.learnedDays[store.id] = 0
  }
  next.adaptation.alpha = DEFAULT_ALPHA
  next.adaptation.history = []
  pushFeed(next, 'adaptation', '↺ Прогноз спроса сброшен к стартовым значениям. Проведённые операции не изменились.')
  return { state: next }
}

// ---------- день ----------

function simulateCustomers(state: GameState, store: Store, demand: Record<string, number>) {
  const [min, max] = STAGES[state.stage].customers
  const customers = randomInt(state, min, max)
  let lostCustomers = 0
  for (let c = 0; c < customers; c++) {
    const sold: OpLine[] = []
    const missing: OpLine[] = []
    for (const productId of Object.keys(store.inventory)) {
      const product = PRODUCT_BY_ID[productId]
      const price = store.prices[productId]
      const chance = Math.min(0.95, product.popularity * BUY_CHANCE * store.taste[productId] * priceFactor(productId, price))
      if (nextRandom(state) >= chance) continue
      const roll = nextRandom(state)
      const want = roll < 0.6 ? 1 : roll < 0.9 ? 2 : 3
      demand[productId] = (demand[productId] ?? 0) + want
      const stock = store.inventory[productId]
      const take = Math.min(want, stock)
      if (take > 0) {
        store.inventory[productId] = stock - take
        sold.push({ productId, qty: take, unitPrice: price, stockBefore: stock, stockAfter: stock - take })
      }
      if (take < want) {
        missing.push({ productId, qty: want - take, unitPrice: price, stockBefore: stock - take, stockAfter: stock - take })
      }
    }
    if (sold.length) {
      const amount = sold.reduce((sum, l) => sum + l.qty * l.unitPrice, 0)
      state.soldUnits += sold.reduce((sum, l) => sum + l.qty, 0)
      record(state, {
        type: 'sale',
        storeId: store.id,
        source: 'customer',
        lines: sold,
        amount,
        note: `Чек: ${sold.map((l) => `${PRODUCT_BY_ID[l.productId].name} × ${l.qty}`).join(', ')}`,
      })
    }
    if (missing.length) {
      lostCustomers++
      record(state, {
        type: 'stockout',
        storeId: store.id,
        source: 'customer',
        lines: missing,
        note: `Нет в наличии: ${missing.map((l) => `${PRODUCT_BY_ID[l.productId].name} × ${l.qty}`).join(', ')}. Покупатель ушёл без этого товара.`,
      })
    }
  }
  if (lostCustomers > 0) {
    pushFeed(state, 'stockout', `😕 ${store.name}: ${lostCustomers} покупател${lostCustomers === 1 ? 'ь не нашёл' : 'ей не нашли'} нужный товар.`)
  }
}

function runDay(state: GameState) {
  state.day += 1
  const demand: Record<string, Record<string, number>> = {}
  for (const store of state.stores) {
    const rent = STAGES[state.stage].rentPerDay
    record(state, { type: 'rent', storeId: store.id, source: 'system', amount: -rent, note: `Аренда и коммуналка за день ${state.day}` })
    demand[store.id] = {}
    simulateCustomers(state, store, demand[store.id])
  }
  learn(state, demand)
  runAutomation(state)
  if (state.cash < 0) {
    pushFeed(state, 'money', `⚠️ Кассовый разрыв: в кассе ${formatMoney(state.cash)}. Заказы невозможны, пока продажи не покроют долг.`)
  }
}

export function simulateDays(state: GameState, days: number): ActionResult {
  if (!Number.isInteger(days) || days < 1 || days > 365) return { state, error: 'Можно прожить от 1 до 365 дней за раз.' }
  const next = draft(state)
  for (let i = 0; i < days; i++) runDay(next)
  return { state: next }
}

// ---------- итоги ----------

/** Результат бизнеса за всё время: всё, что заработал магазин, минус все его расходы.
 *  Деньги, которые игрок забрал себе, не расход — они не уменьшают результат. */
export function businessResult(state: GameState): number {
  let total = 0
  for (const op of state.ops) if (op.type !== 'withdrawal') total += op.amount
  return total
}

export function stageIndex(stage: StageId) {
  return STAGE_ORDER.indexOf(stage)
}
