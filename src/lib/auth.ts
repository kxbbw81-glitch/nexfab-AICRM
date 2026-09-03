import crypto from 'node:crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { User } from '@prisma/client'
import { db } from '@/lib/db'

/**
 * NexFab CRM 认证与数据权限模块
 *
 * 会话机制：HMAC-SHA256 签名的 HTTP-only Cookie（nexfab_session）
 * 数据权限：sales 角色只能访问自己名下的数据；sales_manager / management / super_admin / finance 可见全部
 */

export const SESSION_COOKIE = 'nexfab_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 天

function sessionCookieSecure(): boolean {
  const configured = process.env.SESSION_COOKIE_SECURE
  if (configured === 'true') return true
  if (configured === 'false') return false
  return process.env.NODE_ENV === 'production'
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET
  // 修复说明：[P0-会话密钥]，原因：生产环境缺少 AUTH_SECRET 时回退到公开默认值，攻击者可伪造会话；生产环境必须显式配置密钥。
  if (!secret && process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET 未配置')
  return secret || 'nexfab-dev-secret-change-in-production'
}

// ============ 会话令牌 ============

interface SessionPayload {
  uid: string
  iat: number
  exp: number
}

function sign(data: string): string {
  return crypto.createHmac('sha256', getSecret()).update(data).digest('base64url')
}

export function createSessionToken(userId: string): string {
  const now = Date.now()
  const payload: SessionPayload = { uid: userId, iat: now, exp: now + SESSION_TTL_MS }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body)}`
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [body, signature] = token.split('.')
    if (!body || !signature) return null
    const expected = sign(body)
    // 时间安全比较，防止时序攻击
    const a = Buffer.from(signature)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as SessionPayload
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

// ============ Cookie 读写 ============

export async function setSessionCookie(userId: string): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, createSessionToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    // 修复说明：[P0-登录会话]，原因：当前 /new 使用 HTTP 地址时，生产环境默认 Secure Cookie 不会被浏览器回传，登录后会立即跳回登录页；由部署环境显式声明是否启用 Secure。
    secure: sessionCookieSecure(),
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  })
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 })
}

// ============ 记住我刷新令牌（Remember-me Refresh Token） ============

/**
 * 长效刷新令牌（30 天），存 localStorage，用于会话 Cookie 过期后的静默重登。
 * 安全设计：
 * - 令牌签名绑定用户「当前 passwordHash」——修改密码后旧令牌全部自动失效
 * - 校验时从数据库实时加载用户，停用账号立即失效
 * - 与会话令牌格式隔离（rt. 前缀），不会被会话校验逻辑误读
 */
export const REMEMBER_COOKIE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 天

interface RememberPayload {
  uid: string
  iat: number
  exp: number
}

function signRemember(body: string, passwordHash: string): string {
  // 密钥 + 用户当前密码哈希双重绑定
  return crypto
    .createHmac('sha256', getSecret() + ':' + passwordHash)
    .update(body)
    .digest('base64url')
}

export function createRememberToken(userId: string, passwordHash: string): string {
  const now = Date.now()
  const payload: RememberPayload = { uid: userId, iat: now, exp: now + REMEMBER_COOKIE_TTL_MS }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `rt.${body}.${signRemember(body, passwordHash)}`
}

/**
 * 校验刷新令牌：签名（含当前密码哈希绑定）+ 有效期 + 账号状态全部通过才放行。
 * 通过后返回用户（供刷新端点重建会话 Cookie），否则 null。
 */
export async function verifyRememberToken(token: string): Promise<PublicUser | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3 || parts[0] !== 'rt') return null
    const [, body, signature] = parts
    if (!body || !signature) return null
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as RememberPayload
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null
    const user = await db.user.findUnique({ where: { id: payload.uid } })
    if (!user || !user.isActive || !user.passwordHash) return null
    const expected = signRemember(body, user.passwordHash)
    const a = Buffer.from(signature)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    return toPublicUser(user)
  } catch {
    return null
  }
}

// ============ 会话用户 ============

export type PublicUser = Omit<User, 'passwordHash'>

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _ignored, ...rest } = user
  return rest
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null
  const payload = verifySessionToken(token)
  if (!payload) return null
  const user = await db.user.findUnique({ where: { id: payload.uid } })
  if (!user || !user.isActive) return null
  return toPublicUser(user)
}

// ============ 路由守卫 ============

const MANAGER_ROLES = ['super_admin', 'management', 'sales_manager']
const ALL_ROLES = ['super_admin', 'management', 'sales_manager', 'sales', 'finance']

type GuardResult =
  | { ok: true; user: PublicUser }
  | { ok: false; response: NextResponse }

/**
 * API 路由守卫：校验会话，可选校验角色
 * 用法：
 *   const auth = await requireAuth()
 *   if (!auth.ok) return auth.response
 *   const user = auth.user
 */
export async function requireAuth(roles?: string[]): Promise<GuardResult> {
  const user = await getSessionUser()
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: '未登录或会话已过期' },
        { status: 401 }
      ),
    }
  }
  if (roles && roles.length > 0) {
    const granted = [...roles].some((r) => r === user.primaryRole)
    if (!granted) {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: '无权限执行此操作' },
          { status: 403 }
        ),
      }
    }
  }
  return { ok: true, user }
}

export function isManager(user: PublicUser): boolean {
  return MANAGER_ROLES.includes(user.primaryRole)
}

export function isSuperAdmin(user: PublicUser): boolean {
  return user.primaryRole === 'super_admin'
}

// ============ 数据权限范围 ============

/**
 * 客户数据范围过滤：
 * - sales：仅自己名下（ownerId = 自己）
 * - 其他角色（经理以上 / 财务）：全部
 * 返回 Prisma where 片段，调用方合并进自己的 where
 */
export function customerScopeWhere(user: PublicUser): Record<string, unknown> {
  if (user.primaryRole === 'sales') {
    return { ownerId: user.id }
  }
  return {}
}

/**
 * 线索/商机数据范围过滤：sales 仅看分配给自己的
 */
export function assignedScopeWhere(user: PublicUser): Record<string, unknown> {
  if (user.primaryRole === 'sales') {
    return { assignedTo: user.id }
  }
  return {}
}

/**
 * 商机数据范围过滤：sales 仅看本人名下（ownerId），其余角色全量
 */
export function opportunityScopeWhere(user: PublicUser): Record<string, unknown> {
  if (user.primaryRole === 'sales') {
    return { ownerId: user.id }
  }
  return {}
}

// ============ 数据权限范围（dataScope 驱动，V3.12 第九章） ============

/**
 * 基于 user.dataScope 的数据范围过滤（async，team 分支需查团队成员）。
 * - personal：仅本人名下
 * - team：团队成员名下（含自己）
 * - global / super：全部
 * 调用方：const scope = await dataScopeWhere(user, 'ownerId'); 合并进 where
 */
export async function dataScopeWhere(
  user: PublicUser,
  ownerField = 'ownerId'
): Promise<Record<string, unknown>> {
  const scope = user.dataScope || 'personal'
  if (scope === 'personal') {
    return { [ownerField]: user.id }
  }
  if (scope === 'team' && user.teamId) {
    const members = await db.user.findMany({
      where: { teamId: user.teamId },
      select: { id: true },
    })
    const ids = members.map((m) => m.id)
    if (ids.length === 0) return { [ownerField]: user.id }
    return { [ownerField]: { in: ids } }
  }
  // global / super → 全部
  return {}
}

/**
 * 个人数据硬边界：待办/备忘/Agent 会话任何角色仅本人可见（文档安全边界，无视 dataScope）。
 * 同步，直接返回本人过滤。
 */
export function personalOnlyWhere(user: PublicUser, ownerField = 'userId'): Record<string, unknown> {
  return { [ownerField]: user.id }
}

// ============ 密码工具（scrypt，无外部依赖） ============

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string | null): boolean {
  // 修复说明：[P0-认证绕过]，原因：空 passwordHash 会使任意人仅凭已知邮箱登录；缺少密码哈希必须拒绝认证，迁移脚本会转换既有 scrypt 哈希。
  if (!stored) return false
  const parts = stored.split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, salt, hash] = parts
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex')
  const a = Buffer.from(candidate, 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export { MANAGER_ROLES, ALL_ROLES }
