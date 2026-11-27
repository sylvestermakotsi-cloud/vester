import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Eraser, Pencil, Pointer, RotateCcw, TextCursorInput, Trash2 } from 'lucide-react'

type WhiteboardTool = 'pointer' | 'pen' | 'eraser' | 'text'

type WhiteboardProps = {
  api: <T,>(path: string, init?: RequestInit) => Promise<T>
  classroomId: string
  readOnly?: boolean
  onNotify?: (message: string, kind?: 'success' | 'error' | 'info') => void
}

type WhiteboardElement = {
  id: string
  type: 'path' | 'text'
  points?: Array<[number, number]>
  text?: string
  x?: number
  y?: number
  color: string
  width: number
}

export function VirtualWhiteboard({ api, classroomId, readOnly = false, onNotify }: WhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const currentPath = useRef<Array<[number, number]>>([])
  const [tool, setTool] = useState<WhiteboardTool>('pen')
  const [color, setColor] = useState('#2563eb')
  const [elements, setElements] = useState<WhiteboardElement[]>([])
  const [pageId, setPageId] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)

  const redraw = (items = elements) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const element of items) {
      ctx.strokeStyle = element.type === 'path' ? element.color : '#000000'
      ctx.fillStyle = element.color
      ctx.lineWidth = element.width
      if (element.type === 'path' && element.points?.length) {
        ctx.beginPath()
        element.points.forEach(([x, y], index) => {
          if (index === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        })
        ctx.stroke()
      }
      if (element.type === 'text' && element.text) {
        ctx.font = '18px system-ui, sans-serif'
        ctx.fillText(element.text, element.x || 0, element.y || 18)
      }
    }
  }

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const result = await api<{ pages: Array<{ id: string; revision: number; snapshot_json: string }> }>(`/virtual-classrooms/${classroomId}/pages`)
        if (!active) return
        let page = result.pages[0]
        if (!page) {
          const created = await api<{ page: { id: string; revision: number; snapshot_json: string } }>(`/virtual-classrooms/${classroomId}/pages`, {
            method: 'POST',
            body: JSON.stringify({ title: 'Page 1', snapshot: { version: 1, elements: [] } }),
          })
          page = created.page
        }
        const snapshot = JSON.parse(page.snapshot_json || '{"version":1,"elements":[]}')
        setPageId(page.id)
        setRevision(page.revision)
        setElements(Array.isArray(snapshot.elements) ? snapshot.elements : [])
      } catch (reason) {
        if (active) onNotify?.(reason instanceof Error ? reason.message : 'Could not load the whiteboard.', 'error')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [api, classroomId, onNotify])

  useEffect(() => {
    redraw(elements)
  }, [elements])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.floor(rect.width * ratio))
      canvas.height = Math.max(1, Math.floor(rect.height * ratio))
      const ctx = canvas.getContext('2d')
      ctx?.scale(ratio, ratio)
      redraw()
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const point = (event: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect()
    return [event.clientX - rect.left, event.clientY - rect.top]
  }

  const pointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return
    const [x, y] = point(event)
    if (tool === 'text') {
      const text = window.prompt('Text for the whiteboard:')
      if (text?.trim()) {
        setElements((current) => [...current, { id: crypto.randomUUID(), type: 'text', text: text.trim(), x, y, color, width: 18 }])
      }
      return
    }
    drawing.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    currentPath.current = [[x, y]]
  }

  const pointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || readOnly || tool === 'pointer') return
    const [x, y] = point(event)
    currentPath.current = [...currentPath.current, [x, y]]
    if (tool === 'eraser') {
      setElements((current) => current.filter((element) => {
        if (element.type !== 'path' || !element.points) return true
        return !element.points.some(([px, py]) => Math.hypot(px - x, py - y) < 18)
      }))
    } else if (tool === 'pen') {
      redraw([...elements, { id: 'live', type: 'path', points: currentPath.current, color, width: 3 }])
    }
  }

  const pointerUp = () => {
    if (!drawing.current) return
    drawing.current = false
    if (tool === 'pen') {
      setElements((current) => [...current, { id: crypto.randomUUID(), type: 'path', points: currentPath.current, color, width: 3 }])
    }
  }

  const save = async () => {
    if (!pageId || readOnly) return
    try {
      const result = await api<{ page: { revision: number } }>(`/virtual-classrooms/${classroomId}/pages/${pageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ revision, snapshot: { version: 1, elements } }),
      })
      setRevision(result.page.revision)
      onNotify?.('Whiteboard saved.', 'success')
    } catch (reason) {
      onNotify?.(reason instanceof Error ? reason.message : 'Could not save the whiteboard.', 'error')
    }
  }

  const clear = () => {
    if (readOnly) return
    setElements([])
  }

  return <section className="virtual-whiteboard panel">
    <div className="virtual-whiteboard-toolbar">
      <button className={tool === 'pointer' ? 'active' : ''} onClick={() => setTool('pointer')} title="Pointer"><Pointer size={16} /></button>
      <button className={tool === 'pen' ? 'active' : ''} onClick={() => setTool('pen')} title="Pen"><Pencil size={16} /></button>
      <button className={tool === 'eraser' ? 'active' : ''} onClick={() => setTool('eraser')} title="Eraser"><Eraser size={16} /></button>
      <button className={tool === 'text' ? 'active' : ''} onClick={() => setTool('text')} title="Text"><TextCursorInput size={16} /></button>
      <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Pen colour" />
      <button onClick={() => setElements((current) => current.slice(0, -1))} disabled={!elements.length || readOnly} title="Undo"><RotateCcw size={16} /></button>
      <button onClick={clear} disabled={!elements.length || readOnly} title="Clear"><Trash2 size={16} /></button>
      <button className="whiteboard-save" onClick={() => void save()} disabled={loading || readOnly || !pageId}>Save board</button>
    </div>
    {loading ? <div className="whiteboard-loading">Preparing the digital whiteboard…</div> :
      <canvas ref={canvasRef} className="virtual-whiteboard-canvas" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} />}
  </section>
}
