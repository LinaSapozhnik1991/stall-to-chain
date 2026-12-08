import { STAGES, STAGE_ORDER, formatMoney } from '../engine/catalog'
import { expand, nextStep, stageIndex, type ActionResult } from '../engine/game'
import type { GameState } from '../engine/types'
import { Section } from './common'

type Act = (fn: (s: GameState) => ActionResult, success?: string) => void

export function GrowthTab({ state, act }: { state: GameState; act: Act }) {
  const step = nextStep(state)
  const current = stageIndex(state.stage)

  return (
    <div className="stack">
      <Section title="Путь бизнеса" hint="Каждый этап даёт больше покупателей и товаров, но и расходы растут. Решайте, когда расширяться.">
        <ol className="path">
          {STAGE_ORDER.map((id, i) => {
            const stage = STAGES[id]
            const cls = i < current ? 'done' : i === current ? 'now' : 'next'
            return (
              <li key={id} className={cls}>
                <span className="path-emoji">{stage.emoji}</span>
                <div>
                  <b>{stage.name}</b>
                  <small>{stage.description}</small>
                  <small className="muted">
                    Аренда {formatMoney(stage.rentPerDay)}/день за точку · {stage.customers[0]}–{stage.customers[1]} покупателей в день
                  </small>
                </div>
                {i === current && <span className="badge now">вы здесь</span>}
              </li>
            )
          })}
        </ol>
      </Section>

      {step ? (
        <Section title={`Следующий шаг: ${step.title}`} hint={`Стоимость: ${formatMoney(step.cost)} — спишется из кассы магазина.`}>
          <div className="grid-2">
            <div>
              <h3>Условия</h3>
              <ul className="reqs">
                {step.requirements.map((r) => (
                  <li key={r.label} className={r.ok ? 'ok' : ''}>
                    <div className="req-top">
                      <span>{r.ok ? '✓' : '○'} {r.label}</span>
                      <b>
                        {r.money ? formatMoney(r.current) : r.current.toLocaleString('ru-RU')} / {r.money ? formatMoney(r.target) : r.target.toLocaleString('ru-RU')}
                      </b>
                    </div>
                    <div className="progress">
                      <span style={{ width: `${Math.max(0, Math.min(100, (r.current / r.target) * 100))}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Что откроется</h3>
              <ul className="unlocks">
                {step.unlocks.map((u) => <li key={u}>{u}</li>)}
              </ul>
            </div>
          </div>
          <button className="btn primary big" disabled={!step.ready} onClick={() => act(expand)}>
            {step.ready ? `${step.title} за ${formatMoney(step.cost)}` : 'Пока не все условия выполнены'}
          </button>
        </Section>
      ) : (
        <Section title="Сеть построена 🎉" hint="У вас максимальное число магазинов. Оптимизируйте цены, правила и забирайте прибыль себе." >
          <p className="muted">Дальше — играйте с ценами и правилами и следите за результатом в «Финансах».</p>
        </Section>
      )}
    </div>
  )
}
