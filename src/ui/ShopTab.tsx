import { useEffect, useState } from 'react'
import { PRODUCT_BY_ID, STAGES, formatMoney } from '../engine/catalog'
import { buy, forecastFor, setPrice, type ActionResult } from '../engine/game'
import type { GameState, Store } from '../engine/types'
import { daySummary, plural, Section } from './common'

type Act = (fn: (s: GameState) => ActionResult, success?: string) => void

const PEOPLE = ['🧑', '👩', '👨‍🦳', '👧', '🧔', '👵', '🧑‍🦱', '👦', '👩‍🦰', '🧕']

export function ShopTab({ state, act, store, onStore, onShowOps }: { state: GameState; act: Act; store: Store; onStore: (id: string) => void; onShowOps: (f: { type?: string; source?: string }) => void }) {
  return (
    <div className="grid-shop">
      <div className="col-main">
        <Scene state={state} store={store} onStore={onStore} />
        <Section
          title={`Склад: ${store.name}`}
          hint={<>Поставка приходит сразу: запас растёт, деньги кассы уменьшаются. Продаёт магазин сам, когда вы проживаете день.</>}
        >
          <div className="products">
            {Object.keys(store.inventory).map((id) => (
              <ProductCard key={id} state={state} store={store} productId={id} act={act} />
            ))}
          </div>
        </Section>
      </div>
      <aside className="col-side">
        <Feed state={state} onShowOps={onShowOps} />
      </aside>
    </div>
  )
}

function Scene({ state, store, onStore }: { state: GameState; store: Store; onStore: (id: string) => void }) {
  const day = daySummary(state, store.id)
  const stage = STAGES[state.stage]
  const shown = Math.min(day.receipts, 9)
  const sad = Math.min(day.stockouts, 4)
  const shelf = Object.keys(store.inventory).filter((id) => store.inventory[id] > 0)

  return (
    <div className={`scene stage-${state.stage}`} key={`${state.day}-${store.id}`}>
      <div className="sky">
        <span className="sun">☀️</span>
        <span className="cloud c1">☁️</span>
        <span className="cloud c2">☁️</span>
      </div>

      {state.stores.length > 1 && (
        <div className="district">
          {state.stores.map((s) => (
            <button key={s.id} className={`mini-store ${s.id === store.id ? 'on' : ''}`} onClick={() => onStore(s.id)} title={`Открыть «${s.name}»`}>
              <span>🏬</span>
              <small>{s.name}</small>
            </button>
          ))}
        </div>
      )}

      <div className="building">
        <div className="awning" />
        <div className="sign">
          {stage.emoji} {state.stage === 'stall' ? 'Ларёк' : store.name}
        </div>
        <div className="window">
          {shelf.length === 0 ? (
            <span className="empty-shelf">Полки пусты — закажите товар</span>
          ) : (
            shelf.map((id) => (
              <span key={id} className="shelf-item" title={`${PRODUCT_BY_ID[id].name}: ${store.inventory[id]} шт`}>
                {PRODUCT_BY_ID[id].emoji}
                <small>{store.inventory[id]}</small>
              </span>
            ))
          )}
        </div>
      </div>

      <div className="street">
        {Array.from({ length: shown }, (_, i) => (
          <span key={`c${i}`} className="walker" style={{ animationDelay: `${i * 0.35}s` }}>
            {PEOPLE[(i + state.day) % PEOPLE.length]}
            <i className="bag">🛍️</i>
          </span>
        ))}
        {Array.from({ length: sad }, (_, i) => (
          <span key={`s${i}`} className="walker sad" style={{ animationDelay: `${(shown + i) * 0.35}s` }}>
            😕<i className="bubble">нет товара</i>
          </span>
        ))}
        {day.deliveries > 0 && (
          <span className="truck">
            🚚{day.autoDeliveries > 0 && <i className="bubble">🤖 автозаказ</i>}
          </span>
        )}
      </div>

      <div className="scene-caption">
        {state.day === 0
          ? 'Магазин ещё не открывался. Закажите товар и нажмите «Следующий день».'
          : `День ${state.day}: ${day.receipts} ${plural(day.receipts, ['чек', 'чека', 'чеков'])} на ${formatMoney(day.revenue)}${day.stockouts ? `, ${day.stockouts} ${plural(day.stockouts, ['раз', 'раза', 'раз'])} не хватило товара` : ''}${day.deliveries ? `, поставок: ${day.deliveries}` : ''}.`}
      </div>
    </div>
  )
}

function ProductCard({ state, store, productId, act }: { state: GameState; store: Store; productId: string; act: Act }) {
  const product = PRODUCT_BY_ID[productId]
  const stock = store.inventory[productId]
  const capacity = STAGES[state.stage].capacity
  const forecast = forecastFor(state, store.id, productId)
  const price = store.prices[productId]
  const [qty, setQty] = useState('10')
  const [priceDraft, setPriceDraft] = useState(String(price))
  useEffect(() => setPriceDraft(String(price)), [price])
  const cover = forecast > 0 ? stock / forecast : Infinity
  const level = stock === 0 ? 'empty' : cover < 2 ? 'low' : 'ok'
  const suggest = Math.max(0, Math.min(capacity - stock, Math.ceil(forecast * 3) - stock))

  const order = (n: number) => act((s) => buy(s, store.id, productId, n), `${product.name}: +${n} шт на склад`)
  const reason = (n: number) =>
    n <= 0 ? 'Нечего заказывать' : stock + n > capacity ? `Не поместится: склад до ${capacity} шт` : n * product.cost > state.cash ? `Не хватает денег: нужно ${formatMoney(n * product.cost)}` : ''

  const commitPrice = () => {
    const value = Number(priceDraft)
    if (value === price) return
    act((s) => setPrice(s, store.id, productId, value), `Новая цена «${product.name}»: ${formatMoney(value)}`)
    // Если цену отклонили, поле вернётся к текущей цене
    if (!Number.isInteger(value) || value < 1 || value > product.cost * 5) setPriceDraft(String(price))
  }

  return (
    <div className={`product ${level}`}>
      <div className="product-top">
        <span className="product-emoji">{product.emoji}</span>
        <div className="product-title">
          <strong>{product.name}</strong>
          <small>
            закупка {formatMoney(product.cost)} · наценка {formatMoney(price - product.cost)}
          </small>
        </div>
      </div>

      <div className="stock">
        <div className="stock-bar">
          <span style={{ width: `${Math.min(100, (stock / capacity) * 100)}%` }} />
        </div>
        <div className="stock-text">
          <b>{stock}</b> / {capacity} шт
          <span className="muted"> · спрос ≈ {forecast.toFixed(1)}/день{Number.isFinite(cover) && stock > 0 ? ` · хватит на ${cover.toFixed(1)} дн.` : ''}</span>
        </div>
      </div>

      <label className="price-row">
        Цена
        <input
          type="number"
          min={1}
          value={priceDraft}
          onChange={(e) => setPriceDraft(e.target.value)}
          onBlur={commitPrice}
          onKeyDown={(e) => e.key === 'Enter' && commitPrice()}
        />
        ₽
      </label>

      <div className="buy-row">
        {[5, 10].map((n) => (
          <button key={n} className="btn sm" disabled={!!reason(n)} title={reason(n) || `${n} × ${formatMoney(product.cost)} = ${formatMoney(n * product.cost)}`} onClick={() => order(n)}>
            +{n}
          </button>
        ))}
        <button
          className="btn sm accent"
          disabled={!!reason(suggest)}
          title={reason(suggest) || `Запас на 3 дня по прогнозу: ${suggest} шт за ${formatMoney(suggest * product.cost)}`}
          onClick={() => order(suggest)}
        >
          На 3 дня{suggest > 0 ? ` (+${suggest})` : ''}
        </button>
        <span className="custom-buy">
          <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Количество" />
          <button className="btn sm" onClick={() => order(Number(qty))} title={`${qty} × ${formatMoney(product.cost)} = ${formatMoney(Number(qty) * product.cost)}`}>
            Заказать
          </button>
        </span>
      </div>
    </div>
  )
}

const FEED_ICON = { auto: '🤖', stockout: '😕', stage: '🚀', adaptation: '📈', money: '💰', info: 'ℹ️' } as const

function Feed({ state, onShowOps }: { state: GameState; onShowOps: (f: { type?: string; source?: string }) => void }) {
  const items = state.feed.slice(-25).reverse()
  return (
    <Section
      title="Что происходит"
      hint="Срабатывания автоматизации, нехватка товара, обучение прогноза и развитие."
      actions={
        <button className="btn ghost sm" onClick={() => onShowOps({ source: 'auto' })}>
          Все автозаказы →
        </button>
      }
    >
      <ul className="feed">
        {items.map((f) => (
          <li key={f.id} className={`feed-${f.kind}`}>
            <span className="feed-day">д. {f.day}</span>
            <span>{f.text.startsWith(FEED_ICON[f.kind]) ? f.text : `${FEED_ICON[f.kind]} ${f.text}`}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}
