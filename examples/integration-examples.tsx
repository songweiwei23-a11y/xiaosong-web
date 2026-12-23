/**
 * 集成示例 - 如何在现有页面中使用质量关卡、素材盘点和防重复机制
 *
 * 这个文件展示了如何在规划、方向、选题、脚本页面中集成新功能
 */

import { useState, useEffect, useMemo } from 'react';
import { useSupabaseClient, useUser } from '@supabase/auth-helpers-react';
import { notify } from '@/components/ui/feedback';

// 导入质量关卡
import {
  checkTopicQuality,
  checkScriptQuality,
  type QualityCheckResult,
} from '@/lib/quality-gates';

// 导入素材盘点
import {
  determineFallbackLevel,
  getFallbackHint,
  adjustGenerationStrategy,
  type MaterialStats,
} from '@/lib/material-fallback';

// 导入防重复
import {
  checkDuplication,
  calculateMaterialUsage,
  rotateTemplates,
  type ContentMemoryItem,
} from '@/lib/content-deduplication';

// 导入爆款母本
import {
  getTemplateRepository,
  formatTemplatesForPrompt,
  checkTemplateCopy,
} from '@/lib/viral-templates';

// 导入组件
import { MaterialInventoryPanel } from '@/components/workspace/MaterialInventoryPanel';

// =====================================================
// 示例 1: 选题页面集成
// =====================================================

export function TopicPageExample() {
  const user = useUser();
  const supabase = useSupabaseClient();

  // 状态
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);

  // 档案数据（从 Supabase 加载）
  const [profile, setProfile] = useState<any>(null);
  const [materials, setMaterials] = useState<MaterialStats>({
    people: {},
    goods: 0,
    places: 0,
    moments: 0,
    total: 0,
  });

  // 内容记忆（用于防重复）
  const [history, setHistory] = useState<ContentMemoryItem[]>([]);

  // 质量检查结果
  const [qualityResult, setQualityResult] = useState<QualityCheckResult | null>(null);

  // 计算素材状况
  const fallbackLevel = useMemo(() => determineFallbackLevel(materials), [materials]);
  const hint = useMemo(() => getFallbackHint(fallbackLevel, materials), [fallbackLevel, materials]);

  // 加载数据
  useEffect(() => {
    if (!user) return;

    // 加载档案
    loadProfile();

    // 加载内容记忆
    loadContentMemory();
  }, [user]);

  const loadProfile = async () => {
    // 实际实现：从 Supabase 加载档案
    // const { data } = await supabase.from('profiles').select('*').eq('user_id', user.id).single();
    // setProfile(data);
    // setMaterials(calculateMaterialStats(data));
  };

  const loadContentMemory = async () => {
    // 实际实现：从 Supabase 加载最近50条记录
    // const { data } = await supabase
    //   .from('content_memory')
    //   .select('*')
    //   .eq('user_id', user.id)
    //   .eq('type', 'topic')
    //   .order('created_at', { ascending: false })
    //   .limit(50);
    // setHistory(data || []);
  };

  // 质量检查
  const handleQualityCheck = () => {
    if (!title || !content) {
      notify.warning('请先输入标题和内容');
      return;
    }

    const result = checkTopicQuality({
      title,
      content,
      industry: profile?.industry || '餐饮',
      materials: {
        people: profile?.people || [],
        goods: profile?.goods || [],
        places: profile?.places || [],
        moments: profile?.moments || [],
      },
    });

    setQualityResult(result);

    if (result.passed) {
      notify.success(`质量检查通过 (${result.score}分)`);
    } else {
      notify.error(`质量检查不通过 (${result.score}分)`);
      // 显示问题和建议
      result.issues.forEach(issue => notify.warning(issue));
      result.suggestions.forEach(suggestion => notify.info(suggestion));
    }
  };

  // 重复检测
  const handleDuplicationCheck = () => {
    const dupResult = checkDuplication(
      {
        type: 'topic',
        content: title + '\n' + content,
        elements: extractElements(content),
      },
      history
    );

    if (dupResult.isDuplicate) {
      notify.warning(dupResult.suggestion || '内容可能重复');

      // 显示匹配项
      dupResult.matchedItems.forEach(match => {
        console.log(`与「${match.item.content}」相似度 ${(match.similarity * 100).toFixed(0)}%`);
        console.log(`原因：${match.reason}`);
      });
    } else {
      notify.success('内容未重复');
    }
  };

  // 生成选题（集成爆款母本）
  const handleGenerate = async () => {
    setLoading(true);

    try {
      // 1. 检查素材状况
      const strategy = adjustGenerationStrategy(fallbackLevel);
      if (!strategy.enableEventCards) {
        notify.warning('素材较少，建议先补充档案');
      }

      // 2. 获取爆款母本
      const repo = getTemplateRepository();
      const templates = repo.query({
        industry: profile?.industry || '餐饮',
        type: 'title',
        limit: 5,
      });

      // 3. 轮换母本（避免总用同一批）
      const rotated = rotateTemplates(templates, {
        topN: 30,
        limit: 5,
        usedIds: history.map(h => h.id),
        seed: Date.now().toString(),
      });

      // 4. 格式化为提示词
      const templatesPrompt = formatTemplatesForPrompt(rotated);

      // 5. 调用生成 API（实际实现）
      // const response = await fetch('/api/generate-topic', {
      //   method: 'POST',
      //   body: JSON.stringify({ templates: templatesPrompt, ... })
      // });

      // 6. 检查照搬
      const generated = '生成的标题...'; // 从 API 获取
      const copyCheck = checkTemplateCopy(generated, templates);
      if (copyCheck.copied) {
        notify.warning('检测到照搬母本，请修改');
      }

      // 7. 自动质量检查
      handleQualityCheck();

      // 8. 保存到内容记忆
      await saveToMemory({
        type: 'topic',
        content: title,
        elements: extractElements(content),
      });

      notify.success('生成成功');
    } catch (error) {
      notify.error('生成失败');
    } finally {
      setLoading(false);
    }
  };

  // 保存到内容记忆
  const saveToMemory = async (item: Partial<ContentMemoryItem>) => {
    // 实际实现：保存到 Supabase
    // await supabase.from('content_memory').insert({
    //   ...item,
    //   user_id: user.id,
    //   profile_id: profile.id,
    // });

    // 记录素材使用
    // if (item.materials) {
    //   for (const person of item.materials.people || []) {
    //     await supabase.rpc('record_material_usage', {
    //       p_user_id: user.id,
    //       p_profile_id: profile.id,
    //       p_material_type: 'people',
    //       p_material_name: person,
    //     });
    //   }
    //   // goods, places 同理
    // }
  };

  return (
    <div className="space-y-6">
      {/* 素材库面板 */}
      <MaterialInventoryPanel
        stats={materials}
        profileId={profile?.id}
        defaultExpanded={fallbackLevel === 'minimal'}
      />

      {/* 素材状况提示 */}
      {hint.suggestions.length > 0 && (
        <div className="p-4 bg-yellow-50 rounded-lg">
          <div className="text-sm text-yellow-800">{hint.message}</div>
          <ul className="mt-2 text-sm text-yellow-700 space-y-1">
            {hint.suggestions.slice(0, 3).map((suggestion, i) => (
              <li key={i}>• {suggestion}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 输入区域 */}
      <div className="space-y-4">
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="标题"
          className="w-full px-4 py-2 border rounded"
        />

        <textarea
          value={content}
          onChange={e => setContent(e.target.value)}
          placeholder="内容"
          rows={6}
          className="w-full px-4 py-2 border rounded"
        />
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-2">
        <button
          onClick={handleGenerate}
          disabled={loading}
          className="px-4 py-2 bg-primary text-white rounded"
        >
          {loading ? '生成中...' : '生成选题'}
        </button>

        <button
          onClick={handleQualityCheck}
          className="px-4 py-2 border rounded"
        >
          质量检查
        </button>

        <button
          onClick={handleDuplicationCheck}
          className="px-4 py-2 border rounded"
        >
          重复检测
        </button>
      </div>

      {/* 质量检查结果 */}
      {qualityResult && (
        <div className="p-4 border rounded space-y-3">
          <div className="flex items-center gap-2">
            <span className="font-medium">质量检查结果</span>
            <span
              className={`px-2 py-1 rounded text-sm ${
                qualityResult.passed ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
              }`}
            >
              {qualityResult.passed ? '✅ 通过' : '❌ 不通过'} ({qualityResult.score}分)
            </span>
          </div>

          {/* 各项检查详情 */}
          <div className="space-y-2">
            {qualityResult.checks.map((check, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span>{check.passed ? '✅' : '❌'}</span>
                <span>{check.name}</span>
                <span className="text-muted-foreground">({check.score}分)</span>
                {check.reason && <span className="text-red-600">- {check.reason}</span>}
              </div>
            ))}
          </div>

          {/* 修改建议 */}
          {qualityResult.suggestions.length > 0 && (
            <div className="pt-3 border-t space-y-1">
              <div className="text-sm font-medium">修改建议：</div>
              {qualityResult.suggestions.map((suggestion, i) => (
                <div key={i} className="text-sm text-muted-foreground">
                  💡 {suggestion}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =====================================================
// 示例 2: 规划页面集成
// =====================================================

export function PlanningPageExample() {
  // 类似的集成方式，主要差异：
  // 1. 使用栏目型母本（type: 'column'）
  // 2. 重复检测针对栏目名
  // 3. 素材使用统计用于排序素材

  // 获取最少使用的素材
  const getLeastUsedMaterials = async () => {
    // 实际实现：调用 Supabase 函数
    // const { data } = await supabase.rpc('get_least_used_materials', {
    //   p_user_id: user.id,
    //   p_profile_id: profile.id,
    //   p_material_type: 'goods',
    //   p_limit: 10,
    // });
    // return data;
  };

  return <div>规划页面集成示例...</div>;
}

// =====================================================
// 辅助函数
// =====================================================

// 从内容中提取爆款元素（简化版）
function extractElements(content: string): string[] {
  const elements: string[] = [];
  if (/元|块|钱|价格|便宜/.test(content)) elements.push('成本');
  if (/工地|学生|老人/.test(content)) elements.push('人群');
  if (/没想到|居然|竟然|却|反而/.test(content)) elements.push('反差');
  // ... 其他元素检测
  return elements;
}

// 计算素材统计（简化版）
function calculateMaterialStats(profile: any): MaterialStats {
  return {
    people: profile?.people_stats || {},
    goods: profile?.goods?.length || 0,
    places: profile?.places?.length || 0,
    moments: profile?.moments?.length || 0,
    total: (profile?.people_stats ? Object.values(profile.people_stats).reduce((a: any, b: any) => a + b, 0) : 0) +
      (profile?.goods?.length || 0) +
      (profile?.places?.length || 0) +
      (profile?.moments?.length || 0),
  };
}
