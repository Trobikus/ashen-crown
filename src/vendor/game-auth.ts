// Vendored copy of @grimoire/game-auth (Grimoire-Launcher, sdk/game-auth/src/index.ts).
// Nicht hier ändern — Quelle ist das Launcher-Repo; siehe src/vendor/README.md.
/**
 * @grimoire/game-auth: tells a game WHICH Grimoire account is playing, so saves (and later purchases) are attached to the right account, and keeps the game locked without one.
 *
 * The games are free, but they only start with an account: no launcher login, no play. There is no guest mode.
 *
 * Engine-independent on purpose: no dependencies, only `fetch`. Runs in a browser, a Tauri/Electron webview, Node and Deno/Bun.
 * Engines without JavaScript (Unity, Godot, Unreal) implement the same tiny protocol (see docs/GAME_LOGIN.md, "Protokoll").
 *
 * What the game receives from the launcher is a GAME TOKEN: short-lived, bound to this one game, able to do exactly one thing
 * (ask the server who is playing). It is not the launcher's access or refresh token and never carries the password.
 */

export const ENV_TOKEN = 'GRIMOIRE_GAME_TOKEN'
export const ENV_PRODUCT = 'GRIMOIRE_PRODUCT_ID'
export const ENV_PLAYER_ID = 'GRIMOIRE_PLAYER_ID'
export const ENV_OFFLINE_UNTIL = 'GRIMOIRE_OFFLINE_UNTIL'
export const DEFAULT_BASE_URL = 'https://grimoire-interactive.de'
export const SESSION_PATH = '/api/account/game-session'

export interface LaunchContext {
  /** Game token from the launcher, or null if the game was not started by the launcher (or the launcher was offline). */
  token: string | null
  /** Product the launcher believes it started (cross-check against the game's own id). */
  productId: string | null
  /** Pseudonymous player id the launcher got when it minted the token; lets an offline start still attach saves to the account. */
  playerId: string | null
  /** Epoch ms until which the launcher allows an offline start (it could not reach the server, but the last login check is recent). */
  offlineUntil: number | null
}

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/
const PRODUCT_SHAPE = /^[a-z0-9][a-z0-9._-]{2,63}$/
const PLAYER_SHAPE = /^[0-9a-f]{32}$/

/**
 * Reads what the launcher put into the process environment. With `consume: true` (Node/Deno style `process.env`) the variables are
 * deleted afterwards, so child processes of the game do not inherit the token.
 * Anything malformed is treated as absent: the game then counts as "not started by the launcher" and stays locked.
 */
export function readLaunchContext(env: Record<string, string | undefined>, options: { consume?: boolean } = {}): LaunchContext {
  const token = env[ENV_TOKEN]
  const product = env[ENV_PRODUCT]
  const player = env[ENV_PLAYER_ID]
  const until = env[ENV_OFFLINE_UNTIL]
  if (options.consume) for (const k of [ENV_TOKEN, ENV_PRODUCT, ENV_PLAYER_ID, ENV_OFFLINE_UNTIL]) delete env[k]
  return {
    token: token !== undefined && TOKEN_SHAPE.test(token) ? token : null,
    productId: product !== undefined && PRODUCT_SHAPE.test(product) ? product : null,
    playerId: player !== undefined && PLAYER_SHAPE.test(player) ? player : null,
    offlineUntil: until !== undefined && /^[0-9]{10,16}$/.test(until) ? Number(until) : null,
  }
}

export type DenyReason =
  | 'not_launched' //     no token from the launcher and no valid offline start: log in through the launcher
  | 'product_mismatch' // the launcher started a different product than this game's id
  | 'invalid_token' //    the launcher login ended (logout, password change): sign in again
  | 'token_expired' //    the token ran out before the first successful check: start the game through the launcher again
  | 'offline' //          first check could not reach the server and the launcher granted no offline start
  | 'grace_expired' //    the server could not be reached for longer than the offline grace
  | 'bad_response' //     the server answered something this library does not understand

export type GuardState =
  | { status: 'pending' }
  /** Confirmed by the server a moment ago. Safe to show the shop and to attach cloud data. */
  | { status: 'signedIn'; productId: string; playerId: string; verifiedAt: number; nextCheckAt: number | null }
  /** The account is known (earlier check or launcher), the server cannot be reached right now. Play goes on until `graceUntil`; saves stay local and sync later. */
  | { status: 'offline'; productId: string; playerId: string | null; graceUntil: number; cause: 'network' | 'launcher-offline' }
  /** The game must not run: show the sign-in hint. */
  | { status: 'denied'; reason: DenyReason }

export interface GuardOptions {
  /** This game's product id, e.g. "grimoire.ashen-crown". Compiled into the game; never read from the environment. */
  productId: string
  launch: LaunchContext
  /** Fixed to the Grimoire server by default. Only https is accepted (plain http only for 127.0.0.1 and only with allowInsecureLoopback). */
  baseUrl?: string
  allowInsecureLoopback?: boolean
  /** Tauri games without CORS access can pass a fetch that runs in the native layer. */
  fetch?: typeof fetch
  /** Epoch ms clock; replaceable for tests. */
  now?: () => number
  timeoutMs?: number
  onChange?: (state: GuardState) => void
}

const MIN_RECHECK_S = 60
const MAX_RECHECK_S = 3600
const MIN_GRACE_S = 60
const MAX_GRACE_S = 3600

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback
}

export function resolveBaseUrl(baseUrl: string | undefined, allowInsecureLoopback = false): string {
  const url = new URL(baseUrl ?? DEFAULT_BASE_URL)
  const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1' && allowInsecureLoopback
  if (url.protocol !== 'https:' && !loopback) throw new Error('Grimoire: only https is accepted for the account server')
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Grimoire: baseUrl must be a plain origin')
  return url.origin
}

export class AccountGuard {
  readonly productId: string
  private readonly launch: LaunchContext
  private token: string | null
  private readonly base: string
  private readonly doFetch: typeof fetch
  private readonly now: () => number
  private readonly timeoutMs: number
  private readonly listeners = new Set<(s: GuardState) => void>()
  private current: GuardState = { status: 'pending' }
  private lastPlayerId: string | null
  private lastOkAt: number | null = null
  private graceMs = 30 * 60 * 1000
  private timer: ReturnType<typeof setTimeout> | null = null
  private inflight: Promise<GuardState> | null = null
  private stopped = false

  constructor(options: GuardOptions) {
    if (!PRODUCT_SHAPE.test(options.productId)) throw new Error('Grimoire: invalid productId')
    this.productId = options.productId
    this.launch = options.launch
    this.token = options.launch.token
    this.lastPlayerId = options.launch.productId === options.productId ? options.launch.playerId : null
    this.base = resolveBaseUrl(options.baseUrl, options.allowInsecureLoopback)
    this.doFetch = options.fetch ?? ((...a) => globalThis.fetch(...a))
    this.now = options.now ?? Date.now
    this.timeoutMs = options.timeoutMs ?? 8000
    if (options.onChange) this.listeners.add(options.onChange)
  }

  /** Current state. An offline grace that has run out is reported as denied('grace_expired') even before the next check. */
  get state(): GuardState {
    const s = this.current
    if (s.status === 'offline' && this.now() >= s.graceUntil) return { status: 'denied', reason: 'grace_expired' }
    return s
  }

  /** True while the game may run: signed in, or offline inside the grace period. */
  get canPlay(): boolean {
    const s = this.state.status
    return s === 'signedIn' || s === 'offline'
  }

  /** The pseudonymous id to attach saves to, or null when no account is known. Available as soon as the launcher passed it (before the first check). */
  get playerId(): string | null {
    const s = this.state
    if (s.status === 'signedIn') return s.playerId
    if (s.status === 'offline') return s.playerId
    return s.status === 'pending' ? this.lastPlayerId : null
  }

  /** True only while the server has confirmed the account recently: the condition for showing a shop or syncing cloud data. */
  get canPurchase(): boolean {
    return this.current.status === 'signedIn'
  }

  onChange(listener: (s: GuardState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** First check plus periodic re-checks (interval chosen by the server, clamped to 1 to 60 minutes). Resolves with the first result. */
  async start(): Promise<GuardState> {
    this.stopped = false
    const first = await this.check()
    this.schedule()
    return first
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.token = null // not needed any more; do not keep it in memory
  }

  /** One check against the server. Concurrent calls share one request. Never throws. */
  check(): Promise<GuardState> {
    this.inflight ??= this.run().finally(() => {
      this.inflight = null
    })
    return this.inflight
  }

  /** The bearer token for the game's OWN later calls to the shop or cloud-save endpoints, or null. Never put it into logs or files. */
  get bearer(): string | null {
    return this.current.status === 'signedIn' ? this.token : null
  }

  private set(next: GuardState): GuardState {
    this.current = next
    if (next.status === 'denied') this.lastPlayerId = null
    for (const l of this.listeners) {
      try {
        l(next)
      } catch {
        /* a broken listener must not break the check */
      }
    }
    return next
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.stopped) return
    const s = this.current
    let at: number | null = null
    if (s.status === 'signedIn') at = s.nextCheckAt
    else if (s.status === 'offline' && this.token !== null) at = this.now() + 30_000 // offline: look again soon, the grace is ticking
    if (at === null) return
    const t = setTimeout(() => void this.check().then(() => this.schedule()), Math.max(1000, at - this.now()))
    ;(t as { unref?: () => void }).unref?.()
    this.timer = t
  }

  private async run(): Promise<GuardState> {
    const { launch } = this
    if (launch.productId !== null && launch.productId !== this.productId) return this.set({ status: 'denied', reason: 'product_mismatch' })
    if (this.token === null) {
      // No token. The only way in is a launcher-granted offline start (the launcher saw a recent successful login but had no network).
      return this.launcherOffline() ?? this.set({ status: 'denied', reason: 'not_launched' })
    }

    let res: Response
    try {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), this.timeoutMs)
      try {
        res = await this.doFetch(this.base + SESSION_PATH, {
          method: 'GET',
          headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
          signal: ctl.signal,
        })
      } finally {
        clearTimeout(timer)
      }
    } catch {
      return this.unreachable()
    }

    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      /* handled by status below */
    }
    const error = body !== null && typeof body === 'object' ? (body as Record<string, unknown>).error : undefined

    if (res.status === 200) return this.accept(body)
    if (res.status === 401 && error === 'token_expired') {
      // The account was confirmed earlier in this session: stay signed in as far as the game can tell, just stop asking
      // (the token cannot be renewed from here). Shop calls need a fresh start through the launcher.
      if (this.current.status === 'signedIn') return this.set({ ...this.current, nextCheckAt: null })
      return this.launcherOffline() ?? this.set({ status: 'denied', reason: 'token_expired' })
    }
    if (res.status === 401) return this.set({ status: 'denied', reason: 'invalid_token' })
    if (res.status === 429 || res.status >= 500) return this.unreachable() // the server is struggling: same as offline, never a verdict
    return this.set({ status: 'denied', reason: 'bad_response' })
  }

  /** Offline start granted by the launcher (needs the player id and an unexpired deadline for this very product). */
  private launcherOffline(): GuardState | null {
    const { launch } = this
    if (launch.offlineUntil === null || launch.productId !== this.productId || launch.playerId === null || launch.offlineUntil <= this.now()) return null
    return this.set({ status: 'offline', productId: this.productId, playerId: launch.playerId, graceUntil: launch.offlineUntil, cause: 'launcher-offline' })
  }

  private accept(body: unknown): GuardState {
    const b = body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : {}
    if (b.productId !== this.productId || typeof b.playerId !== 'string' || !PLAYER_SHAPE.test(b.playerId)) {
      return this.set({ status: 'denied', reason: b.productId !== undefined && b.productId !== this.productId ? 'product_mismatch' : 'bad_response' })
    }
    const now = this.now()
    const recheck = clamp(b.recheckSeconds, MIN_RECHECK_S, MAX_RECHECK_S, 900)
    this.graceMs = clamp(b.offlineGraceSeconds, MIN_GRACE_S, MAX_GRACE_S, 1800) * 1000
    this.lastOkAt = now
    this.lastPlayerId = b.playerId
    return this.set({ status: 'signedIn', productId: this.productId, playerId: b.playerId, verifiedAt: now, nextCheckAt: now + recheck * 1000 })
  }

  /** The server could not be asked (network, timeout, 429, 5xx). Never a verdict by itself: only the grace running out stops the game. */
  private unreachable(): GuardState {
    if (this.lastOkAt !== null) {
      const graceUntil = this.lastOkAt + this.graceMs
      if (this.now() < graceUntil) return this.set({ status: 'offline', productId: this.productId, playerId: this.lastPlayerId, graceUntil, cause: 'network' })
      return this.set({ status: 'denied', reason: 'grace_expired' })
    }
    return this.launcherOffline() ?? this.set({ status: 'denied', reason: 'offline' })
  }
}
