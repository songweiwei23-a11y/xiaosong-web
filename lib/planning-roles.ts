/**
 * 方向卡主角归类（2026-11-22 同质化整改）。
 *
 * 线上一份内容规划 18 张卡里 17 张的主角是「南乐濮阳实体店老板」「一个本地老板」「你自己」……
 * 原来的集中度校验按字面比，这些写法算成不同的人，没拦住。这里先把主角归到角色类别再比。
 * 没有依赖，方向校验、历史解析、抽样器共用。
 */

export const ROLE_KINDS = ['出镜人', '员工', '熟客', '新客', '顾客', '供货方', '同行', '邻里', '家人'] as const;
export type RoleKind = typeof ROLE_KINDS[number];

const RULES: [RoleKind, RegExp][] = [
  ['家人', /家人|爸|妈|父亲|母亲|老婆|老公|媳妇|爱人|孩子|儿子|女儿|丈夫|妻子|爷爷|奶奶|外婆/u],
  ['供货方', /供货|供应商|货源|菜农|果农|厂家|厂商|批发|养殖|产地|进货|供应链/u],
  ['同行', /同行|竞品|别家|其他店|对手/u],
  ['邻里', /街坊|邻居|隔壁|邻店|社区|小区|商户|摊主/u],
  ['员工', /员工|店员|学徒|伙计|服务员|帮工|同事|小工|团队|助理|技师|店长/u],
  ['熟客', /熟客|老顾客|老客|回头客|常客|会员|老粉/u],
  ['新客', /第一次|新客|头回|初次|路过|游客|外地|没来过|陌生/u],
  ['出镜人', /老板|店主|主厨|掌柜|创始人|主理人|出镜人|本人|你自己|我自己|^我$|博主|老师|厨师|操盘手|主播/u],
  ['顾客', /顾客|客人|客户|食客|消费者|买家|用户|宝妈|学生|上班族|白领|家长|年轻人|女生|男生|女性|男性|粉丝|观众|人群/u],
];

const plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/**
 * 一段主角文字的角色类别；认不出时返回去掉标点的原文（仍可用于比对）。
 * 「出镜人」类排在顾客前：「本地老板」这种在代运营号里其实是服务对象，但不管算哪类，同一批里都归成一类，集中度照样拦得住。
 */
export function roleKindOf(subject: string): string {
  const s = subject.replace(/[（(][^）)]*[）)]/gu, '').trim();
  if (!s) return '';
  for (const [kind, re] of RULES) if (re.test(s)) return kind;
  return plain(s);
}

/** 二元组集合 */
function grams(s: string): Set<string> {
  const t = plain(s);
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  if (t.length === 1) out.add(t);
  return out;
}

/** 两段文字的相似度（字符二元组 Jaccard，0–1）。用来抓「换几个字」的同一母题 */
export function textSimilarity(a: string, b: string): number {
  const A = grams(a);
  const B = grams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n);
}
