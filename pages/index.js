import Head from 'next/head'
import { useEffect, useMemo, useState } from 'react'
import PdfCanvas from '@components/PdfCanvas'

const COMIC_EXTENSIONS = new Set(['.png', '.pdf'])

export async function getServerSideProps() {
  const fs = require('fs')
  const path = require('path')
  const comicsDir = path.join(process.cwd(), 'comics')
  let files = []

  try {
    files = fs
      .readdirSync(comicsDir)
      .filter((file) => COMIC_EXTENSIONS.has(path.extname(file).toLowerCase()))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
  } catch (error) {
    files = []
  }

  // Flatten into "pages" so each PDF page becomes a separate navigable page
  let pdfjs
  try {
    const imported = await import('pdfjs-dist/legacy/build/pdf.mjs')
    pdfjs = imported?.getDocument ? imported : imported?.default ?? imported
  } catch {
    pdfjs = null
  }

  const pages = []

  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    if (ext === '.png') {
      pages.push({ type: 'png', file })
      continue
    }

    if (ext === '.pdf' && pdfjs) {
      try {
        const fullPath = path.join(comicsDir, file)
        const data = new Uint8Array(fs.readFileSync(fullPath))
        const doc = await pdfjs.getDocument({ data, disableWorker: true }).promise
        const numPages = doc.numPages || 1
        try {
          await doc.destroy()
        } catch {
          // ignore
        }

        for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
          pages.push({ type: 'pdf', file, pageNumber, numPages })
        }
      } catch {
        pages.push({ type: 'pdf', file, pageNumber: 1, numPages: 1 })
      }
      continue
    }

    // Fallback if pdf.js import fails for some reason
    pages.push({ type: 'pdf', file, pageNumber: 1, numPages: 1 })
  }

  return { props: { pages } }
}

function getExtension(fileName) {
  const lastDot = fileName.lastIndexOf('.')
  if (lastDot === -1) {
    return ''
  }
  return fileName.slice(lastDot).toLowerCase()
}

function getPaginationItems(total, currentIndex) {
  if (total <= 9) {
    return Array.from({ length: total }, (_, i) => i)
  }

  const first = 0
  const last = total - 1
  const windowSize = 2

  const left = Math.max(currentIndex - windowSize, first)
  const right = Math.min(currentIndex + windowSize, last)

  const items = []
  items.push(first)

  if (left > first + 1) {
    items.push('ellipsis-left')
  }

  for (let i = Math.max(left, first + 1); i <= Math.min(right, last - 1); i += 1) {
    items.push(i)
  }

  if (right < last - 1) {
    items.push('ellipsis-right')
  }

  items.push(last)
  return items
}

export default function Home({ pages = [] }) {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (!pages?.length) {
      return
    }
    setIndex((current) => Math.min(Math.max(current, 0), pages.length - 1))
  }, [pages])

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'ArrowLeft') {
        setIndex((current) => Math.max(current - 1, 0))
      }
      if (event.key === 'ArrowRight') {
        setIndex((current) => Math.min(current + 1, files.length - 1))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pages.length])

  const currentPage = pages?.[index]
  const currentFile = currentPage?.file
  const currentExtension = currentFile ? getExtension(currentFile) : ''
  const currentSrc = useMemo(() => {
    if (!currentFile) {
      return ''
    }
    return `/api/comics/${encodeURIComponent(currentFile)}`
  }, [currentFile])

  const nextPage = pages?.[index + 1]
  const shouldPreloadNextImage = nextPage?.type === 'png' && nextPage?.file
  const nextFile = nextPage?.file
  const paginationItems = useMemo(() => getPaginationItems(pages.length, index), [pages.length, index])

  return (
    <>
      <Head>
        <title>Comics</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {shouldPreloadNextImage && (
          <link
            rel="preload"
            as="image"
            href={`/api/comics/${encodeURIComponent(nextFile)}`}
          />
        )}
      </Head>

      <main className="viewer-layout">
        {pages.length === 0 ? (
          <div className="empty-state">No comics found in the comics folder.</div>
        ) : (
          <>
            <div className="viewer-header">
              <div className="file-name">{currentFile}</div>
              <div className="page-count">
                {currentPage?.type === 'pdf' && (
                  <span className="pdf-page-count">
                    PDF {currentPage.pageNumber} / {currentPage.numPages}{' '}
                    <span className="dot-sep" aria-hidden="true">
                      ·
                    </span>{' '}
                  </span>
                )}
                {index + 1} / {pages.length}
              </div>
            </div>

            <div key={currentFile} className="viewer-frame viewer-fade">
              {currentExtension === '.pdf' ? (
                <PdfCanvas
                  src={currentSrc}
                  pageNumber={currentPage?.pageNumber || 1}
                  className="viewer-media"
                />
              ) : (
                <img className="viewer-media" src={currentSrc} alt={currentFile} />
              )}
            </div>

            <div className="nav-panel">
              <div className="viewer-controls">
                <button
                  type="button"
                  className="nav-button"
                  onClick={() => setIndex((current) => Math.max(current - 1, 0))}
                  disabled={index === 0}
                  aria-label="Previous page"
                >
                  <span aria-hidden="true">←</span>
                  Prev
                </button>
                <button
                  type="button"
                  className="nav-button"
                  onClick={() =>
                    setIndex((current) => Math.min(current + 1, pages.length - 1))
                  }
                  disabled={index === pages.length - 1}
                  aria-label="Next page"
                >
                  Next
                  <span aria-hidden="true">→</span>
                </button>
              </div>

              <div className="viewer-index" aria-label="Page index">
                {paginationItems.map((item) => {
                  if (typeof item === 'string') {
                    return (
                      <span key={item} className="index-ellipsis" aria-hidden="true">
                        …
                      </span>
                    )
                  }

                  const pageIndex = item
                  const page = pages[pageIndex]
                  return (
                    <button
                      key={`${page.file}:${page.type === 'pdf' ? page.pageNumber : 'png'}:${pageIndex}`}
                      type="button"
                      className={`index-item${pageIndex === index ? ' active' : ''}`}
                      onClick={() => setIndex(pageIndex)}
                      aria-label={`Go to page ${pageIndex + 1}`}
                    >
                      {pageIndex + 1}
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </main>
    </>
  )
}
