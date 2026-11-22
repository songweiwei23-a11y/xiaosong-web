// 口播写全探针（2026-11-22）：三个行业、三种时长，按线上同一套拼法生成脚本，再走线上的「补写（最多两轮）→ 事实修正」，
// 记下每一步能念的字数、占位数。只看能不能直接念、字数够不够。
// 环境变量：FULL_COPY_PROBE=1
// 用法：npx vitest run --config vitest.eval.config.ts evals/full-copy-probe.eval.ts
import fs from 'node:fs';
import { it } from 'vitest';
import { askDify } from '@/lib/dify-task';
import { buildAdaptiveScriptPrompt } from '@/lib/script-design';
import { factGuardTail, profileFactsBlock } from '@/lib/fact-guard';
import { hostFirstRuleFor } from '@/lib/host-first';
import { SCRIPT_FULL_COPY_RULE } from '@/lib/script-full-copy';
import { scriptSpokenTarget } from '@/lib/ai-recommend';
import { scriptRepairReason, buildScriptRepairPrompt, acceptScriptRepair, spokenStep, spokenPlaceholders, SCRIPT_REPAIR_MAX_ROUNDS } from '@/lib/script-repair';
import { unsupportedFacts } from '@/lib/quality-checks';
import { buildFactFixPrompt, fixTooBig } from '@/lib/fact-fix';
import { sanitizeOutput } from '@/lib/output-guard';
import { cleanRewriteOutput } from '@/lib/canvas';

const ROOT = 'E:/小宋/腾讯云生产版同步_20260918';
for (const line of fs.readFileSync(`${ROOT}/.env.local`, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

interface Case { id: string; duration: string; topic: string; card: string; profile: Record<string, unknown>; context: string }

const CASES: Case[] = [
  {
    id: 'A代运营-AI推荐', duration: 'AI推荐',
    topic: '南乐老板听到代运营报价，第一句问的不是贵不贵',
    card: '选题：南乐老板听到代运营报价，第一句问的不是贵不贵\n打法：案例型（案例呈现 → 关键拆解 → 可复制认知）\n内容推进：开场钩子 → 案例呈现·场景1/2/3（不同老板第一句问的不一样）→ 拆解口播 → 可复制认知总结 → 结尾金句+行动指令\n证据/待取材：待采访：街头问本地老板听到报价第一句问什么\n目的：流量型',
    profile: { product_category: '短视频代运营（拍摄、剪辑、账号运营）', account_track: '本地实体店短视频代运营', competitive_advantage: '本土化实战，懂县城老板', team_structure: '出镜人自己拍、自己剪' },
    context: '- 行业：短视频代运营\n- 所在地：河南濮阳南乐县\n- 出镜人：代运营公司负责人本人\n- 服务对象：县城实体店老板',
  },
  {
    id: 'B火锅店-60秒', duration: '60秒',
    topic: '节后老客不来了，我是怎么把他们叫回来的',
    card: '选题：节后老客不来了，我是怎么把他们叫回来的\n打法：人设型，老板讲自己的一个做法\n内容推进：节后店里冷清的画面 → 我做了什么 → 老客的反应 → 我的感受\n目的：人设型',
    profile: { product_category: '川味火锅', account_track: '县城火锅店老板日常', competitive_advantage: '牛油锅底自己炒', team_structure: '夫妻店，老板出镜' },
    context: '- 行业：餐饮（火锅）\n- 所在地：县城\n- 出镜人：火锅店老板本人',
  },
  {
    id: 'C大码女装-1分30秒', duration: '1分30秒',
    topic: '160斤的姐妹来试衣服，我先让她别看尺码',
    card: '选题：160斤的姐妹来试衣服，我先让她别看尺码\n打法：变现型，案例引入 → 痛点 → 推荐\n内容推进：顾客进店的犹豫 → 我怎么带她试 → 换上后的变化 → 推荐到店\n目的：变现型',
    profile: { product_category: '大码女装（连衣裙、阔腿裤、外套）', account_track: '大码女装实体店', competitive_advantage: '店主自己也是大码，懂身材', team_structure: '店主出镜，一个店员拍' },
    context: '- 行业：服装（大码女装）\n- 出镜人：店主本人，自己也穿大码',
  },
];

const OUT = `${ROOT}/.claude/worktrees/interview-script-authenticity-7afe2c/evals/runs/full-copy-20261122`;

it('口播写全探针', { timeout: 3_600_000 }, async () => {
  if (!process.env.FULL_COPY_PROBE) return;
  fs.mkdirSync(OUT, { recursive: true });
  const summary: string[] = [];
  await Promise.all(CASES.map(async (c) => {
    const user = `full-copy-probe-${c.id}`;
    const tidy = (t: string) => sanitizeOutput(t, '脚本生成');
    let query = buildAdaptiveScriptPrompt({ topic: c.topic, platform: '抖音', duration: c.duration, context: c.context, source: c.card, requirements: '', settings: { focusContent: c.card } });
    query += profileFactsBlock(c.profile) + factGuardTail([], { spoken: true });
    query += '\n\n' + hostFirstRuleFor('脚本生成');
    if (!query.includes(SCRIPT_FULL_COPY_RULE)) query += '\n\n' + SCRIPT_FULL_COPY_RULE;
    fs.writeFileSync(`${OUT}/${c.id}.prompt.txt`, query, 'utf8');
    const t = scriptSpokenTarget(c.duration)!;
    const log: string[] = [`## ${c.id}（目标 ${t.lo}～${t.hi} 字）`];
    const first = await askDify(query, user, c.topic);
    if (!first.ok) { log.push(`生成失败：${first.message}`); summary.push(log.join('\n')); return; }
    let text = tidy(first.text);
    fs.writeFileSync(`${OUT}/${c.id}.0-初稿.md`, text, 'utf8');
    log.push(`初稿：能念 ${spokenStep(text)} 字，占位 ${spokenPlaceholders(text)} 处，判定 ${scriptRepairReason(text, c.duration) ?? '合格'}`);
    for (let round = 1; round <= SCRIPT_REPAIR_MAX_ROUNDS; round++) {
      const reason = scriptRepairReason(text, c.duration);
      if (!reason) break;
      const r = await askDify(buildScriptRepairPrompt({ text, reason, spoken: spokenStep(text), duration: c.duration }), user, c.topic);
      const fixed = r.ok ? tidy(cleanRewriteOutput(r.text)) : '';
      const ok = !!fixed && acceptScriptRepair(fixed, c.duration, spokenStep(text), spokenPlaceholders(text));
      log.push(`补写第 ${round} 轮（${reason}）：${r.ok ? `能念 ${spokenStep(fixed)} 字，占位 ${spokenPlaceholders(fixed)} 处，${ok ? '采用' : '不采用'}` : `失败 ${r.message}`}`);
      if (!ok) break;
      text = fixed;
      fs.writeFileSync(`${OUT}/${c.id}.${round}-补写.md`, text, 'utf8');
    }
    const known = `${JSON.stringify(c.profile)}\n${c.context}\n${c.card}`;
    const issues = unsupportedFacts(text, known, { spoken: true });
    if (issues.length) {
      const r = await askDify(buildFactFixPrompt({ text, issues, context: query, spoken: true }), user, c.topic);
      const fixed = r.ok ? tidy(cleanRewriteOutput(r.text)) : '';
      const ok = !!fixed && !fixTooBig(text, fixed, issues) && unsupportedFacts(fixed, known, { spoken: true }).length < issues.length;
      log.push(`事实修正 ${issues.length} 处（${issues.map((i) => i.slice(0, 30)).join('；')}）：${ok ? `采用，能念 ${spokenStep(fixed)} 字，占位 ${spokenPlaceholders(fixed)} 处` : '不采用'}`);
      if (ok) text = fixed;
    } else log.push('事实检查：无');
    fs.writeFileSync(`${OUT}/${c.id}.终稿.md`, text, 'utf8');
    log.push(`终稿：能念 ${spokenStep(text)} 字（目标 ${t.lo}～${t.hi}），占位 ${spokenPlaceholders(text)} 处`);
    summary.push(log.join('\n'));
  }));
  fs.writeFileSync(`${OUT}/0-汇总.md`, summary.join('\n\n'), 'utf8');
  console.log(summary.join('\n\n'));
});
