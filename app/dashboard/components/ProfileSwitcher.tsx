'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, User, Plus, Settings } from 'lucide-react'
import { getActiveProfileId, onActiveProfileChange, setActiveProfileId } from '@/lib/active-profile'
import { profileCompletion } from '@/lib/profile-options'

/*
 * 这里原来声明了 content_category、target_audience 两个字段，表里根本没有这两列——
 * 完整度拿它们算，永远少两项，卡在 60%。接口返回的是整行，完整度按整行算。
 */
interface Profile {
  id: string
  profile_name: string
  account_platform: string[]
  account_track?: string[] | null
  fans_level: string
  [key: string]: unknown
}

export default function ProfileSwitcher() {
  const router = useRouter()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchProfiles()
    
    // 监听档案更新事件
    const handleProfileUpdate = () => {
      fetchProfiles()
    }
    
    window.addEventListener('profileUpdated', handleProfileUpdate)
    // 编辑、新建档案保存后走的是这个广播；原来没接，改完档案侧边栏的完整度要刷新页面才变
    const off = onActiveProfileChange(handleProfileUpdate)
    return () => {
      window.removeEventListener('profileUpdated', handleProfileUpdate)
      off()
    }
  }, [])

  const fetchProfiles = async () => {
    try {
      const res = await fetch('/api/profiles')
      if (res.ok) {
        const data = await res.json()
        setProfiles(data)
        
        // 加载激活的档案
        const savedId = getActiveProfileId()
        const active = savedId ? data.find((p: Profile) => p.id === savedId) : null
        if (active) {
          setActiveProfile(active)
        } else if (data.length > 0) {
          // 存的档案不存在（或还没选过）就用第一个。这里必须走统一入口广播出去：
          // 别的板块读到的还是那个不存在的 id，不通知它们就会各算各的
          setActiveProfile(data[0])
          setActiveProfileId(data[0].id, data[0])
        }
      }
    } catch (error) {
      console.error('❌ 获取档案失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const switchProfile = (profile: Profile) => {
    setActiveProfile(profile)
    setIsOpen(false)
    // 写存储 + 广播，两件事绑在一起做，漏不掉
    setActiveProfileId(profile.id, profile)
  }

  // 全站同一份算法：按档案表单上对生成有用的 26 项
  const calculateCompleteness = (profile: Profile) => profileCompletion(profile).percent


  /*
   * 2026-11-23 界面还原阶段 2：从侧边栏底部挪到品牌下面，改成一张小卡（头像块 + 档案名 + 完整度），
   * 点开往下展开档案列表。产品方 11-23 拍板：档案卡在顶部、底部换成会员卡。
   * 「还差几项」的提示挪进展开的面板里，卡片本身只留一行。
   */
  if (loading) {
    return <div className="mx-0.5 h-[54px] animate-pulse rounded-[14px] bg-muted" aria-label="加载档案中" />
  }

  if (!activeProfile || profiles.length === 0) {
    return (
      <button
        type="button"
        onClick={() => router.push('/dashboard/profiles/new')}
        className="btn-brand flex w-full items-center justify-center gap-2 rounded-[14px] py-2.5 text-[13px] font-semibold"
      >
        <Plus className="h-4 w-4" />
        创建第一个档案
      </button>
    )
  }

  const completion = profileCompletion(activeProfile)
  const completeness = completion.percent

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className="flex w-full items-center gap-2.5 rounded-[14px] border border-border bg-foreground/[0.03] p-2.5 text-left transition-colors hover:border-primary/40"
      >
        <span className="brand-gradient flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] text-[13px] font-semibold text-white">
          {activeProfile.profile_name?.trim()?.[0] || <User className="h-4 w-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-tight text-foreground">{activeProfile.profile_name}</span>
          <span className="block truncate text-[11px] text-muted-foreground">
            当前档案 · 完整度{' '}
            <span className={completeness >= 80 ? 'text-emerald-600 dark:text-emerald-400' : completeness >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-destructive'}>
              {completeness}%
            </span>
          </span>
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-96 overflow-y-auto rounded-2xl border border-border bg-card shadow-xl">
            {/* 只说百分比没用，要说差什么；点一下直接去补 */}
            {completion.missing.length > 0 && (
              <button
                type="button"
                onClick={() => { setIsOpen(false); router.push(`/dashboard/profiles/${activeProfile.id}/edit`) }}
                title={`还没填：${completion.missing.join('、')}`}
                className="block w-full truncate border-b border-border px-3.5 py-2.5 text-left text-[11.5px] text-muted-foreground hover:text-primary"
              >
                还差 {completion.missing.length} 项：{completion.missing.slice(0, 3).join('、')}
                {completion.missing.length > 3 ? ' 等' : ''} · 去补
              </button>
            )}
            <div className="p-2">
              <div className="px-2 py-1 text-[11.5px] font-semibold text-muted-foreground">选择工作档案</div>
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfile.id
                const pct = calculateCompleteness(profile)
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => switchProfile(profile)}
                    className={`mb-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      isActive ? 'bg-primary/12' : 'hover:bg-foreground/[0.05]'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-[12px] font-semibold text-primary">
                      {profile.profile_name?.trim()?.[0] || '档'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[13px] font-medium ${isActive ? 'text-primary' : 'text-foreground'}`}>{profile.profile_name}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {profile.account_platform?.[0] || '未设平台'} · 完整度 {pct}%
                      </span>
                    </span>
                    {isActive && <span className="text-[11px] font-semibold text-primary">当前</span>}
                  </button>
                )
              })}
            </div>
            <div className="flex gap-2 border-t border-border p-2">
              <button
                type="button"
                onClick={() => { setIsOpen(false); router.push('/dashboard/profiles') }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border py-2 text-[12.5px] text-foreground hover:border-primary/40"
              >
                <Settings className="h-3.5 w-3.5" />
                管理档案
              </button>
              <button
                type="button"
                onClick={() => { setIsOpen(false); router.push('/dashboard/profiles/new') }}
                className="btn-brand flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                新建档案
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
