/**
 * 拆解爆款：由带时间码的画面与口播生成原片分析，再由服务端核齐镜号并生成五个档案方向。
 *
 * 拆解维度是和产品方逐条对过的（2026-09-30）：
 *   0 值不值得拆 → 1 账号 → 2 选题 → 3 开篇 → 4 结构和情绪曲线 → 5 逐镜头 → 6 包装 → 7 可复用结论
 * 依据都在知识库：拆片课（库3·16）、第79节彩蛋（前2秒/前5秒）、拍摄呈现基础/进阶课（景别、运镜、构图、写实写意）、
 * 场景课（三类置景）、情绪波点设计手册（四种曲线、六大钩子、波点数量）、八大爆款元素、四大脚本、开篇36计、起号36计。
 *
 * 分类名一律从代码里的同一份清单取（八大元素、四大脚本、开篇卡、36 计、三种作用），
 * 拆出来的结论才能和选题、脚本、开篇这些板块对得上号，后面"跨行业二创"也能直接接着用。
 */
import { VIRAL_ELEMENTS, SCRIPT_FAMILIES } from './viral-elements';
import { OPENING_CARDS } from './opening-cards';
import { GROWTH_TACTICS } from './growth-tactics';
import { CONTENT_ROLE_LIST } from './content-roles';
import { fmtTime, type Shot, type KeyFrame } from './video-frames';
import { outcomeEvidenceRule, reportEnd, reportOutline, reportWritingRules, rhythmLines, RHYTHM_HEADING, shotDetailInstructions, shotWritingMode } from './video-report';
import { allStructureNames } from './creation-tree';

export const BREAKDOWN_TASK_TYPE = '拆解爆款';

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

/** 用户自己填的（都是选填）：判断"是不是真爆"、拆包装要用 */
export interface VideoMeta {
  title?: string;
  likes?: number;
  comments?: number;
  favorites?: number;
  shares?: number;
  followers?: number;
  /** 这条视频是什么行业的 */
  industry?: string;
  /** 用户想重点看什么 */
  focus?: string;
}

export interface BreakdownPromptInput {
  /** 拆的这一段有多长 */
  duration: number;
  /** 视频本身多长，用于说明截取范围 */
  fullDuration?: number;
  truncated?: boolean;
  width: number;
  height: number;
  shots: Shot[];
  frames: KeyFrame[];
  sheetCount: number;
  transcript: TranscriptSegment[];
  /** 没识别出口播时，用户手贴的文案 */
  pastedScript?: string;
  meta: VideoMeta;
  /** 当前账号档案摘要：有就给"套到你的店"，没有就不给 */
  profileSummary?: string;
  /** 创作上下文（按 'breakdown' 清单切的：定位简报的方向、人群、禁忌），套选题时用 */
  contextBlock?: string;
}

export interface ShotStats {
  count: number;
  avgLen: number;
  longest: number;
  /** 前 3 秒里切了几刀 */
  cutsInOpening: number;
}

export function shotStats(shots: Shot[]): ShotStats {
  const lens = shots.map((s) => s.end - s.start);
  return {
    count: shots.length,
    avgLen: lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0,
    longest: lens.length ? Math.max(...lens) : 0,
    cutsInOpening: shots.filter((s) => s.start > 0 && s.start < 3).length,
  };
}

/** 用户填的数：填 0 或者乱填的当没填（0 粉丝、0 点赞说明不了任何事） */
const n = (v?: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** 用户填了多少就写多少；点赞和粉丝都有时，顺手算好比例（模型算数不可靠） */
export function metaLines(m: VideoMeta): string[] {
  const out: string[] = [];
  if (m.title?.trim()) out.push(`- 标题/文案：${m.title.trim()}`);
  if (m.industry?.trim()) out.push(`- 行业：${m.industry.trim()}`);
  const nums: [string, number | undefined][] = [
    ['点赞', n(m.likes)],
    ['评论', n(m.comments)],
    ['收藏', n(m.favorites)],
    ['转发', n(m.shares)],
    ['账号粉丝', n(m.followers)],
  ];
  const filled = nums.filter(([, v]) => v !== undefined);
  if (filled.length) out.push(`- 数据：${filled.map(([k, v]) => `${k} ${v}`).join('，')}`);
  const likes = n(m.likes);
  const followers = n(m.followers);
  if (likes !== undefined && followers) out.push(`- 点赞是粉丝数的 ${(likes / followers).toFixed(1)} 倍`);
  if (likes) {
    const r = (k: string, v?: number) => (v !== undefined ? `${k}/点赞 = ${(v / likes).toFixed(2)}` : '');
    const ratios = [r('收藏', n(m.favorites)), r('评论', n(m.comments)), r('转发', n(m.shares))].filter(Boolean);
    if (ratios.length) out.push(`- 互动比：${ratios.join('，')}`);
  }
  if (m.focus?.trim()) out.push(`- 用户想重点看：${m.focus.trim()}`);
  return out;
}

/** 拆解的分类清单：视频拆解和文字拆解共用，名字一字不差，拆解和复刻才能用同一套知识 */
export function taxonomy(): string {
  const byCat = new Map<string, string[]>();
  for (const c of OPENING_CARDS) byCat.set(c.category, [...(byCat.get(c.category) ?? []), c.name]);
  return `## 拆解用的分类（名字要和这里一字不差，好和其他板块对上；**按这里的意思用，不要自己重新定义**）
- 八大爆款元素（名字：它利用的是什么）：
${VIRAL_ELEMENTS.map((e) => `  - ${e.name}：${e.hook}`).join('\n')}
  实测模型会把"荷尔蒙"说成"情感浓度"——不对，荷尔蒙就是颜值和异性吸引。对不上哪个元素，就说"没有明显用到"
- 四大脚本：${SCRIPT_FAMILIES.map((s) => s.name).join('、')}
- 三种作用：${CONTENT_ROLE_LIST.join('、')}
- 开篇 36 计（按心理机制分类）：${[...byCat].map(([k, v]) => `【${k}】${v.join('、')}`).join('；')}
- 起号 36 计：${GROWTH_TACTICS.map((t) => t.name).join('、')}
- 六大钩子：金钱、盲盒、对抗、验证解密、送温暖、荷尔蒙
- 情绪曲线：反转型（期待→意外骤降→反转再升）、盲盒型（好奇→半揭晓→更好奇→全揭晓）、共鸣爆发型（认同→更认同→爆发）、情感渗透型（平稳→细节温暖→最后一句击中）
- 人设：崇拜者（靠人格魅力）、教导者（靠专业能力）、分享者（不是专家但有实操经验）、陪伴者（记录成长过程）、衬托者（展示自己的弱点引发共鸣）、搞笑者（段子逗乐）
- 呈现方式：口播（自拍/偷拍/聊天/采访视角）、vlog、剧情、图文
- 景别：远景、全景、中景、近景、特写；运镜：推、拉、横移、摇、跟随、环绕、固定
- 置景：素背景、包装型背景（行业现场）、生活化背景`;
}

/**
 * 整段提示词。原则：
 * - 画面只能看拼图，声音只能看识别出来的文字——背景音乐、音效、语气听不到，这些只能推断，要标"推测"
 * - 运镜只能从同一镜头前后几张图推断（大部分镜头只截了一张），判断不了就写"固定/看不出"，不许编
 * - 数字我们算好给它（镜头数、平均时长、前 3 秒切几刀、互动比），它负责解读，不负责算
 */
export function buildBreakdownPrompt(p: BreakdownPromptInput): string {
  const st = shotStats(p.shots);
  const orientation = p.height > p.width ? '竖屏' : p.height === p.width ? '方形' : '横屏';
  const pictured = new Set(p.frames.map((f) => f.shot));
  const longVideo = p.duration > 180;
  const visibleShots = p.shots.filter((s) => pictured.has(s.no));
  const mode = shotWritingMode(visibleShots.length);
  const shotRows = visibleShots.map((s) => `镜头${s.no}：${fmtTime(s.start)}-${fmtTime(s.end)}（${(s.end - s.start).toFixed(1)} 秒）`).join('\n');
  const transcript = p.transcript.filter((t) => t.text.trim()).length
    ? p.transcript.filter((t) => t.text.trim()).map((t) => `[${fmtTime(t.start)}-${fmtTime(t.end)}] ${t.text.trim()}`).join('\n')
    : '';
  const meta = metaLines(p.meta);
  // 程序算的节奏数据（每段切几刀、平均镜长、语速、最长无口播段）：只给拆的这一段
  const rhythm = rhythmLines(p.shots.filter((s) => s.start < p.duration), p.transcript, p.duration);

  return `【任务：拆解爆款】你是做了十年短视频的编导老师，现在带学员逐帧拆一条爆款。目的不是夸它，是拆出**能学走的东西**。

## 这条视频
- ${p.truncated && p.fullDuration
    ? `整条 ${Math.round(p.fullDuration)} 秒，**这次只拆前 ${Math.round(p.duration)} 秒**（后面的画面和口播你都没看到——结构、兑现、结尾这些判断要说明"只看了前 ${Math.round(p.duration / 60)} 分钟"，不要替后面编）`
    : `时长 ${p.duration.toFixed(1)} 秒`}，${orientation}（${p.width}×${p.height}）
- 一共 ${st.count} 个镜头，平均每个 ${st.avgLen.toFixed(1)} 秒，最长 ${st.longest.toFixed(1)} 秒；前 3 秒切了 ${st.cutsInOpening} 刀（这些数是程序算的，准的，直接用）
${meta.length ? meta.join('\n') : '- 用户没填标题和数据'}

## 画面：随消息发来的 ${p.sheetCount} 张拼图
每一格上方印着「时间  镜头号  这个镜头的起止时间」。**橙色标签**是开头 3 秒每 0.5 秒截的一张（看前 3 秒怎么抓人），
**深色标签**是后续带时间码的截图。按镜头号对应下面的镜头表。${longVideo ? '截图沿整段时间线抽样；只有时间码对应的画面可以作为视觉依据。' : ''}

## 镜头切分（程序按画面变化自动切的，偶尔会把一个镜头切成两个、或漏掉很快的切换；你看图发现不对，请保留编号并注明原因）
${shotRows}

## 口播和对白（语音识别出来的，带大致时间；同音字可能错，按意思理解）
${transcript || (p.pastedScript?.trim() ? `（没识别出声音，下面是用户贴的文案）\n${p.pastedScript.trim()}` : '（这条没有识别出口播，可能是纯画面 + 音乐）')}
${rhythm.length ? `\n${RHYTHM_HEADING}\n${rhythm.join('\n')}\n` : ''}
${taxonomy()}

## 你看不到、听不到的（必须老实）
- **画面上的字（字幕、花字、招牌、墙上的字）只写看得清的**：有一个字看不清，这一句就写「看不清」，**绝对不要猜着补**。
  说了什么以上面的语音识别为准，不要从画面上的字幕去猜口播。
  （实测：拼图里字小，模型把墙上的「我是河南人」看成墓碑、把「当服务员」读成「当厨房门」，编出了原片没有的情节）
- **分清谁在说**：人物对着镜头说的是同期声；用第三人称讲"她/他"的是旁白。语音识别分不清"他"和"她"，按画面判断
- **看清道具属于哪个镜头**：这个镜头里人物拿着什么就写什么，不要把别的镜头里的东西（话筒、酒瓶）挪过来
- **声音**：识别结果里带 🎼 的那一段有背景音乐，可以直接写"有背景音乐"；具体什么曲风、有没有音效、语气语速，听不到，推断的写「（推测）」
- 大部分镜头只截了一张图，**运镜**只能从同一镜头的前后几张图判断；判断不了写「—」，不要编
- 看不清的细节写「看不清」，不要猜内容

## 原片分析任务
按以下十二章分析原片。每章使用给定的三级标题，保留两位数章号。给关键判断标出时间、可辨认的动作或原话。没有留存、成交或投流数据时，观众心理只作有证据的解释。用大白话，还原编导做了什么选择、这个选择怎样起作用。档案只用于判断哪些做法值得学。
${reportWritingRules}
${reportOutline()}
第六章使用注册表里的结构名：${allStructureNames().join('、')}。归不进去可以写「未归入注册表」。
第九章注明：共检出 ${st.count} 镜，有图 ${visibleShots.length} 镜。${visibleShots.length < st.count ? '本片为代表镜头抽样，没截图的镜号不编画面。' : ''}
${mode === 'batch' ? '本次第九章只写覆盖范围、节奏发现和关键镜头卡片，逐镜一览另行分批写。' : shotDetailInstructions(mode)}
${outcomeEvidenceRule}
本轮止于第十二章。写完第十二章，最后一行原样写 ${reportEnd} 供系统核对结尾。第十三章五个新作品会依据完成后的分析另行生成。
${p.meta.focus?.trim() ? '用户想重点看的（' + p.meta.focus.trim() + '）请具体回应。' : ''}
${p.profileSummary?.trim() ? '## 当前账号档案\n' + [p.profileSummary.trim(), p.contextBlock?.trim()].filter(Boolean).join('\n\n') : ''}`;
}
