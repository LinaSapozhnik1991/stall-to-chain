import { useMemo, useState } from 'react'
import { PRODUCT_BY_ID, STAGES } from '../engine/catalog'
import { forecastFor } from '../engine/game'
import type { GameState } from '../engine/types'
import { Money, Section, StorePicker } from './common'

type SortKey = 'store' | 'name' | 'stock' | 'price' | 'forecast' | 'cover' | 'sold'

export function ProductsTab({ state }: { state: GameState }) {
  const [query, setQuery] = useState('')
  const [storeId, setStoreId] = useState('all')
  const [onlyLow, setOnlyLow] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'store', dir: 1 })

  const sold = useMemo(() => {
    const map: Record<string, number> = {}
    for (const op of state.ops) {
      if (op.type !== 'sale') continue
      for (const l of op.lines) map[`${op.storeId}:${l.productId}`] = (map[`${op.storeId}:${l.productId}`] ?? 0) + l.qty
    }
    return map
  }, [state.ops])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = state.stores.flatMap((store) =>
      Object.keys(store.inventory).map((id) => {
        const forecast = forecastFor(state, store.id, id)
        const stock = store.inventory[id]
        return {
          key: `${store.id}:${id}`,
          store: store.name,
          storeId: store.id,
          name: PRODUCT_BY_ID[id].name,
          emoji: PRODUCT_BY_ID[id].emoji,
          stock,
          cost: PRODUCT_BY_ID[id].cost,
          price: store.prices[id],
          forecast,
          cover: forecast > 0 ? stock / forecast : 999,
          sold: sold[`${store.id}:${id}`] ?? 0,
        }
      }),
    )
    return list
      .filter((r) => storeId === 'all' || r.storeId === storeId)
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.store.toLowerCase().includes(q))
      .filter((r) => !onlyLow || r.cover < 2)
      .sort((a, b) => {
        const va = a[sort.key]
        const vb = b[sort.key]
        return (typeof va === 'string' ? va.localeCompare(vb as string, 'ru') : (va as number) - (vb as number)) * sort.dir
      })
  }, [state, query, storeId, onlyLow, sort, sold])

  const header = (key: SortKey, label: string, numeric = false) => (
    <th className={numeric ? 'num' : ''}>
      <button className="sort" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : 1 }))}>
        {label}
        {sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  )

  const totalValue = rows.reduce((sum, r) => sum + r.stock * r.cost, 0)

  return (
    <Section
      title="Товары и остатки"
      hint={`Склад одной точки вмещает до ${STAGES[state.stage].capacity} шт каждого товара. Нажмите на заголовок, чтобы отсортировать.`}
    >
      <div className="filters">
        <input className="search" placeholder="Поиск по товару или магазину" value={query} onChange={(e) => setQuery(e.target.value)} />
        <StorePicker state={state} value={storeId} onChange={setStoreId} allowAll />
        <label className="check">
          <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Заканчивается (меньше чем на 2 дня)
        </label>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {header('store', 'Магазин')}
              {header('name', 'Товар')}
              {header('stock', 'Остаток', true)}
              <th className="num">Закупка</th>
              {header('price', 'Цена', true)}
              {header('forecast', 'Прогноз, шт/день', true)}
              {header('cover', 'Хватит на, дн.', true)}
              {header('sold', 'Продано всего', true)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.stock === 0 ? 'row-empty' : r.cover < 2 ? 'row-low' : ''}>
                <td>{r.store}</td>
                <td>
                  {r.emoji} {r.name}
                </td>
                <td className="num">{r.stock}</td>
                <td className="num"><Money value={r.cost} /></td>
                <td className="num"><Money value={r.price} /></td>
                <td className="num">{r.forecast.toFixed(1)}</td>
                <td className="num">{r.cover >= 999 ? '—' : r.cover.toFixed(1)}</td>
                <td className="num">{r.sold.toLocaleString('ru-RU')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Позиций: {rows.length}</td>
              <td className="num">{rows.reduce((s, r) => s + r.stock, 0).toLocaleString('ru-RU')} шт</td>
              <td colSpan={5} className="muted">
                Запас по закупочным ценам: <Money value={totalValue} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Section>
  )
}
