import type { ReactNode } from 'react'
import { formatMoney } from '../engine/catalog'
import type { GameState, Operation } from '../engine/types'

export function Money({ value, signed = false }: { value: number; signed?: boolean }) {
  const cls = value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero'
  return <span className={`money ${signed ? cls : value < 0 ? 'neg' : ''}`}>{signed && value > 0 ? '+' : ''}{formatMoney(value)}</span>
}

export function Section({ title, hint, children, actions }: { title: string; hint?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card">
      <header className="card-head">
        <div>
          <h2>{title}</h2>
          {hint && <p className="hint">{hint}</p>}
        </div>
        {actions && <div className="card-actions">{actions}</div>}
      </header>
      {children}
    </section>
  )
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null
  return (
    <div className="pager">
      <button className="btn ghost sm" disabled={page <= 0} onClick={() => onChange(0)}>«</button>
      <button className="btn ghost sm" disabled={page <= 0} onClick={() => onChange(page - 1)}>‹</button>
      <span>
        {page + 1} / {pages}
      </span>
      <button className="btn ghost sm" disabled={page >= pages - 1} onClick={() => onChange(page + 1)}>›</button>
      <button className="btn ghost sm" disabled={page >= pages - 1} onClick={() => onChange(pages - 1)}>»</button>
    </div>
  )
}

export function StorePicker({ state, value, onChange, allowAll = false }: { state: GameState; value: string; onChange: (v: string) => void; allowAll?: boolean }) {
  if (state.stores.length < 2 && !allowAll) return null
  return (
    <div className="chips" role="tablist" aria-label="Магазин">
      {allowAll && (
        <button className={`chip ${value === 'all' ? 'on' : ''}`} onClick={() => onChange('all')}>
          Вся сеть
        </button>
      )}
      {state.stores.map((s) => (
        <button key={s.id} className={`chip ${value === s.id ? 'on' : ''}`} onClick={() => onChange(s.id)}>
          {s.name}
        </button>
      ))}
    </div>
  )
}

/** Русское склонение: plural(3, ['чек', 'чека', 'чеков']) → 'чека' */
export function plural(n: number, forms: [string, string, string]): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}

export interface DaySummary {
  receipts: number
  revenue: number
  stockouts: number
  deliveries: number
  autoDeliveries: number
}

/** Что произошло в магазине за последний прожитый день — для сцены и шапки */
export function daySummary(state: GameState, storeId: string | 'all', day = state.day): DaySummary {
  const r: DaySummary = { receipts: 0, revenue: 0, stockouts: 0, deliveries: 0, autoDeliveries: 0 }
  for (let i = state.ops.length - 1; i >= 0; i--) {
    const op: Operation = state.ops[i]
    if (op.day < day) break
    if (op.day !== day || (storeId !== 'all' && op.storeId !== storeId)) continue
    if (op.type === 'sale') {
      r.receipts++
      r.revenue += op.amount
    } else if (op.type === 'stockout') r.stockouts++
    else if (op.type === 'purchase') {
      r.deliveries++
      if (op.source === 'auto') r.autoDeliveries++
    }
  }
  return r
}
