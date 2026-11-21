import { splitBreakdownResult, TEMPLATE_SPEC } from './breakdown-templates';

const chapters = [
  ['一眼看懂这条片', '点明具体观众为何点开、凭什么留下、结尾得到什么。选全片最值得学的一个编导决定，给出时间码和可对照的细节。'],
  ['值不值得学', '解读实际提供的点赞与粉丝、收藏、评论、转发线索。分清投流未知、名人身份、偶发事件、成本、挂车以及适用条件。作品价值和当前档案的可行性分别判断。'],
  ['账号、人设与观众关系', '从六类人设、观察视角和呈现方式辨认作者与观众的关系；引用建立信任、专业或亲近感的动作原话。指出可观察的系列线索，单条不足以判断账号长期定位。'],
  ['选题和观看理由', '具体到哪类人在什么处境关心什么。拆人货场、三有（有用、有趣、有共鸣）、最多两个八大爆款元素的位置和证据。区分流量型、人设型、变现型的主要作用，实体店看实际到店理由。'],
  ['第一帧、前两秒和前五秒', '静音看第一帧能读懂什么，前两秒靠什么抓人，第一句话加了什么信息，五秒内留下哪个问题。开篇36计和六大钩子按证据匹配，追踪承诺到兑现秒数。'],
  ['四大脚本与整片骨架', '辨认主线和辅线。晒过程看任务、选择、结果；教知识看误区、方法、验证；聊观点看立场、反对意见、论据；讲故事看愿望、阻碍、选择、代价。确有起号36计再注明，以本片具体内容串起骨架。'],
  ['全片时间线与观众心理变化', '按信息变化分段，从开头覆盖至最后一个有证据的时点。列时间、此前已知、本段新增的台词或画面证据、接下来等什么。找首次证据、转折、高潮和兑现；指出一处可剪或需保留的段落并解释删掉的影响。'],
  ['情绪、台词和证据', '标出情绪曲线、起伏位置、触发动作和关键原话。分清自述、现场证据和推测，辨别同期声、旁白、字幕。判断情绪是否有足够支撑，声画在哪处互补或重复。'],
  ['逐镜头画面与剪辑', '统计检出和有图数量，节奏一览，逐镜细节和全片发现。只写原镜号与原时间范围，背景音乐只按可确认线索描述。'],
  ['标题、封面和字幕包装', '有标题才评价；实际平台封面未知时另评第一帧能否作封面。判断标题、第一句话、字幕花字如何补充、重复或泄底，包装与正片是否兑现同一承诺。'],
  ['结尾兑现与商业作用', '回看开场承诺，用最后的原话、读数、动作或结果核对。观众能记住事件、作者还是解决问题的能力？指出降低哪种顾虑、现场可见的行动引导，区分内容设计和实际效果。'],
  ['最值得拿走的创作逻辑', '提炼1～3个有证据的决定，逐条给出原片位置、起作用的原因、成立条件、换行业仍可借用的部分和照搬会失效的部分。保留观看理由，放开地名、标题句式、具体道具和段数。'],
] as const;

const heading = (i: number) => '### ' + String(i + 1).padStart(2, '0') + ' ' + chapters[i][0];
export const reportOutline = () => chapters.map(([, detail], i) => heading(i) + '\n' + detail).join('\n\n');
export const outcomeEvidenceRule = '删剪的影响只谈信息、节奏和理解。缺对照实验时不得断言提升完播率或成交，不能根据画面断定制作零成本、观众注意力百分比。没有直接证据的动作不补写。';
export const reportEnd = '<!--原片分析结束-->';

function unsupportedOutcome(text: string) {
  return text.split(/[。！？\n]/).some(line =>
    !/无法|不能断定|未提供|未知|没有数据|待验证|需.*验证/.test(line) &&
    /(?:完播率|转化率|成交率)(?:会|将|能)?(?:大幅|显著|必然|一定)(?:提升|提高|上涨)|注意力\s*(?:100[%％]|百分之百)|(?:^|[，、：:\s+])(?:零|0)成本(?:可|复|拍)/.test(line));
}

// 两份实测报告的输出约为每字符 0.84 token。用估算高位预留结构与波动空间。
export function shotWritingMode(count: number) {
  const tokens = (20000 + 650 * count) * 0.85;
  return tokens >= 46500 ? 'batch' : tokens >= 39000 ? 'compact' : 'full';
}

export function shotDetailInstructions(mode: ReturnType<typeof shotWritingMode>) {
  return `**一个镜头一段，不要把几个镜头合成一段**。每镜用四级标题「#### 镜头 3｜00:12.3–00:29.3｜17.0 秒｜●●●○○」，编号用原片编号。
${mode === 'full' ? `**不要用一张十几列的大表**。节奏一览：| 镜头 | 时间 | 景别 | 这一镜干什么 | 情绪 |。每镜写五行：
- **画面**：人物、动作和道具
- **镜头语言**：景别、运镜、构图光线、写实写意、置景
- **说了什么**：关键原话及同期声、旁白或字幕
- **声音**：可确认的声音线索
- **作用**：为什么此时用这一镜，其证据或情绪作用` : '按原编号各写画面动作、关键声画证据和作用。相同机位与置景只集中交代一次；开场、首次证据、转折、兑现镜仍写细。'}`;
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

function shotCards(text: string) {
  const rows = new Map<number, string>();
  for (const m of text.matchAll(/^####\s+镜头\s*(\d+)[^\n]*\n([\s\S]*?)(?=^#{2,4}\s|(?![\s\S]))/gm)) {
    if (m[2].trim().length >= 18) rows.set(Number(m[1]), m[0].trim());
  }
  return rows;
}

export function reportShotNumbers(query: string) {
  const rows = query.split('## 镜头切分')[1]?.split('## 口播和对白')[0] || '';
  return [...new Set([...rows.matchAll(/^镜头(\d+)：\d\d:\d\d/gm)].map(m => Number(m[1])))].slice(0, 72);
}

type AskPart = (query: string, images: boolean, stage: string) => Promise<string>;
export async function completeVideoReport(first: string, query: string, ask: AskPart, progress: (text: string) => void) {
  const map = sections(first.replace(reportEnd, ''));
  if (!first.trimEnd().endsWith(reportEnd)) map.delete(12);
  const evidence = query.split('## 原片分析任务')[0];
  const profile = query.split('## 当前账号档案').slice(1).join('## 当前账号档案').trim();
  const missing = chapters.map((_, i) => i + 1).filter(n => !map.has(n) || unsupportedOutcome(map.get(n)!));
  if (missing.length) {
    const outline = missing.map(n => heading(n - 1) + '\n' + chapters[n - 1][1]).join('\n');
    const correction = await ask(evidence + '\n依据随附画面和口播，只补写以下章节，标题逐字保留。' + outcomeEvidenceRule + '第九章只写节奏和发现。最后一行原样写 ' + reportEnd + ' 供系统核对完整性。\n' + outline + '\n适用的档案：' + profile, true, '核对原片章节与效果依据');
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
  const needed = numbers.filter(n => !cards.has(n));
  const mode = shotWritingMode(numbers.length);
  for (let start = 0; start < needed.length; start += 12) {
    const batch = needed.slice(start, start + 12);
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = batch.filter(n => !cards.has(n));
      if (!remaining.length) break;
      const raw = await ask(evidence + '\n只输出这些镜号的四级标题和卡片：' + remaining.join('、') + '。直接从第一张卡片开始，不写节奏表和其他章节。\n' + shotDetailInstructions(mode), true, '补齐逐镜画面');
      for (const [n, card] of shotCards(raw)) if (remaining.includes(n)) cards.set(n, card);
    }
    if (batch.some(n => !cards.has(n))) throw new Error('拆片未完成：部分镜号尚未写齐');
  }
  const globalNotes = summary.replace(/^####\s+镜头\s*\d+[^\n]*\n[\s\S]*?(?=^#{2,4}\s|(?![\s\S]))/gm, '').trim();
  const assemble = () => chapters.map((_, i) => heading(i) + '\n\n' + map.get(i + 1)).join('\n\n');
  map.set(9, globalNotes);
  const analysis = assemble();
  map.set(9, [globalNotes, ...numbers.map(n => cards.get(n))].filter(Boolean).join('\n\n'));
  const report = assemble();
  progress(report);
  const prompt = `【任务：拆片后的本账号创作方向】以下是已经完成的原片报告。依据观看机制和可用素材写第十三章。方向1是当前最值得拍的一条，在 profile_fit 解释可行性。其余四条有不同观看理由或证据，逐条给出可开拍的动作、提问和兑现方式。禁止编造档案事实。只交付下列标题和一个完整 JSON 数组，写完即结束。\n${TEMPLATE_SPEC}\n\n原片分析：\n${analysis}\n\n账号档案与用户关注点：\n${profile || '未选档案，给通用方向，profile_fit 留空。'}\n${query.match(/^- 用户想重点看：[^\n]*/m)?.[0] || ''}`;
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
