"use client";
import type { HandoffPayload } from '@/lib/handoff';
import { useAutoCreationSetup } from '@/hooks/useAutoCreationSetup';
import { CreationSetupNotice } from '@/components/workspace/CreationSetupNotice';
import { cleanTitle, settingsForResult, durationSeconds, scriptReasonIds, FOUR_SCRIPT_CHOICES, fourScriptOfStructure, isPlanningFourOnlyPolicy } from '@/lib/creation-settings';
import { routeKeyOf, routeFields } from '@/lib/script-route';
import { ScriptRoutePicker } from '@/components/workspace/ScriptRoutePicker';
import { ContractNotice } from '@/components/workspace/ContractNotice';
import { readContract, readStrategyContract } from '@/lib/creation-tree';
import { GeneratingIndicator } from '@/components/ui/generating-indicator';

import ContinuousDialog from "@/components/ContinuousDialog";
import { useRouter } from "next/navigation";
import { useCreatorContext } from '@/hooks/useCreatorContext';
import { useProfileRequestGuard } from '@/hooks/useProfileRequestGuard';
import { getActiveProfileId, onActiveProfileChange } from "@/lib/active-profile";
import { saveGenerationHistory, checkQuota } from '@/lib/history';
import { readDifyStream, FINISHING_NOTE } from '@/lib/sse-stream';
import { useGenerationTask } from '@/hooks/useGenerationTask';
import { GenerationTaskNotice } from '@/components/workspace/GenerationTaskNotice';

import { useState, useEffect, useRef, useMemo } from "react";
// 复制/下载/历史相关的图标已随结果区一起移入 ResultPanel 与 HistoryPanel
import { Sparkles, Loader2, Settings, Target, Lightbulb, Film, FileText, BookOpen, Clapperboard, MessageSquare, Feather, UserPlus, Ticket, Store, Package, CheckCircle, Tag, Copy } from "lucide-react";
import { notify } from '@/components/ui/feedback';

// 静态配置与折叠组件已抽离
import {
  SCRIPT_TYPES,
  PLATFORMS,
  DURATIONS,
  CONTENT_INDUSTRIES,
  AD_INDUSTRIES,
  DEAL_REASONS,
  STYLES,
  TARGET_GROUPS,
  BOOM_ELEMENTS,
  HOOK_TYPES,
  SCRIPT_STRUCTURES,
  DIRECTOR_THOUGHTS,
  SCENES,
  DEVICES,
  BUDGETS
} from "./constants";
import { CollapsibleSection } from "@/components/form/CollapsibleSection";
import { useScriptHistory } from "./useScriptHistory";
// 统一走通用组件，脚本页原先那份已删除
import { ResultPanel } from "@/components/workspace/ResultPanel";
import { HistoryPanel } from "@/components/workspace/HistoryPanel";
import { ContextBadge } from "@/components/workspace/ContextBadge";
import { takeHandoff, extractOpening } from "@/lib/handoff";
import { openCreationSafely } from "@/lib/creation-session";
import { buildCreationHandoff } from "@/lib/creation-flow";
import { originForResult } from '@/lib/creation-continuation';
import { extractPlainCopy } from "@/lib/script-copy";
import { GROWTH_TACTICS } from "@/lib/growth-tactics";
import { AUTO_TACTIC, tacticInText } from "@/lib/creative-routes";
import { memoryEnabled, setMemoryEnabled, type MemoryDefaults, type MemoryField } from "@/lib/settings-memory";
import { CONTENT_ROLE_LIST, ROLE_SPECS, defaultRoleOfScriptType, roleOfTactic, type ContentRole } from "@/lib/content-roles";
import { throwApiError, fetchGeneration } from "@/lib/api-error";
import { openUpgrade } from "@/lib/upgrade";
import { createWork, recordStage } from "@/lib/works";
import { useRestoreLastResult } from "@/hooks/useRestoreLastResult";
import { useWorkResume } from "@/hooks/useWorkResume";
import { latestOf, workIdFromUrl } from "@/lib/resume";
import { Field, OptionCard } from "@/components/form/Field";
import { postSafely } from '@/lib/safe-post';
import { buildScriptBoardQuery, scriptCreationSettings, scriptMemoryPatch, scriptPageTail, scriptResultWithQuality } from '@/lib/boards/script-query';

/*
 * 表单控件的共用样式。抽成常量而不是每处写一遍长串类名：
 * 这个页面有十七个字段，散着写的结果就是圆角、内边距、聚焦色各不相同
 * ——改版前正是如此，光 rounded 就有三种值。
 */
const CONTROL_BASE =
"w-full rounded-xl border border-border bg-background/50 text-[13px] text-foreground " +
"placeholder:text-muted-foreground/70 transition-colors " +
"focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const SELECT_CLS = `${CONTROL_BASE} px-3 py-2.5`;
const INPUT_CLS = `${CONTROL_BASE} px-3 py-2.5`;
const TEXTAREA_CLS = `${CONTROL_BASE} resize-none px-3.5 py-3 leading-relaxed`;


/** 可点选的小标签：平台、时长、爆款元素等多处共用 */
function chipCls(selected: boolean) {
  return `glass-interactive rounded-lg border px-2.5 py-1.5 text-[12px] ${
    selected ? "glass-selected text-foreground" : "glass-panel text-muted-foreground"
  }`;
}

/**
 * 脚本类型的图标与身份色。
 *
 * 四个纯文字卡片并排时几乎分辨不出差异，得逐个读标题才知道点哪个；
 * 给每类配一个固定的图标与颜色后，用熟了扫一眼就能定位。
 * 颜色按语义选：教学偏理性用蓝，过程展示用暖橙，观点表达用紫，
 * 故事用绿；广告四类统一走主题色，避免与内容类混淆。
 */
const SCRIPT_TYPE_STYLE: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; accent: "sky" | "amber" | "violet" | "emerald" | "primary" }
> = {
  teach: { icon: BookOpen, accent: "sky" },
  show: { icon: Clapperboard, accent: "amber" },
  discuss: { icon: MessageSquare, accent: "violet" },
  story: { icon: Feather, accent: "emerald" },
  ad_lead: { icon: UserPlus, accent: "primary" },
  ad_group: { icon: Ticket, accent: "primary" },
  ad_offline: { icon: Store, accent: "primary" },
  ad_product: { icon: Package, accent: "primary" },
};

export default function ScriptPage() {
  const beginProfileRequest = useProfileRequestGuard();
  const [incomingSetup, setIncomingSetup] = useState<HandoffPayload | null>(null);
  const [scriptType, setScriptType] = useState("teach");
  const [scriptTypePicked, setScriptTypePicked] = useState(false);
  /*
   * 这条视频的目的。原来脚本页只有"脚本类型"，结尾一律"引导互动（点赞/评论/关注）"，
   * 广告类一律"到店/团购/加微信等"——指令一堆、和目的无关。SOP 的铁律是
   * 目的决定结构和结尾指令、结尾只要一个。"自动"按脚本类型给默认值，用户可改。
   */
  const [scriptRole, setScriptRole] = useState<'自动' | ContentRole>('自动');
  // 广告四类本来就是变现型
  const effectiveRole: ContentRole = scriptRole !== '自动' ? scriptRole
    : scriptType.startsWith('ad_') ? '变现型' : defaultRoleOfScriptType(scriptType);
  const [topic, setTopic] = useState("");
  const [platform, setPlatform] = useState("抖音");
  const [duration, setDuration] = useState("60秒");
  const [customDuration, setCustomDuration] = useState("");
  // 时长模式：preset=预设选择 / custom=自定义秒数 / ai=AI推荐（由Dify判断）
  // 默认「AI 推荐」：编导没选，就按内容需要给最好的结果，不先框一个 60 秒（2026-10-06 产品方）
  const [durationMode, setDurationMode] = useState<"preset" | "custom" | "ai">("ai");
  // 快速模式（体检 P1-3）：只留「基础设置」（选题、时长），其余按档案和定位来。默认关，保持原来的行为
  const [quickMode, setQuickMode] = useState(false);
  const [style, setStyle] = useState("专业");
  const [targetGroup, setTargetGroup] = useState("");
  const [boomElements, setBoomElements] = useState<string[]>([]);
  const [hookType, setHookType] = useState("auto");
  const [scriptStructure, setScriptStructure] = useState("auto");
  const [directorThoughts, setDirectorThoughts] = useState<string[]>(["emotion", "picture"]);
  const [scene, setScene] = useState("室内");
  const [device, setDevice] = useState("手机");
  const [budget, setBudget] = useState("低成本(0-500)");
  const [personnel, setPersonnel] = useState("一人");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [accountPositioning, setAccountPositioning] = useState("");
  
  // 新增state
  const [activeTab, setActiveTab] = useState<"content" | "ad">("content");
  const [dealReasons, setDealReasons] = useState<string[]>([]);
  const [customTargetGroup, setCustomTargetGroup] = useState("");
  const [customStyle, setCustomStyle] = useState("");
  const [industry, setIndustry] = useState("");
  const [customIndustry, setCustomIndustry] = useState("");
  const [productInfo, setProductInfo] = useState("");
  const [priceInfo, setPriceInfo] = useState("");
  
  const [isGenerating, setIsGenerating] = useState(false);
  /** 正文已写完、还在核对润色和保存（2026-11-03 产品方选 A：按钮不转，结果下面一行小字） */
  const [finishing, setFinishing] = useState("");
  // 初稿写完后服务端还在打磨（体检、第几轮打磨，lib/script-polish）：按钮上显示这一句
  const [polishStatus, setPolishStatus] = useState("");

  const [result, setResult] = useState("");

  // 历史记录 + 持续对话（已抽离为 hook）
  const {
    scriptHistory,
    loadScriptHistory,
    deleteHistory,
    showDialog,
    dialogInitialContent,
    openContinuousDialog,
    closeContinuousDialog,
    lastResult,
    resultScope,
    lastItem,
  } = useScriptHistory();

  // 切换页面或刷新后，把云端最近一条生成结果取回来显示
  useRestoreLastResult(lastResult, setResult, resultScope, () => { setWorkId(null); setWorkTitle(""); setTopic(""); setOriginContent(''); handedOffRef.current = false; });

  // 当前结果区展示的是哪条历史，用于在列表里高亮。
  // 新生成时清空——此时结果区的内容还没入库，不属于任何一条历史。
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [topicInstanceId, setTopicInstanceId] = useState<string | undefined>();
  const [topicHistoryId, setTopicHistoryId] = useState<string | undefined>();
  const [topicQuality, setTopicQuality] = useState<HandoffPayload['topicQuality']>();

  const router = useRouter();

  /**
   * 接收从别的功能带过来的内容。
   *
   * 选题页会把解析出来的选题列表一并带来，这里存下供用户挑一条；
   * 只带了单个主题时直接填进主题框。
   */
  const [handoffTopics, setHandoffTopics] = useState<string[]>([]);
  const [handoffFrom, setHandoffFrom] = useState("");
  const [originContent, setOriginContent] = useState('');

  /**
   * 当前脚本属于哪个作品。
   * 从选题页带过来时已经有了；直接进本页生成时，生成完才建（见 handleGenerate）——
   * 进页面就建会攒下一堆用户其实没生成任何东西的空作品。
   */
  const [workId, setWorkId] = useState<string | null>(null);
  /**
   * 打开作品时实际承接的主题。作品名可能带“方案2”前缀，不能拿显示标题判断是否换题：
   * 打开作品 A 之后把主题改成别的，那已经是另一条内容，不该再记到 A 上。
   */
  const [workTitle, setWorkTitle] = useState("");
  /** 这次是不是从别的板块带着内容跳过来的。是的话，别拿"上次那条"去覆盖 */
  const handedOffRef = useRef(false);
  /**
   * 这条脚本用的起号计。从选题页或起号页带过来，也可以在本页改。
   * 会写进历史记录，复盘按它统计「这一计测了几条」。
   */
  // 默认让 AI 按这条的目的挑一计叠上——原来默认"不指定"，36 计在脚本里几乎从不出现
  const [tactic, setTactic] = useState(AUTO_TACTIC);
  /** 选题页"两种都出"时每条各自的派别（标题 → 选项 key）：挑中哪条就按哪条的派别 */
  const [handoffTopicRoutes, setHandoffTopicRoutes] = useState<Record<string, string>>({});
  // 选题带来的契约认不出（结构没认出、标题对不上、打法写乱了）要明示，不能静默回退（2026-10-31）
  const topicContract = useMemo(
    () => (handoffFrom.includes("选题") && originContent && topic ? readContract(originContent, topic) : null),
    [handoffFrom, originContent, topic]
  );
  // 编导已经手选了结构，认不出的提示就不再挡着；只剩缺项的提醒照常显示
  const topicContractNotice = topicContract && (topicContract.node || scriptStructure === "auto") ? topicContract : null;
  // 生成出来的策略卡认不出结构：只在认不出时提示
  const resultContractNotice = useMemo(() => {
    if (!result.trim()) return null;
    const reading = readStrategyContract(result);
    return reading.node ? null : reading;
  }, [result]);
  /**
   * 开篇页选定的那句开头，以及它用的卡。
   * 有它时脚本的第一句被锁死——用户已经在开篇页横向比过一轮挑出来了，
   * 再让模型自由发挥一个开头，等于把他刚做的决定扔掉。
   */
  const [openingLine, setOpeningLine] = useState("");
  const [openingCard, setOpeningCard] = useState("");

  useEffect(() => {
    const data = takeHandoff();
    if (data?.topicInstanceId) setTopicInstanceId(data.topicInstanceId);
    if (data?.topicHistoryId) setTopicHistoryId(data.topicHistoryId);
    if (data?.topicQuality) setTopicQuality(data.topicQuality);
    if (data) setIncomingSetup(data);
    if (!data) return;
    setOriginContent(data.originContent || data.sourceContent || '');
    handedOffRef.current = true;
    setHandoffFrom(data.from || "");
    const carriedTopic = cleanTitle(data.settings?.topic || data.topic || '');
    if (carriedTopic) setTopic(carriedTopic);
    if (data.topicOptions?.length) setHandoffTopics(data.topicOptions);
    if (data.note) setAdditionalInfo(data.note);
    if (data.workId) {
      setWorkId(data.workId);
      setWorkTitle(carriedTopic);
    }
    // 选题页/起号页带过来的拍法
    if (data.tactic) setTactic(data.tactic);
    if (data.topicRoutes) setHandoffTopicRoutes(data.topicRoutes);
    // 开篇页选定的那句开头
    if (data.openingLine) setOpeningLine(data.openingLine);
    if (data.openingCards?.length) setOpeningCard(data.openingCards[0]);
  }, []);

  /*
   * 从「进行中」「我的作品」或选题清单打开某个作品（地址带 ?work=）：
   * 选题填进主题框，有写过的脚本就把最新一版调出来，打法也接上。
   * 隔多久打开都一样——内容是从云端现取的，不靠一次性的交接。
   */
  useWorkResume((work, setup) => {
    setIncomingSetup(setup);
    setOriginContent(setup.originContent || '');
    if (setup.note) setAdditionalInfo(setup.note);
    setWorkId(work.id);
    const carriedTopic = cleanTitle(setup.settings?.topic || setup.topic || work.title);
    setWorkTitle(carriedTopic);
    setTopic(carriedTopic);
    setTopicInstanceId(setup.topicInstanceId);
    setTopicHistoryId(setup.topicHistoryId);
    setTopicQuality(setup.topicQuality);
    setHandoffFrom("创作进度");
    const last = latestOf(work, "脚本生成");
    if (last) {
      setResult(last.result);
      setActiveHistoryId(last.id);
      const t = last.input_data?.tactic;
      if (typeof t === "string" && t) setTactic((cur) => (cur && cur !== AUTO_TACTIC ? cur : t));
    }
  });

  /*
   * 恢复上次那条脚本时，连它属于哪个作品一起接上。
   * 不接的话，页面上看着是作品 A 的脚本，再点生成却会新建一个同名作品。
   * 带着内容跳过来的、或者地址指定了作品的，都以那边为准，这里不插手。
   */
  useEffect(() => {
    if (!lastItem || handedOffRef.current || workIdFromUrl()) return;
    const input = lastItem.input_data && typeof lastItem.input_data === "object" ? lastItem.input_data : {};
    if (lastItem.work_id) {
      setWorkId((cur) => cur || lastItem.work_id);
      setWorkTitle((cur) => cur || input.topic || "");
    }
    if (typeof input.topic === "string") setTopic((cur) => cur || input.topic);
  }, [lastItem]);

  // 创作简报从这里来。之前这一页漏了 brief，脚本最吃的
  // 「人设与口吻」「凭什么信你」「记忆点」一个都没进提示词
  const { context: creatorContext, loading: contextLoading } = useCreatorContext();

  const autoSetup = useAutoCreationSetup(incomingSetup, creatorContext, contextLoading, s => {
    // 只填原内容写明的和档案里有的；没写的保持页面默认（目的「自动」、结构和钩子「auto」），不猜（2026-10-03）
    if (s.topic) setTopic(s.topic);
    if (s.scriptType) { setScriptType(s.scriptType); setActiveTab(s.scriptType.startsWith('ad_') ? 'ad' : 'content'); }
    setScriptRole(s.purpose ?? '自动'); setPlatform(s.platform!); setScriptStructure(s.structure ?? 'auto'); setHookType(s.hookType ?? 'auto');
    // 原内容写明了时长才照填；没写就是「AI 推荐」，不替编导定 60 秒（2026-10-06）
    if (!s.duration) setDurationMode('ai');
    else if (DURATIONS.includes(s.duration)) { setDuration(s.duration); setDurationMode('preset'); }
    else { setDurationMode('custom'); setCustomDuration(String(durationSeconds(s.duration))); }
    const audience = s.audience ?? '';
    setTargetGroup(TARGET_GROUPS.includes(audience) ? audience : '');
    setCustomTargetGroup(TARGET_GROUPS.includes(audience) ? '' : audience);
    if (s.style) { setStyle(STYLES.includes(s.style) ? s.style : ''); setCustomStyle(STYLES.includes(s.style) ? '' : s.style); }
    setIndustry(s.industry ?? ''); setCustomIndustry(s.industry ?? '');
    setBoomElements((s.elements || []).map(id => id === 'people' ? 'crowd' : id).filter(id => BOOM_ELEMENTS.some(e => e.id === id)));
    if (s.scene) setScene(s.scene); if (s.device) setDevice(s.device); if (s.budget) setBudget(s.budget); if (s.personnel) setPersonnel(s.personnel);
    if (s.tactic) setTactic(s.tactic); if (s.openingLine) setOpeningLine(s.openingLine);
    setOpeningCard(s.openingCards?.[0] || '');
    setDealReasons(scriptReasonIds(s.dealReasons || []));
  });
  // 新内容规划、创作方向带来的链只用四大脚本：页面残留或交接带来的计名都不生效（见 lib/creation-settings）。
  const fourOnlyChain = isPlanningFourOnlyPolicy(autoSetup.settings.routePolicy);
  const chainTactic = fourOnlyChain ? AUTO_TACTIC : tactic;
  // 选了 36 计就不带四大脚本的脚本类型（两派只选一派，见 lib/script-route）
  const autoScriptType = Boolean((!autoSetup.settings.scriptType && !scriptTypePicked) || (chainTactic && chainTactic !== AUTO_TACTIC));
  // 和助理共用同一个算法（lib/boards/script-query），同样的输入得到同样的创作设置
  const currentSettings = scriptCreationSettings({
    topic, platform, durationMode, duration, customDuration, scriptType, autoScriptType, scriptRole, effectiveRole,
    style, customStyle, targetGroup, customTargetGroup, industry, customIndustry, boomElements, dealReasons, additionalInfo,
    scriptStructure, hookType, tactic: chainTactic, openingLine, openingCard, scene, device, budget, personnel, originContent,
    autoSettings: autoSetup.settings, fromHandoff: incomingSetup !== null, creatorContext,
  });

  // 档案关联（脚本不带定位：lib/boards/script-query 里 10-19 方案 D）
  const [profiles, setProfiles] = useState<any[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const generation = useGenerationTask('脚本生成',
    (text, previous) => setResult(current => !current || current === previous ? text : current),
    selectedProfileId || null
  );

  // 额度快用完 / 用完的提醒改由全站统一的付费引导负责（lib/upgrade + 工作台框架里的 UpgradePrompt）。
  // 这一页原来单独有一套：进页面就查、"任何一个功能用完"都说成"脚本额度用完了"。


  // 加载档案
  useEffect(() => {
    loadProfiles();
    // 侧边栏切档案时跟着换，不用刷新页面
    return onActiveProfileChange(() => {
      const id = getActiveProfileId();
      if (id) setSelectedProfileId(id);
    });
  }, []);

  // 设置记忆（二期）：打开时把他常选的时长、目的、结构、平台预填上。
  // 只填他还没动过的字段；从别处带来的设置（incomingSetup）优先，不预填；换了档案会按新档案重新看一次。
  const [memory, setMemory] = useState<{ summary: string; applied: MemoryField[] } | null>(null);
  const memoryFor = useRef<string | null>(null);
  // 预填规则在 lib/boards/script-query（助理替编导填表用的是同一条）
  const prefillFromMemory = (d: MemoryDefaults): MemoryField[] => {
    const patch = scriptMemoryPatch(d, { durationMode, scriptRole, scriptStructure, platform });
    if (patch.durationMode) setDurationMode(patch.durationMode);
    if (patch.duration) setDuration(patch.duration);
    if (patch.customDuration) setCustomDuration(patch.customDuration);
    if (patch.scriptRole) setScriptRole(patch.scriptRole);
    if (patch.scriptStructure) setScriptStructure(patch.scriptStructure);
    if (patch.platform) setPlatform(patch.platform);
    return patch.applied;
  };
  useEffect(() => {
    if (incomingSetup || !memoryEnabled()) return;
    const scope = selectedProfileId || "default";
    if (memoryFor.current === scope) return;
    let off = false;
    void fetch(`/api/settings-memory?board=script&profileId=${encodeURIComponent(scope)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { defaults?: MemoryDefaults; summary?: string } | null) => {
        if (off || !d?.defaults || !d.summary) return;
        memoryFor.current = scope;
        const applied = prefillFromMemory(d.defaults);
        setMemory(applied.length ? { summary: d.summary, applied } : null);
      })
      .catch(() => {});
    return () => { off = true; };
    // 只在档案或「从别处带来」变化时看一次；预填用的是打开那一刻的默认值
  }, [selectedProfileId, incomingSetup]);
  /** 改回默认：只还原这次预填过的字段 */
  const revertMemory = () => {
    if (!memory) return;
    if (memory.applied.includes("duration")) setDurationMode("ai");
    if (memory.applied.includes("purpose")) setScriptRole("自动");
    if (memory.applied.includes("structure")) setScriptStructure("auto");
    if (memory.applied.includes("platform")) setPlatform("抖音");
    setMemory(null);
  };
  const turnOffMemory = () => { setMemoryEnabled(false); revertMemory(); };

  const loadProfiles = async () => {
    console.log("🔍 开始加载档案...");
    try {
      const res = await fetch("/api/profiles");
      if (res.ok) {
        const data = await res.json();
        setProfiles(data);
        // 跟侧边栏选的是同一个档案，不用在这儿再选一遍
        const active = getActiveProfileId();
        if (active && Array.isArray(data) && data.some((p: any) => p.id === active)) {
          setSelectedProfileId((cur) => cur || active);
        }
      }
    } catch (error) {
      console.error("加载档案失败:", error);
    }
  };

  const toggleBoomElement = (id: string) => {
    setBoomElements(prev =>
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  const toggleDirectorThought = (id: string) => {
    setDirectorThoughts(prev =>
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  const toggleDealReason = (id: string) => {
    setDealReasons(prev =>
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  const isAdScript = () => activeTab === "ad";

  /*
   * 换脚本类型：结构若是另一类四大脚本的，回到 AI 推荐，免得「教知识 + 晒过程·火车节」对不上。
   * 其余结构（旧的、AI 推荐）与类型无关，不动。
   */
  const changeScriptType = (key: string) => {
    setScriptType(key);
    setScriptTypePicked(true);
    const four = fourScriptOfStructure(scriptStructure);
    if (four && four.scriptType !== key) setScriptStructure("auto");
  };

  // 脚本打法的 key：36 计优先（见 lib/script-route.routeKeyOf），页面上只显示这一个，两派不会同时亮
  const routeKey = routeKeyOf(chainTactic, scriptStructure);
  const fourNow = fourScriptOfStructure(scriptStructure);
  const routeHint = fourOnlyChain
    ? fourNow ? `已选：四大脚本·${fourNow.name}（这条创作链只用四大脚本）` : "这条创作链只用四大脚本，AI 在四大脚本里挑一个结构"
    : routeKey.startsWith("tactic:")
    ? `已选：36 计·${tactic}（不带四大脚本结构）`
    : fourNow
      ? `已选：四大脚本·${fourNow.name}（不带 36 计）`
      : "不指定，AI 在两派里挑一派";

  // 点选一派的一个选项：只写这一派的字段，另一派归零；四大脚本同时定下脚本类型
  const pickRoute = (key: string) => {
    const f = routeFields(key);
    setTactic(f.tactic);
    setScriptStructure(f.structure);
    if (key.startsWith("four:")) {
      const c = FOUR_SCRIPT_CHOICES.find((x) => x.structure === f.structure);
      setActiveTab("content");
      if (c) {
        setScriptType(c.scriptType);
        setScriptTypePicked(true);
      }
    } else if (key.startsWith("tactic:")) {
      // 36 计不带脚本类型：类型交给 AI，免得同时带着一派的讲法
      setScriptTypePicked(false);
    }
  };

  /*
   * 智能推荐：时长交给 AI 按内容定（原来按平台写死：抖音 60 秒、快手 30 秒——"智能推荐"反而把上限框死了），
   * 风格按平台给个常用的起点
   */
  const handleSmartRecommend = () => {
    setDurationMode("ai");
    const styleByPlatform: Record<string, string> = { 抖音: "幽默", 小红书: "干货", 视频号: "温情", 快手: "接地气", B站: "专业" };
    if (styleByPlatform[platform]) setStyle(styleByPlatform[platform]);
    notify("✅ 时长交给 AI 按内容定，风格已按平台推荐");
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    if (finishing) { notify("上一份还在核对润色，几秒后再点"); return; }
    if (autoSetup.preparing || contextLoading) { notify("正在承接原方案，请稍候"); return; }
    if (!resultScope) { notify("档案正在加载，请稍后再试，还不行就刷新页面"); return; }
    const isCurrent = beginProfileRequest();
    // 0. 检查配额
    setIsGenerating(true);
    const remainingQuota = await checkQuota("script");
    if (!isCurrent()) { setIsGenerating(false); return; }
    if (remainingQuota !== null && remainingQuota <= 0) {
      openUpgrade("script");
      setIsGenerating(false);
      return;
    }

    // 1. 检查主题是否填写
    if (!topic.trim()) {
      setIsGenerating(false);
      notify("请输入视频主题");
      return;
    }

    setIsGenerating(true);
    setResult("");
    setActiveHistoryId(null); // 新内容还未入库，不属于任何一条历史
    let fullResult = ""; // 保存历史记录用

    try {
      // 脚本的提示词拼装在 lib/boards/script-query.ts（开物助理也用它），这里只收集页面状态
      const selectedProfile = selectedProfileId ? profiles.find((p) => p.id === selectedProfileId) ?? null : null;
      const query = buildScriptBoardQuery({
        topic,
        platform,
        scriptType,
        autoScriptType,
        effectiveRole,
        isAd: activeTab === "ad",
        industry,
        customIndustry,
        targetGroup,
        customTargetGroup,
        style,
        customStyle,
        durationMode,
        duration,
        customDuration,
        profile: selectedProfile,
        scriptStructure,
        hookType,
        boomElements,
        directorThoughts,
        tactic: chainTactic,
        openingLine,
        openingCard,
        productInfo,
        priceInfo,
        scene,
        device,
        budget,
        personnel,
        accountPositioning,
        additionalInfo,
        dealReasons,
        originContent,
        focusContent: autoSetup.settings.focusContent || "",
        currentSettings,
      });

      const response = await fetchGeneration("/api/dify/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // taskType 必传：后端据此选择知识库检索的主题提示词、按任务隔离
        // Dify 会话记忆、并计入对应功能的用量。缺失时会兜底成"未知"，
        // 导致检索质量下降且各功能的记忆混在同一个会话里。
        // profileId 决定记忆按哪个账号档案隔离：不传则所有档案共用一段
        // 上下文，代运营多个账号时会把 A 号的内容串到 B 号的生成里。
        body: JSON.stringify({
          taskType: "脚本生成",
          creationSettings: currentSettings,
          profileId: selectedProfileId || null,
          requestId: crypto.randomUUID(),
          query: query + scriptPageTail(query, { hasOrigin: !!originContent, autoPurpose: !!incomingSetup && scriptRole === '自动', autoScriptType }),
        }),
      });

      // 带出服务端文案，额度类错误才不会被显示成「生成失败」
      if (!response.ok) await throwApiError(response);

      // 统一走 readDifyStream：此处原本手写解析，decode(value) 未开 stream 模式，
      // 中文占 3 字节，一旦某个字被拆在两个数据块的边界上就会解码成乱码；
      // 且没有行缓冲，被截断的半行 JSON 会被整行丢弃，表现为内容偶发缺失。
      const accumulated = await readDifyStream(response, {
        onChunk: (_piece, full) => { if (isCurrent()) setResult(full); },
        onStatus: (message) => { if (isCurrent()) setPolishStatus(message); },
        onTaskAccepted: generation.acceptTask,
        onTaskStage: generation.updateTaskStage,
        onPartialSaved: (message) => { if (isCurrent()) notify(message); },
        onDraftDone: () => { if (isCurrent()) { setIsGenerating(false); setFinishing(FINISHING_NOTE); } },
      });
      fullResult += accumulated;

      if (fullResult.trim()) {
        // 质检报告的拼接在 lib/boards/script-query，助理存的历史和结果也是这一份
        fullResult = scriptResultWithQuality(fullResult);
        setResult(fullResult);
      }
    } catch (error: any) {
      notify(error.message || "生成失败");
    } finally {
      setIsGenerating(false);
      setFinishing("");
      setPolishStatus("");

      // 保存生成历史记录
      // 只要有内容就存。原来的门槛是 50 字，模型返回得短一点
      // （比如只给了几个标题、或者一句拒答）就什么都不留——
      // 而额度已经在服务端扣掉了，用户刷新后一无所获，还以为系统吞了。
      if (fullResult && fullResult.trim().length > 0) {
        setTimeout(async () => {
          try {            const inputData = {
              profileId: selectedProfileId || null,
              topic, topicInstanceId, topicHistoryId, topicQuality, topicInstanceIds: incomingSetup?.topicInstanceIds, scriptType: autoScriptType ? undefined : scriptType, platform,
              creationSettings: currentSettings,
              additionalInfo,
              originContent,
              duration: durationMode === "ai"
                ? "AI推荐"
                : durationMode === "custom" && customDuration
                  ? `${customDuration}秒`
                  : duration,
              // 复盘要按打法数样本：知识库的测试规则是「每种打法至少测 3-5 条」，
              // 不记这一条，那条规则就永远只是纸上的
              // 让 AI 挑的，记它实际挑中的那一计（策略卡里写着），不记"AI 挑"这个占位
              tactic: fourOnlyChain ? undefined : (tactic === AUTO_TACTIC ? tacticInText(fullResult) : tactic) || undefined,
            };
            // 归到作品下。从选题带过来时已有作品，直接进本页的则在这里建——
            // 等生成完再建，才不会攒下一堆用户其实没写出东西的空作品。
            let currentWork = workId;
            // 打开作品 A 之后把主题改成了别的——那是另一条内容，不能记到 A 上
            if (currentWork && workTitle && topic.trim() && topic.trim() !== workTitle.trim()) {
              currentWork = null;
            }
            if (!currentWork) {
              // 同题的进行中作品服务端会直接复用，不会再建出一个同名的
              currentWork = await createWork(topic || "未命名脚本", selectedProfileId || null);
              if (currentWork) {
                setWorkId(currentWork);
                setWorkTitle(topic || "");
              }
            }

            await saveGenerationHistory("脚本生成", inputData, fullResult, currentWork);
            // 登记到作品。必须排在保存之后——recordStage 要读这条作品已有的
            // 环节才能判断是不是刚补上最后一块。
            await recordStage(currentWork, "脚本生成");
            // 新建/换题后刷新也应恢复刚保存的作品，不能仍指向地址中的旧作品。
            if (currentWork && workIdFromUrl() !== currentWork) {
              router.replace(`/dashboard/script?work=${encodeURIComponent(currentWork)}`, { scroll: false });
            }
            // 重新加载历史记录
            await loadScriptHistory();

            // 保存到scripts表
            try {
              const scriptData = {
                profile_id: selectedProfileId || null,
                positioning_id: null,
                script_type: scriptType,
                duration: durationMode === "custom" && customDuration
                  ? parseInt(customDuration) || 60
                  : durationMode === "preset"
                    ? parseInt(duration) || 60
                    : 60,
                content_form: "口播",
                script_content: fullResult,
              };
              const scriptRes = await postSafely("/api/scripts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(scriptData),
              });
              if (scriptRes.ok) {              }
            } catch (err) {
              console.error("保存脚本失败:", err);
            }
          } catch (err) {
            console.error("⚠️ 保存失败:", err);
          }
        }, 500);
      }
    }
  };



  // 结果下方「继续创作」和各快捷按钮共用：目的、结构、作品、源资料一起往下带
  const scriptFlow = { settings: settingsForResult(result, scriptHistory, currentSettings), workId: workId ?? undefined, topic, originContent: originForResult(result, scriptHistory, originContent) };
  const go = (payload: HandoffPayload) => openCreationSafely(payload, (u) => router.push(u), (m) => notify(m, 'error'));
  return (
    // 容器透明，让全站的背景光晕透上来；面板各自用玻璃质感分层
    /*
     * 手机上下排、电脑（lg 以上）左右排。
     * 原来写死左右两栏、左栏 470px：手机屏幕才 375 宽，左栏比屏幕还宽，
     * 右边的结果栏被挤成 64px——生成出来的脚本在手机上根本看不了。
     * 手机上也不要里外两层滚动：整页一起往下滚，结果接在表单下面。
     */
    <div className="flex flex-col lg:h-full lg:flex-row">
      {/* Left Panel - Form */}
      {/* 电脑上宽 470：标签左置后要留出 88px 的标签列，按原先 420 的宽度，
          剩给控件的空间不足，两列的选项卡片会被挤扁 */}
      <div className="w-full border-b border-border/60 px-4 py-6 sm:px-6 lg:w-[470px] lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-7">
        <div className="mb-6">
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">脚本生成</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            专业级短视频脚本创作工具
          </p>
        </div>

        {/* Tab切换：分段控件。外层一个玻璃槽，选中项才有实体感，
            比两个按钮各自描边更干净，也不会出现双边框 */}
        <div className="glass-panel mb-6 flex gap-1 rounded-2xl p-1">
          <button
            onClick={() => {
              setActiveTab("content");
              changeScriptType("teach");
            }}
            className={`flex-1 rounded-xl py-2.5 px-4 text-sm font-medium transition-all ${
              activeTab === "content"
                ? "btn-brand"
                : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            }`}
          >
            📝 内容创作
          </button>
          <button
            onClick={() => {
              setActiveTab("ad");
              setScriptType("ad_lead");
              setScriptTypePicked(true);
            }}
            className={`flex-1 rounded-xl py-2.5 px-4 text-sm font-medium transition-all ${
              activeTab === "ad"
                ? "btn-brand"
                : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            }`}
          >
            💰 广告引流
          </button>
        </div>


        <div className="space-y-4">
          {/*
            原来这里是「账号档案 / 账号定位」两个下拉框，每次生成前要再选一次。
            现在档案跟侧边栏走、方向由创作简报下发，这两个框既冗余又会打架——
            在这儿选了 A 号、侧边栏还是 B 号，而简报读的是侧边栏那个。
            换成状态条：自动带上，但明确告诉用户带了什么。
          */}
          <ContextBadge board="script" />
          <CreationSetupNotice settings={autoSetup.settings} preparing={autoSetup.preparing} />
          {/* 基础设置 */}
          <CollapsibleSection title="基础设置" icon={Settings} defaultOpen={true}>
          {memory && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-primary/20 bg-primary/[0.05] px-3 py-2 text-[11.5px] text-muted-foreground">
              <span>✨ {memory.summary}</span>
              <button type="button" onClick={revertMemory} className="text-primary hover:underline">改回默认</button>
              <button type="button" onClick={turnOffMemory} className="hover:text-foreground hover:underline">关闭「记住我的常用设置」</button>
            </div>
          )}
            <Field label="脚本类型" required stacked>
              <div className="grid grid-cols-2 gap-2.5">
                {Object.entries(SCRIPT_TYPES)
                  .filter(([key]) => activeTab === "content" ? !key.startsWith("ad_") : key.startsWith("ad_"))
                  .map(([key, value]) => {
                    const style = SCRIPT_TYPE_STYLE[key] ?? { icon: FileText, accent: "primary" as const };
                    return (
                      <OptionCard
                        key={key}
                        icon={style.icon}
                        accent={style.accent}
                        title={value.label}
                        desc={value.desc}
                        selected={!autoScriptType && scriptType === key}
                        onClick={() => changeScriptType(key)}
                      />
                    );
                  })}
              </div>
              {autoScriptType && <p className="mt-2 text-[12px] text-muted-foreground">按带来的内容自动选择脚本类型；也可以手动指定。</p>}
            </Field>

            {activeTab === "content" && (
              <Field
                label="这条视频的目的"
                stacked
                hint={`${effectiveRole}：${ROLE_SPECS[effectiveRole].job}。结尾只要${ROLE_SPECS[effectiveRole].cta}`}
              >
                <div className="flex flex-wrap gap-1.5">
                  {(['自动', ...CONTENT_ROLE_LIST] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setScriptRole(r)}
                      aria-pressed={scriptRole === r}
                      className={chipCls(scriptRole === r)}
                    >
                      {r === '自动' ? `自动（${defaultRoleOfScriptType(scriptType)}）` : r}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            {/* 从选题页带来的候选：点一条即填进主题框。
                选完就收起——它只是个过渡入口，留着会一直占地方 */}
            {handoffTopics.length > 0 && !topic && (
              <div className="rounded-xl border border-primary/20 bg-primary/[0.07] p-3">
                <p className="mb-2 text-[12px] text-primary">
                  来自{handoffFrom || "选题策划"}的 {handoffTopics.length} 条选题，挑一条
                </p>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                  {handoffTopics.map((t, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setTopic(t);
                        const selectedQuality = incomingSetup?.topicQualities?.[t] ?? (incomingSetup?.topicQuality?.title === t ? incomingSetup.topicQuality : undefined);
                        setTopicQuality(selectedQuality);
                        setTopicInstanceId(incomingSetup?.topicInstanceIds?.[t] ?? incomingSetup?.topicInstanceId);
                        setTopicHistoryId(incomingSetup?.topicHistoryId);
                        if (handoffTopicRoutes[t]) pickRoute(handoffTopicRoutes[t]);
                      }}
                      className="glass-panel glass-interactive w-full rounded-lg px-3 py-2 text-left text-[12px] leading-relaxed text-foreground"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Field label="视频主题" required>
              <textarea
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="例如：普通人做短视频最容易踩的3个坑"
                className={TEXTAREA_CLS}
                rows={3}
              />
            </Field>
            <ContractNotice reading={topicContractNotice} what="这条选题" />

            <Field label="发布平台" required>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className={SELECT_CLS}
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>

            <Field label="视频时长" required>
              <div>
                {/* 三种时长模式 Tab */}
                <div className="glass-panel mb-2 flex gap-0.5 rounded-xl p-1 text-[12px]">
                  {([
                    { id: "preset", label: "预设" },
                    { id: "custom", label: "自定义" },
                    { id: "ai",     label: "✨ AI推荐" },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDurationMode(m.id)}
                      className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                        durationMode === m.id
                          ? "bg-primary/20 text-primary"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* 预设下拉 */}
                {durationMode === "preset" && (
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {DURATIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                )}

                {/* 自定义输入 */}
                {durationMode === "custom" && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={600}
                      value={customDuration}
                      onChange={(e) => setCustomDuration(e.target.value)}
                      placeholder="输入秒数"
                      className={INPUT_CLS}
                    />
                    <span className="whitespace-nowrap text-[13px] text-muted-foreground">秒</span>
                  </div>
                )}

                {/* AI推荐提示 */}
                {durationMode === "ai" && (
                  <div className="rounded-xl border border-primary/20 bg-primary/10 px-3 py-2 text-[11px] leading-snug text-primary">
                    ✨ AI 推荐：默认写到 1 分 30 秒～1 分 40 秒；想要别的长度，就手动选
                  </div>
                )}
              </div>
            </Field>

            {/* Smart Recommend Button */}
            <button
              onClick={handleSmartRecommend}
              className="w-full rounded-xl border border-dashed border-primary/40 bg-primary/5 py-2 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              ✨ 根据平台智能推荐
            </button>

            <Field
              label="行业分类"
              required
              hint={(industry || customIndustry) ? `当前：${industry || customIndustry}` : undefined}
            >
              <div className="flex gap-2">
                <select
                  value={industry}
                  onChange={(e) => {
                    setIndustry(e.target.value);
                    setCustomIndustry("");
                  }}
                  className={SELECT_CLS}
                >
                  <option value="">选择行业...</option>
                  {(activeTab === "content" ? CONTENT_INDUSTRIES : AD_INDUSTRIES).map((ind) => (
                    <option key={ind} value={ind}>{ind}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customIndustry}
                  onChange={(e) => {
                    setCustomIndustry(e.target.value);
                    setIndustry("");
                  }}
                  placeholder="或自定义..."
                  className={INPUT_CLS}
                />
              </div>
            </Field>
          </CollapsibleSection>

          {/* 快速模式切换：快速只留选题和时长，其余（目标、创意细节、专业控制……）按档案和定位来 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 px-4 py-3">
            <p className="text-[12.5px] text-muted-foreground">
              {quickMode ? "快速模式：只填选题，其余按你的档案和定位来。" : "想快一点？切到快速模式，只填选题就能生成。"}
            </p>
            <button type="button" onClick={() => setQuickMode((v) => !v)} className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-[12.5px] text-foreground hover:bg-foreground/[0.06]">
              {quickMode ? "展开全部设置" : "切到快速模式"}
            </button>
          </div>

          {!quickMode && (<>
          {/* 目标定位 */}
          <CollapsibleSection title="目标定位" icon={Target} defaultOpen={true}>
            <Field
              label="目标人群"
              optional
              hint={(targetGroup || customTargetGroup) ? `当前：${targetGroup || customTargetGroup}` : undefined}
            >
              <div className="flex gap-2">
                <select
                  value={targetGroup}
                  onChange={(e) => {
                    setTargetGroup(e.target.value);
                    setCustomTargetGroup("");
                  }}
                  className={SELECT_CLS}
                >
                  <option value="">选择目标人群...</option>
                  {TARGET_GROUPS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customTargetGroup}
                  onChange={(e) => {
                    setCustomTargetGroup(e.target.value);
                    setTargetGroup("");
                  }}
                  placeholder="或自定义..."
                  className={INPUT_CLS}
                />
              </div>
            </Field>

            <Field label="内容风格" optional>
              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((s) => (
                  <button
                    key={s}
                    onClick={() => setStyle(s)}
                    aria-pressed={style === s}
                    className={chipCls(style === s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </Field>
          </CollapsibleSection>

          {/* 创意设计 */}
          <CollapsibleSection title="创意设计" icon={Lightbulb} defaultOpen={true}>
            {/* 从开篇页挑过来的那句。不显示的话用户不知道开头已经被锁死了 */}
            {openingLine && (
              <div className="glass-panel mb-3 rounded-xl border border-primary/30 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-primary">
                    开头已选定{openingCard ? ` · ${openingCard}` : ''}
                  </span>
                  <button
                    onClick={() => {
                      setOpeningLine("");
                      setOpeningCard("");
                    }}
                    className="shrink-0 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    取消锁定
                  </button>
                </div>
                <p className="text-[12px] leading-relaxed text-foreground">{openingLine}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  脚本会用这句当第一句，不另写开头
                </p>
              </div>
            )}

            {/* 广告类专属：产品信息 */}
            {isAdScript() && (
              <>
                <Field label="产品信息" required>
                  <textarea
                    value={productInfo}
                    onChange={(e) => setProductInfo(e.target.value)}
                    placeholder="例如：店铺名称、主打产品、核心卖点、特色服务等..."
                    className={TEXTAREA_CLS}
                    rows={3}
                  />
                </Field>
                <Field label="价格信息" optional>
                  <input
                    type="text"
                    value={priceInfo}
                    onChange={(e) => setPriceInfo(e.target.value)}
                    placeholder="例如：人均50元、活动价99元..."
                    className={INPUT_CLS}
                  />
                </Field>
              </>
            )}

            <Field label="开场钩子" optional stacked>
              <div className="grid grid-cols-2 gap-2">
                {HOOK_TYPES.map((hook) => (
                  <button
                    key={hook.id}
                    onClick={() => setHookType(hook.id)}
                    aria-pressed={hookType === hook.id}
                    className={`glass-interactive rounded-xl border p-2.5 text-left ${
                      hookType === hook.id ? "glass-selected" : "glass-panel"
                    }`}
                  >
                    <div className="mb-0.5 text-[15px] leading-none">{hook.label.split(' ')[0]}</div>
                    {/* 选中文字原先写死 text-accent，深色下几乎看不见 */}
                    <div className={`text-[11px] font-medium leading-snug ${
                      hookType === hook.id ? "text-primary" : "text-muted-foreground"
                    }`}>
                      {hook.label.split(' ')[1]}
                    </div>
                  </button>
                ))}
              </div>
            </Field>

            {/*
              脚本打法：四大脚本（讲怎么讲）和 36 计（怎么拍）是两个派别，一条脚本只用一派（2026-10-30）。
              选题标了哪一派就用哪一派，都没标就让 AI 挑一派。两派放在同一个版式里。
            */}
            <Field
              label={fourOnlyChain ? "脚本结构（只用四大脚本）" : "脚本打法（两派只选一派）"}
              optional
              stacked
              hint={routeHint}
            >
              <ScriptRoutePicker value={routeKey} onChange={(v) => pickRoute(String(v))} allowAi fourOnly={fourOnlyChain} />
            </Field>

            {!fourOnlyChain && <Field
              label="36 计（起号打法）"
              optional
              stacked
              hint={
                tactic === AUTO_TACTIC
                  ? `AI 按这条的目的（${effectiveRole}）挑一计叠在脚本结构上，挑不出合适的就不叠`
                  : tactic
                    ? GROWTH_TACTICS.find((t) => t.name === tactic)?.formula
                    : "不叠起号打法，只按脚本结构写"
              }
            >
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setTactic(AUTO_TACTIC)}
                  aria-pressed={tactic === AUTO_TACTIC}
                  className={chipCls(tactic === AUTO_TACTIC)}
                >
                  AI 按目的挑（推荐）
                </button>
                <button
                  type="button"
                  onClick={() => setTactic("")}
                  aria-pressed={tactic === ""}
                  className={chipCls(tactic === "")}
                >
                  不用 36 计
                </button>
                {GROWTH_TACTICS.map((t) => {
                  const role = roleOfTactic(t.name);
                  return (
                    <button
                      key={t.no}
                      type="button"
                      title={t.formula}
                      onClick={() => setTactic(t.name)}
                      aria-pressed={tactic === t.name}
                      className={`${chipCls(tactic === t.name)} text-left`}
                    >
                      <span className="block leading-snug">{t.no}. {t.name}</span>
                      {role && <span className="block text-[10.5px] text-muted-foreground">常用于{role}</span>}
                    </button>
                  );
                })}
              </div>
            </Field>}

            <Field
              label="爆款元素"
              optional
              stacked
              hint={
                boomElements.length > 0
                  ? `已选 ${boomElements.length} 个，建议 2–3 个`
                  : "可多选，建议 2–3 个"
              }
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {BOOM_ELEMENTS.map((elem) => (
                  <button
                    key={elem.id}
                    onClick={() => toggleBoomElement(elem.id)}
                    aria-pressed={boomElements.includes(elem.id)}
                    className={`glass-interactive rounded-xl border p-2 text-center ${
                      boomElements.includes(elem.id) ? "glass-selected" : "glass-panel"
                    }`}
                  >
                    <div className="text-lg leading-none">{elem.label.split(' ')[0]}</div>
                    <div className={`mt-1 text-[11px] font-medium leading-none ${
                      boomElements.includes(elem.id) ? "text-primary" : "text-muted-foreground"
                    }`}>
                      {elem.label.split(' ')[1]}
                    </div>
                  </button>
                ))}
              </div>
            </Field>
          </CollapsibleSection>

          {/* 专业控制 */}
          <CollapsibleSection title="专业控制" icon={Film} defaultOpen={false}>
            <Field label="编导思路" optional stacked>
              <div className="space-y-1.5">
                {DIRECTOR_THOUGHTS.map((thought) => (
                  <label
                    key={thought.id}
                    className={`glass-interactive flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 ${
                      directorThoughts.includes(thought.id) ? "glass-selected" : "glass-panel"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={directorThoughts.includes(thought.id)}
                      onChange={() => toggleDirectorThought(thought.id)}
                      // accent-color 跟随主题，原先写死绿色与配色方案脱节
                      className="mt-0.5 h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                    />
                    <div className="flex-1">
                      <div className={`text-[13px] font-medium leading-5 ${
                        directorThoughts.includes(thought.id) ? "text-primary" : "text-foreground"
                      }`}>
                        {thought.label}
                      </div>
                      <div className="text-[11px] leading-snug text-muted-foreground">{thought.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </Field>

            {/* 拍摄执行：四个字段用同一套 Field，与上方保持同一条对齐轴 */}
            <Field label="拍摄场景" optional>
              <select value={scene} onChange={(e) => setScene(e.target.value)} className={SELECT_CLS}>
                {Array.from(new Set([...SCENES, scene])).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>

            <Field label="拍摄设备" optional>
              <select value={device} onChange={(e) => setDevice(e.target.value)} className={SELECT_CLS}>
                {Array.from(new Set([...DEVICES, device])).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </Field>

            <Field label="预算范围" optional>
              <select value={budget} onChange={(e) => setBudget(e.target.value)} className={SELECT_CLS}>
                {Array.from(new Set([...BUDGETS, budget])).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </Field>

            <Field label="人员配置" optional>
              <div className="glass-panel inline-flex gap-0.5 rounded-xl p-1">
                {["一人", "两人", "多人"].map((p) => (
                  <button
                    key={p}
                    onClick={() => setPersonnel(p)}
                    aria-pressed={personnel === p}
                    className={`rounded-lg px-3 py-1.5 text-[12px] transition-colors ${
                      personnel === p
                        ? "bg-primary/20 font-medium text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </Field>
          </CollapsibleSection>

          {/* 成交理由（所有类型都有）*/}
          <CollapsibleSection title="成交理由" icon={Target} defaultOpen={isAdScript()}>
            <Field
              label="成交理由"
              optional
              stacked
              hint={
                dealReasons.length > 0
                  ? `已选 ${dealReasons.length} 个：${dealReasons.map(id => DEAL_REASONS.find(r => r.id === id)?.label.split(' ')[1]).join('、')}`
                  : "可多选，推荐 2–3 个"
              }
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {DEAL_REASONS.map((reason) => (
                  <button
                    key={reason.id}
                    onClick={() => toggleDealReason(reason.id)}
                    aria-pressed={dealReasons.includes(reason.id)}
                    className={`glass-interactive rounded-xl border p-2 text-left ${
                      dealReasons.includes(reason.id) ? "glass-selected" : "glass-panel"
                    }`}
                    title={reason.desc}
                  >
                    <div className="text-[12px] font-medium leading-5 text-foreground">{reason.label}</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{reason.desc}</div>
                  </button>
                ))}
              </div>
            </Field>
          </CollapsibleSection>


          {/* 账号定位 */}
          <CollapsibleSection title="账号定位" icon={Target} defaultOpen={false}>
            <Field
              label="定位描述"
              optional
              hint="填写后生成的脚本会更贴合你的账号调性与目标受众"
            >
              <textarea
                value={accountPositioning}
                onChange={(e) => setAccountPositioning(e.target.value)}
                placeholder="例如：专注美食探店，主打平价高性价比，目标人群 18–35 岁年轻白领…"
                className={TEXTAREA_CLS}
                rows={4}
              />
            </Field>

            <div className="rounded-xl border border-primary/20 bg-primary/10 p-3">
              <p className="mb-1.5 text-[12px] font-medium text-primary">写多少合适</p>
              <ul className="space-y-1 text-[11px] leading-relaxed text-foreground/75">
                <li>· 写得越详细（100 字以上），AI 越会按你的思路生成</li>
                <li>· 只写大方向（100 字以下），AI 会按 MCN 标准自由发挥</li>
                <li>· 建议只写核心诉求，把专业判断留给 AI</li>
              </ul>
            </div>
          </CollapsibleSection>

          {/* 补充说明 */}
          <CollapsibleSection title="补充说明" icon={FileText} defaultOpen={false}>
            <Field label="其他要求" optional>
              <textarea
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                placeholder="其他要求或特殊需求…"
                className={TEXTAREA_CLS}
                rows={3}
              />
            </Field>
          </CollapsibleSection>
          </>)}

          {/* Generate Button - 移动端固定在底部 */}
          <div className="lg:static lg:mt-0 sticky bottom-0 left-0 right-0 glass border-x-0 border-b-0 lg:border-0 lg:bg-transparent lg:backdrop-blur-none p-4 lg:p-0 -mx-4 sm:-mx-6 lg:mx-0 z-10">
            <button
              onClick={handleGenerate}
              disabled={autoSetup.preparing || contextLoading || isGenerating || !topic.trim()}
              className="flex w-full items-center justify-center gap-2 btn-brand rounded-2xl py-4 font-semibold"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  {polishStatus ? `初稿已出，${polishStatus}…` : "生成中..."}
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  生成专业脚本
                </>
              )}
            </button>
          </div>

        </div>
      </div>

      {/* Right Panel - Result */}
      <div id="workspace-result" className="min-w-0 flex-1 scroll-mt-4 px-4 py-6 sm:px-6 lg:overflow-y-auto lg:px-8 lg:py-7">
        <GenerationTaskNotice state={generation} />
        <div className="mx-auto max-w-4xl space-y-5">

      {/* 结果区在上、历史在下：原先历史卡片占着顶部，每次进页面先看到的
          是旧记录而不是刚生成的内容 */}
      {/* 策略卡认不出结构：分镜、标题、审稿会缺契约，要在这里明示（2026-10-31） */}
      <ContractNotice
        reading={resultContractNotice}
        what="这版脚本"
        hint="策略卡没写清用的是哪个结构（「实际采用形式」），分镜、标题、审稿会缺这一层约束。请重新生成，或在策略卡里写明结构全名。"
      />

      {isGenerating && !result ? (
        <GeneratingIndicator 
          taskName="AI 正在生成脚本"
          estimatedSeconds={120}
        />
      ) : (
        <ResultPanel
          flowContext={{ ...scriptFlow, topicInstanceId, topicQuality }}
          feedbackHistoryId={topicHistoryId || activeHistoryId || undefined}
          topicHistoryId={topicHistoryId || incomingSetup?.topicHistoryId}
          topicInstanceIds={incomingSetup?.topicInstanceIds}
          topicQuality={topicQuality}
          generationTaskId={generation.task?.id}
          resultVersion={generation.task?.latest?.version}
          result={result}
          isGenerating={isGenerating}
          finishing={finishing && polishStatus ? `初稿已出，${polishStatus}…做完会自动更新` : finishing}
          showQuality
          emptyIcon={Sparkles}
          emptyTitle="填写左侧需求后点击生成"
          emptyHint="AI 会结合编导知识库为你生成专业脚本"
          emptyTips={[
            "主题写得越具体，脚本越贴合",
            "选上账号档案，语气会更像你",
            "生成后可以直接拆分镜、审稿、起标题",
          ]}
        onCopy={(bodyOnly) => {
          navigator.clipboard.writeText(bodyOnly);
          notify("✅ 已复制到剪贴板");
        }}
        onDownload={(bodyOnly) => {
          const blob = new Blob([bodyOnly], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `脚本-${topic || "未命名"}-${new Date().toLocaleDateString()}.txt`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }}
        onContinue={result ? () => openContinuousDialog(result) : undefined}
        // 脚本写完通常还要走三步，内容直接带过去，不用复制粘贴
        // workId 一并带走，下一个环节生成出来才会挂到同一条内容下
        nextActions={[
          {
            // 只要念出来的话：去提词器、配音、发给出镜的人。取的是结果里的「第2步：纯文字文案」
            label: "复制纯文案",
            icon: Copy,
            onClick: (body) => {
              const plain = extractPlainCopy(body);
              if (!plain) {
                notify("这条结果里没有纯文字文案（旧的结果没有这一段），重新生成一次就有了");
                return;
              }
              navigator.clipboard.writeText(plain);
              notify("✅ 纯文案已复制");
            },
          },
          {
            label: "拆分镜",
            icon: Film,
            // 这几个快捷按钮和「继续创作」同一套：只带口播正文，目的、结构、作品一起走，并持久保存
            onClick: (body) => go(buildCreationHandoff('script', 'storyboard', body, scriptFlow)),
          },
          {
            label: "审一遍",
            icon: CheckCircle,
            onClick: (body) => go(buildCreationHandoff('script', 'review', body, scriptFlow)),
          },
          {
            // 开头不够抓人是最常见的返工点。把正文开头那几句截过去，
            // 省得用户从两千字里自己找
            label: "换个开头",
            icon: Sparkles,
            onClick: (body) => go({
              ...buildCreationHandoff('script', 'growth', body, scriptFlow),
              topic,
              // 有纯文案就取它的头两句——那就是要念的开头；旧结果没有这段，再从正文里截
              currentOpening:
                extractPlainCopy(body).split("\n").filter((l) => l.trim()).slice(0, 2).join("") ||
                extractOpening(body),
            }),
          },
          {
            label: "起标题",
            icon: Tag,
            onClick: (body) => go({ ...buildCreationHandoff('script', 'title', body, scriptFlow), topic }),
          },
        ]}
      />
      )}

      <HistoryPanel
        items={scriptHistory}
        title="历史脚本"
        showQuality
        activeId={activeHistoryId}
        onLoad={(item) => {
          // 点历史直接调回结果区查看。原先只能「继续对话」，
          // 想重看一条旧脚本没有任何入口
          setResult(item.result);
          setActiveHistoryId(item.id);
          /*
           * 连同它属于哪个作品、当时的主题一起接上。
           * 原来只调出正文：接着送去分镜、审稿，新内容挂不到原来那个作品上，
           * 又成了一条"一次性"的零散记录。
           */
          const input = item.input_data && typeof item.input_data === "object" ? item.input_data : {};
          setTopicInstanceId(typeof input.topicInstanceId === 'string' ? input.topicInstanceId : undefined);
          setTopicHistoryId(typeof input.topicHistoryId === 'string' ? input.topicHistoryId : undefined);
          setTopicQuality(input.topicQuality && typeof input.topicQuality === 'object' ? input.topicQuality : undefined);
          setWorkId(item.work_id ?? null);
          setWorkTitle(typeof input.topic === "string" ? input.topic : "");
          if (typeof input.topic === "string" && input.topic) setTopic(input.topic);
        }}
        onContinue={(item) => openContinuousDialog(item.result)}
        onDelete={(id) => {
          if (id === activeHistoryId) {
            setActiveHistoryId(null);
            setTopicInstanceId(undefined);
            setTopicHistoryId(undefined);
          }
          deleteHistory(id);
        }}
      />
        </div>
      </div>
      
      {/* 持续对话弹窗 */}
      <ContinuousDialog
        isOpen={showDialog}
        onClose={closeContinuousDialog}
        initialContent={dialogInitialContent}
        taskType="脚本生成"
      />

    </div>
  );
}
