import { NextRequest, NextResponse } from 'next/server'
import { setSessionCookie, verifyRememberToken } from '@/lib/auth'

/**
 * POST /api/auth/refresh  会话过期后的静默重登
 * body: { rememberToken }
 * - 令牌由登录时签发（30 天），签名绑定签发时的密码哈希
 * - 改密码 / 停用账号 / 令牌过期 → 401，客户端应回退到角色卡登录
 * 成功后重建 HTTP-only 会话 Cookie，返回最新用户数据
 */
export async function POST(request: NextRequest) {
  try {
    const { rememberToken } = await request.json()
    if (!rememberToken || typeof rememberToken !== 'string') {
      return NextResponse.json({ success: false, error: '缺少刷新令牌' }, { status: 400 })
    }
    const user = await verifyRememberToken(rememberToken)
    if (!user) {
      return NextResponse.json(
        { success: false, error: '刷新令牌无效或已过期' },
        { status: 401 }
      )
    }
    await setSessionCookie(user.id)
    return NextResponse.json({ success: true, data: user })
  } catch (error) {
    console.error('Auth refresh error:', error)
    return NextResponse.json({ success: false, error: '刷新会话失败' }, { status: 500 })
  }
}
