'use client'

import { useGenerationTask } from '@/hooks/useGenerationTask';
import { GenerationTaskNotice } from '@/components/workspace/GenerationTaskNotice';
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { notify } from '@/components/ui/feedback'
import { throwApiError, fetchGeneration } from '@/lib/api-error'
import { readDifyStream, FINISHING_NOTE } from '@/lib/sse-stream'
import { saveGenerationHistory } from '@/lib/history'
import { notifyProgressChanged } from '@/lib/progress-events'
import { getActiveProfileId, onActiveProfileChange } from '@/lib/active-profile'
import { postSafely } from '@/lib/safe-post'
import { buildProfileSummary } from '@/lib/profile-summary'
import { taboosPromptBlock } from '@/lib/taboos'
import { performancePromptBlock, type PerformanceSummary } from '@/lib/performance'
import { diagnosisPromptBlock } from '@/lib/account-diagnosis'
import { fetchDiagnosis } from '@/lib/diagnosis-client'
import { WordDownloadButton } from '@/components/ui/WordDownloadButton'
import { invalidateCreatorContext } from '@/hooks/useCreatorContext'
import { Markdown } from '@/components/markdown'
import { CreationLinks } from '@/components/workspace/CreationLinks'
import { Stethoscope } from 'lucide-react'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { PageHeader } from '@/components/workspace/PageHeader'
import { EmptyState } from '@/components/workspace/EmptyState'
import { CollapsibleSection } from '@/components/form/CollapsibleSection'
import { Field } from '@/components/form/Field'
import { TEXTAREA_CLS, chipCls } from '@/components/form/controls'
import { GenerateFooter } from '@/components/kit'
import {
  ADVICE_TYPE,
  ADVICE_PURPOSES,
  ADVICE_STAGES,
  buildIndustryAdvicePrompt,
  type AdvicePurposeKey,
  type AdviceStageKey,
  staleUpstream,
} from '@/lib/industry-advice'

/**
 * 行业建议（药方）。
 *
 * 账号定位是体检，内容定位是查病根，这里开药方：按这个号选定的目的和当前阶段，
 * 写出每一步针对谁、要达到什么、怎么拍、何时换阶段。存进定位库，
 * 创作上下文（lib/creator-context）会把它注入所有创作板块。
 *
 * 目的和阶段、现状存在 positioning_description 里（JSON），回到页面能还原选择。
 */

interface Row {
  id: string
  profile_id: string
  positioning_type: string
  full_content: string
  created_at: string
  positioning_description?: string | null
}

interface Choice {
  purpose: AdvicePurposeKey
  stage: AdviceStageKey
  situation: string
  goal: string
}

const DEFAULT_CHOICE: Choice = { purpose: 'staged', stage: 'start', situation: '', goal: '' }

function parseChoice(raw: string | null | undefined): Choice | null {
  if (!raw) return null
  try {
    const j = JSON.parse(raw)
    if (!j || typeof j !== 'object') return null
    return {
      purpose: ADVICE_PURPOSES.some((p) => p.key === j.purpose) ? j.purpose : DEFAULT_CHOICE.purpose,
      stage: ADVICE_STAGES.some((s) => s.key === j.stage) ? j.stage : DEFAULT_CHOICE.stage,
      situation: typeof j.situation === 'string' ? j.situation : '',
      goal: typeof j.goal === 'string' ? j.goal : '',
    }
  } catch {
    return null
  }
}

export default function IndustryAdvicePage() {
  const router = useRouter()
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [profileName, setProfileName] = useState('')
  const [baseline, setBaseline] = useState('')
  const [businessBaseline, setBusinessBaseline] = useState('')
  const [contentBaseline, setContentBaseline] = useState('')
  const [choice, setChoice] = useState<Choice>(DEFAULT_CHOICE)
  const [result, setResult] = useState('')
  const generation = useGenerationTask(ADVICE_TYPE, (text, previous) => setResult(current => !current || current === previous ? text : current), (profile?.id as string | undefined) || null);
  const [saved, setSaved] = useState<Row | null>(null)
  /** 三份上游定位的生成时间，用来判断药方是不是已经过期 */
  const [upstreamAt, setUpstreamAt] = useState<Record<string, string | null>>({})
  const [loading, setLoading] = useState(true)
  const [isGenerating, setIsGenerating] = useState(false)
  /** 正文已写完、还在核对润色和保存（2026-11-03 产品方选 A：按钮不转，结果下面一行小字） */
  const [finishing, setFinishing] = useState('')
  const [elapsed, setElapsed] = useState(0)

  const load = async () => {
    setLoading(true)
    try {
      const id = getActiveProfileId()
      const profRes = await fetch('/api/profiles')
      const list = profRes.ok ? await profRes.json() : []
      const p = Array.isArray(list) && list.length ? list.find((x: any) => x.id === id) || list[0] : null
      setProfile(p || null)
      setProfileName(p?.profile_name || '')

      if (p) {
        const get = (t: string) => fetch(`/api/positioning?profileId=${p.id}&type=${encodeURIComponent(t)}`)
        const first = async (r: Response) => {
          if (!r.ok) return null
          const j = await r.json().catch(() => null)
          return Array.isArray(j) && j[0] ? (j[0] as Row) : null
        }
        const [baseRes, bizRes, conRes, mineRes] = await Promise.all([get('账号定位'), get('商业定位'), get('内容定位'), get(ADVICE_TYPE)])
        const baseRow = await first(baseRes)
        const bizRow = await first(bizRes)
        const conRow = await first(conRes)
        setBaseline(baseRow?.full_content || '')
        setBusinessBaseline(bizRow?.full_content || '')
        setContentBaseline(conRow?.full_content || '')
        setUpstreamAt({ 账号定位: baseRow?.created_at ?? null, 商业定位: bizRow?.created_at ?? null, 内容定位: conRow?.created_at ?? null })
        const mine = await first(mineRes)
        setSaved(mine)
        if (mine) {
          setResult((current) => current || mine.full_content || '')
          setChoice(parseChoice(mine.positioning_description) || DEFAULT_CHOICE)
        }
      }
    } catch (e) {
      console.error('加载失败:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    return onActiveProfileChange(load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!isGenerating) return
    setElapsed(0)
    const t = setInterval(() => setElapsed((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [isGenerating])

  const generate = async () => {
    if (finishing) { notify('上一份还在核对润色，几秒后再点'); return }
    if (!profile) {
      notify('请先创建一份账号档案')
      router.push('/dashboard/profiles/new')
      return
    }
    setIsGenerating(true)
    setResult('')
    let full = ''
    const profileId = profile.id as string
    try {
      // 作品数据：有录过数据才带上，没有就不带
      let performance: PerformanceSummary | null = null
      const perfRes = await fetch(`/api/works/performance?profileId=${encodeURIComponent(profileId)}`).catch(() => null)
      if (perfRes?.ok) {
        const d = await perfRes.json().catch(() => null)
        if (d && typeof d.count === 'number' && d.count > 0) performance = d
      }

      const query = buildIndustryAdvicePrompt({
        profileSummary: buildProfileSummary(profile as any),
        baseline: baseline || undefined,
        businessBaseline: businessBaseline || undefined,
        contentBaseline: contentBaseline || undefined,
        input: { purpose: choice.purpose, stage: choice.stage, situation: choice.situation, goal: choice.goal },
        // 账号诊断跟着作品数据一起带：药方要对上这个号现在的实际情况（取不到就不带）
        performanceBlock: [performancePromptBlock(performance), diagnosisPromptBlock(await fetchDiagnosis(profileId), 'foundation')].filter(Boolean).join('\n\n'),
        taboos: taboosPromptBlock(profile as any),
      })

      const res = await fetchGeneration('/api/dify/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskType: ADVICE_TYPE,
          profileId,
          query,
          additionalNotes: choice.situation || '无补充说明',
        }),
      })
      if (!res.ok) await throwApiError(res)

      full = await readDifyStream(res, {
        onTaskAccepted: generation.acceptTask,
        onTaskStage: generation.updateTaskStage,
        onChunk: (_p, all) => setResult(all),
        onDraftDone: () => { setIsGenerating(false); setFinishing(FINISHING_NOTE) },
      })

      if (full) {
        await save(full)
        await saveGenerationHistory(ADVICE_TYPE, { profileId, notes: choice.situation }, full)
      }
    } catch (e: unknown) {
      console.error('生成失败:', e)
      notify((e as Error)?.message || '生成失败，请重试')
    } finally {
      setIsGenerating(false)
      setFinishing('')
    }
  }

  const save = async (content: string) => {
    if (!profile) return
    const profileId = profile.id as string
    const firstLine = content.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() || ''
    const res = await postSafely('/api/positioning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile_id: profileId,
        positioning_type: ADVICE_TYPE,
        positioning_name: firstLine.slice(0, 50) || `${profileName || '账号'}的行业建议`,
        positioning_description: JSON.stringify(choice),
        full_content: content,
        is_active: false,
      }),
    })
    if (res.ok) {
      const row = (await res.json().catch(() => null)) as Row | null
      setSaved(row)
      invalidateCreatorContext()
      notifyProgressChanged()
    } else {
      const err = (await res.json().catch(() => null)) as { error?: string } | null
      notify(`行业建议没有保存成功：${err?.error || '保存失败'}`, 'error')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background py-8" aria-busy="true" aria-label="加载中">
        <div className="mx-auto max-w-4xl animate-pulse space-y-4 px-4 sm:px-6 lg:px-8">
          <div className="h-7 w-32 rounded bg-muted" />
          <div className="h-4 w-3/4 rounded bg-muted" />
          <div className="h-40 rounded-xl bg-muted" />
          <div className="h-24 rounded-xl bg-muted" />
        </div>
      </div>
    )
  }

  const stageDesc = ADVICE_STAGES.find((s) => s.key === choice.stage)?.desc
  const purposeDesc = ADVICE_PURPOSES.find((p) => p.key === choice.purpose)?.desc

  const stale = saved ? staleUpstream(saved.created_at, Object.entries(upstreamAt).map(([name, at]) => ({ name, at }))) : []

  // 2026-11-23 界面还原阶段 5：换成共用骨架（通栏横幅、左栏「这次依据」+ 编号分段 + 吸底开方、右栏文档卡）
  return (
    <WorkspaceLayout
      formNote={baseline ? '已读到账号定位，药方和它保持一致' : undefined}
      footer={profile ? (
        <GenerateFooter
          onClick={generate}
          busy={isGenerating}
          busyLabel={`正在开方… 已用 ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}
          label={result ? '重新开方' : '生成行业建议'}
          // 开方要几分钟（原页面说明）；和账号定位同一项额度，生成成功才扣
          note="大约几分钟，生成后自动存进定位库 · 生成成功才扣 1 次（账号定位额度）"
        />
      ) : undefined}
      sidebar={
        <>
          <PageHeader
            title="行业建议"
            subtitle="账号定位是体检，内容定位是查病根，这里开药方：每一步针对谁、要达到什么、怎么拍、什么时候换阶段。存好后各创作板块都照它执行"
          />
          <GenerationTaskNotice state={generation} />

          {!profile ? (
            <div className="rounded-[14px] border border-border bg-foreground/[0.03] px-4 py-3 text-[13px] text-destructive">
              还没有账号档案。
              <button onClick={() => router.push('/dashboard/profiles/new')} className="ml-1 underline">去创建</button>
            </div>
          ) : (
            <>
              <div className="rounded-[14px] border border-border bg-foreground/[0.03] px-4 py-3 text-[12.5px]">
                <div className="mb-2 text-[13px] font-semibold text-foreground">这次依据</div>
                <dl className="space-y-1.5">
                  <div className="flex gap-3"><dt className="w-14 shrink-0 text-muted-foreground">档案</dt><dd className="min-w-0 font-medium text-foreground">{profileName || '未命名'}</dd></div>
                  <div className="flex gap-3">
                    <dt className="w-14 shrink-0 text-muted-foreground">账号定位</dt>
                    <dd className="min-w-0">
                      {baseline ? (
                        <span className="text-emerald-600 dark:text-emerald-400">已读到，药方会与它保持一致 ✓</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          还没有。可以先开方，但先做体检（账号定位）药方会更准
                          <button onClick={() => router.push('/dashboard/positioning')} className="ml-1 underline">去生成</button>
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex gap-3">
                    <dt className="w-14 shrink-0 text-muted-foreground">内容定位</dt>
                    <dd className="min-w-0">
                      {contentBaseline ? (
                        <span className="text-emerald-600 dark:text-emerald-400">已读到 ✓</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">还没有（长期拍什么）。药方里的系列要从它里面选，先做内容定位会更准</span>
                      )}
                    </dd>
                  </div>
                </dl>
                {stale.length > 0 && (
                  <p className="mt-2 text-amber-600 dark:text-amber-400">
                    {stale.join('、')}在这份药方之后更新过，药方可能已经过期，建议先重新开方再照做。
                  </p>
                )}
              </div>

              <CollapsibleSection title="这个号做什么目的">
                <div className="flex flex-wrap gap-[7px]">
                  {ADVICE_PURPOSES.map((p) => (
                    <button key={p.key} type="button" aria-pressed={choice.purpose === p.key} onClick={() => setChoice((c) => ({ ...c, purpose: p.key }))} className={chipCls(choice.purpose === p.key)}>
                      {p.label}
                    </button>
                  ))}
                </div>
                {purposeDesc && <p className="text-[12px] leading-relaxed text-muted-foreground">{purposeDesc}</p>}
              </CollapsibleSection>

              <CollapsibleSection title="目前处在哪个阶段">
                <div className="flex flex-wrap gap-[7px]">
                  {ADVICE_STAGES.map((s) => (
                    <button key={s.key} type="button" aria-pressed={choice.stage === s.key} onClick={() => setChoice((c) => ({ ...c, stage: s.key }))} className={chipCls(choice.stage === s.key)}>
                      {s.label}
                    </button>
                  ))}
                </div>
                {stageDesc && <p className="text-[12px] leading-relaxed text-muted-foreground">{stageDesc}</p>}
              </CollapsibleSection>

              <CollapsibleSection title="现状和想达到的结果">
                <Field label="现状">
                  <textarea
                    value={choice.situation}
                    onChange={(e) => setChoice((c) => ({ ...c, situation: e.target.value }))}
                    rows={3}
                    placeholder="比如：发了 12 条，最好的一条 3000 播放，非关注占比低；来咨询的基本都是老客户转介绍"
                    className={TEXTAREA_CLS}
                  />
                </Field>
                <Field label="这一阶段想达到的结果（选填）">
                  <textarea
                    value={choice.goal}
                    onChange={(e) => setChoice((c) => ({ ...c, goal: e.target.value }))}
                    rows={2}
                    placeholder="比如：两个月内非关注播放破 1 万，主页访问稳定在每天 50 次以上"
                    className={TEXTAREA_CLS}
                  />
                </Field>
              </CollapsibleSection>
            </>
          )}
        </>
      }
    >
      {result || isGenerating ? (
        <>
          <div className="glass-panel flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[20px] px-[18px] py-3.5">
            <h2 className="text-[16px] font-semibold text-foreground">行业建议</h2>
            {saved?.created_at && !isGenerating && (
              <span className="text-[12px] text-muted-foreground">
                {new Date(saved.created_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 生成，已生效
              </span>
            )}
            {isGenerating && <span className="rounded-full bg-primary/12 px-2.5 py-1 text-[11px] text-primary">开方中</span>}
            {result && !isGenerating && (
              <div className="ml-auto flex flex-wrap gap-2">
                <button
                  onClick={() => { navigator.clipboard?.writeText(result); notify('已复制') }}
                  className="flex h-[34px] items-center rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40"
                >
                  复制
                </button>
                <WordDownloadButton content={result} board="行业建议" className="flex h-[34px] items-center gap-1.5 rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40 disabled:opacity-60" />
              </div>
            )}
          </div>
          <article className="glass-panel rounded-[20px] px-4 py-5 sm:px-7 sm:py-6">
            <div className="kw-doc prose prose-slate dark:prose-invert max-w-none prose-headings:tracking-tight prose-p:text-[14px] prose-p:leading-[1.85] prose-li:text-[14px]">
              <Markdown>{result}</Markdown>
            </div>
            {!isGenerating && finishing && (
              <p role="status" className="mt-4 flex items-center gap-2 border-t border-border/50 pt-3 text-[12px] text-muted-foreground">
                <span className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-primary" />
                {finishing}
              </p>
            )}
          </article>
          {result && !isGenerating && (
            <CreationLinks body={result} context={{ from: ADVICE_TYPE, originContent: choice.situation || undefined }} />
          )}
        </>
      ) : (
        <EmptyState
          icon={Stethoscope}
          title="按目的和阶段开一份药方"
          hint="每一步针对谁、要达到什么、怎么拍、什么时候换阶段"
          tips={['先做账号定位和内容定位，药方会更准', '存好后选题、脚本、方向、起号都会照它执行']}
        />
      )}
    </WorkspaceLayout>
  )
}
