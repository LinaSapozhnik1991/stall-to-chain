import { Fragment, useEffect, useMemo, useState } from 'react'
import { PRODUCT_BY_ID } from '../engine/catalog'
import { OP_TYPE_LABELS, SOURCE_LABELS } from '../engine/reports'
import type { GameState, Operation } from '../engine/types'
import { Money, Pager, Section, StorePicker } from './common'

const PAGE = 50

export function OperationsTab({ state, preset, onPresetUsed }: { state: GameState; preset: { type?: string; source?: string } | null; onPresetUsed: () => void }) {
  const [query, setQuery] = useState('')
  const [storeId, setStoreId] = useState('all')
  const [type, setType] = useState('all')
  const [source, setSource] = useState('all')
  const [productId, setProductId] = useState('all')
  const [fromDay, setFromDay] = useState('')
  const [toDay, setToDay] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    if (!preset) return
    setType(preset.type ?? 'all')
    setSource(preset.source ?? 'all')
    setPage(0)
    onPresetUsed()
  }, [preset, onPresetUsed])

  const storeName = useMemo(() => Object.fromEntries(state.stores.map((s) => [s.id, s.name])), [state.stores])
  const products = useMemo(() => [...new Set(state.stores.flatMap((s) => Object.keys(s.inventory)))], [state.stores])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const from = fromDay === '' ? -Infinity : Number(fromDay)
    const to = toDay === '' ? Infinity : Number(toDay)
    const result: Operation[] = []
    for (let i = state.ops.length - 1; i >= 0; i--) {
      const op = state.ops[i]
      if (op.day < from || op.day > to) continue
      if (storeId !== 'all' && op.storeId !== storeId) continue
      if (type !== 'all' && op.type !== type) continue
      if (source !== 'all' && op.source !== source) continue
      if (productId !== 'all' && !op.lines.some((l) => l.productId === productId)) continue
      if (q && !(`#${op.id} ${op.note}`.toLowerCase().includes(q))) continue
      result.push(op)
    }
    return result
  }, [state.ops, query, storeId, type, source, productId, fromDay, toDay])

  useEffect(() => setPage(0), [query, storeId, type, source, productId, fromDay, toDay])

  const totals = useMemo(() => {
    let income = 0
    let spend = 0
    let unitsIn = 0
    let unitsOut = 0
    for (const op of filtered) {
      if (op.amount > 0) income += op.amount
      else spend += op.amount
      for (const l of op.lines) {
        if (op.type === 'purchase') unitsIn += l.qty
        if (op.type === 'sale') unitsOut += l.qty
      }
    }
    return { income, spend, change: income + spend, unitsIn, unitsOut }
  }, [filtered])

  const pages = Math.ceil(filtered.length / PAGE)
  const visible = filtered.slice(page * PAGE, page * PAGE + PAGE)
  const unfiltered = filtered.length === state.ops.length
  const allCash = state.startCash + totals.change

  return (
    <Section
      title="Журнал операций"
      hint="Каждая операция хранит тип, магазин, товары, количество, суммы и как изменились остатки и деньги. Нажмите на строку, чтобы увидеть подробности."
    >
      <div className="filters">
        <input className="search" placeholder="Поиск: №, товар, правило, текст" value={query} onChange={(e) => setQuery(e.target.value)} />
        <StorePicker state={state} value={storeId} onChange={setStoreId} allowAll />
      </div>
      <div className="filters">
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Тип операции">
          <option value="all">Все типы</option>
          {Object.entries(OP_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Источник">
          <option value="all">Любой источник</option>
          {Object.entries(SOURCE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label="Товар">
          <option value="all">Все товары</option>
          {products.map((id) => (
            <option key={id} value={id}>{PRODUCT_BY_ID[id].emoji} {PRODUCT_BY_ID[id].name}</option>
          ))}
        </select>
        <label className="days">
          Дни с <input type="number" min={0} value={fromDay} onChange={(e) => setFromDay(e.target.value)} /> по{' '}
          <input type="number" min={0} value={toDay} onChange={(e) => setToDay(e.target.value)} />
        </label>
      </div>

      <div className="totals">
        <div><span>Найдено операций</span><b>{filtered.length.toLocaleString('ru-RU')}</b></div>
        <div><span>Приход</span><b><Money value={totals.income} signed /></b></div>
        <div><span>Расход</span><b><Money value={totals.spend} signed /></b></div>
        <div><span>Изменение денег</span><b><Money value={totals.change} signed /></b></div>
        <div><span>Поставлено / продано</span><b>{totals.unitsIn.toLocaleString('ru-RU')} / {totals.unitsOut.toLocaleString('ru-RU')} шт</b></div>
      </div>
      {unfiltered && (
        <p className={`reconcile-line ${allCash === state.cash ? 'ok' : 'bad'}`}>
          {allCash === state.cash ? '✓' : '✗'} Сверка: стартовый капитал <Money value={state.startCash} /> + изменение по всем записям <Money value={totals.change} signed /> ={' '}
          <Money value={allCash} />, в кассе <Money value={state.cash} />.
        </p>
      )}

      <div className="table-wrap">
        <table className="ops">
          <thead>
            <tr>
              <th>№</th>
              <th>День</th>
              <th>Магазин</th>
              <th>Тип</th>
              <th>Что произошло</th>
              <th className="num">Деньги</th>
              <th className="num">Касса после</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((op) => (
              <Fragment key={op.id}>
                <tr className={`op-row t-${op.type} ${open === op.id ? 'open' : ''}`} onClick={() => setOpen(open === op.id ? null : op.id)}>
                  <td className="muted">#{op.id}</td>
                  <td>{op.day}</td>
                  <td>{storeName[op.storeId]}</td>
                  <td>
                    <span className={`badge b-${op.type}`}>{OP_TYPE_LABELS[op.type]}</span>
                    {op.source === 'auto' && <span className="badge b-auto">🤖</span>}
                  </td>
                  <td className="note">{op.note}</td>
                  <td className="num"><Money value={op.amount} signed /></td>
                  <td className="num"><Money value={op.cashAfter} /></td>
                </tr>
                {open === op.id && (
                  <tr className="op-detail">
                    <td colSpan={7}>
                      <div className="detail">
                        <div>
                          Источник: <b>{SOURCE_LABELS[op.source]}</b> · касса <Money value={op.cashBefore} /> → <Money value={op.cashAfter} /> (<Money value={op.amount} signed />)
                        </div>
                        {op.lines.length > 0 && (
                          <table className="lines">
                            <thead>
                              <tr><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th><th className="num">Сумма</th><th className="num">Остаток до → после</th></tr>
                            </thead>
                            <tbody>
                              {op.lines.map((l) => (
                                <tr key={l.productId}>
                                  <td>{PRODUCT_BY_ID[l.productId].emoji} {PRODUCT_BY_ID[l.productId].name}</td>
                                  <td className="num">{l.qty}</td>
                                  <td className="num"><Money value={l.unitPrice} /></td>
                                  <td className="num">{op.type === 'stockout' || op.type === 'order_failed' || op.type === 'price_change' ? '—' : <Money value={l.qty * l.unitPrice} />}</td>
                                  <td className="num">{l.stockBefore} → {l.stockAfter}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan={7} className="empty">Операций по этим условиям нет.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} onChange={setPage} />
    </Section>
  )
}
