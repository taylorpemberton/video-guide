// Cloudflare's static files ignore Range requests: they always send the whole file. An iPhone
// will not play a video unless the server answers with the part it asked for, so the video
// clips go through here.

// One range only ("bytes=0-1", "bytes=500-", "bytes=-500"), which is all a video player sends.
function parse(header, size) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header.trim()) ?? []
  if (from === undefined || (!from && !to)) return null
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  return { start, end, ok: start <= end && start < size }
}

// Copies bytes start..end from the file and stops reading there, so a clip is never held in memory.
async function copy(body, writable, start, end) {
  const reader = body.getReader()
  const writer = writable.getWriter()
  for (const { closed } of [reader, writer]) closed.catch(() => {})
  try {
    for (let at = 0; at <= end; ) {
      const { done, value } = await reader.read()
      if (done) break
      const part = value.subarray(Math.max(0, start - at), Math.max(0, end + 1 - at))
      at += value.length
      if (part.length) await writer.write(part)
    }
    await writer.close()
  } catch (error) {
    // The player closes the connection when it skips ahead. That is normal.
    await writer.abort(error).catch(() => {})
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// `size` is the clip's length in bytes. Cloudflare does not tell the worker how long a file is, and
// a Range answer must say it. scripts/cut.mjs writes it to guide.json.
export async function serveRange(request, env, ctx, size) {
  const plain = new Request(request)
  plain.headers.delete('Range')
  const file = await env.ASSETS.fetch(plain)
  // A 304 has no body, so pass it on as it is.
  if (file.status !== 200) return file

  const headers = new Headers(file.headers)
  headers.set('Accept-Ranges', 'bytes')
  const asked = request.headers.get('Range')
  const same = request.headers.get('If-Range')
  const range = request.method === 'GET' && asked && (!same || same === headers.get('ETag')) ? parse(asked, size) : null
  if (!range) return new Response(file.body, { status: 200, headers })

  if (!range.ok) {
    await file.body.cancel()
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  const length = range.end - range.start + 1
  // FixedLengthStream is Cloudflare's own. It keeps the Content-Length header, which iPhones need.
  const { readable, writable } = globalThis.FixedLengthStream ? new FixedLengthStream(length) : new TransformStream()
  ctx.waitUntil(copy(file.body, writable, range.start, range.end))
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  headers.set('Content-Length', String(length))
  return new Response(readable, { status: 206, headers })
}
