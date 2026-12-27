import { test } from 'node:test'
import assert from 'node:assert/strict'
import { serveGuide } from '../src/gate.js'

const SITE = 'https://guide.example'
const GUIDE = { title: 'Plants & "pots"', chapters: [{ file: '01-can', bytes: 9 }] }
const setup = (password = 'test-password') => {
  let used = 0
  const env = { GUIDE_PASSWORD: password, ASSETS: { fetch: async () => new Response('the guide', { headers: { 'Cache-Control': 'public' } }) } }
  const open = (path, init) => serveGuide(new Request(SITE + path, init), env, { waitUntil: () => {} }, GUIDE, async (max) => ++used <= max)
  const signIn = (given) => {
    const body = new URLSearchParams({ password: given }).toString()
    return open('/', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(body.length) } })
  }
  return { env, open, signIn }
}
const cookieOf = (response) => response.headers.get('Set-Cookie').split(';')[0]

test('every file is locked without the password', async () => {
  const { open } = setup()
  for (const path of ['/index.html', '/guide.json', '/clips/01-can.mp4', '/clips/01-c%61n.mp4', '/thumbs/01-can.jpg', '//', '//preview.jpg', '/preview.jpg/', '/x/../guide.json']) {
    const response = await open(path)
    assert.equal(response.status, 401, path)
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/)
    assert.doesNotMatch(await response.text(), /the guide/)
  }
})

test('the link shows the password form and a safe title, and the preview picture is public', async () => {
  const { open } = setup()
  const response = await open('/')
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.match(html, /name="password"/)
  assert.match(html, /og:title" content="Plants &#38; &#34;pots&#34;"/)
  assert.match(html, /og:image" content="https:\/\/guide\.example\/preview\.jpg"/)
  assert.doesNotMatch(html, /the guide/)
  assert.equal((await open('/preview.jpg')).status, 200)
})

test('the right password opens the guide, also with a space after it', async () => {
  const { open, signIn } = setup()
  for (const given of ['test-password', 'test-password ']) {
    const response = await signIn(given)
    assert.equal(response.status, 303)
    assert.match(response.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/)
    const page = await open('/', { headers: { Cookie: `other=1; ${cookieOf(response)}` } })
    assert.equal(await page.text(), 'the guide')
    assert.match(page.headers.get('Cache-Control'), /private/)
  }
})

test('a wrong password, a changed cookie and an old cookie do not open it', async () => {
  const { env, open, signIn } = setup()
  const wrong = await signIn('nope')
  assert.equal(wrong.status, 401)
  assert.equal(wrong.headers.get('Set-Cookie'), null)
  const cookie = cookieOf(await signIn('test-password'))
  const [, expires, signature] = /=(\d+)\.(.+)/.exec(cookie)
  const locked = async (value) => assert.equal((await open('/guide.json', { headers: { Cookie: value } })).status, 401)
  await locked(`guide=${Number(expires) + 1}.${signature}`)
  await locked(`guide=1.${signature}`)
  env.GUIDE_PASSWORD = 'new-password'
  await locked(cookie)
})

test('tries run out', async () => {
  const { signIn } = setup()
  for (let i = 0; i < 10; i++) assert.equal((await signIn('nope')).status, 401)
  assert.equal((await signIn('test-password')).status, 429)
})

test('without a password set, the guide stays locked', async () => {
  const { open, signIn } = setup('')
  assert.equal((await open('/')).status, 503)
  assert.equal((await signIn('')).status, 503)
})
