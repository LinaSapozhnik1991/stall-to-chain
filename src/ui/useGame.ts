import { useCallback, useEffect, useRef, useState } from 'react'
import { createGame, type ActionResult } from '../engine/game'
import type { GameState } from '../engine/types'
import { clearGame, loadGame, saveGame } from '../storage/persist'

export interface Toast {
  id: number
  kind: 'error' | 'ok'
  text: string
}

export function useGame() {
  const [state, setState] = useState<GameState | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(1)
  const saveTimer = useRef<number | undefined>(undefined)
  const stateRef = useRef<GameState | null>(null)

  useEffect(() => {
    loadGame().then((saved) => {
      const initial = saved ?? createGame()
      stateRef.current = initial
      setState(initial)
    })
  }, [])

  // Сохраняем после каждого изменения (с небольшой задержкой, чтобы не писать на каждый клик)
  useEffect(() => {
    if (!state) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void saveGame(state), 250)
  }, [state])

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = toastId.current++
    setToasts((t) => [...t.slice(-3), { id, kind, text }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3000)
  }, [])

  /** Выполняет действие движка; если оно отклонено — показывает причину, состояние не меняется */
  const act = useCallback(
    (fn: (s: GameState) => ActionResult, success?: string) => {
      const current = stateRef.current
      if (!current) return
      const result = fn(current)
      if (result.error) {
        toast('error', result.error)
        return
      }
      if (success) toast('ok', success)
      stateRef.current = result.state
      setState(result.state)
    },
    [toast],
  )

  const newGame = useCallback(async () => {
    await clearGame()
    const fresh = createGame()
    stateRef.current = fresh
    setState(fresh)
  }, [])

  return { state, act, toasts, newGame }
}
