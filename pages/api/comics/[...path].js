import fs from 'fs'
import path from 'path'

const COMIC_EXTENSIONS = new Set(['.png', '.pdf'])

export default function handler(req, res) {
  const requestedPath = Array.isArray(req.query.path) ? req.query.path : []
  const comicsRoot = path.join(process.cwd(), 'comics')
  const fullPath = path.join(comicsRoot, ...requestedPath)
  const normalizedPath = path.normalize(fullPath)

  if (!normalizedPath.startsWith(comicsRoot)) {
    res.status(400).end('Invalid path')
    return
  }

  const extension = path.extname(normalizedPath).toLowerCase()
  if (!COMIC_EXTENSIONS.has(extension)) {
    res.status(400).end('Unsupported file type')
    return
  }

  let stats
  try {
    stats = fs.statSync(normalizedPath)
  } catch (error) {
    res.status(404).end('Not found')
    return
  }

  if (!stats.isFile()) {
    res.status(404).end('Not found')
    return
  }

  const contentType = extension === '.pdf' ? 'application/pdf' : 'image/png'
  res.setHeader('Content-Type', contentType)
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.setHeader('Accept-Ranges', 'bytes')

  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d+)-(\d+)?$/.exec(range)
    if (!match) {
      res.status(416).end('Invalid range')
      return
    }

    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : stats.size - 1

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stats.size) {
      res.status(416).end('Invalid range')
      return
    }

    const chunkSize = end - start + 1
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`)
    res.setHeader('Content-Length', chunkSize)

    const stream = fs.createReadStream(normalizedPath, { start, end })
    stream.on('error', () => {
      res.status(500).end('Failed to read file')
    })
    stream.pipe(res)
    return
  }

  res.setHeader('Content-Length', stats.size)
  const stream = fs.createReadStream(normalizedPath)
  stream.on('error', () => {
    res.status(500).end('Failed to read file')
  })
  stream.pipe(res)
}
