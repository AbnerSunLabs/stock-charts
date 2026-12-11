'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type AnimationEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { Spin, Result, Button, App, Space } from 'antd';
import type { User } from '@supabase/supabase-js';
import { checkFamilyAccess, signOut } from '@/lib/supabase/auth';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { FamilyShellTopbar } from '@/components/family/family-shell-topbar';
import { LoginModal } from './login-modal';
import { UserMenu } from './user-menu';

export interface AuthGateProps {
  children: ReactNode;
  /** 未登录时 OAuth 回跳路径（子路由切换时同步触发重新核验） */
  redirectPath: string;
}

type GateStatus = 'loading' | 'need_login' | 'denied' | 'check_failed' | 'allowed';

type GateState =
  | { status: 'loading' }
  | { status: 'need_login' }
  | { status: 'denied' }
  | { status: 'check_failed' }
  | { status: 'allowed'; user: User; verifiedPath: string };

/** 门禁访问判定结果（refresh 内部流转使用） */
type AccessOutcome =
  | { kind: 'need_login' }
  | { kind: 'denied' }
  | { kind: 'check_failed' }
  | { kind: 'allowed'; user: User };

/** 拉取并判定门禁结果；无权限时顺带登出，若请求已过期则不产生副作用 */
async function resolveAccessOutcome(
  onWarn: (text: string) => void,
  isStale: () => boolean,
  runInternalSignOut: () => Promise<void>
): Promise<AccessOutcome | null> {
  const result = await checkFamilyAccess();
  if (isStale()) return null;
  // 校验请求失败（含会话查询失败）必须先于未登录分流：此时 session 可能为空，
  // 误判成 need_login/denied 会引导重新登录甚至登出；保留会话交给用户重试
  if (result.reason === 'error') return { kind: 'check_failed' };
  if (!result.session) return { kind: 'need_login' };
  if (!result.allowed) {
    onWarn('当前 GitHub 账号无家庭财务访问权限');
    await runInternalSignOut();
    return { kind: 'denied' };
  }
  return { kind: 'allowed', user: result.user! };
}

/**
 * 状态变化：loading 核验占位。antd5 独立 Spin 不渲染 tip，必须嵌套子容器；
 * 外壳保持 min-h 等高占位，核验放行后内容淡入覆盖，避免整页替换塌缩。
 */
function LoadingGateView() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center py-16">
      <Spin size="large" tip="正在核验登录状态…">
        <div className="h-24 w-72" aria-hidden />
      </Spin>
    </div>
  );
}

/** denied / need_login 视图：Result 提示 + 登录弹窗（与其它状态的切换由外层交叉淡切承担） */
function GateResultView({
  denied,
  loginOpen,
  onLoginOpenChange,
  redirectPath,
}: {
  denied: boolean;
  loginOpen: boolean;
  onLoginOpenChange: (open: boolean) => void;
  redirectPath: string;
}) {
  return (
    <>
      <Result
        status={denied ? '403' : 'info'}
        title={denied ? '无访问权限' : '需要登录'}
        subTitle={denied ? '请使用已加入白名单的 GitHub 账号登录。' : '家庭财务仅对授权账号开放。'}
        extra={
          <Space wrap>
            <Link href="/">
              <Button>返回首页</Button>
            </Link>
            <Button type="primary" onClick={() => onLoginOpenChange(true)}>
              {denied ? '重新登录' : '使用 GitHub 登录'}
            </Button>
          </Space>
        }
      />
      <LoginModal
        open={loginOpen}
        onClose={() => onLoginOpenChange(false)}
        redirectTo={redirectPath}
      />
    </>
  );
}

/** check_failed 视图：校验请求本身失败（网络/服务），保留会话只给重试，不弹登录窗 */
function CheckFailedGateView({ onRetry }: { onRetry: () => void }) {
  return (
    <Result
      status="warning"
      title="暂时无法验证家庭财务权限"
      subTitle="网络或服务暂时不可用，你的登录状态未受影响。"
      extra={
        <Space wrap>
          <Link href="/">
            <Button>返回首页</Button>
          </Link>
          <Button type="primary" onClick={onRetry}>
            重试
          </Button>
        </Space>
      }
    />
  );
}

/** allowed 视图：门禁放行后的统一顶栏与正文（入场由外层交叉淡切的淡入上移承担） */
function AllowedGateView({
  user,
  currentPath,
  onSignedOut,
  children,
}: {
  user: User;
  currentPath: string;
  onSignedOut: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <FamilyShellTopbar
        currentPath={currentPath}
        rightSlot={<UserMenu user={user} onSignedOut={onSignedOut} />}
      />
      {children}
    </div>
  );
}

/** 交叉淡切层：id 唯一标识（同一状态可能短时间内反复出现，不能拿状态名当 key） */
interface GateLayer {
  id: number;
  key: GateStatus;
  node: ReactNode;
  leaving: boolean;
}

/** 退场兜底卸载时限：exit-small(140ms) + 充分余量，覆盖 animationend 缺席的最坏情况 */
const GATE_EXIT_FALLBACK_MS = 320;

/**
 * 状态变化：门禁各状态视图（loading/need_login/denied/check_failed/allowed）切换时交叉淡切——
 * 新层 small 档（180ms）淡入上移，旧层走独立的 viewFadeOut（exit-small 档）淡出下移，
 * 退场短于进场；不同名 keyframe 保证切换时动画必然重新开始。
 * 双层叠放在同一 grid 单元互不推挤；时长曲线全走 token，reduced-motion 下
 * 全局兜底把动画压至 0.01ms，animationend 立即触发并卸载，直接到终态。
 */
function GateCrossFade({ layerKey, children }: { layerKey: GateStatus; children: ReactNode }) {
  const nextId = useRef(1);
  const [layers, setLayers] = useState<GateLayer[]>(() => [
    { id: 0, key: layerKey, node: children, leaving: false },
  ]);

  useEffect(() => {
    setLayers(prev => {
      const active = prev.find(layer => !layer.leaving);
      if (active?.key === layerKey) {
        // 同状态内容刷新（如 need_login 下开关登录弹窗、user 对象更新）：
        // 原地替换节点，不重播入场动画
        return active.node === children
          ? prev
          : prev.map(layer => (layer === active ? { ...layer, node: children } : layer));
      }
      // 状态切换：离开 allowed 时立即卸载受保护子树（不留在退场层，避免 Next LayoutRouter 提前挂载新路由或残留敏感 DOM）；
      // 其余状态（loading/need_login/denied/check_failed）走退场淡出与新层交叉淡切
      return [
        ...prev
          .filter(layer => layer.key !== 'allowed')
          .map(layer => ({ ...layer, leaving: true })),
        { id: nextId.current++, key: layerKey, node: children, leaving: false },
      ];
    });
  }, [layerKey, children]);

  const dropLayer = useCallback((id: number) => {
    setLayers(prev => prev.filter(layer => layer.id !== id));
  }, []);

  // 兜底卸载：animationend 在动画被取消 / 祖先隐藏等场景可能缺席，
  // 退场层超时后强制移除，并在组件卸载时统一清理所有待执行定时器。
  const pendingTimersRef = useRef<Map<number, number>>(new Map());
  useEffect(() => {
    for (const layer of layers) {
      if (!layer.leaving || pendingTimersRef.current.has(layer.id)) continue;
      const timerId = window.setTimeout(() => {
        pendingTimersRef.current.delete(layer.id);
        dropLayer(layer.id);
      }, GATE_EXIT_FALLBACK_MS);
      pendingTimersRef.current.set(layer.id, timerId);
    }
  }, [layers, dropLayer]);

  useEffect(() => {
    const timers = pendingTimersRef.current;
    return () => {
      timers.forEach(timerId => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // 同步防御：一旦切离 allowed（如路径变更或登出），在首帧渲染即移除旧 allowed 层，
  // 不等 useEffect，防止 Next.js LayoutRouter 在同一次提交中挂载新子页并触发仓储请求。
  const visibleLayers =
    layerKey === 'allowed'
      ? layers
      : layers.filter(layer => layer.key !== 'allowed');

  return (
    <div className="grid">
      {visibleLayers.map(layer => (
        <div
          key={layer.id}
          aria-hidden={layer.leaving || undefined}
          className={`[grid-area:1/1] ${
            layer.leaving
              ? 'pointer-events-none animate-[viewFadeOut_var(--motion-duration-exit-small)_var(--motion-ease-in)_both]'
              : 'animate-[viewFadeIn_var(--motion-duration-small)_var(--motion-ease-out)_both]'
          }`}
          onAnimationEnd={
            layer.leaving
              ? (event: AnimationEvent<HTMLDivElement>) => {
                  if (event.target === event.currentTarget) dropLayer(layer.id);
                }
              : undefined
          }
        >
          {layer.node}
        </div>
      ))}
    </div>
  );
}

/**
 * 家庭财务门禁：需有效 session + 白名单。
 * 状态机各视图之间的切换（loading→allowed、need_login↔denied 等）由 GateCrossFade 交叉淡切承接。
 * 子路由切换或跨标签页会话变更时会重新核验，核验完成前不挂载新页面内容；过期在途请求自动作废。
 */
export function AuthGate({ children, redirectPath }: AuthGateProps) {
  const { message } = App.useApp();
  const [state, setState] = useState<GateState>({ status: 'loading' });
  const [loginOpen, setLoginOpen] = useState(false);
  const mountedRef = useRef(true);
  const requestEpochRef = useRef(0);
  const redirectPathRef = useRef(redirectPath);
  redirectPathRef.current = redirectPath;
  /** 当前已放行用户的 ID（用于区分标签页恢复焦点的同账号重复 SIGNED_IN 与真正切换账号） */
  const allowedUserIdRef = useRef<string | null>(null);
  /** 白名单拒绝触发内部 signOut 期间屏蔽 SDK 同步派发的 SIGNED_OUT，防止覆盖 denied 态 */
  const internalSignOutDepthRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestEpochRef.current += 1;
    };
  }, []);

  const runInternalSignOut = useCallback(async () => {
    internalSignOutDepthRef.current += 1;
    try {
      await signOut();
    } finally {
      internalSignOutDepthRef.current = Math.max(
        0,
        internalSignOutDepthRef.current - 1
      );
    }
  }, []);

  const refresh = useCallback(
    async (targetPath: string) => {
      const epoch = ++requestEpochRef.current;
      const isStale = () => !mountedRef.current || requestEpochRef.current !== epoch;
      allowedUserIdRef.current = null;
      // 状态变化：复核先回到 loading 等高占位，结果态再交叉淡切进入
      setState({ status: 'loading' });
      try {
        const outcome = await resolveAccessOutcome(
          text => {
            if (!isStale()) message.warning(text);
          },
          isStale,
          runInternalSignOut
        );
        if (!outcome || isStale()) return;
        setLoginOpen(outcome.kind === 'need_login');
        if (outcome.kind === 'allowed') {
          allowedUserIdRef.current = outcome.user.id;
          setState({
            status: 'allowed',
            user: outcome.user,
            verifiedPath: targetPath,
          });
        } else {
          allowedUserIdRef.current = null;
          setState({ status: outcome.kind });
        }
      } catch {
        if (isStale()) return;
        allowedUserIdRef.current = null;
        // checkFamilyAccess 已把可预期失败归一为 reason:'error'，到这里属兜底：
        // 同样保留会话进入可重试态并收起登录窗，避免把临时故障误导成未登录
        setState({ status: 'check_failed' });
        setLoginOpen(false);
      }
    },
    [message, runInternalSignOut]
  );

  // 首次进入及每次子路由切换均重新核验，避免沿用已过期的放行状态
  useEffect(() => {
    void refresh(redirectPath);
  }, [refresh, redirectPath]);

  // 监听跨标签页登出或切换账号：同账号重复 SIGNED_IN（如切回标签页）保留已挂载表单不丢未保存编辑
  useEffect(() => {
    let subscription: { unsubscribe: () => void } | null = null;
    try {
      const client = createBrowserSupabaseClient();
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          if (internalSignOutDepthRef.current > 0) return;
          void refresh(redirectPathRef.current);
          return;
        }
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          const nextUserId = session?.user?.id ?? null;
          if (
            allowedUserIdRef.current !== null &&
            nextUserId === allowedUserIdRef.current
          ) {
            return;
          }
          void refresh(redirectPathRef.current);
        }
      });
      subscription = data.subscription;
    } catch {
      // 环境变量缺失或测试环境未注入 Supabase 客户端时跳过监听，由主流程报错兜底
    }
    return () => {
      subscription?.unsubscribe();
    };
  }, [refresh]);

  // 路由切换后的首帧（effect 触发前）同步切回 loading，防止新子页在核验前挂载并发起仓储请求
  const effectiveState: GateState =
    state.status === 'allowed' && state.verifiedPath !== redirectPath
      ? { status: 'loading' }
      : state;

  return (
    <GateCrossFade layerKey={effectiveState.status}>
      {effectiveState.status === 'loading' ? (
        <LoadingGateView />
      ) : effectiveState.status === 'allowed' ? (
        <AllowedGateView
          user={effectiveState.user}
          currentPath={redirectPath}
          onSignedOut={() => void refresh(redirectPath)}
        >
          {children}
        </AllowedGateView>
      ) : effectiveState.status === 'check_failed' ? (
        <CheckFailedGateView onRetry={() => void refresh(redirectPath)} />
      ) : (
        <GateResultView
          denied={effectiveState.status === 'denied'}
          loginOpen={loginOpen}
          onLoginOpenChange={setLoginOpen}
          redirectPath={redirectPath}
        />
      )}
    </GateCrossFade>
  );
}
