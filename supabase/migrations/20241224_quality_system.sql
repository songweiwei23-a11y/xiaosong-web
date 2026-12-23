/**
 * 数据持久化方案 - Supabase 表设计
 *
 * 用于存储内容记忆、素材使用统计、爆款母本等数据
 */

-- =====================================================
-- 1. 爆款母本库表
-- =====================================================

CREATE TABLE IF NOT EXISTS viral_templates (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('column', 'event', 'title')),
  title TEXT NOT NULL,
  industry TEXT NOT NULL,
  likes NUMERIC NOT NULL,
  comments INTEGER,
  elements TEXT[] NOT NULL,
  hook TEXT NOT NULL,
  opening TEXT,
  account_type TEXT CHECK (account_type IN ('personal', 'business')),
  stage TEXT CHECK (stage IN ('new', 'growing', 'mature')),
  platform TEXT NOT NULL CHECK (platform IN ('douyin', 'xiaohongshu', 'kuaishou')),
  collected_at TIMESTAMPTZ NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 索引
CREATE INDEX idx_viral_templates_industry ON viral_templates(industry);
CREATE INDEX idx_viral_templates_type ON viral_templates(type);
CREATE INDEX idx_viral_templates_likes ON viral_templates(likes DESC);
CREATE INDEX idx_viral_templates_verified ON viral_templates(verified);
CREATE INDEX idx_viral_templates_elements ON viral_templates USING GIN(elements);

-- RLS 策略（所有用户可读，只有管理员可写）
ALTER TABLE viral_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "所有人可读爆款母本"
  ON viral_templates FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "管理员可写爆款母本"
  ON viral_templates FOR ALL
  TO authenticated
  USING (auth.jwt() ->> 'role' = 'admin')
  WITH CHECK (auth.jwt() ->> 'role' = 'admin');

-- 更新时间触发器
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_viral_templates_updated_at
  BEFORE UPDATE ON viral_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- 2. 内容记忆表
-- =====================================================

CREATE TABLE IF NOT EXISTS content_memory (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('column', 'direction', 'topic', 'script')),
  content TEXT NOT NULL,
  elements TEXT[] NOT NULL,
  hook TEXT,
  materials JSONB,
  structure TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 索引
CREATE INDEX idx_content_memory_user_id ON content_memory(user_id);
CREATE INDEX idx_content_memory_profile_id ON content_memory(profile_id);
CREATE INDEX idx_content_memory_type ON content_memory(type);
CREATE INDEX idx_content_memory_created_at ON content_memory(created_at DESC);
CREATE INDEX idx_content_memory_elements ON content_memory USING GIN(elements);

-- RLS 策略（用户只能访问自己的记录）
ALTER TABLE content_memory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "用户只能查看自己的内容记忆"
  ON content_memory FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "用户只能创建自己的内容记忆"
  ON content_memory FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "用户只能删除自己的内容记忆"
  ON content_memory FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- =====================================================
-- 3. 素材使用统计表
-- =====================================================

CREATE TABLE IF NOT EXISTS material_usage_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  material_type TEXT NOT NULL CHECK (material_type IN ('people', 'goods', 'places')),
  material_name TEXT NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, profile_id, material_type, material_name)
);

-- 索引
CREATE INDEX idx_material_usage_user_id ON material_usage_stats(user_id);
CREATE INDEX idx_material_usage_profile_id ON material_usage_stats(profile_id);
CREATE INDEX idx_material_usage_type ON material_usage_stats(material_type);
CREATE INDEX idx_material_usage_count ON material_usage_stats(usage_count ASC);
CREATE INDEX idx_material_usage_last_used ON material_usage_stats(last_used_at DESC);

-- RLS 策略
ALTER TABLE material_usage_stats ENABLE ROW LEVEL SECURITY;

CREATE POLICY "用户只能查看自己的素材统计"
  ON material_usage_stats FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "用户只能更新自己的素材统计"
  ON material_usage_stats FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 更新时间触发器
CREATE TRIGGER update_material_usage_stats_updated_at
  BEFORE UPDATE ON material_usage_stats
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- 4. 质量检查记录表（可选，用于分析）
-- =====================================================

CREATE TABLE IF NOT EXISTS quality_check_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('topic', 'script')),
  content_id TEXT,
  passed BOOLEAN NOT NULL,
  score INTEGER NOT NULL,
  checks JSONB NOT NULL,
  issues TEXT[],
  suggestions TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 索引
CREATE INDEX idx_quality_check_logs_user_id ON quality_check_logs(user_id);
CREATE INDEX idx_quality_check_logs_created_at ON quality_check_logs(created_at DESC);
CREATE INDEX idx_quality_check_logs_passed ON quality_check_logs(passed);
CREATE INDEX idx_quality_check_logs_score ON quality_check_logs(score);

-- RLS 策略
ALTER TABLE quality_check_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "用户只能查看自己的质量检查记录"
  ON quality_check_logs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "用户只能创建自己的质量检查记录"
  ON quality_check_logs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- =====================================================
-- 5. 便捷视图
-- =====================================================

-- 素材使用统计视图（按使用次数升序，少用的在前）
CREATE OR REPLACE VIEW v_material_usage_ranked AS
SELECT
  user_id,
  profile_id,
  material_type,
  material_name,
  usage_count,
  last_used_at,
  RANK() OVER (
    PARTITION BY user_id, profile_id, material_type
    ORDER BY usage_count ASC, last_used_at ASC
  ) as rank
FROM material_usage_stats
ORDER BY user_id, profile_id, material_type, usage_count ASC;

-- 最近内容记忆视图
CREATE OR REPLACE VIEW v_recent_content_memory AS
SELECT
  id,
  user_id,
  profile_id,
  type,
  content,
  elements,
  hook,
  materials,
  created_at
FROM content_memory
ORDER BY created_at DESC
LIMIT 100;

-- 爆款母本推荐视图
CREATE OR REPLACE VIEW v_viral_templates_recommended AS
SELECT
  id,
  type,
  title,
  industry,
  likes,
  elements,
  hook,
  opening,
  platform,
  collected_at,
  verified
FROM viral_templates
WHERE verified = true
ORDER BY likes DESC, collected_at DESC;

-- =====================================================
-- 6. 存储函数
-- =====================================================

-- 记录素材使用（插入或更新）
CREATE OR REPLACE FUNCTION record_material_usage(
  p_user_id UUID,
  p_profile_id UUID,
  p_material_type TEXT,
  p_material_name TEXT
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO material_usage_stats (
    user_id,
    profile_id,
    material_type,
    material_name,
    usage_count,
    last_used_at
  ) VALUES (
    p_user_id,
    p_profile_id,
    p_material_type,
    p_material_name,
    1,
    NOW()
  )
  ON CONFLICT (user_id, profile_id, material_type, material_name)
  DO UPDATE SET
    usage_count = material_usage_stats.usage_count + 1,
    last_used_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 获取最少使用的素材（前N个）
CREATE OR REPLACE FUNCTION get_least_used_materials(
  p_user_id UUID,
  p_profile_id UUID,
  p_material_type TEXT,
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  material_name TEXT,
  usage_count INTEGER,
  last_used_at TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    m.material_name,
    m.usage_count,
    m.last_used_at
  FROM material_usage_stats m
  WHERE
    m.user_id = p_user_id
    AND (p_profile_id IS NULL OR m.profile_id = p_profile_id)
    AND m.material_type = p_material_type
  ORDER BY m.usage_count ASC, m.last_used_at ASC
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 检查内容重复
CREATE OR REPLACE FUNCTION check_content_duplication(
  p_user_id UUID,
  p_profile_id UUID,
  p_type TEXT,
  p_content TEXT,
  p_elements TEXT[],
  p_threshold NUMERIC DEFAULT 0.7,
  p_check_recent_n INTEGER DEFAULT 50
)
RETURNS TABLE (
  is_duplicate BOOLEAN,
  matched_id TEXT,
  matched_content TEXT,
  similarity NUMERIC
) AS $$
BEGIN
  -- 简化版：只检查元素组合相同且内容相似
  RETURN QUERY
  SELECT
    true as is_duplicate,
    cm.id as matched_id,
    cm.content as matched_content,
    0.8 as similarity
  FROM content_memory cm
  WHERE
    cm.user_id = p_user_id
    AND (p_profile_id IS NULL OR cm.profile_id = p_profile_id)
    AND cm.type = p_type
    AND cm.elements && p_elements  -- 元素有交集
    AND similarity(cm.content, p_content) > p_threshold  -- 需要安装 pg_trgm 扩展
  ORDER BY cm.created_at DESC
  LIMIT 3;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 7. 初始数据迁移
-- =====================================================

-- 迁移示例爆款母本（从 lib/viral-templates.ts）
-- 实际使用时需要通过脚本导入

COMMENT ON TABLE viral_templates IS '爆款母本库：存储真实爆款视频的标题、数据、元素标注';
COMMENT ON TABLE content_memory IS '内容记忆：记录用户生成过的内容，用于防重复';
COMMENT ON TABLE material_usage_stats IS '素材使用统计：追踪素材使用频率，优先推荐冷门素材';
COMMENT ON TABLE quality_check_logs IS '质量检查记录：记录质量检查结果，用于分析和优化';
