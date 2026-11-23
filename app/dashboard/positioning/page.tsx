"use client";

import { PositioningCards } from "@/components/results/ResultCards";
import { parsePositioningCards } from "@/lib/result-cards";
import { useGenerationTask } from '@/hooks/useGenerationTask';
import { GenerationTaskNotice } from '@/components/workspace/GenerationTaskNotice';
import { formatRelativeTime } from "@/lib/script-result-utils";
import { diagnosisPromptBlock } from "@/lib/account-diagnosis";
import { fetchDiagnosis } from "@/lib/diagnosis-client";
import { Field } from "@/components/form/Field";
import { CollapsibleSection } from "@/components/form/CollapsibleSection";
import { TEXTAREA_CLS } from "@/components/form/controls";
import { WorkspaceLayout } from "@/components/workspace/WorkspaceLayout";
import { GenerateFooter } from "@/components/kit";
import { PageHeader } from "@/components/workspace/PageHeader";
import { ResultPanel } from "@/components/workspace/ResultPanel";
import { PageLoading } from "@/components/ui/page-loading";
import { GeneratingIndicator } from '@/components/ui/generating-indicator';
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { buildCreationHandoff } from '@/lib/creation-flow';
import { openCreationSafely } from '@/lib/creation-session';
import { useCreationBridge } from '@/hooks/useCreationBridge';
import { incomingNote } from "@/lib/creation-flow";
import { notifyProgressChanged } from "@/lib/progress-events";
import { saveGenerationHistory, checkQuota } from '@/lib/history';
import { readDifyStream, FINISHING_NOTE } from '@/lib/sse-stream';
import { Target, User, Plus, Trash2, FileText } from "lucide-react";
import { extractStrategySummary } from '@/lib/positioning-utils';
import { buildPositioningPrompt } from '@/lib/positioning-standards';
import { resolveMix, mixPromptBlock, type MixSetting } from '@/lib/content-mix';
import { taboosPromptBlock } from '@/lib/taboos';
import { ContentMixBar } from '@/components/workspace/ContentMix';
import { buildProfileSummary as summarizeProfile, profileSearchHints } from '@/lib/profile-summary';
import {
  SECTIONS,
  QUICK_SECTION_KEYS,
  buildQuickOutputSpec,
  parsePositioning,
} from '@/lib/positioning-sections';
import { SectionEditor } from '@/components/positioning/SectionEditor';
import { invalidateCreatorContext } from '@/hooks/useCreatorContext';
import { briefFactsChanged } from '@/lib/creative-brief';
import { throwApiError, fetchGeneration } from "@/lib/api-error";
import { openUpgrade } from "@/lib/upgrade";
import ContinuousDialog from '@/components/ContinuousDialog';
import { notify, confirmDialog } from '@/components/ui/feedback';
import { apiCallWithNotify } from '@/lib/api-client';

import { getActiveProfileId } from '@/lib/active-profile';
import { postSafely } from '@/lib/safe-post';
interface Profile {
  id: string
  profile_name: string
  account_platform: string[]
  account_track: string[]
  fans_level: string
  target_age: string[]
  target_gender: string
  target_occupation: string[]
  content_category: string[]
  monetization_model: string[]
  equipment: string[]
  team_structure: string
  unique_selling_point: string
  /** 「绝对不能说」。是硬约束，显式声明出来，别靠下面那行索引签名蒙混过去 */
  content_restrictions?: string
  [key: string]: any
}

interface Positioning {
  id: string
  positioning_name: string
  positioning_description: string
  full_content: string
  created_at: string
  is_active: boolean
  strategy_summary?: string
  /** 保存时档案事实的指纹（整改 B4）；老定位没有 */
  profile_facts?: string | null
}

export default function PositioningPage() {
  // 档案相关
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  
  // 定位历史
  const [positionings, setPositionings] = useState<Positioning[]>([])
  const [selectedPositioning, setSelectedPositioning] = useState<Positioning | null>(null)
  
  // 表单字段
  const router = useRouter();
  const [additionalNotes, setAdditionalNotes] = useState("");
  // 内容配比：这次临时改的（null = 跟档案 / 系统推荐）
  const [mixOverride, setMixOverride] = useState<MixSetting | null>(null);
  
  const [isGenerating, setIsGenerating] = useState(false)
  /** 正文已写完、还在核对润色和保存（2026-11-03 产品方选 A：按钮不转，结果下面一行小字） */
  const [finishing, setFinishing] = useState("")
  /**
   * 生成深度。默认快速版——第一次做定位的人最需要的是"尽快看到东西"，
   * 而不是一份五分钟才出完的完整方案。
   */
  const [depth, setDepth] = useState<"quick" | "full">("quick")

  /*
   * 已经跑了多少秒。提示词一万多字、产出也上万字，Dify 还要先跑 5 个检索节点，
   * 首字返回前有很长一段静默——按钮不动，用户会以为"点击没反应"再点一次
   */
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState("");
  const generation = useGenerationTask('账号定位', (text, previous) => setResult(current => !current || current === previous ? text : current), activeProfile?.id || null);
  const [showDialog, setShowDialog] = useState(false);
  const [viewMode, setViewMode] = useState<'full' | 'summary'>('full'); // 查看模式：完整版或选题摘要

  /**
   * 这一轮预计会写哪几节，以及已经写完了哪几节。
   *
   * 流式输出时整屏字往下滚，看不出"还要多久"。把小节列出来打勾，
   * 等待就有了尽头——这是最难熬的部分。
   *
   * 最后一节可能只写了一半，所以不算"已完成"：解析出来的节里
   * 去掉末尾那个，才是真正写完的。
   */
  const expectedSections =
    depth === 'quick'
      ? SECTIONS.filter((s) => (QUICK_SECTION_KEYS as readonly string[]).includes(s.key))
      : SECTIONS;

  const doneSections = (() => {
    if (!isGenerating || !result) return [];
    const keys = Object.keys(parsePositioning(result));
    return keys.slice(0, Math.max(0, keys.length - 1));
  })();
  const [dialogConversationId, setDialogConversationId] = useState<string>();

  // 别的板块「继续创作」带过来的内容（比如自由对话里聊清楚的账号方向）：填进补充说明（2026-10-02）
  const [handoffFrom, setHandoffFrom] = useState("");
  const bridge = useCreationBridge('账号定位', 'positioning', activeProfile?.id, loadingProfile);
  useEffect(() => {
    const data = bridge.payload;
    if (!data?.sourceContent) return;
    setAdditionalNotes(incomingNote(data));
    setHandoffFrom(data.from || "其他板块");
  }, [bridge.payload]);

  // 加载当前档案
  useEffect(() => {
    loadActiveProfile()
    
    // 监听档案切换事件
    const handleProfileChange = () => {
      loadActiveProfile()
    }
    window.addEventListener('profileChanged', handleProfileChange)
    return () => window.removeEventListener('profileChanged', handleProfileChange)
  }, [])

  // 当档案加载后，加载该档案的定位历史
  useEffect(() => {
    if (activeProfile) {
      loadPositionings()
    }
  }, [activeProfile])

  // 生成计时，让用户看得见进度
  useEffect(() => {
    if (!isGenerating) return
    setElapsed(0)
    const t = setInterval(() => setElapsed((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [isGenerating])

  const loadedProfileScope = useRef<string | null | undefined>(undefined);
  const loadActiveProfile = async () => {
    setLoadingProfile(true)
    try {
      const activeId = getActiveProfileId()
      if (loadedProfileScope.current !== undefined && loadedProfileScope.current !== activeId) {
        setResult(''); setAdditionalNotes(''); setHandoffFrom(''); setPositionings([]); setSelectedPositioning(null);
      }
      loadedProfileScope.current = activeId;
      if (!activeId) {
        console.log('⚠️ 未找到激活的档案')
        setLoadingProfile(false)
        return
      }

      const profiles = await apiCallWithNotify<Profile[]>('/api/profiles', {}, '档案列表加载失败');
      if (profiles) {
        const active = profiles.find((p: Profile) => p.id === activeId)
        if (active && getActiveProfileId() === activeId) {
          setActiveProfile(active)
        }
      }
    } catch (error) {
      console.error('❌ 加载档案失败:', error)
    } finally {
      setLoadingProfile(false)
    }
  }

  const loadPositionings = async () => {
    if (!activeProfile) return
    
    try {
      // 只列六维地基。商业定位和内容定位有各自的页面，混在这里会让人以为生成重复了
      const data = await apiCallWithNotify<Positioning[]>(
        `/api/positioning?profileId=${activeProfile.id}&type=${encodeURIComponent('账号定位')}`,
        {},
        '定位历史加载失败'
      );
      if (data && getActiveProfileId() === activeProfile.id) {
        setPositionings(data)
        console.log(`✅ 加载了 ${data.length} 个定位`)

        // 切换页面或刷新后把最近一条取回来显示。只在结果区为空时回填，
        // 生成结束后的刷新不会覆盖用户刚拿到的内容。
        const latest = data[0]?.full_content || ''
        if (latest) setResult((current) => current || latest)
      }
    } catch (error) {
      console.error('❌ 加载定位历史失败:', error)
    }
  }

  /**
   * 逐节修改要改的是哪一行。
   *
   * 选中了就用选中的；没选中（刷新页面后、或结果是恢复来的）
   * 就在列表里找内容对得上的那一行。
   * **必须内容对得上才认**——否则会把改动 PATCH 到不相干的另一份定位上，
   * 那是静默改坏数据，比不给改严重得多。
   */
  const editTarget =
    selectedPositioning ??
    (result ? positionings.find((p) => p.full_content?.trim() === result.trim()) ?? null : null)

  /**
   * 档案摘要。整份生成和单节重生成都用它，不要各拼一份；
   * 和商业定位、内容定位也是同一份（见 lib/profile-summary.ts 为什么要收成一份）
   */
  const buildProfileSummary = () => (activeProfile ? summarizeProfile(activeProfile) : '')
  const handleGenerate = async () => {
    if (finishing) { notify("上一份还在核对润色，几秒后再点"); return; }
    if (!activeProfile) {
      notify("❌ 请先创建并选择一个用户档案")
      return
    }

    // 检查配额
    const remainingQuota = await checkQuota("positioning");
    if (remainingQuota !== null && remainingQuota <= 0) {
      openUpgrade("positioning");
      return;
    }

    setIsGenerating(true);
    setResult("");
    let fullResult = "";
    let conversationId = "";

    const profileSummary = buildProfileSummary();
    // 账号诊断（创作进度「诊断我的账号」）：重做定位时知道这个号实际做成了什么样（取不到就不带）
    const diagnosis = diagnosisPromptBlock(await fetchDiagnosis(activeProfile.id), "foundation");

    // 提示词在这里拼完整的。旧版只把档案丢给服务端，服务端那套只规定
    // 「输出哪些小节」、没给任何判断依据，产出自然是格式对但不专业。
    /*
     * 快速版只出核心五节。
     *
     * 完整版 15 节实测 287 秒，而线上漏斗是：100% 建了档案 →
     * 40% 做完定位 → 10% 做到创作简报。新用户第二步就对着五分钟不动的
     * 等待，走掉是必然的。剩下十节等他需要时用「补全」再要。
     */
    const query = buildPositioningPrompt({
      profileSummary,
      additionalNotes,
      platform: Array.isArray(activeProfile.account_platform)
        ? activeProfile.account_platform[0]
        : activeProfile.account_platform || undefined,
      restrictions: activeProfile.content_restrictions || undefined,
      focus: "full",
      outputSpec: depth === "quick" ? buildQuickOutputSpec() : undefined,
      mixBlock: mixPromptBlock(resolveMix(activeProfile as unknown as Record<string, unknown>, mixOverride, additionalNotes)),
      taboos: taboosPromptBlock(activeProfile),
      diagnosis,
    }) + bridge.prompt;

    try {
      const response = await fetchGeneration("/api/dify/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType: "账号定位",
          // 记忆按档案隔离：定位是"这个号该做什么"的判断，绝不能串到别的号上。
          profileId: activeProfile?.id || null,
          query,
          creationSettings: bridge.creationSettings,
          // 结构化字段仍然带上：知识库检索的短查询由它们拼出来
          profileInfo: profileSummary,
          // 赛道、地域进检索词：联网搜索才能搜到这个号相关的行情，不是通用文章
          ...profileSearchHints(activeProfile),
          additionalNotes: additionalNotes || "无补充说明",
        }),
      });

      // 带出服务端文案，额度类错误才不会被显示成「生成失败」
      if (!response.ok) {
        await throwApiError(response);
      }

      // 统一走 readDifyStream：原手写解析未开 stream 解码模式，中文被拆在
      // 数据块边界时会变成乱码；且缺少行缓冲，半行 JSON 会被整行丢弃。
      fullResult += await readDifyStream(response, {
        onTaskAccepted: generation.acceptTask,
        onTaskStage: generation.updateTaskStage,
        onChunk: (_piece, full) => setResult(full),
        onConversationId: (id) => { conversationId = id; },
        onRecovering: () => notify("网络断了一下，AI 那边还在写，写完会自动取回，请别关页面"),
        onDraftDone: () => { setIsGenerating(false); setFinishing(FINISHING_NOTE); },
      });

      // 保存到数据库
      if (fullResult) {
        await savePositioning(fullResult)
        
        // 保存生成历史
        const historyInput = { profileSummary, additionalNotes, profileId: activeProfile?.id || null, creationSettings: bridge.creationSettings, originContent: bridge.originContent || additionalNotes };
        await saveGenerationHistory("账号定位", historyInput, fullResult);
        bridge.rememberResult(fullResult, historyInput);

        // 增加配额使用
        // 打开持续对话，传递 conversation_id
        setDialogConversationId(conversationId || undefined);
        setShowDialog(true);
      }
    } catch (error: any) {
      console.error("❌ 生成失败:", error);
      notify(error?.message || "生成失败，请重试");
    } finally {
      setIsGenerating(false);
      setFinishing("");
    }
  };

  const savePositioning = async (content: string) => {
    if (!activeProfile) return

    try {
      // 从内容中提取定位名称（第一行或前50字符）
      const firstLine = content.split('\n')[0].replace(/^#+\s*/, '').trim()
      const positioningName = firstLine.substring(0, 50) || `${activeProfile.profile_name}的账号定位`

      const res = await postSafely('/api/positioning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile_id: activeProfile.id,
          // 显式写明类型。三种定位同表存放，不写就得靠列默认值兜着，
          // 哪天默认值改了这里会静默归错类
          positioning_type: '账号定位',
          positioning_name: positioningName,
          full_content: content,
          strategy_summary: extractStrategySummary(content),  // 自动生成选题摘要
          is_active: true
        })
      })

      if (res.ok) {
        const newPositioning = await res.json()
        notifyProgressChanged()
        /*
         * 把刚生成的这份设为当前选中。
         *
         * 原来只刷新了列表没设选中，结果「逐节调整」那块被条件挡住——
         * 生成完看不到修改入口，得先去左边历史里点一下才出来。
         * 逐节修改要 PATCH 到具体某一行，所以必须知道是哪一行。
         */
        setSelectedPositioning(newPositioning)
        loadPositionings()
      }
    } catch (error) {
      console.error('❌ 保存定位失败:', error)
    }
  }

  const deletePositioning = async (id: string) => {
    if (!await confirmDialog('确定要删除这个定位方案吗？', { tone: 'danger', confirmText: '删除', title: '确认删除' })) return

    try {
      const res = await postSafely(`/api/positioning?id=${id}`, { method: 'DELETE' })
      if (res.ok) {
        notifyProgressChanged()
        loadPositionings()
        if (selectedPositioning?.id === id) {
          setSelectedPositioning(null)
          setResult('')
        }
      }
    } catch (error) {
      console.error('❌ 删除定位失败:', error)
    }
  }

  // 查看选题摘要
  const viewSummary = (positioning: Positioning, e: React.MouseEvent) => {
    e.stopPropagation()
    if (positioning.strategy_summary) {
      setResult(positioning.strategy_summary)
      setViewMode('summary')
    } else {
      // 如果没有strategy_summary，实时生成
      const summary = extractStrategySummary(positioning.full_content)
      setResult(summary)
      setViewMode('summary')
    }
    setSelectedPositioning(positioning)
  }

  const viewPositioning = (positioning: Positioning) => {
    setSelectedPositioning(positioning)
    setViewMode('full')  // 默认显示完整版
    setResult(positioning.full_content)
  }

  if (loadingProfile) {
    return <PageLoading message="正在加载档案..." />;
  }

  // 定位是按旧档案写的（整改 B4）：保存定位时的事实指纹和现在的档案对不上。只提醒，旧的继续用
  const staleFacts = !!activeProfile && !!selectedPositioning?.profile_facts && briefFactsChanged(selectedPositioning.profile_facts, activeProfile)

  if (!activeProfile) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center max-w-md bg-card rounded-2xl shadow-xl p-6 sm:p-8">
          <User className="w-20 h-20 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-foreground mb-2">还没有用户档案</h2>
          <p className="text-muted-foreground mb-6">
            账号定位需要基于您的档案信息生成。<br/>
            请先创建一个用户档案。
          </p>
          <button
            // 站内跳转走路由，不整页刷新——整页刷新会把正在放的白噪音掐断
            onClick={() => router.push('/dashboard/profiles/new')}
            className="px-6 py-3 brand-gradient text-white rounded-xl font-medium transition-all flex items-center gap-2 mx-auto"
          >
            <Plus className="w-5 h-5" />
            创建用户档案
          </button>
        </div>
      </div>
    )
  }

  return (
    <WorkspaceLayout
      // 生成按钮在表单卡吸底区（2026-11-23 界面还原阶段 4，设计稿 T2）
      footer={<GenerateFooter onClick={handleGenerate} disabled={!activeProfile} busy={isGenerating} busyLabel={`生成中 ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`} label={depth === "quick" ? "生成定位（快速版）" : "生成完整定位"} note="生成成功才扣 1 次" />}
      sidebar={
        <>
          <GenerationTaskNotice state={generation} />
          <PageHeader title="账号定位" subtitle="基于账号档案，生成一份可执行的定位方案" />

          {staleFacts && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-3.5 py-3 text-[12px] leading-relaxed text-foreground/90">
              这份定位是按旧档案写的：档案的人设、经历、品类或价格改过了。想按新档案来，重新生成一份即可；旧的还能继续用。
            </div>
          )}

          {activeProfile ? (
            <div className="glass-panel rounded-2xl p-4">
              <div className="mb-1 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/12">
                  <User className="h-4 w-4 text-primary" />
                </span>
                <span className="truncate text-[13px] font-medium text-foreground">
                  {activeProfile.profile_name || "未命名档案"}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {[activeProfile.account_platform, activeProfile.fans_level]
                  .filter(Boolean)
                  .join(" · ") || "档案信息不完整，补全后定位会更准"}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3">
              <p className="text-[13px] font-medium text-amber-500">还没有激活的账号档案</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                先去「个人档案」建一个并激活，定位会基于档案信息生成
              </p>
            </div>
          )}

          <CollapsibleSection title="补充信息" defaultOpen>
            <Field label="补充说明" optional stacked hint={handoffFrom ? `已带入来自「${handoffFrom}」的内容，直接点生成就会一并纳入分析` : "特殊要求、顾虑或期望，写了会一并纳入分析"}>
              <textarea
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="例如：希望突出本地属性，不想做泛流量…"
                rows={4}
                className={TEXTAREA_CLS}
              />
            </Field>
            {/* 定位里的「内容配比」按它写；设了就不再让 AI 自己推作用配比 */}
            <ContentMixBar
              profile={activeProfile as unknown as Record<string, unknown> | null}
              override={mixOverride}
              onOverride={setMixOverride}
              goal={additionalNotes}
            />
          </CollapsibleSection>

          {/*
            生成深度。默认快速版：完整版 15 节要跑 5 分钟，
            而第一次做定位的人最需要的是尽快看到东西。
            剩下十节做完之后可以用「补全」单独再要。
          */}
          <div className="mb-3">
            <div className="glass-panel grid grid-cols-2 gap-1 rounded-xl p-1">
              {([
                ["quick", "快速版", "核心 5 节 · 约 1 分半"],
                ["full", "完整版", "全部 15 节 · 约 5 分钟"],
              ] as const).map(([k, label, hint]) => (
                <button
                  key={k}
                  onClick={() => setDepth(k)}
                  disabled={isGenerating}
                  aria-pressed={depth === k}
                  className={`rounded-lg px-3 py-2 text-center transition-colors disabled:opacity-60 ${
                    depth === k ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <div className="text-[12.5px] font-medium">{label}</div>
                  <div className="mt-0.5 text-[10.5px] opacity-80">{hint}</div>
                </button>
              ))}
            </div>
            {depth === "quick" && (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                先把人设、用户、内容这三维说透，其余十节生成完可以单独补
              </p>
            )}
          </div>

          {/*
            生成过程中的进度。定位是流式输出的，但整屏字往下滚看不出
            「还要多久」——把已经写完的小节列出来，等待就有了尽头。
          */}
          {isGenerating && doneSections.length > 0 && (
            <div className="mt-3 rounded-xl border border-border bg-foreground/[0.03] p-3">
              <p className="mb-2 text-[11.5px] text-muted-foreground">
                已写完 {doneSections.length} / {expectedSections.length} 节
              </p>
              <div className="flex flex-wrap gap-1.5">
                {expectedSections.map((s) => {
                  const done = doneSections.includes(s.key);
                  return (
                    <span
                      key={s.key}
                      className={`rounded-md px-2 py-1 text-[11px] ${
                        done
                          ? "bg-primary/12 text-primary"
                          : "bg-foreground/[0.05] text-muted-foreground/60"
                      }`}
                    >
                      {done ? "✓ " : ""}
                      {s.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {positionings.length > 0 && (
            <CollapsibleSection title="历史定位" defaultOpen>
              <div className="space-y-1.5">
                {positionings.map((item) => {
                  const active = selectedPositioning?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => viewPositioning(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          viewPositioning(item);
                        }
                      }}
                      className={`group cursor-pointer rounded-xl border p-3 transition-colors ${
                        active
                          ? "border-primary/50 bg-primary/[0.08]"
                          : "border-transparent hover:border-border hover:bg-foreground/[0.04]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium text-foreground">
                            {item.positioning_name || "未命名定位"}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span suppressHydrationWarning>
                              {formatRelativeTime(item.created_at)}
                            </span>
                            {item.is_active && (
                              <span className="rounded-full bg-emerald-500/15 px-1.5 py-px text-[10px] text-emerald-500">
                                当前激活
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-0.5 [@media(hover:hover)]:opacity-0 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label="查看选题摘要"
                            title="查看选题摘要"
                            onClick={(e) => viewSummary(item, e)}
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="删除"
                            title="删除"
                            onClick={(e) => {
                              e.stopPropagation();
                              deletePositioning(item.id);
                            }}
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>
          )}
        </>
      }
    >
      {isGenerating && !result ? (
        <GeneratingIndicator 
          taskName="AI 正在生成定位"
          estimatedSeconds={60}
        />
      ) : (
        <ResultPanel
          result={result}
          isGenerating={isGenerating}
          finishing={finishing}
          title={viewMode === "summary" ? "选题摘要" : "定位方案"}
          // 一句话定位 + 六维卡片（设计稿 PagePositioning）；摘要视图和拆不出来的照旧文档卡
          renderBody={viewMode === "summary" ? undefined : (view) => (parsePositioningCards(view) ? <PositioningCards view={view} canEdit={!!editTarget} /> : null)}
          flowContext={bridge.flowContext(result)}
          showStats={false}
          emptyIcon={Target}
          emptyTitle="基于档案生成定位方案"
          emptyHint="AI 会分析赛道、人群、差异化与变现路径"
          emptyTips={[
            "档案填得越全，定位越贴合实际",
            "生成后可继续追问某一部分",
            "定位会被脚本与选题自动引用",
          ]}
          generatingHint="正在分析账号定位…"
          onCopy={(text) => {
            navigator.clipboard.writeText(text);
            notify("已复制到剪贴板");
          }}
          onContinue={result ? () => setShowDialog(true) : undefined}
        />
      )}

      {/*
        定位做完之后最要紧的下一步。
        线上漏斗：40% 的人做完账号定位，只有 10% 做到创作简报——
        中间这一步全靠用户自己想起来去侧边栏找。而简报正是让选题、脚本、
        分镜真正用上账号信息的那一环；不做它，生成出来的东西是通用的，
        和直接问 AI 没区别。所以把它放在定位结果的正下方，一点就走。
      */}
      {result && !isGenerating && (
        <div className="mt-4 rounded-2xl border border-primary/30 bg-primary/[0.06] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-foreground">
                下一步：生成创作简报
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                定位是「这个号该做什么」，简报是「每次生成时照着做什么」。
                做完这一步，选题、脚本、分镜才会真的用上你的账号信息。
              </p>
            </div>
            <button
              onClick={() => {
                void openCreationSafely(buildCreationHandoff('positioning', 'creative-brief', result, bridge.flowContext(result)), url => router.push(url), message => notify(message, 'error'));
              }}
              className="shrink-0 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-medium text-primary-foreground"
            >
              一键生成创作简报
            </button>
          </div>
        </div>
      )}

      {/*
        快速版生成完之后，把"还能补什么"说清楚。
        不说的话用户不知道这是删减版，会以为定位就这么点内容。
      */}
      {result && !isGenerating && depth === 'quick' && (
        <p className="mt-3 text-center text-[11.5px] text-muted-foreground">
          这是快速版（核心 {QUICK_SECTION_KEYS.length} 节）。
          需要变现路径、记忆点、差异化这些深化内容时，把上面切到「完整版」再生成一次。
        </p>
      )}

      {/*
        逐节调整。原来只有"整份重生成"一条路——为改一句话要等 5 分钟，
        而且其他九成对的内容也会跟着变，结果是用户不敢点重新生成。
      */}
      {result && editTarget && viewMode !== 'summary' && (
        <SectionEditor
          content={result}
          profileId={activeProfile?.id ?? null}
          profileSummary={buildProfileSummary() || undefined}
          userDirection={additionalNotes || undefined}
          onSave={async (next) => {
            const res = await postSafely('/api/positioning', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: editTarget.id,
                full_content: next,
                strategy_summary: extractStrategySummary(next),
              }),
            })
            if (!res.ok) return false
            notifyProgressChanged()
            const prior = bridge.flowContext(result)
            const historyInput = { profileId: activeProfile?.id || null, creationSettings: prior.settings || bridge.creationSettings, originContent: prior.originContent || bridge.originContent || additionalNotes }
            await saveGenerationHistory('账号定位', historyInput, next)
            bridge.rememberResult(next, historyInput)
            setResult(next)
            setSelectedPositioning((cur) => (cur ? { ...cur, full_content: next } : cur))
            // 简报和各板块缓存的上下文要作废，否则接着生成用的还是旧的
            invalidateCreatorContext()
            loadPositionings()
            return true
          }}
        />
      )}

      {/* 结果是从历史文本恢复来的、对不上库里任何一行时，说清楚为什么不能逐节改 */}
      {result && !editTarget && viewMode !== 'summary' && positionings.length > 0 && (
        <p className="mt-4 text-[12px] text-muted-foreground">
          这段内容和已保存的定位对不上（多半是从历史记录恢复的）。
          从左边「历史定位」里点开一份，就能逐节修改。
        </p>
      )}

      <ContinuousDialog
        isOpen={showDialog}
        onClose={() => setShowDialog(false)}
        initialContent={result}
        conversationId={dialogConversationId}
        taskType="账号定位"
      />
    </WorkspaceLayout>
  );
}
