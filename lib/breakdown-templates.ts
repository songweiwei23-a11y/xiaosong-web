import { repairJsonQuotes } from './script-polish';

/** 视频和文案共用方向字段。原片证据与档案素材分开，方便方向独立带去下游。 */
const TRANSFER_RULES = `每个方向写成这个账号能拍的一条作品；有档案时根据其受众、产品、可用的人和素材、拍摄条件决定拍什么。五条在观众具体问题、证据、叙述视角或拍法上有实质区别，目的类别按实际选。没有档案时给可迁移的拍法，profile_fit 留空。
source_logic 引用原片可定位的开头、中段线索、结尾兑现，解释观众为什么会继续看。视频写时间码，文字引用原句；未观察到兑现就说明。material 只列要执行的拍摄动作和开拍前要核实的问题，使用祈使句，如「录下两次实际读数」「核实是否有授权」。已有资源由页面直接展示档案原文，不在任何字段另写或推断「已有」。不要把原片里的道具、原视频文件或成片版权当作账号资源，也不要把假设的对比结果当作手上已有素材。原片的时间码只用于分析，二创时长随档案和素材调整。
先盘点档案明确提供的素材，再围绕这些素材构思五条。已有一件东西，不代表知道测试结果、拍过这件事或取得过某个效果。标题、开场、台词、镜头和结尾一律不能填入档案未给的播放量、成交、涨幅、成功案例、客户反应、免费服务承诺。把待验证的结果写成开放问题，用现场记录兑现。例如同场测试就拍实测读数并按实测讲，不预设哪一件赢。有一项事实需确认就在用到它的那一句标出；不能先用虚构结论当标题再在素材栏写待确认。缺少资料时选一个能用已有素材当场完成的拍法。
原片中的专属道具、人物、事件及台词只在 source_logic 中回顾。设计作品时先从档案中挑一个本行业观众实际关心的问题，再用该档案可调动的资源解决它；即使账号做教学，也避免拿原片道具重演原题。只有档案独立提供同一素材、且它与该作品直接相关时才可使用。逐条自查：遮住原片名称，这个账号的观众仍然会因自己的哪个问题点开？能直接用哪个档案素材拍？若两条能互换拍摄清单、只换标题，就重写其中一条。
分段要让人看出怎么开场、用什么证据推进、怎么兑现。五条分别用不同的观看理由或呈现方式，保留原片有效的因果关系。保留观众期待的兑现，镜头、句式、段数允许变化。建议台词不得冒充顾客原话或预设采访结果。JSON 字符串内部引用原话使用「」，避免未转义的英文双引号。`;

function directionSpec(video: boolean): string {
  return `### 变现方向（二创结构，5 个）

${TRANSFER_RULES}
请把 5 个方向放进一个 \`\`\`json 代码块，紧凑写，一个方向占一行。格式如下，字段内容用具体作品替换：
\`\`\`json
[{"no":1,"name":"作品名","goal":"拍给谁、希望产生什么作用","purpose":"流量型 / 人设型 / 变现型","direction":"用谁、什么事或物拍出什么看点","profile_fit":"选择这个看点的档案依据","source_logic":"原片证据及可借用的机制","material":{"capture":"建议拍：具体拍摄动作，不预设拍出来的结果","verify":"开拍前需要核实的问题（无则空字符串）"},"segments":[{"time":"新片段落","function":"这一段的作用","knowledge":"用到的知识","do":"具体拍什么","lines":"建议台词或提问"}],"opening":{"hook":"观众想知道什么",${video ? '"first_2s":"第一眼看什么","first_5s":"留下什么问题",' : ''}"payoff_at":"用什么可核实的证据兑现"},"emotion":{"curve":"情绪走向","peaks":"转折点"},${video ? '"shots":[{"no":1,"time":"新片时间","size":"景别","camera":"运镜","visual":"可拍画面","line":"建议台词","role":"作用","knowledge":"依据"}],' : ''}"first_line":"可以直接说的第一句","boards":["脚本","分镜"]}]
\`\`\`
${video ? '方向 1 放最值得拍的一条。五个方向写完整即结束。' : '五个方向写完整，接着写完整的原片分析。'}`;
}
export const TEXT_TEMPLATE_SPEC = directionSpec(false);
export const TEMPLATE_SPEC = directionSpec(true);

export interface BreakdownSegment { time: string; function: string; knowledge: string; do: string; lines: string }
export interface BreakdownShot { no: number; time: string; size: string; camera: string; visual: string; line: string; role: string; knowledge: string }
export interface BreakdownTemplate {
  no: number;
  name: string;
  /** 变现目的（方向的标题），如「吸引更多客户」 */
  goal: string;
  purpose: string;
  direction: string;
  /** 为什么适合这个账号（有档案时才有） */
  profile_fit: string;
  source_logic?: string;
  material?: string;
  profile_resources?: string;
  segments: BreakdownSegment[];
  opening: { hook: string; first_2s: string; first_5s: string; payoff_at: string };
  emotion: { curve: string; peaks: string };
  shots: BreakdownShot[];
  first_line: string;
  boards: string[];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const arr = <T>(v: unknown, f: (x: any) => T): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map(f) : []);

function normalize(raw: any, i: number): BreakdownTemplate {
  const o = raw && typeof raw === 'object' ? raw : {};
  const op = o.opening && typeof o.opening === 'object' ? o.opening : {};
  const em = o.emotion && typeof o.emotion === 'object' ? o.emotion : {};
  // 目的类别只认三种；模型写成「变现型（吸引客户）」这类也认得出来
  const purpose = str(o.purpose).match(/流量型|人设型|变现型/)?.[0] ?? '';
  return {
    no: Number(o.no) || i + 1,
    name: str(o.name).replace(/[*「」]/g, '') || `方向${i + 1}`,
    goal: str(o.goal).replace(/[*「」]/g, ''),
    purpose,
    direction: str(o.direction),
    profile_fit: str(o.profile_fit),
    source_logic: str(o.source_logic),
    material: typeof o.material === 'string' ? o.material : [
      str(o.material?.capture),
      str(o.material?.verify) && `开拍前确认：${str(o.material.verify)}`,
    ].filter(Boolean).join('；'),
    segments: arr(o.segments, (s) => ({ time: str(s.time), function: str(s.function), knowledge: str(s.knowledge), do: str(s.do), lines: str(s.lines) })),
    opening: { hook: str(op.hook), first_2s: str(op.first_2s), first_5s: str(op.first_5s), payoff_at: str(op.payoff_at) },
    emotion: { curve: str(em.curve), peaks: str(em.peaks) },
    shots: arr(o.shots, (s) => ({ no: Number(s.no) || 0, time: str(s.time), size: str(s.size), camera: str(s.camera), visual: str(s.visual), line: str(s.line), role: str(s.role), knowledge: str(s.knowledge) })),
    first_line: str(o.first_line),
    boards: Array.isArray(o.boards) ? o.boards.filter((b: unknown): b is string => typeof b === 'string' && !!b.trim()) : [],
  };
}

function findStructureBlock(text: string): { start: number; end: number; inner: string } | null {
  const open = text.match(/```json[ \t]*\r?\n?/);
  if (!open || open.index === undefined) return null;
  const bodyStart = open.index + open[0].length;
  const close = text.indexOf('```', bodyStart);
  if (close < 0) return null;
  return { start: open.index, end: close + 3, inner: text.slice(bodyStart, close) };
}

function parsesAsJson(inner: string): boolean {
  try { JSON.parse(inner); return true; } catch { return false; }
}

/**
 * 生成后的整理（按句替换没有出处的说法、事实修正）是按行改的：JSON 的一行被换成占位就解析不了，
 * 2026-10-15 线上就是这样丢掉了 2 个方向。原文的结构块是好的、改后的坏了，就换回原文的结构块；
 * 其余正文照整理后的用。
 */
export function keepStructureBlock(original: string, edited: string): string {
  const before = findStructureBlock(original);
  if (!before || !parsesAsJson(before.inner)) return edited;
  const after = findStructureBlock(edited);
  if (after && parsesAsJson(after.inner)) return edited;
  const restored = original.slice(before.start, before.end);
  if (after) return edited.slice(0, after.start) + restored + edited.slice(after.end);
  // 整块被删了：放回「变现方向」标题后面
  const heading = edited.search(/^#{2,4}\s*(?:八[、.．]\s*)?变现方向[^\n]*\n/m);
  if (heading < 0) return edited;
  const at = edited.indexOf('\n', heading) + 1;
  return edited.slice(0, at) + restored + '\n\n' + edited.slice(at);
}

/**
 * 从一段（可能被截断的）JSON 数组文本里，救回已经写完整的顶层对象。
 * 模型输出被截断时，结尾的方向没写完；前面写完的仍然可以用。
 */
function completeObjects(text: string): unknown[] {
  const out: unknown[] = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        try { out.push(JSON.parse(text.slice(start, i + 1))); } catch { /* 这一个坏了，跳过 */ }
        start = -1;
      }
    }
  }
  return out;
}

/**
 * 把报告拆成「正文（给人看）」和「变现方向（结构化，给其他板块）」。
 * 变现方向排在报告最前面（2026-10-12）：输出被截断时，结尾的分析丢了，结构还在。
 * incomplete = 结构块没有闭合，或者 JSON 解析失败：页面要明说「只写出了 N 个」，不能悄悄隐藏。
 */
export function splitBreakdownResult(result: string, profileResources = ''): { report: string; templates: BreakdownTemplate[]; hasStructure: boolean; incomplete: boolean } {
  const head = result.search(/^#{2,4}\s*(?:八[、.．]\s*)?变现方向/m);
  // 没写标题时，就在整份结果里找 JSON 代码块
  const from = head >= 0 ? head : 0;
  const rest = result.slice(from);
  const open = rest.match(/```json[ \t]*\r?\n?/);
  if (!open || open.index === undefined) {
    // 没有 JSON 代码块（模型把方向写成了表格或散文）：整份照常显示，不能从「变现方向」标题处截掉——
    // 文字拆解的方向写在最前面，原来这里只留标题之前的内容，几乎整份报告都被藏起来了（2026-11-22）
    return { report: result, templates: [], hasStructure: false, incomplete: false };
  }
  const bodyStart = open.index + open[0].length;
  const closeAt = rest.indexOf('```', bodyStart);
  const closed = closeAt >= 0;
  const jsonText = closed ? rest.slice(bodyStart, closeAt) : rest.slice(bodyStart);
  const jsonAt = from + open.index;
  // 正文 = 结构块之前的内容 + 闭合之后的内容（只去掉代码块本身）；没闭合时结构块之后都是被截断的，不进正文
  const before = head >= 0 ? result.slice(0, head) : result.slice(0, jsonAt);
  const after = closed ? result.slice(from + closeAt + 3) : '';
  const body = (before + after).trimEnd();
  let list: unknown[];
  let parsedOk = true;
  try {
    const parsed = JSON.parse(jsonText);
    list = Array.isArray(parsed) ? parsed : [];
  } catch {
    try {
      const repaired = JSON.parse(repairJsonQuotes(jsonText));
      list = Array.isArray(repaired) ? repaired : [];
    } catch {
      parsedOk = false;
      list = completeObjects(jsonText);
    }
  }
  const templates = list.map(normalize).filter((t) => t.segments.length > 0 || t.goal || t.name);
  for (const t of templates) t.profile_resources = profileResources;
  return { report: body, templates, hasStructure: true, incomplete: !closed || !parsedOk };
}

export function parseBreakdownTemplates(result: string): BreakdownTemplate[] {
  return splitBreakdownResult(result).templates;
}

/** 同一份二创方案供复制、收藏和跨板块继续创作。 */
export function renderCanonical(t: BreakdownTemplate): string {
  const label = t.goal || t.name;
  const lines: string[] = [];
  lines.push(`【二创结构 · 方向${t.no}：${label}】`);
  lines.push(`变现目的：${t.goal || '未写'}`);
  lines.push(`目的类别：${t.purpose || '未写'}`);
  lines.push(`方向：${t.direction || '未写'}`);
  if (t.profile_fit) lines.push(`为什么适合这个账号：${t.profile_fit}`);
  if (t.source_logic) lines.push(`原片依据与可借逻辑：${t.source_logic}`);
  if (t.profile_resources) lines.push(`档案已登记的资源：${t.profile_resources}`);
  if (t.material) lines.push(`拍摄素材：${t.material}`);
  lines.push('');
  lines.push(`分段（${t.segments.length} 段，按新片的拍摄顺序）：`);
  t.segments.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.time}｜${s.function}｜知识：${s.knowledge || '未写'}`);
    if (s.do) lines.push(`   做法：${s.do}`);
    if (s.lines) lines.push(`   台词要点：${s.lines}`);
  });
  lines.push('');
  // 有值的才写（文字拆解不出前 2 秒、前 5 秒，原来写成「前 2 秒 未写」带去其他板块）
  const opening = [`钩子 ${t.opening.hook || '未写'}`, t.opening.first_2s && `前 2 秒 ${t.opening.first_2s}`, t.opening.first_5s && `前 5 秒 ${t.opening.first_5s}`, `兑现在 ${t.opening.payoff_at || '未写'}`].filter(Boolean);
  lines.push(`开篇：${opening.join('；')}`);
  lines.push(`情绪曲线：${t.emotion.curve || '未写'}；起伏点 ${t.emotion.peaks || '未写'}`);
  if (t.shots.length) {
    lines.push('');
    lines.push(`镜头（${t.shots.length} 个，新片拍摄建议）：`);
    t.shots.forEach((s, i) => lines.push(`${i + 1}. ${s.time}｜${s.size}｜${s.camera}｜画面：${s.visual}｜台词：${s.line}｜作用：${s.role}｜知识：${s.knowledge}`));
  }
  lines.push('');
  lines.push(`开头第一句：${t.first_line || '未写'}`);
  lines.push('');
  lines.push('沿用所选方向的看点、证据和兑现逻辑，按当前档案调整镜头与表达。未核实的事实保留【待确认】。');
  return lines.join('\n');
}

/** 整份报告带去其他板块时一起带上的全部方向和二创结构（不显示在正文里，随「继续创作」带过去） */
export function renderAllCanonical(templates: BreakdownTemplate[]): string {
  if (!templates.length) return '';
  return ['【二创结构（全部方向及拍摄建议）】', ...templates.map(renderCanonical)].join('\n\n');
}

/**
 * 选中一个方向带去其他板块时的创作设置：目的（类别 + 完整目的）和主线跟着方向走。
 * 不写行业和人群：那是用户到了目标板块自己指定的。
 */
export function directionSettings(t: BreakdownTemplate): { purpose?: string; purposeText?: string; focusContent?: string; topic?: string } {
  const focus = [t.goal, t.direction].filter(Boolean).join('：');
  return {
    purpose: t.purpose || undefined,
    purposeText: t.goal || undefined,
    focusContent: focus || undefined,
    topic: t.name || t.direction || undefined,
  };
}

/**
 * 文字拆解的交付检查（2026-11-22，产品方：拆完要有 5 条按我的账号能复刻拍摄的内容）。
 * 视频拆解的五条由 lib/video-report 单独生成并核对；文字拆解的方向和分析一起写，原来没有任何「要 5 条」的检查。
 * 返回的问题只进补写提示词，不进正文。
 */
export function breakdownDirectionIssues(text: string, profileMode: boolean): string[] {
  const s = splitBreakdownResult(text);
  if (!s.hasStructure) return ['没有写出「变现方向」的 ```json 代码块'];
  const issues: string[] = [];
  if (s.incomplete) issues.push('JSON 代码块没写完整或格式有误');
  if (s.templates.length !== 5) issues.push(`读出 ${s.templates.length} 条，要正好 5 条`);
  if (new Set(s.templates.map((t) => t.name)).size < s.templates.length) issues.push('有两条作品名相同，五条要各不相同');
  for (const t of s.templates) {
    if (/X{2,}|【行业】|某某|待填/.test(`${t.name}${t.direction}`)) issues.push(`第 ${t.no} 条还有占位符，写成这个账号具体的作品`);
    if (profileMode && !t.profile_fit) issues.push(`第 ${t.no} 条没写 profile_fit（用档案里的哪项素材或能力拍）`);
    if (!t.segments.some((g) => g.do)) issues.push(`第 ${t.no} 条没有写具体拍什么（segments 的 do）`);
  }
  return issues;
}

/** 补写方向块的提示词：只重写 JSON 这一节，拆解正文不动 */
export function buildDirectionRepairPrompt(p: { query: string; draft: string; issues: string[] }): string {
  return `【任务：补写拆解的「变现方向」】下面是一次拆解的原始要求，和已经写好的拆解正文。正文里的「变现方向」这一节有问题：
${p.issues.map((i) => `- ${i}`).join('\n')}

只重写这一节：输出一个 \`\`\`json 代码块，5 条写全，字段和要求完全照原始要求里「变现方向」那一节。不要输出代码块以外的任何文字，不要重写拆解正文。

## 原始要求
${p.query}

## 已经写好的拆解正文
${splitBreakdownResult(p.draft).report}`;
}

/**
 * 把补写出的方向块换进原稿：只换 JSON 代码块，正文一字不动。
 * 原稿的结构块没闭合（被截断）时，那截残块本来就不显示，换掉它；没有结构块就放在「变现方向」标题后面，没有标题就放在最前面。
 * 补写稿里读不出合格的 JSON 就返回 null，原稿照旧。
 */
export function applyDirectionRepair(draft: string, repaired: string): string | null {
  const block = findStructureBlock(repaired);
  if (!block || !parsesAsJson(block.inner)) return null;
  const fresh = repaired.slice(block.start, block.end);
  const old = findStructureBlock(draft);
  if (old) return draft.slice(0, old.start) + fresh + draft.slice(old.end);
  const unclosed = draft.search(/```json/);
  if (unclosed >= 0) return draft.slice(0, unclosed) + fresh + '\n';
  const heading = draft.search(/^#{2,4}\s*(?:八[、.．]\s*)?变现方向[^\n]*\n/m);
  if (heading >= 0) {
    const at = draft.indexOf('\n', heading) + 1;
    return draft.slice(0, at) + '\n' + fresh + '\n\n' + draft.slice(at);
  }
  return `### 变现方向（二创结构，5 个）\n\n${fresh}\n\n${draft}`;
}

/**
 * 第十三章写进报告正文（2026-11-22 产品方：方向要在报告结尾、复制和下载 Word 时一起带上）。
 * 五条的数据仍是 JSON（跳转、收藏用它）；正文里显示的是这里排好的文字，不让模型再写一遍。
 */
export function directionsChapter(templates: BreakdownTemplate[], numbered = true): string {
  if (!templates.length) return '';
  const blocks = templates.map((t) => {
    const lines = [`#### 方向 ${t.no}｜${t.name || t.goal}`];
    const field = (label: string, v?: string) => { if (v?.trim()) lines.push(`- **${label}**：${v.trim()}`); };
    field('拍给谁、要什么效果', t.goal);
    field('看点', t.direction);
    field('从原片借什么', t.source_logic);
    field('为什么适合这个账号', t.profile_fit);
    field('档案已登记的资源', t.profile_resources);
    field('要准备的素材', t.material);
    field('开头第一句', t.first_line);
    const open = [t.opening.first_2s && `前 2 秒 ${t.opening.first_2s}`, t.opening.first_5s && `前 5 秒 ${t.opening.first_5s}`, t.opening.payoff_at && `兑现 ${t.opening.payoff_at}`].filter(Boolean).join('；');
    field('开篇', [t.opening.hook, open].filter(Boolean).join('；'));
    if (t.segments.length) {
      lines.push('', '**分段**', '');
      t.segments.forEach((s, i) => lines.push(`${i + 1}. ${[s.time, s.function, s.knowledge].filter(Boolean).join('｜')}${s.do ? `：${s.do}` : ''}${s.lines ? `\n   台词：${s.lines}` : ''}`));
    }
    if (t.shots.length) {
      lines.push('', '**镜头**', '');
      t.shots.forEach((s, i) => lines.push(`${i + 1}. ${[s.time, s.size, s.camera].filter(Boolean).join(' · ')}｜画面：${s.visual}${s.line ? `｜台词：${s.line}` : ''}${s.role ? `｜作用：${s.role}` : ''}`));
    }
    return lines.join('\n');
  });
  return [`### ${numbered ? '13 ' : ''}当前档案可以怎么拍`, '下面每一条都能一键带去写脚本、分镜或选题。', ...blocks].join('\n\n');
}
