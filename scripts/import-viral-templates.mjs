#!/usr/bin/env node
/**
 * 导入爆款母本到数据库
 *
 * 用法：node scripts/import-viral-templates.mjs
 */

import { createClient } from '@supabase/supabase-js';
import { SAMPLE_VIRAL_TEMPLATES } from '../lib/viral-templates.ts';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ 缺少 Supabase 配置');
  console.error('需要设置: NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  console.log('🚀 开始导入爆款母本...\n');

  // 转换数据格式
  const templates = SAMPLE_VIRAL_TEMPLATES.map((t, i) => ({
    id: `tpl_${Date.now()}_${i}`,
    type: t.type,
    title: t.title,
    industry: t.industry,
    likes: t.likes,
    comments: t.comments || null,
    elements: t.elements,
    hook: t.hook,
    opening: t.opening || null,
    account_type: t.accountType || null,
    stage: t.stage || null,
    platform: t.platform,
    collected_at: t.collectedAt,
    verified: t.verified,
    notes: t.notes || null,
  }));

  console.log(`📦 准备导入 ${templates.length} 条母本`);
  console.log(`   - 栏目型: ${templates.filter(t => t.type === 'column').length} 条`);
  console.log(`   - 事件型: ${templates.filter(t => t.type === 'event').length} 条`);
  console.log(`   - 标题型: ${templates.filter(t => t.type === 'title').length} 条\n`);

  // 插入数据
  const { data, error } = await supabase
    .from('viral_templates')
    .upsert(templates, { onConflict: 'id' })
    .select();

  if (error) {
    console.error('❌ 导入失败:', error.message);
    process.exit(1);
  }

  console.log(`✅ 成功导入 ${data.length} 条母本\n`);

  // 显示统计
  const { data: stats } = await supabase
    .from('viral_templates')
    .select('industry, type, verified')
    .order('likes', { ascending: false });

  if (stats) {
    const byIndustry = stats.reduce((acc, row) => {
      acc[row.industry] = (acc[row.industry] || 0) + 1;
      return acc;
    }, {});

    console.log('📊 统计信息:');
    console.log(`   总数: ${stats.length} 条`);
    console.log(`   已验证: ${stats.filter(s => s.verified).length} 条`);
    console.log(`   行业分布:`);
    Object.entries(byIndustry).forEach(([industry, count]) => {
      console.log(`     - ${industry}: ${count} 条`);
    });
  }

  console.log('\n✅ 导入完成！');
}

main().catch(console.error);
