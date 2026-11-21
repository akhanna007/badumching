import { useEffect, useRef, type RefObject } from 'react'

/**
 * Closes a popover on a press outside `ref` or on Escape, while `open`.
 *
 * When the popover is a menu (`role="menu"` with `role="menuitem"` items inside `ref`, next to the
 * button that opens it), it also behaves like one from the keyboard: opened with Enter or Space it
 * puts focus on the first item, the arrow keys and Home/End move between items, Tab leaves and
 * closes it, and closing hands focus back to the button.
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const trigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]:not(:disabled)') ?? [])]
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement
      const within = !!active && !!ref.current?.contains(active)
      if (e.key === 'Escape') {
        if (within && active !== trigger.current) trigger.current?.focus()
        onClose()
        return
      }
      const list = items()
      if (!within || !list.length) return
      const at = list.indexOf(active as HTMLElement)
      const go = (i: number) => {
        e.preventDefault()
        list[(i + list.length) % list.length].focus()
      }
      if (e.key === 'ArrowDown') go(at + 1)
      else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(-1)
      else if (e.key === 'Tab') onClose()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, open, onClose])

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement
    trigger.current = opener instanceof HTMLElement && ref.current?.contains(opener) ? opener : null
    // Opened from the keyboard: step into the menu. A pointer open leaves focus on the button.
    if (trigger.current?.matches(':focus-visible')) {
      ref.current?.querySelector<HTMLElement>('[role="menu"] [role="menuitem"]:not(:disabled)')?.focus()
    }
    return () => {
      // The item that had focus went away with the menu, and nothing else took focus: back to the button.
      const lost = !document.activeElement || document.activeElement === document.body
      if (lost && trigger.current?.isConnected) trigger.current.focus()
    }
  }, [ref, open])
}
