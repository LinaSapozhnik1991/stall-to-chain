import { useMemo, useState } from 'react'
import { PRODUCT_BY_ID, STAGES } from '../engine/catalog'
import { deleteRule, saveRule, type ActionResult } from '../engine/game'
import type { GameState, Rule } from '../engine/types'
import { Money, Section } from './common'

type Act = (fn: (s: GameState) => ActionResult, success?: string) => void

function emptyRule(): Rule {
  return {
    id: `r${Date.now().toString(36)}`,
    name: 'Пополнить по прогнозу',
    enabled: true,
    storeId: 'all',
    productId: 'all',
    trigger: { kind: 'forecast_days', days: 2 },
    order: { kind: 'cover_days', days: 4 },
  }
}

export function describeRule(rule: Rule, state: GameState): string {
  const where = rule.storeId === 'all' ? 'во всех магазинах' : `в «${state.stores.find((s) => s.id === rule.storeId)?.name}»`
  const what = rule.productId === 'all' ? 'любой товар' : `«${PRODUCT_BY_ID[rule.productId].name}»`
  const when = rule.trigger.kind === 'below' ? `остаток ≤ ${rule.trigger.units} шт` : `запаса меньше, чем на ${rule.trigger.days} дн. по прогнозу`
  const how = rule.order.kind === 'fixed' ? `заказать ${rule.order.units} шт` : `дозаказать до запаса на ${rule.order.days} дн. по прогнозу`
  return `Если ${what} ${where}: ${when} → ${how}`
}

export function AutomationTab({ state, act, onShowOps }: { state: GameState; act: Act; onShowOps: (f: { type?: string; source?: string }) => void }) {
  const [draft, setDraft] = useState<Rule | null>(null)
  const available = STAGES[state.stage].automation
  const products = useMemo(() => [...new Set(state.stores.flatMap((s) => Object.keys(s.inventory)))], [state.stores])

  const autoOps = useMemo(() => state.ops.filter((op) => op.source === 'auto'), [state.ops])
  const stats = useMemo(() => {
    const byRule: Record<string, { count: number; units: number; spent: number; failed: number }> = {}
    for (const op of autoOps) {
      const s = (byRule[op.ruleId ?? ''] ??= { count: 0, units: 0, spent: 0, failed: 0 })
      if (op.type === 'order_failed') s.failed++
      else {
        s.count++
        s.units += op.lines.reduce((n, l) => n + l.qty, 0)
        s.spent += -op.amount
      }
    }
    return byRule
  }, [autoOps])

  if (!available) {
    return (
      <Section title="Автоматизация" hint="Правила автозаказа откроются после переезда в магазин (вкладка «Развитие»).">
        <div className="locked">🔒 В ларьке вы всё заказываете сами. В магазине можно будет настроить правило, например: «если воды осталось меньше 10 — заказать 40».</div>
      </Section>
    )
  }

  const save = () => {
    if (!draft) return
    act((s) => saveRule(s, draft), 'Правило сохранено')
    setDraft(null)
  }

  return (
    <div className="grid-2">
      <Section
        title="Правила автозаказа"
        hint="Правила проверяются в конце каждого дня, после продаж. На один товар в точке срабатывает первое подходящее правило сверху."
        actions={!draft && <button className="btn primary sm" onClick={() => setDraft(emptyRule())}>+ Новое правило</button>}
      >
        {draft && (
          <div className="rule-form">
            <label>
              Название
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <div className="form-row">
              <label>
                Магазин
                <select value={draft.storeId} onChange={(e) => setDraft({ ...draft, storeId: e.target.value })}>
                  <option value="all">Все магазины</option>
                  {state.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>
                Товар
                <select value={draft.productId} onChange={(e) => setDraft({ ...draft, productId: e.target.value })}>
                  <option value="all">Любой товар</option>
                  {products.map((id) => <option key={id} value={id}>{PRODUCT_BY_ID[id].emoji} {PRODUCT_BY_ID[id].name}</option>)}
                </select>
              </label>
            </div>
            <div className="form-row">
              <label>
                Когда срабатывает
                <select
                  value={draft.trigger.kind}
                  onChange={(e) => setDraft({ ...draft, trigger: e.target.value === 'below' ? { kind: 'below', units: 10 } : { kind: 'forecast_days', days: 2 } })}
                >
                  <option value="below">Остаток ≤ N штук</option>
                  <option value="forecast_days">Запаса меньше, чем на N дней (по прогнозу)</option>
                </select>
              </label>
              <label className="narrow">
                N
                <input
                  type="number"
                  min={0}
                  value={draft.trigger.kind === 'below' ? draft.trigger.units : draft.trigger.days}
                  onChange={(e) => {
                    const v = Math.max(0, Number(e.target.value))
                    setDraft({ ...draft, trigger: draft.trigger.kind === 'below' ? { kind: 'below', units: v } : { kind: 'forecast_days', days: v } })
                  }}
                />
              </label>
            </div>
            <div className="form-row">
              <label>
                Сколько заказать
                <select
                  value={draft.order.kind}
                  onChange={(e) => setDraft({ ...draft, order: e.target.value === 'fixed' ? { kind: 'fixed', units: 30 } : { kind: 'cover_days', days: 4 } })}
                >
                  <option value="fixed">Фиксированно, штук</option>
                  <option value="cover_days">До запаса на N дней (по прогнозу)</option>
                </select>
              </label>
              <label className="narrow">
                {draft.order.kind === 'fixed' ? 'Штук' : 'Дней'}
                <input
                  type="number"
                  min={1}
                  value={draft.order.kind === 'fixed' ? draft.order.units : draft.order.days}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value))
                    setDraft({ ...draft, order: draft.order.kind === 'fixed' ? { kind: 'fixed', units: v } : { kind: 'cover_days', days: v } })
                  }}
                />
              </label>
            </div>
            <p className="hint">{describeRule(draft, state)}</p>
            <div className="buy-row">
              <button className="btn primary" onClick={save}>Сохранить</button>
              <button className="btn ghost" onClick={() => setDraft(null)}>Отмена</button>
            </div>
          </div>
        )}

        {state.rules.length === 0 && !draft && <p className="empty">Правил пока нет. Создайте первое — например, пополнение по прогнозу спроса.</p>}
        <ul className="rules">
          {state.rules.map((rule) => {
            const s = stats[rule.id]
            return (
              <li key={rule.id} className={rule.enabled ? '' : 'off'}>
                <div className="rule-main">
                  <b>{rule.name}</b>
                  <small>{describeRule(rule, state)}</small>
                  <small className="muted">
                    Сработало: {s?.count ?? 0} раз, заказано {s?.units ?? 0} шт на <Money value={s?.spent ?? 0} />
                    {s?.failed ? `, не хватило денег: ${s.failed} раз` : ''}
                  </small>
                </div>
                <div className="rule-actions">
                  <label className="switch" title={rule.enabled ? 'Выключить' : 'Включить'}>
                    <input type="checkbox" checked={rule.enabled} onChange={() => act((st) => saveRule(st, { ...rule, enabled: !rule.enabled }))} />
                    <span />
                  </label>
                  <button className="btn ghost sm" onClick={() => setDraft({ ...rule })}>Изменить</button>
                  <button className="btn ghost sm danger" onClick={() => act((st) => deleteRule(st, rule.id), 'Правило удалено')}>Удалить</button>
                </div>
              </li>
            )
          })}
        </ul>

        <details className="explain">
          <summary>Что если не хватает денег</summary>
          <p>
            Правило заказывает столько, на сколько хватает денег в кассе: тогда в журнале будет пометка «заказано N из M». Если не хватает даже
            на одну штуку, записывается операция «Заказ не прошёл» с причиной — деньги и остатки не меняются. Ручной заказ без денег просто не
            оформляется, игра покажет, сколько не хватает.
          </p>
        </details>
      </Section>

      <Section
        title="Последние срабатывания"
        hint="Когда правило сработало и что изменило: остаток до → после и сумма."
        actions={<button className="btn ghost sm" onClick={() => onShowOps({ source: 'auto' })}>В журнал →</button>}
      >
        <ul className="auto-log">
          {autoOps.slice(-30).reverse().map((op) => {
            const line = op.lines[0]
            return (
              <li key={op.id} className={op.type === 'order_failed' ? 'failed' : ''}>
                <span className="feed-day">д. {op.day}</span>
                <div>
                  <b>
                    {PRODUCT_BY_ID[line.productId].emoji} {PRODUCT_BY_ID[line.productId].name} · {state.stores.find((s) => s.id === op.storeId)?.name}
                  </b>
                  <small>
                    {op.type === 'order_failed' ? 'Не хватило денег, заказ не оформлен' : <>остаток {line.stockBefore} → {line.stockAfter} · <Money value={op.amount} signed /></>}
                  </small>
                  <small className="muted">{op.note}</small>
                </div>
              </li>
            )
          })}
          {autoOps.length === 0 && <li className="empty">Правила ещё не срабатывали. Проживите день — правила проверяются в его конце.</li>}
        </ul>
      </Section>
    </div>
  )
}
