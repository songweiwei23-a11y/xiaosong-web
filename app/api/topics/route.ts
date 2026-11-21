import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { historyProfileFilter } from '@/lib/profile-history'
import { getServiceSupabase } from '@/lib/admin-auth'
import { removeTopicSection, deletedTopicsOf, splitTopicSections } from '@/lib/topic-library'
import { readJsonBody } from '@/lib/read-body'
import { assessTopicBatch, topicQualityContract, stripTopicQualityMetadata } from '@/lib/topic-quality'
import { PROFILE_UUID } from '@/lib/profile-history'

export const dynamic = 'force-dynamic'

async function getSupabaseClient() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options)
          })
        },
      },
    }
  )
}

export async function GET(request: Request) {
  try {
    const supabase = await getSupabaseClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user) {
      return NextResponse.json({ error: '未授权' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const historyId = searchParams.get('historyId')
    if (historyId) {
      const { data: historyRow, error: historyError } = await supabase.from('script_history').select('id').eq('id', historyId).eq('user_id', user.id).eq('task_type', '选题策划').maybeSingle()
      if (historyError) throw historyError
      if (!historyRow) return NextResponse.json({ error: '选题批次不存在或无权读取' }, { status: 404 })
      const db = getServiceSupabase()
      const { data: items, error: itemError } = await db.from('topic_instances')
        .select('id,history_id,candidate_id,ordinal,title,status,profile_id,quality')
        .eq('history_id', historyId).eq('user_id', user.id).order('ordinal')
      if (itemError) {
        if (/topic_instances|schema cache|does not exist/i.test(itemError.message)) return NextResponse.json({ topicInstances: [], migrationPending: true })
        throw itemError
      }
      return NextResponse.json({ topicInstances: items ?? [] }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    let profileFilter: string | null
    try { profileFilter = historyProfileFilter(new URL(request.url).searchParams.get('profileId')) }
    catch { return NextResponse.json({ error: '档案编号不正确' }, { status: 400 }) }
    let query = supabase
      .from('script_history')
      .select('*')
      .eq('user_id', user.id)
      .eq('task_type', '选题策划')
      .order('created_at', { ascending: false })
    if (profileFilter) query = query.or(profileFilter)
    const { data, error } = await query

    if (error) throw error

    // 历史正文始终返回干净 Markdown；旧批次留下的内部质量注释不能再次流向页面、复制或交接。
    return NextResponse.json((data || []).map((item) => ({ ...item, result: typeof item.result === 'string' ? stripTopicQualityMetadata(item.result) : item.result })))
  } catch (error) {
    console.error('获取选题历史失败:', error)
    return NextResponse.json({ error: '获取失败' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await getSupabaseClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: '未授权' }, { status: 401 })

    const body = await readJsonBody(request)
    const { input_data } = body
    const result = typeof body.result === 'string' ? body.result : ''
    if (!result.trim()) return NextResponse.json({ error: '选题正文不能为空' }, { status: 400 })
    const visibleResult = result
    const persistedResult = visibleResult

    const profileId = typeof input_data?.profile_id === 'string' && PROFILE_UUID.test(input_data.profile_id) ? input_data.profile_id : null
    if (profileId) {
      const { data: owned, error: profileError } = await supabase.from('user_profiles').select('id').eq('id', profileId).eq('user_id', user.id).maybeSingle()
      if (profileError || !owned) return NextResponse.json({ error: '档案不属于当前用户' }, { status: 403 })
    }

    const { data: history, error } = await supabase
      .from('script_history')
      .insert({ user_id: user.id, task_type: '选题策划', input_data, result: persistedResult })
      .select()
      .single()
    if (error) throw error

    // 选题批次已持久化后再写逐条实例，迁移尚未部署时兼容旧保存流程；不猜测旧记录质量。
    const db = getServiceSupabase()
    const assessments = assessTopicBatch(persistedResult)
    const instances = splitTopicSections(persistedResult).flatMap((section, index) => {
      const quality = assessments[index]?.contract ?? topicQualityContract(section)
      if (!quality) return []
      const candidateId = quality.candidateId || `topic-${index + 1}-${section.title.slice(0, 48)}`
      return [{
        history_id: history.id,
        user_id: user.id,
        profile_id: profileId,
        candidate_id: candidateId,
        ordinal: index + 1,
        title: section.title,
        body: section.body,
        status: assessments[index]?.level ?? 'needs_confirmation',
        quality: { ...quality, level: assessments[index]?.level ?? 'needs_confirmation', issues: assessments[index]?.issues ?? [] },
        quality_schema_version: 1,
      }]
    })
    if (instances.length) {
      const { error: itemError } = await db.from('topic_instances').upsert(instances, { onConflict: 'history_id,candidate_id' })
      if (itemError && !/topic_instances|schema cache|does not exist/i.test(itemError.message)) {
        console.error('[topics] 逐题质量记录写入失败:', itemError.message)
      }
    }
    let topicInstanceIds: Record<string, string> = {}
    try {
      const { data: savedInstances } = await db.from('topic_instances').select('id,candidate_id').eq('history_id', history.id).eq('user_id', user.id)
      topicInstanceIds = Object.fromEntries(splitTopicSections(persistedResult).flatMap((section, index) => {
        const candidateId = assessments[index]?.contract.candidateId || `topic-${index + 1}-${section.title.slice(0, 48)}`
        const instance = savedInstances?.find((item: { id: string; candidate_id: string }) => item.candidate_id === candidateId)
        return instance ? [[section.title, instance.id]] : []
      }))
    } catch {
      // 迁移尚未启用时保留候选契约和批次 ID，具体实例 UUID 不可用。
    }
    return NextResponse.json({ ...history, result: persistedResult, topicInstanceIds, topicQuality: { total: assessments.length, accepted: assessments.filter(x => x.level === 'accepted').length, needsConfirmation: assessments.filter(x => x.level === 'needs_confirmation').length, blocked: assessments.filter(x => x.level === 'blocked').length } })
  } catch (error) {
    console.error('保存选题失败:', error)
    return NextResponse.json({ error: '保存失败' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await getSupabaseClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user) {
      return NextResponse.json({ error: '未授权' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const topic = searchParams.get('topic')

    /*
     * 删一条选题（不是删整批）。
     *
     * 同一条可能在好几批里都出现过——撞车的那几条就是这样。只从一批里删，
     * 它会从别的批次"复活"回选题库。所以按指纹在这个账号所有批次里一起删。
     *
     * 删掉的标题记进那一批的 input_data.deletedTopics：删掉多半是因为不喜欢，
     * 生成新选题时它照样算"已经出过"，不能让 AI 再推回来。
     * 用 service_role 写：这张表的行级更新权限开没开不确定，显式按本人过滤。
     */
    if (topic) {
      const db = getServiceSupabase()
      const { data: batches, error: readError } = await db
        .from('script_history')
        .select('id, result, input_data')
        .eq('user_id', user.id)
        .eq('task_type', '选题策划')
      if (readError) throw readError

      let removed = 0
      for (const b of batches ?? []) {
        const r = removeTopicSection(b.result || '', topic)
        if (r.removed.length === 0) continue
        const input = b.input_data && typeof b.input_data === 'object' ? b.input_data : {}
        const deletedTopics = Array.from(new Set([...deletedTopicsOf(input), ...r.removed]))
        const { error: upError } = await db
          .from('script_history')
          .update({ result: r.markdown, input_data: { ...input, deletedTopics } })
          .eq('id', b.id)
          .eq('user_id', user.id)
        if (upError) throw upError
        const removedKeys = new Set(r.removed.map((title) => title.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()))
        try {
          const { data: instances } = await db.from('topic_instances').select('id,title').eq('history_id', b.id).eq('user_id', user.id)
          const ids = (instances ?? []).filter((instance: { id: string; title: string }) => removedKeys.has(instance.title.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase())).map((instance: { id: string }) => instance.id)
          if (ids.length) await db.from('topic_instances').update({ status: 'deleted', updated_at: new Date().toISOString() }).in('id', ids).eq('user_id', user.id)
        } catch {
          // 旧部署尚无逐题实例表：历史正文删除仍已完成。
        }
        removed += r.removed.length
      }
      if (removed === 0) return NextResponse.json({ error: '没找到这条选题' }, { status: 404 })
      return NextResponse.json({ success: true, removed })
    }

    if (!id) {
      return NextResponse.json({ error: '缺少 id' }, { status: 400 })
    }

    const { error } = await supabase
      .from('script_history')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)

    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('删除选题失败:', error)
    return NextResponse.json({ error: '删除失败' }, { status: 500 })
  }
}
