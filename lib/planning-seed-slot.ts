/**
 * 创作方向、内容规划提示词里给服务端留的占位（2026-11-22 同质化整改）。
 *
 * 页面在浏览器里拼提示词，拿不到这个账号的素材盘点、近况和历史；服务端（app/api/dify/stream）
 * 把这一行换成本批的组合种子（lib/planning-matrix）。换不了时换成兜底说明，占位本身绝不发给模型。
 * 单独成文件、不带依赖：页面的提示词构造和服务端都从这里取。
 */
export const PLANNING_SEED_SLOT = '{{本批组合种子}}';

/** 服务端没有种子（没档案、盘点失败、开关关了）时换上的话：不给通用清单，只要求从这个账号自己的素材里轮换 */
export const PLANNING_SEED_FALLBACK = '## 本批怎么分配素材\n先从上面的档案和账号近况里列出这个账号真实有的人、货、场和目标人群，再把它们分配到各个方向：主角、货、场、人群时刻、主爆款元素在这一批里都要轮换开；素材撑不起的方向宁可少出，并在思路段一句话说明还缺什么素材。';

/**
 * Dify「开物」应用的系统提示词里写着「选题以小黄的 36 计为先」和 17 个成交理由清单（docs/dify/system-prompt.md），
 * 和这条只用四大脚本的链路冲突，模型会把成交理由词填进元素栏、写出计名，引来补写。在本轮提示词里明确压过它。
 */
export const FOUR_ONLY_SYSTEM_NOTE = '本轮说明优先于通用设定：通用设定里「选题以 36 计为先」不适用于本轮，本轮只用四大脚本；成交理由清单只用于「成交理由」一栏，不能当爆款元素。';

/** 把占位换成实际内容；提示词里没有占位（旧页面）时插在输出格式前面 */
export function fillPlanningSeedSlot(query: string, block: string): string {
  if (query.includes(PLANNING_SEED_SLOT)) return query.split(PLANNING_SEED_SLOT).join(block);
  const at = query.search(/^## (?:📤 )?输出格式/m);
  return at < 0 ? query + '\n\n' + block : query.slice(0, at) + block + '\n\n' + query.slice(at);
}
