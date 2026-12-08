import { useMemo, useState } from 'react'
import { PRODUCT_BY_ID } from '../engine/catalog'
import { baseForecast, resetAdaptation, setAlpha, type ActionResult } from '../engine/game'
import type { ForecastPoint, GameState } from '../engine/types'
import { Section, StorePicker } from './common'

type Act = (fn: (s: GameState) => ActionResult, success?: string) => void

function Sparkline({ points }: { points: ForecastPoint[] }) {
  if (points.length < 2) return <span className="muted">мало данных</span>
  const w = 140
  const h = 36
  const max = Math.max(1, ...points.map((p) => Math.max(p.demand, p.after)))
  const x = (i: number) => (i / (points.length - 1)) * w
  const y = (v: number) => h - (v / max) * (h - 4) - 2
  const line = (key: 'demand' | 'after') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label="Спрос и прогноз по дням">
      <path d={line('demand')} className="spark-demand" />
      <path d={line('after')} className="spark-forecast" />
    </svg>
  )
}

export function AdaptationTab({ state, act }: { state: GameState; act: Act }) {
  const [storeId, setStoreId] = useState(state.stores[0].id)
  const store = state.stores.find((s) => s.id === storeId) ?? state.stores[0]
  const { alpha } = state.adaptation

  const byProduct = useMemo(() => {
    const map: Record<string, ForecastPoint[]> = {}
    for (const p of state.adaptation.history) if (p.storeId === store.id) (map[p.productId] ??= []).push(p)
    for (const k of Object.keys(map)) map[k] = map[k].slice(-30)
    return map
  }, [state.adaptation.history, store.id])

  return (
    <div className="grid-2 wide-left">
      <Section
        title="Адаптивный прогноз спроса"
        hint={`Учтено дней в «${store.name}»: ${state.adaptation.learnedDays[store.id] ?? 0}. Прогноз используют правила автозаказа «по прогнозу» и подсказка «На 3 дня».`}
      >
        <StorePicker state={state} value={store.id} onChange={setStoreId} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Товар</th>
                <th className="num" title="Ожидаемый спрос на этом этапе без знания района — с него прогноз стартует и к нему возвращается после сброса">Без данных</th>
                <th className="num">Сейчас</th>
                <th className="num">Изменение</th>
                <th className="num">Спрос вчера</th>
                <th>
                  30 дней: <span className="legend demand">спрос</span> <span className="legend forecast">прогноз</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(store.inventory).map((id) => {
                const start = baseForecast(state.stage, id)
                const now = state.adaptation.forecast[store.id]?.[id] ?? start
                const points = byProduct[id] ?? []
                const change = start > 0 ? ((now - start) / start) * 100 : 0
                return (
                  <tr key={id}>
                    <td>{PRODUCT_BY_ID[id].emoji} {PRODUCT_BY_ID[id].name}</td>
                    <td className="num">{start.toFixed(1)}</td>
                    <td className="num"><b>{now.toFixed(1)}</b></td>
                    <td className={`num ${change > 5 ? 'pos' : change < -5 ? 'neg' : ''}`}>{change > 0 ? '+' : ''}{change.toFixed(0)}%</td>
                    <td className="num">{points.at(-1)?.demand ?? '—'}</td>
                    <td><Sparkline points={points} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="stack">
        <Section title="Параметры" hint="Сохраняются вместе с игрой.">
          <label className="slider">
            Скорость обучения α = <b>{alpha.toFixed(2)}</b>
            <input type="range" min={0.05} max={1} step={0.05} value={alpha} onChange={(e) => act((s) => setAlpha(s, Number(e.target.value)))} />
            <small className="muted">Маленькое α — прогноз спокойный и медленно меняется. Большое — быстро реагирует на последние дни, но «скачет».</small>
          </label>
          <button
            className="btn danger"
            onClick={() => {
              if (window.confirm('Сбросить прогноз к стартовым значениям? Журнал операций не изменится.')) act(resetAdaptation, 'Адаптация сброшена')
            }}
          >
            ↺ Сбросить адаптацию
          </button>
        </Section>

        <Section title="Как это работает">
          <div className="explain-block">
            <p>
              Каждый район любит своё: где-то берут больше кофе, где-то фрукты. Заранее это неизвестно, поэтому стартовый прогноз одинаковый для
              всех точек.
            </p>
            <p>
              В конце каждого дня прогноз сдвигается к фактическому спросу:
              <br />
              <code>прогноз = прогноз + α × (спрос дня − прогноз)</code>
              <br />
              Спрос дня — проданное плюс то, что покупатели хотели, но не нашли. Без этого прогноз занижал бы товар, которого постоянно нет.
            </p>
            <p>
              Прогноз меняет только будущее: сколько закажут правила и подсказки. Уже проведённые операции не пересчитываются. После сброса
              обучение начнётся заново.
            </p>
          </div>
        </Section>
      </div>
    </div>
  )
}
