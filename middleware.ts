import { NextResponse, type NextRequest } from 'next/server'

/**
 * Single choke point guarding every API surface on port 3000 — both the
 * Next.js /api/* routes and the /engine/* proxy to the daemon. This is the
 * surface a tunnel (ngrok) exposes to the public internet.
 *
 * Auth model (only active when AI_OFFICE_SECRET is set — unset = open dev mode):
 *  - Browser dashboard: visit once with `?key=<secret>`; we set an httpOnly,
 *    SameSite=Strict cookie and redirect. All later fetch() calls carry it
 *    automatically. SameSite=Strict also means a malicious site's cross-origin
 *    request won't include the cookie → drive-by CSRF is blocked.
 *  - Programmatic (curl): send `Authorization: Bearer <secret>`.
 *
 * The cookie is forwarded through the /engine proxy to the daemon, which does
 * its own matching check — so the daemon is protected even if reached directly.
 */
const COOKIE_NAME = 'ai_office_token'
const GUARDED = [/^\/api\//, /^\/engine\//]

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function presentedToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization')
  if (auth?.startsWith('Bearer ')) return auth.slice(7)
  const header = req.headers.get('x-ai-office-secret')
  if (header) return header
  return req.cookies.get(COOKIE_NAME)?.value ?? null
}

export function middleware(req: NextRequest) {
  const secret = process.env.AI_OFFICE_SECRET?.trim()
  if (!secret) return NextResponse.next() // dev mode: no secret configured

  const url = req.nextUrl

  // One-time bootstrap: `?key=<secret>` on any path sets the cookie + redirects
  // to the clean URL so the secret doesn't linger in history/referrers.
  const key = url.searchParams.get('key')
  if (key && timingSafeEqual(key, secret)) {
    const clean = url.clone()
    clean.searchParams.delete('key')
    const res = NextResponse.redirect(clean)
    res.cookies.set(COOKIE_NAME, secret, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    })
    return res
  }

  const guarded = GUARDED.some((re) => re.test(url.pathname))
  if (!guarded) return NextResponse.next() // let the page shell load

  const token = presentedToken(req)
  if (token && timingSafeEqual(token, secret)) return NextResponse.next()

  return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
}

// Run on everything except Next internals and static assets, so the `?key=`
// bootstrap works on the dashboard page too.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
