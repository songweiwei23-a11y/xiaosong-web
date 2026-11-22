/**
 * 方向种子（2026-10-26）：创作方向是「一个核心目的下的角度地图」。选题拿到的种子只带：
 * 方向名、核心目的（不能改）、范围、切入角度、题眼池。人群、讲法、标题、第一秒、镜头一概不带，
 * 否则方向原文里写死的人群和写法会被每条选题照抄。
 * 每条选题从题眼池里分到一个题眼（lib/topic-slots），题眼不同，选题才不同。
 *
 * 2026-11-14 素材保留：方向卡里的具体素材（物件、人物、场景、案例、知识点）保留在种子里。
 * 这些是素材层信息（模型可以裂变出不同选题的"种子"），和展示层（人群、讲法、标题）不同。
 * 不带素材 → 模型只拿到抽象方向 → 每条选题只能套模板公式 → 同质化。
 */

import { splitCreationItems } from './creation-items';
import { directionRouteCards } from './script-route';

/** 老方向会把拍法写进范围的同一行。保留范围和后续素材句。 */
export function topicScopeText(text: string): string {
  return text
    .replace(/(?:^|[。！？；;\s])(?:\*\*)?(?:建议拍法|拍法|怎么拍|叙事结构|脚本结构|结构|开头示范|标题公式)(?:\*\*)?\s*[：:]\s*[^。！？\n]*/gu, ' ')
    .replace(/[，,；;]?\s*(?:每条|每期)(?:视频)?(?:都|统一|固定|只)?(?:问(?:一件事|一个问题|同一个问题)|按同一(?:句式|结构)|以同一[^。，,；;\n]{0,8}(?:开场|开头))[^。，,；;\n]*/gu, '')
    .replace(/[，,]?\s*用(?:地域|两地|双城)(?:反差|对比|差异)(?:来)?制造看点/gu, '').trim();
}

/** 兼容内容规划和早期创作方向卡。 */
export function isDirectionBlock(text: string): boolean {
  return /^\s*#{2,4}\s*方向\s*[\d一二三四五六七八九十]+/m.test(text)
    && /(?:内容方向|核心思路|核心角度)\**\s*[：:]/.test(text);
}

/** 取一行「**标签**：值」的值，标签前后的加粗符号忽略 */
function fieldOf(text: string, label: string): string {
  const m = text.match(new RegExp(`(?:^|\\n)[\\t ]*[-*]?[\\t ]*\\**${label}\\**[\\t ]*[：:][\\t ]*([^\\n]*)`));
  return m?.[1].replace(/\*\*/g, '').trim() || '';
}

/**
 * 一个字段下面的列表：字段行同一行的值 + 之后的列表行，直到下一个「- **字段**」或标题。
 * 切入角度、题眼池都是这样写的。
 */
function listUnder(text: string, label: string): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^\\s*[-*]?\\s*\\**${label}\\**\\s*[：:]`).test(l));
  if (start < 0) return [];
  const out: string[] = [];
  const inline = lines[start].replace(new RegExp(`^.*?${label}\\**\\s*[：:]`), '').replace(/\*\*/g, '').trim();
  if (inline) out.push(inline);
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*[-*]\s*\*\*/.test(l) || /^#{1,4}\s/.test(l)) break;
    const t = l.replace(/^\s*[-*]\s*/, '').replace(/\*\*/g, '').trim();
    if (t) out.push(t);
  }
  return out;
}

/**
 * 只取方向的种子：名字、核心目的、范围、切入角度、题眼池、具体素材。
 * 不是方向原文就返回 null。
 */
function directionCardSeed(text: string): string | null {
  if (!isDirectionBlock(text)) return null;
  const name = text.match(/^\s*#{2,4}\s*方向\s*[\d一二三四五六七八九十]+\s*[：:、.]\s*(.+?)\s*$/m)?.[1]?.replace(/\*\*/g, '').trim() ?? '';
  const purpose = fieldOf(text, '核心目的') || fieldOf(text, '视频目的') || fieldOf(text, '对应目的');
  const scope = topicScopeText(fieldOf(text, '内容方向') || fieldOf(text, '核心思路') || fieldOf(text, '核心角度'));
  const count = fieldOf(text, '本月条数');
  const contentType = fieldOf(text, '内容类型') || fieldOf(text, '指定脚本结构');
  const ground = fieldOf(text, '爆款地基');
  const dealReason = fieldOf(text, '成交理由');
  const origin = listUnder(text, '出发点').join('；');
  // 所属系列（2026-10-29）：方向归到内容定位的哪个系列，选题沿用，不另起
  const series = fieldOf(text, '所属系列');

  // 2026-11-14 素材保留：提取方向卡里的具体素材信息（物件、人物、场景、案例、知识点）
  // 这些是裂变选题的种子——没有具体素材，模型只能在同一个抽象方向上反复套模板
  const materialLabels = ['可拍素材', '素材清单', '拍摄素材', '具体素材', '素材', '拍摄对象', '观察对象', '可拍物件', '具体物件'];
  const caseLabels = ['真实案例', '案例', '素材故事', '真实故事'];
  const knowledgeLabels = ['知识点', '冷知识', '行业知识', '行业冷知识'];
  const sceneLabels = ['可拍场景', '拍摄场景', '场景'];

  const materials = materialLabels.flatMap((label) => listUnder(text, label));
  const cases = caseLabels.flatMap((label) => listUnder(text, label));
  const knowledge = knowledgeLabels.flatMap((label) => listUnder(text, label));
  const scenes = sceneLabels.flatMap((label) => listUnder(text, label));

  const peopleGoodsPlace = fieldOf(text, '人货场切点');
  const audienceMoment = fieldOf(text, '目标人群与时刻');
  const writingObject = fieldOf(text, '写作对象');
  const evidence = fieldOf(text, '证据/待取材');
  const route = directionRouteCards(text)[0]?.route;
  const lines = [
    name && `方向：${name}`,
    series && `所属系列（参考，不限制）：${series}`,
    purpose && `核心目的（不能改）：${purpose}`,
    route?.school === 'four' && `四大脚本专用：是`,
    contentType && `指定脚本结构（不能改）：${contentType}`,
    peopleGoodsPlace && `人货场切点（不能改）：${peopleGoodsPlace}`,
    audienceMoment && `目标人群与时刻（不能改）：${audienceMoment}`,
    writingObject && `写作对象（不能改）：${writingObject}`,
    // 2026-11-22：证据栏不再锁死——方向卡里常写「待采访：街头问老板」，锁死以后选题只能照着去采访
    evidence && `证据参考（可换；写着采访、街访、问别人的，改成出镜人自己讲、演示或实测）：${evidence}`,
    ground && `爆款地基（不能改）：${ground}`,
    dealReason && `成交理由（变现型）：${dealReason}`,
    ...['目标人群', '目标受众', '爆款元素', '成交理由'].flatMap(label => {
      const value = fieldOf(text, label);
      return value ? [label + '：' + value] : [];
    }),
    count && `规划条数：${count}`,
    origin && `出发点：${origin}`,
    scope && `范围：${scope}`,
    ...listUnder(text, '切入角度').map((a) => `角度：${a}`),
    // 思路提示只给方向性的想法，不是题眼（2026-10-26：题眼会误导选题，去掉了）
    ...listUnder(text, '思路提示').map((h) => `思路：${h}`),
    // 2026-11-14 素材层信息：让每条选题能从不同的素材切入，产生差异化
    ...dedupe(materials).map((m) => `素材：${m}`),
    ...dedupe(cases).map((c) => `案例：${c}`),
    ...dedupe(knowledge).map((k) => `知识：${k}`),
    ...dedupe(scenes).map((s) => `场景：${s}`),
  ].filter(Boolean) as string[];
  return lines.length ? lines.join('\n') : null;
}

/** 去重：多个标签可能取到同一行 */
function dedupe(arr: string[]): string[] {
  const seen = new Set<string>();
  return arr.filter((item) => {
    const key = item.trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function directionSeedOf(text: string): string | null {
  if (!isDirectionBlock(text)) return null;
  const cards = splitCreationItems(text).items.filter((item) => item.kind === 'direction');
  if (cards.length <= 1) return directionCardSeed(cards[0]?.body ?? text);
  return cards.map((item) => directionCardSeed(item.body) || item.label).join('\n\n');
}

/** 种子里的题眼，按原来的顺序；选题层用它给每条分配一个题眼 */
export function hooksOfSeed(seed: string): string[] {
  return seed
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('题眼：'))
    .map((l) => l.slice('题眼：'.length).trim())
    .filter(Boolean);
}

/**
 * 种子里「出发点」写到的爆款元素（只认 names 里给的，也就是这个档案行业适用的）。
 * 方向定了元素，选题就沿用它；没写或写的不适用，返回空，由选题层自己从适用的元素里挑。
 */
export function elementsOfSeed(seed: string, names: string[]): string[] {
  const origin = seed.split('\n').find((l) => l.trim().startsWith('出发点：')) ?? '';
  if (!origin) return [];
  const part = origin.match(/爆款元素[：:]\s*([^｜|；;\n]+)/)?.[1] ?? origin;
  return names.filter((n) => part.includes(n));
}

/** 选题页用的标题：种子的说明文字，告诉选题层哪些是它自己定的 */
export const DIRECTION_SEED_HEAD = '【方向种子】保留所选方向的目的、受众与指定脚本结构。各条独立设计问题、取证、看点和开头。';
