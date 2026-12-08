import { useState } from 'react'
import { STAGES } from './engine/catalog'
import { businessResult, simulateDays } from './engine/game'
import { AdaptationTab } from './ui/AdaptationTab'
import { AutomationTab } from './ui/AutomationTab'
import { daySummary, Money } from './ui/common'
import { FinanceTab } from './ui/FinanceTab'
import { GrowthTab } from './ui/GrowthTab'
import { OperationsTab } from './ui/OperationsTab'
import { ProductsTab } from './ui/ProductsTab'
import { ShopTab } from './ui/ShopTab'
import { useGame } from './ui/useGame'

const TABS = [
  { id: 'shop', label: '🏪 Магазин' },
  { id: 'products', label: '📦 Товары' },
  { id: 'ops', label: '🧾 Операции' },
  { id: 'finance', label: '💰 Финансы' },
  { id: 'auto', label: '🤖 Автоматизация' },
  { id: 'adapt', label: '📈 Адаптация' },
  { id: 'growth', label: '🚀 Развитие' },
] as const
type TabId = (typeof TABS)[number]['id']

export function App() {
  const { state, act, toasts, newGame } = useGame()
  const [tab, setTab] = useState<TabId>('shop')
  const [storeId, setStoreId] = useState('s1')
  const [opsFilter, setOpsFilter] = useState<{ type?: string; source?: string } | null>(null)

  if (!state) return <div className="loading">Открываем ларёк…</div>

  const stage = STAGES[state.stage]
  const today = daySummary(state, 'all')
  const store = state.stores.find((s) => s.id === storeId) ?? state.stores[0]
  const live = (days: number) => act((s) => simulateDays(s, days), days > 1 ? `Прожито дней: ${days}` : undefined)

  const showOps = (filter: { type?: string; source?: string }) => {
    setOpsFilter(filter)
    setTab('ops')
  }

  return (
    <div className="app">
      <header className="hud">
        <div className="brand">
          <span className="brand-emoji">{stage.emoji}</span>
          <div>
            <div className="brand-title">От ларька до сети</div>
            <div className="brand-sub">
              {stage.name} · день {state.day}
            </div>
          </div>
        </div>

        <div className="stats">
          <div className={`stat ${state.cash < 0 ? 'warn' : ''}`} title="Деньги магазина: на них покупается товар и платится аренда">
            <span>Касса магазина</span>
            <strong><Money value={state.cash} /></strong>
          </div>
          <div className="stat owner" title="Деньги, которые вы забрали себе. Не участвуют в обороте магазина">
            <span>Ваш кошелёк</span>
            <strong><Money value={state.ownerWallet} /></strong>
          </div>
          <div className="stat" title="Выручка последнего прожитого дня по всем точкам">
            <span>Выручка за день {state.day}</span>
            <strong><Money value={today.revenue} /></strong>
          </div>
          <div className="stat" title="Всё заработанное минус все расходы, включая расширение. Забранное себе не расход">
            <span>Результат бизнеса</span>
            <strong><Money value={businessResult(state)} signed /></strong>
          </div>
        </div>

        <div className="time">
          <button className="btn primary" onClick={() => live(1)}>
            ▶ Следующий день
          </button>
          <button className="btn" onClick={() => live(7)} title="Сгенерировать покупки, аренду и автозаказы за 7 игровых дней">
            ⏩ 7 дней
          </button>
          <button className="btn" onClick={() => live(30)} title="Большой поток операций: 30 игровых дней">
            ⏭ 30 дней
          </button>
        </div>
      </header>

      <nav className="tabs" aria-label="Разделы">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === 'shop' && <ShopTab state={state} act={act} store={store} onStore={setStoreId} onShowOps={showOps} />}
        {tab === 'products' && <ProductsTab state={state} />}
        {tab === 'ops' && <OperationsTab state={state} preset={opsFilter} onPresetUsed={() => setOpsFilter(null)} />}
        {tab === 'finance' && <FinanceTab state={state} act={act} />}
        {tab === 'auto' && <AutomationTab state={state} act={act} onShowOps={showOps} />}
        {tab === 'adapt' && <AdaptationTab state={state} act={act} />}
        {tab === 'growth' && <GrowthTab state={state} act={act} />}
      </main>

      <footer className="footer">
        Прогресс сохраняется в браузере автоматически.{' '}
        <button
          className="link"
          onClick={() => {
            if (window.confirm('Начать новую игру? Текущий прогресс будет удалён.')) void newGame()
          }}
        >
          Начать заново
        </button>
      </footer>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
