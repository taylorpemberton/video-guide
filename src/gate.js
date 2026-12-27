// Locks every file (page, pictures and clips) behind one password. The password is the secret
// GUIDE_PASSWORD. Without it, the guide stays locked.

import { serveRange } from './range.js'

const COOKIE = 'guide'
const DAYS = 90
// Tries per network per hour.
const TRIES = 10
// The only public file. Messaging apps show it in the link preview.
const PREVIEW = '/preview.jpg'
const HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, noimageindex',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "frame-ancestors 'none'",
}

// A signature made with the password, so a new password also signs out every old cookie.
async function sign(password, text) {
  const encode = (value) => new TextEncoder().encode(value)
  const key = await crypto.subtle.importKey('raw', encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(text)))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Reads every character, so the time taken says nothing about where two signatures differ.
function same(a, b) {
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function signedIn(request, password) {
  const [, expires, signature] = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})(?:;|$)`).exec(request.headers.get('Cookie') ?? '') ?? []
  return Boolean(signature) && Number(expires) > Date.now() && same(signature, await sign(password, `open:${expires}`))
}

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

function passwordPage({ guide, origin }, message, status) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0a0a0a">
<title>Password</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(guide.title)}">
<meta property="og:url" content="${origin}/">
<meta property="og:image" content="${origin}${PREVIEW}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<style>
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: #0a0a0a; color: #fff; font: 400 16px/1.5 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
form { width: 100%; max-width: 320px; display: flex; flex-direction: column; gap: 12px; }
label { font-size: 18px; font-weight: 500; }
input, button { width: 100%; height: 48px; border-radius: 24px; font: inherit; }
input { padding: 0 20px; border: 1px solid #3a3a3a; background: #161616; color: #fff; }
input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button { border: 0; background: #fff; color: #000; cursor: pointer; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
p { margin: 0; color: #ff8a80; font-size: 14px; }
</style>
</head>
<body>
<form method="post" action="/">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" required autofocus${message ? ' aria-describedby="message"' : ''}>
${message ? `<p id="message" role="alert">${message}</p>` : ''}
<button>Open</button>
</form>
<script>document.querySelector('form').action += location.hash</script>
</body>
</html>`
  return new Response(html, { status, headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } })
}

async function signIn(request, password, takeTry, show) {
  // A real form is tiny. Anything else is not read.
  const length = Number(request.headers.get('Content-Length'))
  if (!length || length > 2048) return show('Please try again.', 400)
  try {
    if (!(await takeTry(TRIES))) return show('Too many tries. Please wait an hour.', 429)
  } catch (error) {
    // Without the limiter, a script could guess without end.
    console.error('Limiter failed', error.message)
    return show('Please try again in a minute.', 503)
  }
  const given = new URLSearchParams(await request.text()).get('password')?.trim() ?? ''
  if (!same(await sign(password, given), await sign(password, password))) return show('That password is not right.', 401)
  const expires = Date.now() + DAYS * 864e5
  const cookie = `${COOKIE}=${expires}.${await sign(password, `open:${expires}`)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: '/', 'Set-Cookie': cookie } })
}

// `takeTry(max)` uses one of this network's tries and says if one was left.
export async function serveGuide(request, env, ctx, guide, takeTry) {
  const { pathname, origin } = new URL(request.url)
  const show = (message, status) => passwordPage({ guide, origin }, message, status)
  const open = pathname === PREVIEW
  if (!open) {
    const password = env.GUIDE_PASSWORD?.trim()
    if (!password) return show('This guide has no password yet, so it is locked.', 503)
    if (request.method === 'POST') return signIn(request, password, takeTry, show)
    // Messaging apps only show a preview for a page that answers 200. Every file stays 401.
    if (!(await signedIn(request, password))) return show('', pathname === '/' ? 200 : 401)
  }
  const clip = guide.chapters.find(({ file }) => pathname === `/clips/${file}.mp4`)
  const file = await (clip ? serveRange(request, env, ctx, clip.bytes) : env.ASSETS.fetch(request))
  const response = new Response(file.body, file)
  for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value)
  // The browser may keep a copy. Shared caches may not.
  response.headers.set('Cache-Control', open ? 'public, max-age=3600' : 'private, no-cache')
  return response
}
