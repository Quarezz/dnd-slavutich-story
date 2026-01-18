import { useEffect, useRef, useState } from 'react'

export default function PdfCanvas({ src, pageNumber = 1, className = '' }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const renderRef = useRef(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function render() {
      if (!src || !containerRef.current || !canvasRef.current) {
        return
      }

      setIsLoading(true)
      setError('')

      try {
        const imported = await import('pdfjs-dist/build/pdf.mjs')
        const pdfjs = imported?.getDocument ? imported : imported?.default ?? imported

        if (!pdfjs?.GlobalWorkerOptions?.workerSrc) {
          // Let Next/Webpack bundle the worker and give us a URL.
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
          ).toString()
        }

        const doc = await pdfjs.getDocument({
          url: src
        }).promise

        if (cancelled) return

        const page = await doc.getPage(pageNumber)
        if (cancelled) return

        const container = containerRef.current
        const canvas = canvasRef.current
        const context = canvas.getContext('2d')

        const viewport = page.getViewport({ scale: 1 })
        const containerWidth = Math.max(1, container.clientWidth)

        const cssScale = containerWidth / viewport.width
        const outputScale = window.devicePixelRatio || 1
        const scaledViewport = page.getViewport({ scale: cssScale * outputScale })

        canvas.width = Math.floor(scaledViewport.width)
        canvas.height = Math.floor(scaledViewport.height)
        canvas.style.width = `${Math.floor(scaledViewport.width / outputScale)}px`
        canvas.style.height = `${Math.floor(scaledViewport.height / outputScale)}px`

        if (renderRef.current) {
          try {
            renderRef.current.cancel()
          } catch {
            // ignore
          }
        }

        renderRef.current = page.render({ canvasContext: context, viewport: scaledViewport })
        await renderRef.current.promise

        if (!cancelled) {
          setIsLoading(false)
        }
      } catch (e) {
        if (!cancelled) {
          const message = e?.message ? String(e.message) : 'Failed to render PDF'
          setError(message)
          setIsLoading(false)
        }
      }
    }

    render()

    function handleResize() {
      render()
    }

    window.addEventListener('resize', handleResize)
    return () => {
      cancelled = true
      window.removeEventListener('resize', handleResize)
      if (renderRef.current) {
        try {
          renderRef.current.cancel()
        } catch {
          // ignore
        }
      }
    }
  }, [src, pageNumber])

  return (
    <div ref={containerRef} className={`pdf-container ${className}`}>
      {isLoading && <div className="pdf-status">Loading PDF…</div>}
      {error && <div className="pdf-status">{error}</div>}
      <canvas ref={canvasRef} className="pdf-canvas" />
    </div>
  )
}

