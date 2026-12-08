import { useMemo, useState } from 'react'
import { withdraw, type ActionResult } from '../engine/game'
import { periodReport, reconcile } from '../engine/reports'
import type { GameState } from '../engine/types'
import { Money, Section, StorePicker } from './common'

type Act = (fn: (s: GameState) => ActionResult, success?: string) => void

const PERIODS = [
  { id: 'day', label: 'Последний день', days: 1 },
  { id: 'week', label: '7 дней', days: 7 },
  { id: 'month', label: '30 дней', days: 30 },
  { id: 'all', label: 'Всё время', days: Infinity },
] as const

export function FinanceTab({ state, act }: { state: GameState; act: Act }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('week')
  const [storeId, setStoreId] = useState('all')
  const [amount, setAmount] = useState('500')

  const days = PERIODS.find((p) => p.id === period)!.days
  const fromDay = Number.isFinite(days) ? Math.max(0, state.day - days + 1) : 0
  const report = useMemo(() => periodReport(state, { fromDay, toDay: state.day, storeId }), [state, fromDay, storeId])
  const checks = useMemo(() => reconcile(state), [state])
  const chain = storeId === 'all'

  return (
    <div className="grid-2">
      <Section
        title="Результат за период"
        hint={`Дни ${fromDay}–${state.day}${chain ? ', вся сеть' : `, магазин «${state.stores.find((s) => s.id === storeId)?.name}»`}`}
      >
        <div className="filters">
          <div className="chips">
            {PERIODS.map((p) => (
              <button key={p.id} className={`chip ${period === p.id ? 'on' : ''}`} onClick={() => setPeriod(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
          <StorePicker state={state} value={storeId} onChange={setStoreId} allowAll />
        </div>

        <table className="pnl">
          <tbody>
            <tr><td>Выручка ({report.receipts} чеков, {report.unitsSold} шт)</td><td className="num"><Money value={report.revenue} signed /></td></tr>
            <tr><td>− Закупки у поставщиков</td><td className="num"><Money value={-report.purchases} signed /></td></tr>
            <tr><td>− Аренда и коммуналка</td><td className="num"><Money value={-report.rent} signed /></td></tr>
            <tr><td>− Расширение (переезд, новые магазины)</td><td className="num"><Money value={-report.expansion} signed /></td></tr>
            <tr className="total"><td>= Результат бизнеса</td><td className="num"><Money value={report.result} signed /></td></tr>
            <tr className="sep"><td>Забрано себе (не расход)</td><td className="num"><Money value={-report.withdrawals} signed /></td></tr>
          </tbody>
        </table>

        {chain && (
          <p className={`reconcile-line ${report.balanced ? 'ok' : 'bad'}`}>
            {report.balanced ? '✓' : '✗'} Касса на начало <Money value={report.cashStart} /> + результат <Money value={report.result} signed /> − забрано себе{' '}
            <Money value={report.withdrawals} /> = касса на конец <Money value={report.cashEnd} />
          </p>
        )}

        <div className="facts">
          <div><span>Себестоимость проданного</span><b><Money value={report.costOfSold} /></b></div>
          <div><span>Наценка с продаж</span><b><Money value={report.margin} /></b></div>
          <div><span>Не хватило товара</span><b>{report.unitsLost} шт</b></div>
        </div>

        <details className="explain">
          <summary>Как считается результат</summary>
          <p>
            Учёт кассовый: деньги считаются в момент движения. <b>Выручка</b> — сумма всех чеков покупателей. <b>Расходы</b> — закупки (в
            день поставки, даже если товар ещё лежит на складе), аренда каждой точки за каждый день и разовые платежи за расширение.
          </p>
          <p>
            <b>Забранное себе — не расход.</b> Это вывод прибыли: деньги уходят из кассы магазина в ваш кошелёк, но результат бизнеса не
            уменьшают. Поэтому касса на конец = касса на начало + результат − забрано себе.
          </p>
          <p>
            «Наценка с продаж» показывает, сколько принёс сам товар: выручка минус закупочная цена проданных штук. Она отличается от
            результата, потому что закупки на запас и аренда — тоже расходы периода.
          </p>
        </details>
      </Section>

      <div className="stack">
        <Section title="Забрать деньги себе" hint="Деньги переходят из кассы магазина в ваш кошелёк. На них больше нельзя закупать товар.">
          <div className="withdraw">
            <div className="wallets">
              <div><span>Касса магазина</span><b><Money value={state.cash} /></b></div>
              <div className="owner"><span>Ваш кошелёк</span><b><Money value={state.ownerWallet} /></b></div>
            </div>
            <div className="buy-row">
              <input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Сумма" />
              <button className="btn primary" onClick={() => act((s) => withdraw(s, Number(amount)), `Забрано себе ${Number(amount).toLocaleString('ru-RU')} ₽`)}>
                Забрать
              </button>
            </div>
          </div>
        </Section>

        <Section title="Сверка" hint="Всё, что показывает игра, пересчитывается заново из журнала операций.">
          <ul className="checks">
            {checks.map((c) => (
              <li key={c.label} className={c.ok ? 'ok' : 'bad'}>
                <span className="mark">{c.ok ? '✓' : '✗'}</span>
                <div>
                  <b>{c.label}</b>
                  <small>{c.explain}</small>
                  <small>
                    по журналу: {c.expected} · в игре: {c.actual}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
