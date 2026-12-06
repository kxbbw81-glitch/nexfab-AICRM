'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ThemeProvider } from 'next-themes'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Shield, Crown, Users, UserCheck, Wallet,
  ArrowRight, Zap,
} from 'lucide-react'
import { useCRMStore } from '@/store/use-crm-store'
import type { User } from '@prisma/client'
import type { ModuleKey } from '@/lib/types'
import { ROLE_LABELS } from '@/lib/types'
import { cn } from '@/lib/utils'

// Components
import { useCRMKeyboard } from '@/hooks/use-crm-keyboard'
import { CRMSidebar } from '@/components/crm/crm-sidebar'
import { CRMHeader } from '@/components/crm/crm-header'
import { WorkbenchView } from '@/components/crm/views/workbench-view'
import { CustomerListView } from '@/components/crm/views/customer-list-view'
import { CustomerDetailDrawer } from '@/components/crm/views/customer-detail-drawer'
import { CustomerFormDialog } from '@/components/crm/views/customer-form-dialog'
import { InquiryListView } from '@/components/crm/views/inquiry-list-view'
import { OpportunityKanbanView } from '@/components/crm/views/opportunity-kanban-view'
import { InquiryDetailDrawer } from '@/components/crm/views/inquiry-detail-drawer'
import { InquiryFormDialog } from '@/components/crm/views/inquiry-form-dialog'
import { ProductListView } from '@/components/crm/views/product-list-view'
import { ProductFormDialog } from '@/components/crm/views/product-form-dialog'
import { QuotationListView } from '@/components/crm/views/quotation-list-view'
import { QuotationDetailDrawer } from '@/components/crm/views/quotation-detail-drawer'
import { QuotationFormDialog } from '@/components/crm/views/quotation-form-dialog'
import { OrderListView } from '@/components/crm/views/order-list-view'
import { OrderDetailDrawer } from '@/components/crm/views/order-detail-drawer'
import { SampleDetailDrawer } from '@/components/crm/views/sample-detail-drawer'
import { OrderFormDialog } from '@/components/crm/views/order-form-dialog'
import { SampleListView } from '@/components/crm/views/sample-list-view'
import { PaymentListView } from '@/components/crm/views/payment-list-view'
import { PaymentFormDialog } from '@/components/crm/views/payment-form-dialog'
import { AnalyticsView } from '@/components/crm/views/analytics-view'
import { DataScreenView } from '@/components/crm/views/data-screen-view'
import { SocialMediaView } from '@/components/crm/views/social-media-view'
import { AIAssistantDrawer } from '@/components/crm/views/ai-assistant-drawer'
import { AgentHubView } from '@/components/crm/views/agent-hub-view'
import { AiConfigView } from '@/components/crm/views/ai-config-view'
import { FollowupTaskView } from '@/components/crm/views/followup-task-view'
import { AftersalesRetentionView } from '@/components/crm/views/aftersales-retention-view'
import { CustomerProfileView } from '@/components/crm/views/customer-profile-view'
import { CommissionView } from '@/components/crm/views/commission-view'
import { OperatingBriefView } from '@/components/crm/views/operating-brief-view'
import { ExchangeConverterView } from '@/components/crm/views/exchange-converter-view'
import { HsLookupView } from '@/components/crm/views/hs-lookup-view'
import { FollowupCopyView } from '@/components/crm/views/followup-copy-view'
import { SettingsView } from '@/components/crm/views/settings-view'
import { UserManagementView } from '@/components/crm/views/user-management-view'
import { ActivityListView } from '@/components/crm/views/activity-list-view'
import { CustomerMapView } from '@/components/crm/views/customer-map-view'
import { ApprovalCenterView } from '@/components/crm/views/approval-center-view'
import { MorningView } from '@/components/crm/views/morning-view'
import { RagQaView } from '@/components/crm/views/rag-qa-view'
import { BusinessCardOcrView } from '@/components/crm/views/business-card-ocr-view'
import { DatabaseMaintenanceView } from '@/components/crm/views/database-maintenance-view'
import { SystemSettingsView } from '@/components/crm/views/system-settings-view'
import { NavigationPlaceholderView } from '@/components/crm/views/navigation-placeholder-view'
import { getNavigationModule, getNavigationSubItem } from '@/lib/navigation'

// UI Components
import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})


function installApiBasePathPatch() {
  if (typeof window === 'undefined') return
  const w = window as typeof window & {
    __nexfabApiFetchPatched?: boolean
    __nexfabOriginalFetch?: typeof window.fetch
  }
  if (w.__nexfabApiFetchPatched) return

  const originalFetch = window.fetch.bind(window)
  w.__nexfabOriginalFetch = originalFetch
  w.__nexfabApiFetchPatched = true

  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const basePath = window.location.pathname === '/new' || window.location.pathname.startsWith('/new/') ? '/new' : ''
    if (basePath) {
      if (typeof input === 'string') {
        if (input === '/api' || input.startsWith('/api/')) {
          input = `${basePath}${input}`
        }
      } else if (input instanceof URL) {
        if (input.origin === window.location.origin && (input.pathname === '/api' || input.pathname.startsWith('/api/'))) {
          input = new URL(`${basePath}${input.pathname}${input.search}${input.hash}`, window.location.origin)
        }
      } else if (input instanceof Request) {
        const url = new URL(input.url)
        if (url.origin === window.location.origin && (url.pathname === '/api' || url.pathname.startsWith('/api/'))) {
          input = new Request(new URL(`${basePath}${url.pathname}${url.search}${url.hash}`, window.location.origin), input)
        }
      }
    }
        const response = originalFetch(input, init)
    // 修复说明：[高危-会话体验]，原因：登录后任意接口 401 时各视图只弹 toast，用户停在假登录态；全局拦截 401 →
    // 先尝试记住我令牌静默重登一次，失败则清空本地状态回到角色卡登录页。
    return response.then(async (res) => {
      if (res.status === 401 && !String(input).includes('/api/auth')) {
        try {
          const remember = localStorage.getItem('nexfab_remember')
          if (remember) {
            const refreshRes = await originalFetch(`${basePath || ''}/api/auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ rememberToken: remember }),
            })
            if (refreshRes.ok) {
              const refreshData = await refreshRes.json().catch(() => null)
              if (refreshData?.rememberToken) localStorage.setItem('nexfab_remember', refreshData.rememberToken)
              return originalFetch(input, init)
            }
          }
        } catch {
          // 静默重登失败，走登出
        }
        localStorage.removeItem('nexfab_remember')
        localStorage.removeItem('nexfab_user')
        window.location.reload()
      }
      return res
    })
  }) as typeof window.fetch
}

const roleCards = [
  { role: 'super_admin', email: 'admin@nexfab.test', label: '超级管理员', desc: '拥有系统全部权限，可查看所有数据和系统配置', icon: Shield, color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300', borderColor: 'role-card-border-emerald' },
  { role: 'management', email: 'exec@nexfab.test', label: '管理层', desc: '查看整体业务数据、营收分析、团队绩效和风险预警', icon: Crown, color: 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300', borderColor: 'role-card-border-amber' },
  { role: 'sales_manager', email: 'manager@nexfab.test', label: '销售经理', desc: '管理销售团队、分配询盘、审批报价、追踪团队目标', icon: Users, color: 'bg-teal-100 text-teal-700 dark:bg-teal-900 dark:text-teal-300', borderColor: 'role-card-border-teal' },
  { role: 'sales', email: 'sales@nexfab.test', label: '销售专员', desc: '跟进询盘、管理客户、创建报价、处理订单和样品', icon: UserCheck, color: 'bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-300', borderColor: 'role-card-border-sky' },
  { role: 'finance', email: 'finance@nexfab.test', label: '财务人员', desc: '管理收款、跟踪付款、查看利润率和财务报表', icon: Wallet, color: 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300', borderColor: 'role-card-border-rose' },
]

function RoleSelectionScreen({ onSelect }: { onSelect: (user: User) => void }) {
  // 修复说明：[高危-硬编码凭据]，原因：角色卡原以明文密码 'admin' 自动登录，等于公开登录凭据；
  // 现默认要求手输密码，仅 NEXT_PUBLIC_DEMO_MODE=true 时自动填充演示密码。
  const [passwords, setPasswords] = useState<Record<string, string>>({})
  const [authError, setAuthError] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState<string | null>(null)
  // 修复说明：[可用性]，原因：首屏初始 opacity 为 0，脚本延迟或缓存异常时会呈现空白页。
  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 dark:from-emerald-950 dark:via-background dark:to-teal-950 flex items-center justify-center p-4 workbench-bg">
      <motion.div
        className="max-w-4xl w-full"
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        {/* Header */}
        <div className="text-center mb-10">
          <motion.div
            className="inline-flex items-center gap-3 mb-4"
            initial={false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/25">
              <Zap className="h-8 w-8" />
            </div>
          </motion.div>
          <motion.h1
            className="text-3xl font-bold mb-2 bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            NexFab AI CRM
          </motion.h1>
          <motion.p
            className="text-muted-foreground text-lg mb-1"
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.35 }}
          >
            外贸智能客户管理系统
          </motion.p>
          <motion.p
            className="text-sm text-emerald-600/70 dark:text-emerald-400/70 mb-2"
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
          >
            AI驱动 · 高效跟进 · 全球客户一站管理
          </motion.p>
          <motion.p
            className="text-sm text-muted-foreground"
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.45 }}
          >
            选择一个角色身份进入系统演示
          </motion.p>
        </div>

        {/* Role Cards */}
        {authError && <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{authError}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {roleCards.map((card, i) => {
            const Icon = card.icon
            return (
              <motion.div
                key={card.role}
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 + i * 0.1, duration: 0.4 }}
              >
                <Card
                  className={cn(
                    'cursor-pointer role-card-gradient-border crm-card-hover transition-all',
                    card.borderColor,
                  )}
                  onClick={async () => {
                    if (authLoading) return
                    try {
                      const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
                      const demoPassword = demoMode ? 'admin' : (passwords[card.role] ?? '')
                      if (!demoPassword) {
                        setAuthError(`请在输入框输入「${card.label}」账号的密码后登录`)
                        return
                      }
                      setAuthError(null)
                      setAuthLoading(card.role)
                      const res = await fetch('/api/auth', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: card.email, password: demoPassword }),
                      })
                      const data = await res.json()
                      if (data.success && data.data) {
                        // 记住我令牌：会话过期后静默重登用（30 天，绑定密码哈希）
                        if (data.rememberToken) {
                          localStorage.setItem('nexfab_remember', data.rememberToken)
                        }
                        onSelect(data.data)
                      } else {
                        setAuthError(data.error || `「${card.label}」登录失败，请检查密码或稍后重试`)
                      }
                    } catch {
                      // 修复说明：[登录可用性与安全]，原因：网络异常时原逻辑伪造已登录用户，且失败无提示。
                      setAuthError('无法连接登录服务，请稍后重试')
                    } finally {
                      setAuthLoading(null)
                    }
                  }}
                >
                  <CardContent className="p-6">
                    <div className="flex items-start gap-4">
                      <div className={cn('p-2.5 rounded-lg shrink-0', card.color)}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-base mb-1">{card.label}</h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">{card.desc}</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      {/* 修复说明：[高危-硬编码凭据]，原因：角色卡原以硬编码密码自动登录；生产要求手输密码（demo 模式自动填充）。 */}
                      <input
                        type="password"
                        className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                        placeholder={process.env.NEXT_PUBLIC_DEMO_MODE === 'true' ? '演示密码：admin' : '请输入登录密码'}
                        value={passwords[card.role] ?? ''}
                        onChange={(event) => setPasswords((old) => ({ ...old, [card.role]: event.target.value }))}
                      />
                      <span className="mt-1 block text-xs text-muted-foreground">{authLoading === card.role ? '正在登录…' : '输入密码后点击此卡片登录'}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <Badge variant="secondary" className="text-xs">
                        {ROLE_LABELS[card.role as keyof typeof ROLE_LABELS] || card.role}
                      </Badge>
                      <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-emerald-600 transition-colors" />
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )
          })}
        </div>

        {/* Footer */}
        <motion.p
          className="text-center text-xs text-muted-foreground mt-8"
          initial={false}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.1 }}
        >
          NexFab AI CRM — Powered by AI · 智能外贸客户关系管理
        </motion.p>
      </motion.div>
    </div>
  )
}

function ModuleView() {
  const { currentModule, currentSubView } = useCRMStore()
  const navigationModule = getNavigationModule(currentModule)
  const navigationItem = navigationModule
    ? getNavigationSubItem(currentModule, currentSubView || navigationModule.items[0]?.key || '')
    : undefined
  const resolvedModule = navigationItem?.existingView || currentModule

  const renderView = () => {
    if (navigationModule && !navigationItem?.existingView) {
      return (
        <NavigationPlaceholderView
          moduleKey={navigationModule.key}
          moduleLabel={navigationModule.label}
          itemLabel={navigationItem?.label || navigationModule.label}
          description={navigationItem?.description || '该模块页面待接入。'}
        />
      )
    }

    switch (resolvedModule) {
      case 'workbench': return <WorkbenchView />
      case 'customers': return <CustomerListView />
      case 'inquiries': return <InquiryListView />
      case 'opportunities': return <OpportunityKanbanView />
      case 'followup_tasks': return <FollowupTaskView />
      case 'aftersales': return <AftersalesRetentionView />
      case 'customer_profile': return <CustomerProfileView />
      case 'commission': return <CommissionView />
      case 'operating_brief': return <OperatingBriefView />
      case 'exchange_converter': return <ExchangeConverterView />
      case 'hs_lookup': return <HsLookupView />
      case 'followup_copy': return <FollowupCopyView />
      case 'products': return <ProductListView />
      case 'quotations': return <QuotationListView />
      case 'orders': return <OrderListView />
      case 'samples': return <SampleListView />
      case 'payments': return <PaymentListView />
      case 'analytics': return <AnalyticsView />
      case 'data_screen': return <DataScreenView />
      case 'social_media': return <SocialMediaView />
      case 'aihub': return <AgentHubView />
      case 'ai_config': return <AiConfigView />
      case 'settings': return <SettingsView />
      case 'activities': return <ActivityListView />
      case 'user_management': return <UserManagementView />
      case 'customer_map': return <CustomerMapView />
      case 'approvals': return <ApprovalCenterView />
      case 'morning_view': return <MorningView />
      case 'rag_qa': return <RagQaView />
      case 'business_card_ocr': return <BusinessCardOcrView />
      case 'database_maintenance': return <DatabaseMaintenanceView />
      case 'system_settings': return <SystemSettingsView />
      default: return <WorkbenchView />
    }
  }

  // Data screen renders as a full-screen overlay
  if (resolvedModule === 'data_screen') {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentModule}-${currentSubView}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          {renderView()}
        </motion.div>
      </AnimatePresence>
    )
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${currentModule}-${currentSubView}`}
        initial={{ opacity: 0, x: 10 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -10 }}
        transition={{ duration: 0.2 }}
        className="p-4 lg:p-6"
      >
        {renderView()}
      </motion.div>
    </AnimatePresence>
  )
}

function CRMApp() {
  const { currentUser, setCurrentUser } = useCRMStore()

  // Global keyboard shortcuts (only when user is logged in)
  useCRMKeyboard()

  useEffect(() => {
    // Check localStorage for saved user, then heal the server session cookie:
    // 1. try GET /api/auth/me — if the session cookie is still valid, sync the latest user data
    // 2. if 401, silently refresh with the remember token (nexfab_remember, 30 天，绑定密码哈希)
    // 3. if refresh fails (token missing/expired/password changed), fall back to role selection
    const saved = localStorage.getItem('nexfab_user')
    if (!saved) return
    let savedUser: User | null = null
    try {
      savedUser = JSON.parse(saved) as User
    } catch {
      localStorage.removeItem('nexfab_user')
      return
    }
    if (!savedUser?.email) {
      localStorage.removeItem('nexfab_user')
      return
    }

    let cancelled = false
    ;(async () => {
      try {
        const meRes = await fetch('/api/auth/me')
        if (meRes.ok) {
          const meData = await meRes.json()
          if (!cancelled && meData.success && meData.data) {
            setCurrentUser(meData.data)
            localStorage.setItem('nexfab_user', JSON.stringify(meData.data))
          }
          return
        }
        // Session expired — silently refresh with the remember token
        const rememberToken = localStorage.getItem('nexfab_remember')
        if (!rememberToken) {
          // 从未登录过或已登出 → 回角色卡
          if (!cancelled) {
            localStorage.removeItem('nexfab_user')
            setCurrentUser(null)
          }
          return
        }
        const refreshRes = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rememberToken }),
        })
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json()
          if (!cancelled && refreshData.success && refreshData.data) {
            setCurrentUser(refreshData.data)
            localStorage.setItem('nexfab_user', JSON.stringify(refreshData.data))
          }
        } else if (!cancelled) {
          // Remember token invalid (改密/停用/过期) — back to role selection
          localStorage.removeItem('nexfab_user')
          localStorage.removeItem('nexfab_remember')
          setCurrentUser(null)
        }
      } catch {
        // Network failure: keep the cached user so the UI stays usable
      }
    })()

    // Show the cached user immediately (don't block on session healing)
    setCurrentUser(savedUser)
    return () => {
      cancelled = true
    }
  }, [setCurrentUser])

  const handleSelectRole = useCallback((user: User) => {
    setCurrentUser(user)
    localStorage.setItem('nexfab_user', JSON.stringify(user))
  }, [setCurrentUser])

  // Show role selection if no user
  if (!currentUser) {
    return <RoleSelectionScreen onSelect={handleSelectRole} />
  }

  return (
    <SidebarProvider>
      <CRMSidebar />
      <SidebarInset>
        <CRMHeader />
        <main className="flex-1 overflow-auto">
          <ModuleView />
        </main>
      </SidebarInset>

      {/* Detail Drawers */}
      <CustomerDetailDrawer />
      <InquiryDetailDrawer />
      <QuotationDetailDrawer />
      <OrderDetailDrawer />
      <SampleDetailDrawer />

      {/* Form Dialogs */}
      <CustomerFormDialog />
      <InquiryFormDialog />
      <QuotationFormDialog />
      <ProductFormDialog />
      <OrderFormDialog />
      <PaymentFormDialog />

      {/* AI Assistant */}
      <AIAssistantDrawer />
    </SidebarProvider>
  )
}

export default function CRMPage() {
  installApiBasePathPatch()
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
        <CRMApp />
      </ThemeProvider>
    </QueryClientProvider>
  )
}
