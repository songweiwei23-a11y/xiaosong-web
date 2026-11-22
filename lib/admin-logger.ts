import { getServiceSupabase } from '@/lib/admin-auth';

/**
 * 管理员操作留痕。
 *
 * 【改造前这个函数什么也没做】它只 console.log 一行然后返回 success，
 * 从不写数据库。而生产构建配置了 removeConsole，连那一行日志也会被删掉。
 * 也就是说：审核订单、改用户套餐、封禁用户、授权管理员——
 * 这些涉及钱和权限的动作，线上没有留下任何记录。
 *
 * admin_logs 表是存在的（里面还躺着一条 2026-08 的历史记录，
 * 说明早先某个版本是真写过的，后来这个函数被改坏了）。
 *
 * 写入失败一律吞掉：留痕是附加动作，不该因为它让审核本身失败。
 * 但失败要 console.error——线上保留了 error 级别。
 */

export enum AdminActions {
  UPDATE_USER_MEMBERSHIP = 'update_user_membership',
  UPDATE_USER_QUOTA = 'update_user_quota',
  RESET_USER_QUOTA = 'reset_user_quota',
  BAN_USER = 'ban_user',
  UNBAN_USER = 'unban_user',
  RESET_USER_PASSWORD = 'reset_user_password',
  DELETE_CONTENT = 'delete_content',
  UPDATE_SYSTEM_SETTINGS = 'update_system_settings',
  UPDATE_SETTINGS = 'update_settings',
  APPROVE_ORDER = 'approve_order',
  REJECT_ORDER = 'reject_order',
  CLAIM_ORDER = 'claim_order',
  DELETE_SETTING = 'delete_setting',
  RESET_SUBSCRIPTION_QUOTA = 'reset_subscription_quota',
  CHANGE_USER_PLAN = 'change_user_plan',
  GRANT_ADMIN = 'grant_admin',
  REVOKE_ADMIN = 'revoke_admin',
  GENERATE_INVITATIONS = 'generate_invitations',
  REVOKE_INVITATION = 'revoke_invitation',
  CREATE_AGENT = 'create_agent',
  SET_AGENT_STATUS = 'set_agent_status',
  SET_AGENT_RATE = 'set_agent_rate',
  SETTLE_AGENTS = 'settle_agents',
  DELETE_USER = 'delete_user',
  EXTEND_MEMBERSHIP = 'extend_membership',
  TOGGLE_PAYMENT_QRCODE = 'toggle_payment_qrcode',
  UPDATE_SEARCH_KEY = 'update_search_key',
  CREATE_GATE_TICKET = 'create_gate_ticket',
  REVOKE_GATE_TICKET = 'revoke_gate_ticket',
  SCRAP_GATE_TICKET = 'scrap_gate_ticket',
  UPDATE_GATE_SETTING = 'update_gate_setting',
  GATE_ADMIN_LOGIN = 'gate_admin_login',
  EXPORT_DATA = 'export_data',
  VIEW_USER_CONTENT = 'view_user_content',
}

/**
 * 操作日志页上显示的中文名。
 *
 * 紧挨着枚举放：以后加了新动作忘了配中文，tests/admin-logs.test.ts 会红，
 * 而不是在日志页上冒出一串 reset_user_password 这样的英文代码。
 */
export const ACTION_LABELS: Record<string, string> = {
  [AdminActions.UPDATE_USER_MEMBERSHIP]: '修改会员',
  [AdminActions.UPDATE_USER_QUOTA]: '修改额度',
  [AdminActions.RESET_USER_QUOTA]: '重置额度',
  [AdminActions.BAN_USER]: '封禁用户',
  [AdminActions.UNBAN_USER]: '解封用户',
  [AdminActions.RESET_USER_PASSWORD]: '重置密码',
  [AdminActions.DELETE_CONTENT]: '删除内容',
  [AdminActions.UPDATE_SYSTEM_SETTINGS]: '修改系统设置',
  [AdminActions.UPDATE_SETTINGS]: '修改设置',
  [AdminActions.APPROVE_ORDER]: '通过订单',
  [AdminActions.REJECT_ORDER]: '驳回订单',
  [AdminActions.CLAIM_ORDER]: '认领订单',
  [AdminActions.DELETE_SETTING]: '删除设置',
  [AdminActions.RESET_SUBSCRIPTION_QUOTA]: '重置订阅额度',
  [AdminActions.CHANGE_USER_PLAN]: '更换套餐',
  [AdminActions.GRANT_ADMIN]: '授予管理员',
  [AdminActions.REVOKE_ADMIN]: '撤销管理员',
  [AdminActions.GENERATE_INVITATIONS]: '生成邀请码',
  [AdminActions.REVOKE_INVITATION]: '作废邀请码',
  [AdminActions.CREATE_AGENT]: '开通代理',
  [AdminActions.SET_AGENT_STATUS]: '停用或启用代理',
  [AdminActions.SET_AGENT_RATE]: '修改代理统一费率',
  [AdminActions.SETTLE_AGENTS]: '结算代理分成',
  [AdminActions.DELETE_USER]: '删除用户',
  [AdminActions.EXTEND_MEMBERSHIP]: '延长会员',
  [AdminActions.TOGGLE_PAYMENT_QRCODE]: '启用或停用收款码',
  [AdminActions.UPDATE_SEARCH_KEY]: '更换联网搜索密钥',
  [AdminActions.CREATE_GATE_TICKET]: '生成首页门票',
  [AdminActions.REVOKE_GATE_TICKET]: '撤销首页门票',
  [AdminActions.SCRAP_GATE_TICKET]: '报废首页门票',
  [AdminActions.UPDATE_GATE_SETTING]: '开启或关闭首页拦截',
  [AdminActions.GATE_ADMIN_LOGIN]: '首页应急登录（管理员）',
  [AdminActions.EXPORT_DATA]: '导出数据',
  [AdminActions.VIEW_USER_CONTENT]: '查看用户内容',
};

/**
 * 这些动作碰的是钱或权限，日志页上要标出来。
 * 被人动了手脚时，最先要看的就是这几类。
 */
export const SENSITIVE_ACTIONS = new Set<string>([
  AdminActions.APPROVE_ORDER,
  AdminActions.CHANGE_USER_PLAN,
  AdminActions.UPDATE_USER_MEMBERSHIP,
  AdminActions.GRANT_ADMIN,
  AdminActions.REVOKE_ADMIN,
  AdminActions.RESET_USER_PASSWORD,
  AdminActions.DELETE_USER,
  AdminActions.EXTEND_MEMBERSHIP,
  AdminActions.TOGGLE_PAYMENT_QRCODE,
  AdminActions.UPDATE_SEARCH_KEY,
  AdminActions.CREATE_GATE_TICKET,
  AdminActions.REVOKE_GATE_TICKET,
  AdminActions.SCRAP_GATE_TICKET,
  AdminActions.UPDATE_GATE_SETTING,
  AdminActions.GATE_ADMIN_LOGIN,
  AdminActions.EXPORT_DATA,
  AdminActions.VIEW_USER_CONTENT,
]);

/**
 * 一条日志"动的是谁"。
 *
 * 写日志的两种调用方式把目标用户放在了不同地方：
 *   - 用户管理页用位置参数，放在 details.targetUserId
 *   - 权限、订阅那几处用对象参数，放在 target_id（target_type 为 user / subscription）
 *   - 订单审核的 target_id 是订单号，用户要再反查订单——这里返回 null，
 *     由调用方按订单号批量去查
 * 读的时候只看其中一处，另外两类日志的"对象"就是空的。
 */
export function logTargetUserId(row: {
  target_type?: string | null;
  target_id?: string | null;
  details?: unknown;
}): string | null {
  const d = row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : {};
  if (typeof d.targetUserId === 'string' && d.targetUserId) return d.targetUserId;
  if ((row.target_type === 'user' || row.target_type === 'subscription') && row.target_id) {
    return row.target_id;
  }
  return null;
}

interface LogOptions {
  admin_id: string;
  action: AdminActions | string;
  target_type?: string;
  target_id?: string;
  details?: Record<string, unknown>;
  [key: string]: unknown;
}

export async function logAdminAction(
  adminIdOrOptions: string | LogOptions,
  action?: AdminActions | string,
  details?: Record<string, unknown>
) {
  try {
    let adminId: string;
    let actionType: string;
    let targetType: string | undefined;
    let targetId: string | undefined;
    let actionDetails: Record<string, unknown>;

    if (typeof adminIdOrOptions === 'object') {
      adminId = adminIdOrOptions.admin_id;
      actionType = String(adminIdOrOptions.action);
      targetType = adminIdOrOptions.target_type;
      targetId = adminIdOrOptions.target_id;
      // 调用方有时把细节平铺在顶层，有时放在 details 里，两种都收
      const rest = { ...adminIdOrOptions } as Record<string, unknown>;
      delete rest.admin_id;
      delete rest.action;
      delete rest.target_type;
      delete rest.target_id;
      delete rest.details;
      actionDetails = { ...(adminIdOrOptions.details ?? {}), ...rest };
    } else {
      adminId = adminIdOrOptions;
      actionType = String(action ?? 'unknown');
      actionDetails = details ?? {};
    }

    if (!adminId) {
      console.error('[admin-logger] 缺少 admin_id，本次操作未留痕:', actionType);
      return { success: false };
    }

    const supabase = getServiceSupabase();
    const { error } = await supabase.from('admin_logs').insert({
      admin_id: adminId,
      action: actionType,
      target_type: targetType ?? null,
      target_id: targetId ?? null,
      // 表里 details 是 jsonb，直接给对象，不要先 JSON.stringify 成字符串
      details: actionDetails,
    });

    if (error) {
      console.error('[admin-logger] 写入失败:', error.message, { action: actionType });
      return { success: false, error };
    }

    return { success: true };
  } catch (error) {
    console.error('[admin-logger] 异常:', error);
    return { success: false, error };
  }
}
