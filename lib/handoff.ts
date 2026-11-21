/**
 * 功能之间的内容交接。
 *
 * 改版前九个功能互不相通：选中一条选题要手动复制到脚本页，脚本写完再手动
 * 复制到分镜页、审稿页、标题页——同一条内容一路要粘贴四五次。
 * 这里提供一个轻量的中转：发起方存下要带走的字段，目标页进入时取出填好。
 *
 * 为什么用 sessionStorage 而不是 URL 参数：脚本正文动辄两三千字，放进
 * 地址栏会超长（多数浏览器约 2000 字符上限），且会把内容暴露在历史记录里。
 * 又为什么不用全局状态：跳转会重新挂载页面，内存态活不过这一跳。
 *
 * 数据是一次性的：取出即清除，避免用户下次自己进这个页面时又被填一遍。
 */

import { splitTopicSections } from "./topic-library";
import { getActiveProfileId } from './active-profile';
import type { CreationSettings } from './creation-settings';
import type { TopicQualityContract } from './topic-quality';

const KEY = "xiaosong-handoff";

/** 各功能页用来接收的字段名，与页面里的 state 对应 */
export interface HandoffPayload {
  /** 来源功能名，用于在目标页提示「内容来自哪里」 */
  from: string;
  /** 指定接收页，避免绕到其他页面时被提前取走。 */
  target?: string;
  profileId?: string | null;
  sourceContent?: string;
  /** 最初选中的创作方案，跨多次跳转仍保留，不被标题等短结果替换。 */
  originContent?: string;
  settings?: CreationSettings;
  /** 本次用户选择的时间，用于区分跳转前的旧历史与跳转后新生成的设置。 */
  intentUpdatedAt?: string;
  sourceTitle?: string;
  /** 视频主题 / 选题：脚本页、标题页用 */
  topic?: string;
  /** 脚本正文：分镜页、审稿页用 */
  scriptContent?: string;
  /** 选题列表：从选题结果里解析出来，供脚本页挑一条 */
  topicOptions?: string[];
  /** 补充说明 */
  note?: string;
  /** 选中的单条选题的可拍证据、动作和事实边界；脚本生成必须保留。 */
  topicQuality?: TopicQualityContract;
  /** 稳定选题实例标识；迁移未启用时可为空，不能退回标题猜测。 */
  topicInstanceId?: string;
  /** 整批候选的稳定质量契约映射，脚本页挑选时用于精确关联。 */
  topicQualities?: Record<string, TopicQualityContract>;
  /** 批次候选 ID → 数据库 UUID，供反馈 API 安全验证。 */
  topicInstanceIds?: Record<string, string>;
  /** 所属的选题批次，用于在脚本页按权限解析逐题实例。 */
  topicHistoryId?: string;
  /**
   * 所属作品。带着它，下一个环节生成出来的内容才会挂到同一条内容下，
   * 而不是变成又一条互不相干的零散记录。
   */
  workId?: string;
  /**
   * 现有的开头，开篇钩子页用来做优化。
   * 从脚本带过去时自动截取正文开头那几句——用户想换的就是这几句，
   * 让他自己从两千字里找出来再粘过去是多余的。
   */
  currentOpening?: string;
  /** 目标页要落在哪个标签上（起号页有「起号打法」和「开篇钩子」两个） */
  tab?: string;
  /**
   * 这条内容用的起号计（计名，取自 lib/growth-tactics）。
   *
   * 打法不是选题，是拍法——同一个选题套「反向操作」和套「情境还原」
   * 拍出来是两条完全不同的片子。所以它要跟着选题一路传到脚本，
   * 脚本才能按那一计的结构公式来排，并守住那一计的边界。
   */
  tactic?: string;
  /**
   * 一批选题里每条各自用的派别（标题 → 选项 key，见 lib/script-route：'tactic:计名' 或 'four:结构 id'）。
   * 选题"两种都出"时每条的打法不一样，整批一个 tactic 装不下；
   * 脚本页挑中哪条，就按那一条的派别来（两派只选一派）。
   */
  topicRoutes?: Record<string, string>;
  /**
   * 这条内容用的开篇卡（卡名，取自 lib/opening-cards）。
   * 传给标题页时，标题会和开头赌同一个钩子，不会自己跟自己打架。
   */
  openingCards?: string[];
  /**
   * 用户选定的那一条开头原话。
   *
   * 和 currentOpening 方向相反：currentOpening 是"这个开头不好，帮我换"，
   * openingLine 是"就用这句，照它往下写"。脚本页会把它锁成第一句，
   * 而不是让模型再自由发挥一个开头——用户已经在开篇页挑过了。
   */
  openingLine?: string;
  /**
   * 拆解爆款 → 跨行业二创：整份拆解报告和原片名字。
   * 报告动辄上万字，走这里（sessionStorage）而不是地址栏。
   */
  remixSource?: { title?: string; text: string };
}

/**
 * 从脚本正文里截出开头那几句。
 *
 * 脚本动辄两三千字，而「开篇」指的是前 3 秒念出来的那句话。
 * 带整篇过去，模型要在里面猜哪句是开头；用户自己找又麻烦。
 * 所以这里按结构标记和句读取前面一小段。
 */
export function extractOpening(script: string, maxLen = 120): string {
  if (!script?.trim()) return "";
  const plain = script.replace(/\*\*/g, '');
  const spoken = plain.match(/(?:^|\n)\s*(?:[-*>]\s*)?(?:台词|口播|开场台词|开头一句)[：:]\s*(.+)/)?.[1];
  if (spoken) return spoken.replace(/^["“‘]|["”’]$/g, '').trim().slice(0, maxLen);
  // 去掉【开场】0-5秒 这类结构标记，留下真正要念的话
  const cleaned = plain
    .replace(/^\s*【(?:视频主题|主题|脚本类型|内容类型|脚本结构|视频目的|时长|视频时长|平台|发布平台|目标人群|创作方向)】.*$/gm, '')
    .replace(/^#+.*$/gm, "")
    .replace(/【[^】]*】/g, "")
    .replace(/^\s*\d+[.、)]\s*/gm, "")
    .replace(/\d+\s*[-–]\s*\d+\s*秒[：:]?/g, "")
    .trim();
  const firstPara = cleaned.split(/\n\s*\n/)[0]?.trim() || cleaned;
  if (firstPara.length <= maxLen) return firstPara;
  // 超长就按句号断，宁可短也不要切在半句上
  const cut = firstPara.slice(0, maxLen);
  const lastStop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("！"), cut.lastIndexOf("？"));
  return lastStop > 20 ? cut.slice(0, lastStop + 1) : cut;
}

/** 存下要交接的内容。调用方随后自行跳转 */
export function putHandoff(payload: HandoffPayload) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ profileId: getActiveProfileId(), ...payload }));
    return true;
  } catch {
    // 让调用方提示复制正文，避免用户以为内容已自动带入。
    return false;
  }
}

/** 不消费交接数据，供历史回填判断是否正在开始一轮新创作。 */
export function hasPendingHandoff(target?: string): boolean {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return Boolean(parsed && (!parsed.target || parsed.target === (target || window.location.pathname))
      && (!('profileId' in parsed) || parsed.profileId === getActiveProfileId()));
  } catch { return false; }
}

/** 取出并清除。目标页在挂载时调用一次 */
export function takeHandoff(target?: string): HandoffPayload | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') { sessionStorage.removeItem(KEY); return null; }
    if (parsed.target && parsed.target !== (target || window.location.pathname)) return null;
    sessionStorage.removeItem(KEY);
    if ('profileId' in parsed && parsed.profileId !== getActiveProfileId()) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 从选题结果里解析出每一条选题的标题。
 *
 * 生成出来的格式形如：
 *   ## 选题1：濮阳开店三年，我用手机拍了60条视频
 *   ### 选题 2 - 三个月帮 7 家饭店从冷清到爆满
 * 序号、分隔符、标题层级都不完全统一，所以放宽匹配，
 * 只要是「选题 + 数字」开头的标题行就算。
 */
export function parseTopicOptions(markdown: string): string[] {
  /*
   * 解析交给 lib/topic-library 的 splitTopicSections，只留一份规则。
   * 这里原来自己写了一条正则，只认「## 选题1：标题」这一种写法；
   * 线上 79 批里还有两种它认不出：「## 📌 选题1：【类别】」+ 下一行「**标题**：《…》」，
   * 以及按类别分组的「### 1. 《…》」。认不出的批次，选题清单就是空的。
   */
  return splitTopicSections(markdown).map((s) => s.title);
}
