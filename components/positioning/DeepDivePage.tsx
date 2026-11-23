'use client'

import { useGenerationTask } from '@/hooks/useGenerationTask';
import { GenerationTaskNotice } from '@/components/workspace/GenerationTaskNotice';
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { notify } from '@/components/ui/feedback'
import { throwApiError, fetchGeneration } from '@/lib/api-error'
import { readDifyStream } from '@/lib/sse-stream'
import { notifyProgressChanged } from '@/lib/progress-events'
import { saveGenerationHistory } from '@/lib/history'
import { getActiveProfileId, onActiveProfileChange } from '@/lib/active-profile'
import { buildPositioningPrompt, type PositioningFocus } from '@/lib/positioning-standards'
import { diagnosisPromptBlock } from '@/lib/account-diagnosis'
import { fetchDiagnosis } from '@/lib/diagnosis-client'
import { WordDownloadButton } from '@/components/ui/WordDownloadButton'
import { Markdown } from '@/components/markdown'
import { asText, buildProfileSummary, profileSearchHints } from '@/lib/profile-summary'
import ContinuousDialog from '@/components/ContinuousDialog'
import { CreationLinks } from '@/components/workspace/CreationLinks'
import { useCreationBridge } from '@/hooks/useCreationBridge'
import { incomingNote } from '@/lib/creation-flow'
import { postSafely } from '@/lib/safe-post'
import { resolveMix, mixPromptBlock, type MixSetting } from '@/lib/content-mix'
import { taboosPromptBlock } from '@/lib/taboos'
import { ContentMixBar } from '@/components/workspace/ContentMix'
import { Target } from 'lucide-react'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { PageHeader } from '@/components/workspace/PageHeader'
import { EmptyState } from '@/components/workspace/EmptyState'
import { CollapsibleSection } from '@/components/form/CollapsibleSection'
import { TEXTAREA_CLS } from '@/components/form/controls'
import { GenerateFooter } from '@/components/kit'

/**
 * 商业定位 / 内容定位 的共用页面。
 *
 * 这两块本来就是六维地基里的「变现定位」和「内容定位」两维，
 * 所以不另起炉灶：先读这个档案已有的账号定位当地基，再往下深挖一层。
 * 这样用户不用重填信息，两份产出也不会互相打架。
 *
 * 没有账号定位（地基）时不让生成：2026-10-23 地基门槛，服务端也会拦（见 lib/foundation-gate.ts），
 * 这里按钮置灰，并说明先去做账号定位。
 */

interface Props {
  focus: Exclude<PositioningFocus, 'full'>
  /** Dify 侧的任务类型，决定知识库检索词与会话隔离 */
  taskType: string
  title: string
  subtitle: string
  /** 这一页解决什么问题，写给用户看 */
  bullets: string[]
  generatingHint: string
}

interface Profile {
  id: string
  profile_name?: string
  [k: string]: unknown
}

/** 档案摘要和账号定位页是同一份，见 lib/profile-summary.ts */
const profileSummary = (p: Profile) => buildProfileSummary(p)

export function DeepDivePage({ focus, taskType, title, subtitle, bullets, generatingHint }: Props) {
  const router = useRouter()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [baseline, setBaseline] = useState<string>('')
  const [loadingCtx, setLoadingCtx] = useState(true)
  const [notes, setNotes] = useState('')
  // 内容配比：这次临时改的（null = 跟档案 / 系统推荐）
  const [mixOverride, setMixOverride] = useState<MixSetting | null>(null)
  const [result, setResult] = useState('')
  const generation = useGenerationTask(taskType, (text, previous) => setResult(current => !current || current === previous ? text : current), (profile?.id as string | undefined) || null);
  /** 上次生成的时间，界面上标一句，让用户知道看到的是存档不是刚跑的 */
  const [savedAt, setSavedAt] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [showDialog, setShowDialog] = useState(false)
  const [conversationId, setConversationId] = useState<string | undefined>()
  /*
   * 已经跑了多少秒。
   *
   * 这条提示词一万多字、产出也上万字，Dify 还要先跑 5 个知识库检索节点，
   * 首个字返回之前有很长一段静默——用户看到的是一个不动的按钮，
   * 会以为"点击没反应"又点一次。所以把时间显式摆出来。
   */
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!isGenerating) return
    setElapsed(0)
    const t = setInterval(() => setElapsed((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [isGenerating])

  const loadedScope = useRef<string | null | undefined>(undefined)
  const load = async () => {
    setLoadingCtx(true)
    try {
      const id = getActiveProfileId()
      if (loadedScope.current !== undefined && loadedScope.current !== id) {
        setResult(''); setNotes(''); setConversationId(undefined); setHandoffFrom('')
      }
      loadedScope.current = id
      const profRes = await fetch('/api/profiles')
      const list = profRes.ok ? await profRes.json() : []
      if (getActiveProfileId() !== id) return
      const p: Profile | null = Array.isArray(list) && list.length
        ? list.find((x: Profile) => x.id === id) || list[0]
        : null
      setProfile(p)

      if (p) {
        const get = (t: string) =>
          fetch(`/api/positioning?profileId=${p.id}&type=${encodeURIComponent(t)}`)
        /*
         * 两件事一起取：
         *   1. 六维地基，当这次深挖的基础
         *   2. **上次生成的结果**——原来没取，切走再回来内容就空了，
         *      用户以为丢了，其实一直在库里躺着。别的生成页都有恢复，
         *      只有这两个深挖页漏了。
         */
        const [baseRes, mineRes] = await Promise.all([get('账号定位'), get(title)])
        const first = async (r: Response) => {
          if (!r.ok) return null
          const j = await r.json().catch(() => null)
          return Array.isArray(j) && j[0] ? j[0] : null
        }
        setBaseline((await first(baseRes))?.full_content || '')

        const mine = await first(mineRes)
        if (getActiveProfileId() !== id) return
        setSavedAt(mine?.created_at || '')
        // 只在当前为空时回填，别把用户正在看或刚生成的内容盖掉
        if (mine?.full_content) setResult((cur) => cur || mine.full_content)
      } else {
        setBaseline('')
        setSavedAt('')
      }
    } catch (e) {
      console.error('加载上下文失败:', e)
    } finally {
      setLoadingCtx(false)
    }
  }

  useEffect(() => {
    load()
    return onActiveProfileChange(load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 别的板块「继续创作」带过来的内容：填进补充说明，点生成就纳入分析（2026-10-02）
  const [handoffFrom, setHandoffFrom] = useState('')
  const bridge = useCreationBridge(taskType, focus === 'business' ? 'business-positioning' : 'content-positioning', profile?.id, loadingCtx)
  useEffect(() => {
    const data = bridge.payload
    if (!data?.sourceContent) return
    setNotes(incomingNote(data))
    setHandoffFrom(data.from || '其他板块')
  }, [bridge.payload])

  const generate = async () => {
    if (!profile) {
      notify('请先创建一份账号档案')
      router.push('/dashboard/profiles/new')
      return
    }

    setIsGenerating(true)
    setResult('')
    let full = ''
    let convId = ''

    const summary = profileSummary(profile)
    // 账号诊断：深挖时知道这个号实际做成了什么样（取不到就不带）
    const diagnosis = diagnosisPromptBlock(await fetchDiagnosis(profile.id as string), 'foundation')
    const query = buildPositioningPrompt({
      profileSummary: summary,
      additionalNotes: notes,
      platform: Array.isArray(profile.account_platform)
        ? (profile.account_platform[0] as string)
        : (profile.account_platform as string) || undefined,
      restrictions: (profile.content_restrictions as string) || undefined,
      focus,
      baseline: baseline || undefined,
      mixBlock: mixPromptBlock(resolveMix(profile, mixOverride, notes)),
      taboos: taboosPromptBlock(profile),
      diagnosis,
    }) + bridge.prompt

    try {
      const res = await fetchGeneration('/api/dify/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskType,
          // 记忆按档案隔离，避免代运营多个账号时串台
          profileId: profile.id,
          query,
          creationSettings: bridge.creationSettings,
          profileInfo: summary,
          // 赛道、地域进检索词：联网搜索才能搜到这个号相关的行情，不是通用文章
          ...profileSearchHints(profile),
          additionalNotes: notes || '无补充说明',
        }),
      })

      // 带出服务端文案，额度用完才不会被显示成「生成失败」
      if (!res.ok) await throwApiError(res)

      full = await readDifyStream(res, {
        onTaskAccepted: generation.acceptTask,
        onTaskStage: generation.updateTaskStage,
        onChunk: (_p, all) => setResult(all),
        onConversationId: (id) => {
          convId = id
        },
        onRecovering: () => notify('网络断了一下，AI 那边还在写，写完会自动取回，请别关页面'),
      })

      if (full) {
        await save(full)
        const historyInput = { profileSummary: summary, notes, profileId: profile.id, creationSettings: bridge.creationSettings, originContent: bridge.originContent || notes }
        await saveGenerationHistory(taskType, historyInput, full)
        bridge.rememberResult(full, historyInput)
        setConversationId(convId || undefined)
        setShowDialog(true)
      }
    } catch (e: unknown) {
      console.error('生成失败:', e)
      notify((e as Error)?.message || '生成失败，请重试')
    } finally {
      setIsGenerating(false)
    }
  }

  const save = async (content: string) => {
    if (!profile) return
    try {
      const firstLine = content.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() || ''
      const res = await postSafely('/api/positioning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile_id: profile.id,
          positioning_type: title,
          positioning_name: firstLine.slice(0, 50) || `${asText(profile.profile_name, '账号')}的${title}`,
          full_content: content,
          // is_active 只用来标记当前生效的六维地基，深挖结果不参与
          is_active: false,
        }),
      })
      if (res.ok) {
        const row = await res.json().catch(() => null)
        setSavedAt(row?.created_at || new Date().toISOString())
        notifyProgressChanged()
      }
    } catch (e) {
      console.error('保存失败:', e)
    }
  }

  // 2026-11-23 界面还原阶段 5：换成创作板块共用的骨架（通栏横幅 + 地基三步、左栏「这次依据」白卡 + 吸底生成、右栏文档卡）
  return (
    <WorkspaceLayout
      formNote={baseline ? '已读到账号定位，在它的基础上深挖' : undefined}
      footer={
        <GenerateFooter
          onClick={generate}
          disabled={loadingCtx || !baseline}
          busy={isGenerating}
          busyLabel={`${generatingHint} 已用 ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}
          label={`生成${title}方案`}
          // 实测：首字约 16 秒，全文约 5 分钟（见下面生成中的说明）；和账号定位同一项额度，生成成功才扣
          note="全文大约 5 分钟 · 生成成功才扣 1 次（账号定位额度）"
        />
      }
      sidebar={
        <>
          <PageHeader title={title} subtitle={subtitle} />
          <GenerationTaskNotice state={generation} />

          {/* 用哪个档案、有没有地基，必须让用户一眼看见——否则生成完才发现用错了档案，白等三分钟 */}
          <div className="rounded-[14px] border border-border bg-foreground/[0.03] px-4 py-3 text-[12.5px]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-foreground">这次依据</span>
              {profile && (
                <button onClick={() => router.push(`/dashboard/profiles/${profile.id}/edit`)} className="text-[12px] text-primary hover:underline">
                  改档案 ›
                </button>
              )}
            </div>
            {loadingCtx ? (
              <p className="text-muted-foreground">正在读取档案…</p>
            ) : !profile ? (
              <p className="text-destructive">
                还没有账号档案。
                <button onClick={() => router.push('/dashboard/profiles/new')} className="ml-1 underline">去创建</button>
              </p>
            ) : (
              <dl className="space-y-1.5">
                <div className="flex gap-3"><dt className="w-14 shrink-0 text-muted-foreground">档案</dt><dd className="min-w-0 font-medium text-foreground">{asText(profile.profile_name, '未命名')}</dd></div>
                <div className="flex gap-3">
                  <dt className="w-14 shrink-0 text-muted-foreground">账号定位</dt>
                  <dd className="min-w-0">
                    {baseline ? (
                      <span className="text-emerald-600 dark:text-emerald-400">已读到，会在它的基础上往下深挖 ✓</span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">
                        还没有，先做好账号定位才能深挖
                        <button onClick={() => router.push('/dashboard/positioning')} className="ml-1 underline">去做账号定位</button>
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <CollapsibleSection title="这份方案会给你" numbered={false}>
            <ul className="space-y-1.5">
              {bullets.map((b) => (
                <li key={b} className="text-[12.5px] leading-relaxed text-muted-foreground">· {b}</li>
              ))}
            </ul>
          </CollapsibleSection>

          <CollapsibleSection title="补充说明" hint="选填">
            {handoffFrom && <p className="text-[12px] text-primary">已带入来自「{handoffFrom}」的内容，直接点生成就会一并纳入分析</p>}
            <textarea
              aria-label="补充说明"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="这次特别想解决什么？比如：想把客单价提上去、只做同城、想先跑通团购"
              className={TEXTAREA_CLS}
            />
            {/* 方案里的内容配比按它写 */}
            <ContentMixBar profile={profile} override={mixOverride} onOverride={setMixOverride} goal={notes} />
          </CollapsibleSection>

          {isGenerating && (
            <p className="text-center text-[12px] text-muted-foreground">
              {/* 实测：首字约 16 秒，全文约 5 分钟。数字别拍脑袋写，之前写成 40 秒是错的 */}
              这份方案要过一遍知识库再逐段写，全文大约 5 分钟。
              {elapsed < 20 ? '开头十几秒在检索知识库，屏幕上还不出字，是正常的。' : '已经在逐段写了，可以边看边等。'}
            </p>
          )}
        </>
      }
    >
      {result || isGenerating ? (
        <>
          {/* 结果工具条（设计稿 T2/T3）：标题 + 生成时间 + 复制 / Word / 继续对话 */}
          <div className="glass-panel flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[20px] px-[18px] py-3.5">
            <h2 className="text-[16px] font-semibold text-foreground">{title}方案</h2>
            {/* 标明这是存档，否则用户分不清看到的是刚跑的还是上次的 */}
            {savedAt && !isGenerating && (
              <span className="text-[12px] text-muted-foreground">
                {new Date(savedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 生成
              </span>
            )}
            {isGenerating && <span className="rounded-full bg-primary/12 px-2.5 py-1 text-[11px] text-primary">创作中</span>}
            {result && !isGenerating && (
              <div className="ml-auto flex flex-wrap gap-2">
                <button
                  onClick={() => { navigator.clipboard?.writeText(result); notify('已复制') }}
                  className="flex h-[34px] items-center rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40"
                >
                  复制
                </button>
                <WordDownloadButton content={result} board={title} className="flex h-[34px] items-center gap-1.5 rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40 disabled:opacity-60" />
                <button
                  onClick={() => setShowDialog(true)}
                  className="flex h-[34px] items-center rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40"
                >
                  继续对话
                </button>
              </div>
            )}
          </div>
          <article className="glass-panel rounded-[20px] px-4 py-5 sm:px-7 sm:py-6">
            <div
              className="kw-doc prose prose-slate dark:prose-invert max-w-none
                         prose-headings:tracking-tight prose-headings:font-semibold
                         prose-p:text-[14px] prose-p:leading-[1.85] prose-li:text-[14px]
                         prose-strong:text-foreground prose-hr:border-border/60"
            >
              <Markdown>{result}</Markdown>
            </div>
            {isGenerating && (
              <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-primary align-middle" />
            )}
          </article>
          {/* 原来生成完只能「继续对话」，是断头路：内容定位里的选题方向、系列规划带不去出选题 */}
          {result && !isGenerating && <CreationLinks body={result} context={bridge.flowContext(result)} />}
        </>
      ) : (
        <EmptyState icon={Target} title={`做好账号定位后，在它的基础上深挖${title}`} hint={subtitle} tips={bullets.slice(0, 3)} />
      )}

      {showDialog && (
        <ContinuousDialog
          isOpen={showDialog}
          onClose={() => setShowDialog(false)}
          taskType={taskType}
          initialContent={result}
          conversationId={conversationId}
        />
      )}
    </WorkspaceLayout>
  )
}

export default DeepDivePage
