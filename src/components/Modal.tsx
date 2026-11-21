import { useLayoutEffect, useRef, type ReactNode, type SyntheticEvent } from 'react'

/**
 * A window that takes over the page: a native `<dialog>` opened modally, so the browser makes the
 * rest of the page inert, keeps Tab inside, closes on Escape (and the back gesture on phones) and
 * announces it as a dialog. The dialog element is the dimmed overlay itself; the window is its child,
 * so a press on the dimmed part is a press outside.
 */
export function Modal({
  className = 'modal-overlay',
  label,
  onClose,
  canDismiss,
  press = 'click',
  children,
}: {
  /** The overlay's class: it carries the dimming and the placement of the window inside it. */
  className?: string
  /** What a screen reader calls the window. */
  label: string
  onClose(): void
  /** Escape closes the window unless this says no (a picker inside is open and takes the key itself). */
  canDismiss?(): boolean
  /** Which half of a press outside closes it. Windows with text to select close on the press, not the release. */
  press?: 'click' | 'mousedown'
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<Element | null>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) {
      // A field that asked for focus as it mounted keeps it: opening would hand focus to the first control instead.
      const wanted = dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
      if (!wanted) opener.current = document.activeElement
      dialog.showModal()
      wanted?.focus()
    }
    return () => {
      // The window goes away by unmounting, so the browser's own return of focus never runs: do it here.
      // Once the dialog has left the page, that is: until then everything outside it is still inert.
      const back = opener.current
      queueMicrotask(() => {
        if (back instanceof HTMLElement && back.isConnected && !dialog.isConnected) back.focus()
      })
    }
  }, [])

  const own = (e: SyntheticEvent) => e.target === e.currentTarget
  const outside = (e: SyntheticEvent) => {
    if (own(e)) onClose()
  }
  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      // Escape or the back gesture. Closing is the caller's to do, by unmounting; a file picker
      // dismissed inside the window fires `cancel` too, and is not a request to close.
      onCancel={(e) => {
        if (!own(e)) return
        e.preventDefault()
        if (!canDismiss || canDismiss()) onClose()
      }}
      // The browser closed it regardless (a second Escape is not ours to refuse): follow suit.
      onClose={(e) => own(e) && onClose()}
      {...(press === 'mousedown' ? { onMouseDown: outside } : { onClick: outside })}
    >
      {children}
    </dialog>
  )
}
