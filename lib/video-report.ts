import { splitBreakdownResult, TEMPLATE_SPEC } from './breakdown-templates';

/*
 * 原片分析的十二章（2026-11-22 产品方定：全面分析、写透但不水）。
 * 第一版按 1.3～1.6 万字压，产品方看了嫌每章太薄，改为全文约 5 万字、分两次写（单次输出上限约 5.5 万字）：
 * 第一轮写 01～08 章（约 2.1 万字），服务端带图再写 09～12 章（约 2.7 万字）。厚度靠写透，不靠重复：原话只在 07 章引一次。
 * 新增的小节（编导决策、钩子链、可复用句式、植入怎么接、拍摄执行还原和降配、照学风险）都放进原有章里，不加章。
 */
const chapters = [
  ['一眼看懂这条片', '约 1000 字。点明具体观众为何点开、凭什么留下、结尾得到什么。选全片最值得学的一个编导决定，给出时间码。'],
  ['值不值得学', '约 1500 字。解读实际提供的点赞与粉丝、收藏、评论、转发线索；分清投流未知、名人身份、偶发事件、成本、挂车以及适用条件。另起一行写「照学的风险」：危险行为、植入没标广告、请人模仿或肖像版权、不雅台词，逐项有就点出证据，都没有写「无」。不在这一章对照当前档案（第十三章再写）。'],
  ['账号、人设与观众关系', '约 1500 字。从六类人设、观察视角和呈现方式辨认作者与观众的关系；建立信任、专业或亲近感的动作举 4～6 处、逐处说清起什么作用，原话写「见 07 第 N 段」。可观察的系列线索，单条不足以判断长期定位就说明。'],
  ['选题和观看理由', '约 2000 字。具体到哪类人在什么处境关心什么。拆人货场、三有（有用、有趣、有共鸣）、最多两个八大爆款元素的位置和证据：人、货、场、三有、爆款元素、主要作用（流量型、人设型、变现型）各写一段，每段带时间码证据，说清为什么是它、不是别的。实体店写实际到店理由。'],
  ['第一帧、前两秒和前五秒', '约 2500 字。静音看第一帧能读懂什么，前两秒靠什么抓人，第一句话加了什么信息，五秒内留下哪个问题；开篇36计和六大钩子按证据匹配；承诺在第几秒提出、第几秒兑现。另起一行写「开场句式」：把第一句话提炼成能换题材套用的句式（用 X、Y 表示可替换处），不照抄原句。'],
  ['四大脚本与整片骨架', '约 2500 字。辨认主线和辅线（晒过程看任务、选择、结果；教知识看误区、方法、验证；聊观点看立场、反对意见、论据；讲故事看愿望、阻碍、选择、代价），确有起号36计再注明。写一句能直接套的结构公式（「A → B → C」）。再写 3～5 条「编导决策」，按「决策 1」「决策 2」编号：原片位置｜没选的做法 → 选了什么 → 换来什么、代价是什么。'],
  ['全片时间线与观众心理变化', '约 7000 字。全片唯一逐句引用原话的章节，其他章引用写「见 07 第 N 段」。用表格：| 段 | 时间 | 本段新增（原话或画面证据） | 观众接下来等什么 | 距上一个新问题几秒 |，从开头覆盖到最后一个有证据的时点。表后写「钩子链」：超过 30 秒没有新问题的地方标为流失风险，写证据；再找首次证据、转折、高潮和兑现；指出一处可剪或需保留的段落并解释删掉的影响。'],
  ['情绪、台词和证据', '约 3000 字。情绪曲线类型和 4～6 个起伏点（时间、触发动作、靠什么），分清自述、现场证据和推测，辨别同期声、旁白、字幕；声画互补或重复各举一处。另起一节「可复用句式」5～8 个：句式模板（用 X、Y 表示可替换处）＋原片位置（见 07 第 N 段）＋用在什么时候，不照抄整句。'],
  ['逐镜头画面与剪辑', '约 1.5 万字。系统会把程序算好的节奏数据放在本章开头，不要重抄数字。先写 5～8 条节奏发现（快慢分布、语速变化、最长无口播段的作用、景别与情绪、置景和声画关系），再写关键镜头卡片，最后写逐镜一览表。只写原镜号与原时间范围，背景音乐只按可确认线索描述。'],
  ['标题、封面和字幕包装', '约 2000 字。有标题才评价；实际平台封面未知时另评第一帧能否作封面。字幕花字按类型（任务说明、人物标签、情绪放大、广告说明）逐类举例说清作用，判断包装与正片是否兑现同一承诺。'],
  ['结尾兑现与商业作用', '约 4000 字。回看开场承诺，用最后的原话、读数、动作或结果核对；观众能记住事件、作者还是解决问题的能力；现场可见的行动引导；区分内容设计和实际效果。另起一节「植入怎么接进去」：过渡句（见 07 第 N 段）、插在第几秒占全片多少、和场景的关系、靠什么让观众没划走、代价；没有植入写「无植入」。'],
  ['最值得拿走的创作逻辑', '约 6000 字。提炼 3～5 个有证据的决定，逐条给出原片位置、起作用的原因、成立条件、照搬会失效的部分，可引用第 06 章的决策编号。另起一节「拍摄执行还原」：机位数、设备、人员分工、场景数，每项标「推测」并写看到了什么才这么推；再写「一人手机降配」：每项换成一个人用手机能做到的做法。不写当前账号具体拍什么（第十三章写）。'],
] as const;

const heading = (i: number) => '### ' + String(i + 1).padStart(2, '0') + ' ' + chapters[i][0];
/** 第一轮写到第几章；后面的章由服务端带图另写（2026-11-22：全文约 5 万字，一次写不透） */
export const PART1_LAST = 8;
export const reportOutline = (from = 1, to: number = chapters.length) =>
  chapters.map(([, detail], i) => heading(i) + '\n' + detail).slice(from - 1, to).join('\n\n');
export const outcomeEvidenceRule = '删剪的影响只谈信息、节奏和理解。缺对照实验时不得断言提升完播率或成交，不能根据画面断定制作零成本、观众注意力百分比。没有直接证据的动作不补写。';
export const reportEnd = '<!--原片分析结束-->';
/** 写作通则：放在十二章之前（2026-11-22） */
export const reportWritingRules = '全文约 5 万字，每章按标注的字数写透：多给证据、多讲为什么、多讲成立条件，不靠重复和套话凑字。同一句原话只在第 07 章引一次，其他章写「见 07 第 N 段」。推断的内容（机位、设备、观众会在哪划走、语气）标「推测」并写看到了什么才这么推；看不出就写「—」或「画面看不出」，不写「固定/看不出」「推测」凑字。人物身份、品牌看不出就不认定。';

function unsupportedOutcome(text: string) {
  return text.split(/[。！？\n]/).some(line =>
    !/无法|不能断定|未提供|未知|没有数据|待验证|需.*验证/.test(line) &&
    /(?:完播率|转化率|成交率)(?:会|将|能)?(?:大幅|显著|必然|一定)(?:提升|提高|上涨)|注意力\s*(?:100[%％]|百分之百)|(?:^|[，、：:\s+])(?:零|0)成本(?:可|复|拍)/.test(line));
}

/*
 * 第九章改成「关键镜头卡片 + 每镜一行的逐镜一览」（2026-11-22）：一行约 80 token，72 镜也只要几千字，
 * 一次就写得下；只有镜头多到一次写不下才分批补行。
 */
export function shotWritingMode(count: number) {
  return count > 150 ? 'batch' as const : 'full' as const;
}

export function shotDetailInstructions(_mode?: ReturnType<typeof shotWritingMode>) {
  return `第九章的镜头部分按这个顺序写：
1. 关键镜头卡片 15～20 张：开场、首次证据、每个转折、高潮、兑现、结尾引导。每张用四级标题「#### 镜头 3｜00:12.3–00:29.3｜17.0 秒｜●●●○○」，编号用原片编号，下面五行：
- **画面**：人物、动作和道具
- **镜头语言**：景别、运镜、构图光线、写实写意、置景
- **说了什么**：关键原话及同期声、旁白或字幕（长原话写「见 07 第 N 段」）
- **声音**：可确认的声音线索
- **作用**：为什么此时用这一镜（必写）
看不出的项写「—」，不要用「推测」凑字。一个镜头一张卡，不要把几个镜头合成一张。
2. 卡片之后写一行「**逐镜一览**」，接一张表：| 镜头 | 时间 | 景别 | 画面 | 作用 |。其余每个有图的镜头各占一行，镜头格只写数字，每格不超过 25 字；一个不漏、不合并。`;
}

// 广告法整理会把「最值得」改成「值得」（lib/output-guard）：章名比对时不计「最」，否则第十二章每次都被当成缺章、多调一次模型
const sameTitle = (a: string, b: string) => a.replace(/最/g, '') === b.replace(/最/g, '');

function sections(text: string) {
  const map = new Map<number, string>();
  const matches = [...text.matchAll(/^#{2,3}[ \t]+(\d{1,2})[ \t.、．｜|：:）)]+([^\n]*)$/gm)].filter(m =>
    sameTitle(chapters[Number(m[1]) - 1]?.[0] ?? '\0', m[2].trim().replace(/\*\*/g, '')));
  matches.forEach((m, i) => {
    const n = Number(m[1]);
    const body = text.slice(m.index! + m[0].length, matches[i + 1]?.index).trim();
    if (n >= 1 && n <= chapters.length && body.length >= 12) map.set(n, body);
  });
  return map;
}

// 卡片正文到下一个标题、逐镜一览或表格行为止
const CARD_RE = /^####\s+镜头\s*(\d+)[^\n]*\n([\s\S]*?)(?=^#{2,4}\s|^\*\*逐镜一览|^\|\s*(?:镜头\s*)?\d|^\|\s*镜头\s*\||(?![\s\S]))/gm;
const ROW_RE = /^\|\s*(?:镜头\s*)?(\d{1,3})\s*\|([^\n]*)\|[ \t]*$/gm;
const TABLE_HEAD_RE = /^\|\s*镜头\s*\|[^\n]*\n?|^\|(?:\s*:?-{2,}:?\s*\|)+[ \t]*\n?/gm;

function shotCards(text: string) {
  const cards = new Map<number, string>();
  for (const m of text.matchAll(CARD_RE)) {
    if (m[2].trim().length >= 18) cards.set(Number(m[1]), m[0].trim());
  }
  return cards;
}

/** 逐镜一览的行：镜号 → 整行（至少 4 格才算） */
function shotRows(text: string) {
  const rows = new Map<number, string>();
  for (const m of text.matchAll(ROW_RE)) {
    if (m[2].split('|').length >= 4) rows.set(Number(m[1]), m[0].trim());
  }
  return rows;
}

export function reportShotNumbers(query: string) {
  const rows = query.split('## 镜头切分')[1]?.split('## 口播和对白')[0] || '';
  return [...new Set([...rows.matchAll(/^镜头(\d+)：\d\d:\d\d/gm)].map(m => Number(m[1])))].slice(0, 72);
}

/*
 * 程序算的节奏数据（2026-11-22）：镜头切分和口播时间码手上都有，像「前 3 秒切几刀」一样算好给模型，
 * 不花调用、数也准；拼报告时原样放在第九章开头，模型只解读不重抄。
 */
export const RHYTHM_HEADING = '## 节奏数据（程序按镜头和口播时间算的，准的）';
type Span = { start: number; end: number };
type Line = Span & { text: string };
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const spokenChars = (t: string) => t.replace(/🎼|[\s\p{P}\p{S}]/gu, '').length;

export function rhythmLines(shots: Span[], transcript: Line[], duration: number): string[] {
  if (!(duration > 0) || !shots.length) return [];
  const w = duration <= 90 ? 10 : duration <= 240 ? 20 : 30;
  const spoken = transcript.filter((t) => spokenChars(t.text) > 0 && t.end > t.start);
  const out: string[] = [`- 每 ${w} 秒一格（口播字数按识别分段的时间比例估算）：`];
  for (let a = 0; a < duration; a += w) {
    const b = Math.min(duration, a + w);
    const starting = shots.filter((s) => s.start >= a && s.start < b);
    const cuts = starting.filter((s) => s.start > 0).length;
    const avg = starting.length ? starting.reduce((x, s) => x + (s.end - s.start), 0) / starting.length : 0;
    const chars = spoken.reduce((x, t) => x + spokenChars(t.text) * Math.max(0, Math.min(b, t.end) - Math.max(a, t.start)) / (t.end - t.start), 0);
    out.push(`  - ${mmss(a)}–${mmss(b)}｜切 ${cuts} 刀 ${'▮'.repeat(Math.min(cuts, 15))}｜平均镜长 ${avg ? avg.toFixed(1) + ' 秒' : '—'}${spoken.length ? `｜口播约 ${(chars / (b - a)).toFixed(1)} 字/秒` : ''}`);
  }
  if (spoken.length) {
    const sorted = [...spoken].sort((x, y) => x.start - y.start);
    let covered = 0, cursor = 0, gap = { len: 0, from: 0, to: 0 };
    for (const t of sorted) {
      if (t.start - cursor > gap.len) gap = { len: t.start - cursor, from: cursor, to: t.start };
      covered += Math.max(0, t.end - Math.max(cursor, t.start));
      cursor = Math.max(cursor, t.end);
    }
    if (duration - cursor > gap.len) gap = { len: duration - cursor, from: cursor, to: duration };
    const total = sorted.reduce((x, t) => x + spokenChars(t.text), 0);
    out.push(`- 有口播的时长约占全片 ${Math.round((covered / duration) * 100)}%，有口播时平均约 ${(total / Math.max(covered, 1)).toFixed(1)} 字/秒`);
    if (gap.len >= 3) out.push(`- 最长一段没有口播：${mmss(gap.from)}–${mmss(gap.to)}（约 ${Math.round(gap.len)} 秒）`);
  }
  return out;
}

const rhythmFrom = (query: string) => {
  const body = query.split(RHYTHM_HEADING)[1]?.split(/\n## /)[0]?.trim();
  return body ? '**节奏数据（程序按镜头和口播时间算的）**\n' + body : '';
};

type AskPart = (query: string, images: boolean, stage: string) => Promise<string>;
export async function completeVideoReport(first: string, query: string, ask: AskPart, progress: (text: string) => void) {
  const map = sections(first.replace(reportEnd, ''));
  // 没写到结尾标记：最后写的那一章可能被截断，丢掉重写
  if (!first.trimEnd().endsWith(reportEnd) && map.size) map.delete(Math.max(...map.keys()));
  const evidence = query.split('## 原片分析任务')[0];
  const profile = query.split('## 当前账号档案').slice(1).join('## 当前账号档案').trim();
  const missing = chapters.map((_, i) => i + 1).filter(n => !map.has(n) || unsupportedOutcome(map.get(n)!));
  if (missing.length) {
    const outline = missing.map(n => heading(n - 1) + '\n' + chapters[n - 1][1]).join('\n');
    // 第二轮（09～12 章）和缺章补写走同一条：带上已写好的章节，好引用 07 章段号和 06 章决策编号
    const written = [...map.keys()].filter(n => !missing.includes(n)).sort((a, b) => a - b).map(n => heading(n - 1) + '\n\n' + map.get(n)).join('\n\n');
    const pictured = reportShotNumbers(query).length;
    const total = Number(query.match(/一共 (\d+) 个镜头/)?.[1]) || pictured;
    const ninth = missing.includes(9) ? '\n第九章注明：共检出 ' + total + ' 镜，有图 ' + pictured + ' 镜。没截图的镜号不编画面。\n' + shotDetailInstructions() : '';
    const correction = await ask(evidence + '\n依据随附画面和口播，只写以下章节，标题逐字保留。' + reportWritingRules + outcomeEvidenceRule + ninth
      + '\n最后一行原样写 ' + reportEnd + ' 供系统核对完整性。\n' + outline
      + (written ? '\n\n## 已经写好的章节（只供引用段号和决策编号，不要重写）\n' + written : '') + '\n\n适用的档案：' + profile,
      true, missing.every(n => n > PART1_LAST) ? '写 09～12 章（逐镜、包装、结尾和可借逻辑）' : '补写原片分析章节');
    if (!correction.trimEnd().endsWith(reportEnd)) throw new Error('拆片未完成：补充章节尚未写到结尾');
    const fixed = sections(correction.replace(reportEnd, ''));
    for (const n of missing) {
      if (!fixed.has(n)) throw new Error('拆片未完成：原片分析缺少第 ' + n + ' 章');
      if (unsupportedOutcome(fixed.get(n)!)) throw new Error('拆片未完成：第 ' + n + ' 章仍含未经验证的效果判断');
      map.set(n, fixed.get(n)!);
    }
  }
  const summary = map.get(9)!;
  const numbers = reportShotNumbers(query);
  const cards = shotCards(summary);
  const rows = shotRows(summary);
  const covered = (n: number) => cards.has(n) || rows.has(n);
  const needed = numbers.filter(n => !covered(n));
  for (let start = 0; start < needed.length; start += 24) {
    const batch = needed.slice(start, start + 24);
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = batch.filter(n => !covered(n));
      if (!remaining.length) break;
      const raw = await ask(evidence + '\n只输出这些镜号在「逐镜一览」表里的行：' + remaining.join('、') + '。每行格式 | 镜头 | 时间 | 景别 | 画面 | 作用 |，镜头格只写数字，每格不超过 15 字；不写表头和其他文字。', true, '补齐逐镜一览');
      for (const [n, row] of shotRows(raw)) if (remaining.includes(n)) rows.set(n, row);
    }
    if (batch.some(n => !covered(n))) throw new Error('拆片未完成：部分镜号尚未写齐');
  }
  const notes = summary.replace(CARD_RE, '').replace(ROW_RE, '').replace(TABLE_HEAD_RE, '').replace(/^\*\*逐镜一览\*\*[^\n]*\n?/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const rhythm = rhythmFrom(query);
  // 卡片和一览都按原编号排；有卡片的镜号不在一览里重复。不在镜头表里的编号（模型自己合并、拆分时注明的）照样保留
  const order = (ns: number[]) => [...new Set([...numbers.filter(n => ns.includes(n)), ...ns.sort((a, b) => a - b)])];
  const cardList = order([...cards.keys()]).map(n => cards.get(n)!);
  const rowList = order([...rows.keys()].filter(n => !cards.has(n))).map(n => rows.get(n)!);
  const table = rowList.length ? '**逐镜一览**\n\n| 镜头 | 时间 | 景别 | 画面 | 作用 |\n|---|---|---|---|---|\n' + rowList.join('\n') : '';
  const assemble = () => chapters.map((_, i) => heading(i) + '\n\n' + map.get(i + 1)).join('\n\n');
  map.set(9, [rhythm, notes].filter(Boolean).join('\n\n'));
  const analysis = assemble();
  map.set(9, [rhythm, notes, ...cardList, table].filter(Boolean).join('\n\n'));
  const report = assemble();
  progress(report);
  /*
   * 第十三章（2026-11-22）：五条和拆解连着——每条借第 06 章的编导决策或第 12 章的决定，拍法从第 12 章的「一人手机降配」落到这个账号的条件；
   * 第 02 章不再对照档案，可行性在这里的 profile_fit 写。
   */
  const prompt = `【任务：拆片后的本账号创作方向】以下是已经完成的原片报告。依据观看机制和可用素材写第十三章。方向1是当前最值得拍的一条，在 profile_fit 解释可行性。其余四条有不同观看理由或证据，逐条给出可开拍的动作、提问和兑现方式。五条分别借不同的编导决策或决定：source_logic 开头写借的是「06 决策 N」或「12 决定 N」，再写原片证据。拍摄动作照第 12 章的「一人手机降配」落到这个账号手上的条件。禁止编造档案事实。只交付下列标题和一个完整 JSON 数组，写完即结束。\n${TEMPLATE_SPEC}\n\n原片分析：\n${analysis}\n\n账号档案与用户关注点：\n${profile || '未选档案，给通用方向，profile_fit 留空。'}\n${query.match(/^- 用户想重点看：[^\n]*/m)?.[0] || ''}`;
  let rejectedClaims: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw = await ask(prompt + '\n账号本人是作品的作者，他的客户是观众。先辨清谁提供什么服务、谁是观众。每条由账号本人拿已列素材开拍；不要替他的客户设计客户自己的业务视频。对档案写明的资源，在 profile_fit 内用「」逐字引用其中一段至少四字的具体素材或能力。五个标题直接写具体作品，不留 X、某某、待填行业等占位。没有档案时按原片提出五个具体的示范场景，说明需准备的条件。每条围绕一个现场能回答的问题，建议三个推进段和三个关键镜头，每个字段一两句话。相同台词不在多个字段重抄。严禁把播放后台、流量对照实验、客户反馈当作档案已有素材。' + outcomeEvidenceRule + (attempt ? '\n上次未通过完整性或事实核对。请直接纠正以下问题，交付完整的五条：' + rejectedClaims.join('、') : ''), false, '生成五个可拍方向');
    // 实测模型有时在数组的两个对象之间插入一个引号。仅当原块损坏且修复能整块解析时采用。
    const json = raw.match(/```json\s*([\s\S]*?)```/i);
    if (json) {
      try { JSON.parse(json[1]); } catch {
        const repaired = json[1].replace(/(}\s*,\s*)"(?=\{")/g, '$1');
        try {
          const parsed: unknown = JSON.parse(repaired);
          if (Array.isArray(parsed)) raw = '### 变现方向\n\n```json\n' + JSON.stringify(parsed) + '\n```';
        } catch { /* 交给原来的引号修复与整份校验处理 */ }
      }
    }
    const result = splitBreakdownResult(raw);
    rejectedClaims = [];
    for (const t of result.templates) {
      // 原片证据只属于原片。新片里声称的成效数字要能回到档案中相应的指标。
      const { source_logic, ...work } = t;
      if (/X{2,}|(?:^|[\u4e00-\u9fff])X(?:$|[^a-zA-Z])|某某行业|待填/.test(t.name)) rejectedClaims.push('方向' + t.no + '标题有占位符，写当前档案的具体对象');
      if (profile.length >= 4 && ![...t.profile_fit.matchAll(/(?=([\p{L}\p{N}]{4,6}))/gu)].some(m => profile.includes(m[1]))) rejectedClaims.push('方向' + t.no + '需要写清使用档案中的哪项素材或能力');
      const claims = JSON.stringify(work).matchAll(/(完播率|播放量|转化率|成交率|留存率|点击率)[^，。,；;？?！!"\d]{0,10}(\d+(?:\.\d+)?\s*(?:[%％倍万亿]))/g);
      for (const [claim, metric, value] of claims) {
        if (!profile.split(/[。；;\n]/).some(line => line.includes(metric) && line.includes(value))) rejectedClaims.push(claim);
      }
    }
    if (!rejectedClaims.length && !result.incomplete && result.templates.length === 5 && new Set(result.templates.map(t => t.name)).size === 5 && result.templates.every((t, i) =>
      t.no === i + 1 && t.goal && t.direction && t.source_logic && t.material && t.first_line && t.purpose && (!profile || t.profile_fit) &&
      t.segments.some(s => s.do) && t.shots.some(s => s.visual) && t.opening.first_2s && t.opening.payoff_at)) {
      const block = raw.match(/```json\s*[\s\S]*?```/i);
      if (block) return report + '\n\n### 变现方向（二创结构，5 个）\n\n' + block[0];
    }
  }
  throw new Error(rejectedClaims.length ? '拆片未完成：拍摄方向尚未通过档案依据核对' : '拆片未完成：五个拍摄方向的结构尚未写齐');
}
