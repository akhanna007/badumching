import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import type { OrbHandle, OrbMode } from '../orb'
import { ACCENTS, isHexColor } from './Sidebar'

export type { OrbMode } from '../orb'

/** The accent as a hex colour, the way App resolves it for the page. */
function accentHex(accent: string): string {
  return ACCENTS.find((a) => a.id === accent)?.color ?? (isHexColor(accent) ? accent : '#5b5bd6')
}

/**
 * The orb, sized to fit its box. The renderer (three.js) loads on first use; until then, and
 * wherever WebGL is missing, a plain gradient circle stands in.
 */
export function Orb({ size, mode = 'idle', level = 0, halo = false, still = false }: { size: number; mode?: OrbMode; level?: number; halo?: boolean; still?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const haloRef = useRef<HTMLDivElement>(null)
  const handle = useRef<OrbHandle | null>(null)
  const accent = useStore((s) => s.data.settings.accent)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let gone = false
    void import('../orb').then((m) => {
      if (gone) return
      handle.current = m.createOrb(canvas, {
        accent: accentHex(useStore.getState().data.settings.accent),
        mode,
        halo: haloRef.current,
        detail: size >= 100 ? 24 : 10,
        still,
      })
      canvas.classList.remove('loading')
    })
    return () => {
      gone = true
      handle.current?.destroy()
      handle.current = null
    }
    // Mounted once; mode and accent changes go through the handle below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    handle.current?.setMode(mode)
  }, [mode])

  useEffect(() => {
    handle.current?.setAccent(accentHex(accent))
  }, [accent])

  useEffect(() => {
    if (level > 0) handle.current?.setLevel(level)
  }, [level])

  return (
    <div className="orb" style={{ width: size, height: size }} aria-hidden="true">
      {halo && <div className="orb-halo" ref={haloRef} />}
      {halo && <div className="orb-floor" />}
      <canvas className="orb-canvas loading" ref={canvasRef} />
    </div>
  )
}
