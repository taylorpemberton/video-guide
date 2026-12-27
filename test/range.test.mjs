import { test } from 'node:test'
import assert from 'node:assert/strict'
import { serveRange } from '../src/range.js'

const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)

// Like the real binding: uneven chunks, no Content-Length, and Range ignored.
function env() {
  return {
    ASSETS: {
      fetch: async (request) => {
        assert.equal(request.headers.get('Range'), null)
        const chunks = [bytes.slice(0, 7), bytes.slice(7, 400), bytes.slice(400)]
        const body = new ReadableStream({ pull: (c) => (chunks.length ? c.enqueue(chunks.shift()) : c.close()) })
        return new Response(body, { headers: { 'Content-Type': 'video/mp4', ETag: '"v1"', 'X-Robots-Tag': 'noindex' } })
      },
    },
  }
}
const get = (headers = {}) => serveRange(new Request('https://guide.example/clips/test.mp4', { headers }), env(), { waitUntil: () => {} }, bytes.length)
const read = async (response) => new Uint8Array(await response.arrayBuffer())

for (const [range, from, to] of [
  ['bytes=0-1', 0, 1],
  ['bytes=0-', 0, 999],
  ['bytes=5-450', 5, 450],
  ['bytes=400-9999', 400, 999],
  ['bytes=-10', 990, 999],
]) {
  test(`a clip answers ${range} with that part of the file`, async () => {
    const response = await get({ Range: range })
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('Content-Range'), `bytes ${from}-${to}/1000`)
    assert.equal(response.headers.get('Content-Length'), String(to - from + 1))
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex')
    assert.deepEqual(await read(response), bytes.slice(from, to + 1))
  })
}

test('a clip without a usable Range comes back whole', async () => {
  for (const headers of [{}, { Range: 'bytes=0-1,5-6' }, { Range: 'bytes=0-1', 'If-Range': '"old"' }]) {
    const response = await get(headers)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Accept-Ranges'), 'bytes')
    assert.deepEqual(await read(response), bytes)
  }
})

test('a range past the end of a clip is refused', async () => {
  const response = await get({ Range: 'bytes=1000-' })
  assert.equal(response.status, 416)
  assert.equal(response.headers.get('Content-Range'), 'bytes */1000')
})
