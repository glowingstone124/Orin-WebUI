import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { AccountFrozenError, QoAuthError, QoAuthUser } from '@quantumoriginal/login-sdk';
import {
  api,
  AUTH_FORBIDDEN_EVENT,
  AUTH_REQUIRED_EVENT,
  CasForbiddenError,
  InstanceAuthError,
  NoInstanceConfiguredError,
  isSameInstance,
} from './api/client';
import {
  clearAllInstanceTokens,
  getActiveInstance,
  getActiveInstanceId,
  getInstanceProfiles,
  getInstanceToken,
  loadDeployedInstances,
  probeInstance,
  setActiveInstanceId,
  upsertInstanceProfile,
} from './api/instances';
import { bootstrapCasSession, refreshCasSessionNow, signOutCas } from './auth/cas';
import { Header } from './components/Header';
import { AuthErrorState, InstanceLogin } from './components/InstanceLogin';
import { Sidebar, ViewType } from './components/Sidebar';
import { useM3Theme } from './theme/useM3Theme';
import {
  ActionSummary,
  CodeStats,
  InstanceHealth,
  JobItem,
  OrinInstanceProfile,
  OrinStatus,
  OverallDurationMetrics,
  Pipeline,
  RemoteNode,
  TestRun,
} from './types/orin';

// Code-split heavy views using React.lazy
const DashboardView = React.lazy(() =>
  import('./views/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const PipelinesView = React.lazy(() =>
  import('./views/PipelinesView').then((m) => ({ default: m.PipelinesView }))
);
const JobsView = React.lazy(() =>
  import('./views/JobsView').then((m) => ({ default: m.JobsView }))
);
const TestsView = React.lazy(() =>
  import('./views/TestsView').then((m) => ({ default: m.TestsView }))
);
const ScriptsView = React.lazy(() =>
  import('./views/ScriptsView').then((m) => ({ default: m.ScriptsView }))
);
const ClusterView = React.lazy(() =>
  import('./views/ClusterView').then((m) => ({ default: m.ClusterView }))
);
const ComputeView = React.lazy(() => import('./views/ComputeView'));
const pairing = /^#compute=([0-9a-f]{64})$/.exec(location.hash);
if (pairing) {
  // Pair only with the desktop client's fixed controller, never a URL supplied by the link.
  const url = 'https://local-1.qoriginal.vip';
  const target = getInstanceProfiles().find((profile) => profile.url === url);
  if (target) setActiveInstanceId(target.id);
  else upsertInstanceProfile({ name: 'local-1', url });
  sessionStorage.setItem('orin.compute.pair', pairing[1]);
  history.replaceState(history.state, '', location.pathname + location.search);
}
const ServiceLogsView = React.lazy(() =>
  import('./views/ServiceLogsView').then((m) => ({ default: m.ServiceLogsView }))
);
const ShellView = React.lazy(() =>
  import('./views/ShellView').then((m) => ({ default: m.ShellView }))
);
const SettingsView = React.lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);

// Code-split modals using React.lazy
const PipelineDetailModal = React.lazy(() =>
  import('./components/PipelineDetailModal').then((m) => ({ default: m.PipelineDetailModal }))
);
const PipelineFormModal = React.lazy(() =>
  import('./components/PipelineFormModal').then((m) => ({ default: m.PipelineFormModal }))
);
const ScriptEditorModal = React.lazy(() =>
  import('./components/ScriptEditorModal').then((m) => ({ default: m.ScriptEditorModal }))
);
const DurationEvaluateModal = React.lazy(() =>
  import('./components/DurationEvaluateModal').then((m) => ({ default: m.DurationEvaluateModal }))
);
const TriggerModal = React.lazy(() =>
  import('./components/TriggerModal').then((m) => ({ default: m.TriggerModal }))
);

const ViewLoadingSkeleton: React.FC = () => (
  <div
    className="orin-page orin-view-skeleton"
    role="status"
    aria-label="正在加载模块"
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      width: '100%',
      fontFamily: 'var(--font-mono)',
    }}
  >
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
        backgroundColor: 'var(--card-surface)',
        border: '1px solid var(--split)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span
          style={{
            display: 'inline-block',
            width: '8px',
            height: '8px',
            backgroundColor: 'var(--primary)',
          }}
        />
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: 'var(--primary)',
          }}
        >
          正在加载页面模块
        </span>
      </div>
      <span
        style={{
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.05em',
        }}
      >
        正在读取组件
      </span>
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: '16px',
      }}
    >
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          style={{
            height: '96px',
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              height: '12px',
              width: `${45 + idx * 12}%`,
              backgroundColor: 'var(--background-secondary)',
              border: '1px solid var(--split)',
            }}
          />
          <div
            style={{
              height: '24px',
              width: '40%',
              backgroundColor: 'var(--background-secondary)',
              border: '1px solid var(--split)',
            }}
          />
        </div>
      ))}
    </div>

    <div
      style={{
        backgroundColor: 'var(--card-surface)',
        border: '1px solid var(--split)',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      {[1, 2, 3, 4, 5].map((row) => (
        <div
          key={row}
          style={{
            height: '42px',
            backgroundColor: 'var(--background-secondary)',
            border: '1px solid var(--split)',
            width: '100%',
          }}
        />
      ))}
    </div>
  </div>
);

const ModalLoadingFallback: React.FC = () => (
  <div className="m3-modal-loading" role="status" aria-label="正在加载弹窗">
    <md-circular-progress indeterminate aria-label="正在加载" />
    <span>正在加载</span>
  </div>
);

const isInputElement = (el: Element | null): boolean => {
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if ((el as HTMLElement).isContentEditable) {
    return true;
  }
  return false;
};

const VIEW_MAP: Record<string, ViewType> = {
  '1': 'dashboard',
  '2': 'pipelines',
  '3': 'scripts',
  '4': 'jobs',
  '5': 'tests',
  '6': 'cluster',
  '7': 'settings',
  '8': 'service-logs',
  '9': 'shell',
  '0': 'compute',
};

const CAS_SESSION_RENEW_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CAS_SESSION_RETRY_INTERVAL_MS = 5 * 60 * 1000;

export const App: React.FC = () => {
  const { theme, seedColor, seedPresets, setSeedColor, toggleTheme } = useM3Theme();
  const [view, setView] = useState<ViewType>(() => sessionStorage.getItem('orin.compute.pair') ? 'compute' : 'dashboard');
  const [status, setStatus] = useState<OrinStatus | null>(null);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [scripts, setScripts] = useState<ActionSummary[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [testRuns, setTestRuns] = useState<TestRun[]>([]);
  const [codeStats, setCodeStats] = useState<CodeStats[]>([]);
  const [clusterNodes, setClusterNodes] = useState<RemoteNode[]>([]);
  const [shellTarget, setShellTarget] = useState<{ instance: OrinInstanceProfile; node: string | null } | null>(null);
  const [metrics, setMetrics] = useState<OverallDurationMetrics | null>(null);
  const [availableActions, setAvailableActions] = useState<string[]>([]);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [triggerPipeline, setTriggerPipeline] = useState<Pipeline | null>(null);
  const [detailPipeline, setDetailPipeline] = useState<Pipeline | null>(null);
  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: 'new' | 'edit';
    pipeline: Pipeline | null;
  }>({
    isOpen: false,
    mode: 'new',
    pipeline: null,
  });
  const [scriptModalState, setScriptModalState] = useState<{
    isOpen: boolean;
    mode: 'new' | 'edit';
    scriptName?: string | null;
  }>({
    isOpen: false,
    mode: 'new',
    scriptName: null,
  });
  const [isEvaluateOpen, setIsEvaluateOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [casUser, setCasUser] = useState<QoAuthUser | null>(null);
  const [instances, setInstances] = useState<OrinInstanceProfile[]>(() => getInstanceProfiles());
  const [activeInstanceId, setActiveInstanceIdState] = useState<string>(() => getActiveInstanceId());
  const [health, setHealth] = useState<Record<string, InstanceHealth>>({});
  const [authRequired, setAuthRequired] = useState(true);
  const [authError, setAuthError] = useState<AuthErrorState | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [casRefreshRetrySoon, setCasRefreshRetrySoon] = useState(false);
  const [casRenewalError, setCasRenewalError] = useState<string | null>(null);

  const syncInstancesState = useCallback(() => {
    setInstances(getInstanceProfiles());
    setActiveInstanceIdState(getActiveInstanceId());
  }, []);

  const clearWorkspaceData = useCallback(() => {
    setStatus(null);
    setPipelines([]);
    setJobs([]);
    setTestRuns([]);
    setCodeStats([]);
    setScripts([]);
    setAvailableActions([]);
    setClusterNodes([]);
    setShellTarget(null);
    setMetrics(null);
    setSelectedJobId(null);
    setConnectionError(null);
  }, []);

  // Each view remounts inside the shared scroller, so reset its offset on switch.
  useEffect(() => {
    const content = document.getElementById('main-content');
    if (!content || content.scrollTop === 0) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    content.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [view]);

  // Bootstrap CAS login callback or restore saved QO session on initial load.
  useEffect(() => {
    let mounted = true;
    // Deployment-provided instances are applied before the gate decides whether to connect.
    void loadDeployedInstances()
      .catch(() => 0)
      .then(() => bootstrapCasSession())
      .then((res) => {
        if (!mounted) return;
        setCasUser(res.user);
        setCasRefreshRetrySoon(Boolean(res.retryRefreshSoon));
        setCasRenewalError(null);
        syncInstancesState();
        const activeInst = getActiveInstance();
        const hasCredential = Boolean(res.user) || Boolean(activeInst && getInstanceToken(activeInst.id));

        if (res.frozen) {
          setAuthError({ kind: 'frozen', code: 'ACCOUNT_FROZEN', message: res.error || '账号已被冻结' });
          setAuthRequired(true);
        } else if (!hasCredential || !activeInst) {
          if (res.error) {
            setAuthError({ kind: 'callback', message: res.error });
          }
          setAuthRequired(true);
        } else {
          if (res.error) {
            if (res.retryRefreshSoon) {
              setCasRenewalError(res.error);
            } else {
              setConnectionError(res.error);
            }
          }
          setAuthError(null);
          setAuthRequired(false);
        }
        setBootstrapping(false);
      });
    return () => {
      mounted = false;
    };
  }, [syncInstancesState]);

  useEffect(() => {
    if (bootstrapping || !casUser) return;

    let cancelled = false;
    let refreshInFlight = false;
    let timerId: number | null = null;
    let nextRefreshAt =
      Date.now() +
      (casRefreshRetrySoon ? CAS_SESSION_RETRY_INTERVAL_MS : CAS_SESSION_RENEW_INTERVAL_MS);

    const scheduleRefresh = (delayMs: number) => {
      if (timerId !== null) window.clearTimeout(timerId);
      nextRefreshAt = Date.now() + delayMs;
      timerId = window.setTimeout(checkRefreshDue, delayMs);
    };

    const clearInvalidSession = async (reason: 'frozen' | 'invalid') => {
      let cleanupError: string | null = null;
      try {
        await signOutCas();
      } catch (error: unknown) {
        cleanupError = error instanceof Error ? error.message : String(error);
      }
      if (cancelled) return;

      setCasUser(null);
      setCasRefreshRetrySoon(false);
      clearWorkspaceData();
      if (reason === 'frozen') {
        setAuthError({
          kind: 'frozen',
          code: 'ACCOUNT_FROZEN',
          message: 'QuantumOriginal 账号已被冻结，CAS 会话已退出。',
        });
        setCasRenewalError(
          cleanupError ? `清理本地 CAS 会话失败：${cleanupError}` : null
        );
        setAuthRequired(true);
        return;
      }

      const activeInstance = getActiveInstance();
      const hasInstanceToken = Boolean(
        activeInstance && getInstanceToken(activeInstance.id)
      );
      if (hasInstanceToken) {
        setAuthError(null);
        setCasRenewalError(
          cleanupError
            ? `CAS 会话已失效，清理本地凭据失败：${cleanupError}`
            : 'CAS 会话已失效；当前实例仍可使用 Instance Token 访问。'
        );
        setAuthRequired(false);
      } else {
        setAuthError({
          kind: 'auth',
          code: 'INVALID_TOKEN',
          message: 'CAS 会话已失效，已自动退出登录，请重新登录。',
        });
        setCasRenewalError(
          cleanupError ? `清理本地 CAS 会话失败：${cleanupError}` : null
        );
        setAuthRequired(true);
      }
    };

    const refreshSession = async () => {
      if (cancelled || refreshInFlight) return;
      refreshInFlight = true;
      try {
        const refreshed = await refreshCasSessionNow();
        if (cancelled) return;
        setCasUser(refreshed);
        setCasRenewalError(null);
        setCasRefreshRetrySoon(false);
        scheduleRefresh(CAS_SESSION_RENEW_INTERVAL_MS);
      } catch (error: unknown) {
        if (cancelled) return;
        if (error instanceof AccountFrozenError) {
          await clearInvalidSession('frozen');
          return;
        }
        if (error instanceof QoAuthError && error.code === 'INVALID_TOKEN') {
          await clearInvalidSession('invalid');
          return;
        }

        const detail = error instanceof Error ? error.message : String(error);
        setCasRenewalError(
          `CAS 会话自动续期失败，将在 5 分钟后重试：${detail}`
        );
        setCasRefreshRetrySoon(true);
        scheduleRefresh(CAS_SESSION_RETRY_INTERVAL_MS);
      } finally {
        refreshInFlight = false;
      }
    };

    function checkRefreshDue() {
      if (cancelled || refreshInFlight || Date.now() < nextRefreshAt) return;
      void refreshSession();
    }

    timerId = window.setTimeout(
      checkRefreshDue,
      Math.max(0, nextRefreshAt - Date.now())
    );
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') checkRefreshDue();
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
    };
  }, [bootstrapping, casUser, casRefreshRetrySoon, clearWorkspaceData]);

  const handleProbed = useCallback((profile: OrinInstanceProfile, result: InstanceHealth) => {
    setHealth((prev) => ({ ...prev, [profile.id]: result }));
  }, []);

  const probeAll = useCallback(
    async (profiles: OrinInstanceProfile[]) => {
      const results = await Promise.all(profiles.map((profile) => probeInstance(profile)));
      setHealth((prev) => {
        const next = { ...prev };
        profiles.forEach((profile, index) => {
          next[profile.id] = results[index];
        });
        return next;
      });
    },
    []
  );

  useEffect(() => {
    if (instances.length === 0) return;
    void probeAll(instances);
  }, [instances, probeAll]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('.orin-shell-view__terminal'))) return;
      const hasOpenModal = Boolean(
        triggerPipeline ||
        detailPipeline ||
        formModalState.isOpen ||
        scriptModalState.isOpen ||
        isEvaluateOpen
      );

      if (e.key === 'Escape' && hasOpenModal) {
        e.preventDefault();
        setTriggerPipeline(null);
        setDetailPipeline(null);
        setFormModalState((prev) => ({ ...prev, isOpen: false }));
        setScriptModalState((prev) => ({ ...prev, isOpen: false }));
        setIsEvaluateOpen(false);
        return;
      }

      let digit: string | null = null;
      if (e.code && /^Digit[0-9]$/.test(e.code)) {
        digit = e.code.replace('Digit', '');
      } else if (e.key >= '0' && e.key <= '9') {
        digit = e.key;
      }

      if (!digit || !VIEW_MAP[digit]) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setView(VIEW_MAP[digit]);
        return;
      }

      if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !hasOpenModal) {
        const activeEl = document.activeElement;
        const targetEl = e.target as Element | null;
        if (!isInputElement(activeEl) && !isInputElement(targetEl)) {
          e.preventDefault();
          setView(VIEW_MAP[digit]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    triggerPipeline,
    detailPipeline,
    formModalState.isOpen,
    scriptModalState.isOpen,
    isEvaluateOpen,
  ]);

  const refreshAll = useCallback(async () => {
    const instance = getActiveInstance();
    setLoading(true);
    try {
      const [st, pList, jList, tList, cList, nList, mMetrics, aList, sList] = await Promise.allSettled([
        api.getStatus(),
        api.getPipelines(),
        api.getJobs(),
        api.getTestRuns({ limit: 100 }),
        api.getCodeStats({ limit: 50 }),
        api.getClusterNodes(),
        api.getDurationMetrics(),
        api.getAvailableActions(),
        api.getActionSummaries(),
      ]);

      if (!isSameInstance(instance, getActiveInstance())) return;
      if (st.status === 'fulfilled') {
        setStatus(st.value);
        setConnectionError(null);
      } else if (st.reason instanceof NoInstanceConfiguredError) {
        setAuthRequired(true);
      } else if (
        !(st.reason instanceof InstanceAuthError) &&
        !(st.reason instanceof CasForbiddenError)
      ) {
        setConnectionError(st.reason instanceof Error ? st.reason.message : String(st.reason));
      }
      if (pList.status === 'fulfilled') setPipelines(pList.value);
      if (jList.status === 'fulfilled') setJobs(jList.value);
      if (tList.status === 'fulfilled') setTestRuns(tList.value);
      if (cList.status === 'fulfilled') setCodeStats(cList.value);
      if (nList.status === 'fulfilled') setClusterNodes(nList.value);
      if (mMetrics.status === 'fulfilled') setMetrics(mMetrics.value);
      if (aList.status === 'fulfilled') setAvailableActions(aList.value);
      if (sList.status === 'fulfilled') setScripts(sList.value);
    } finally {
      if (isSameInstance(instance, getActiveInstance())) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onAuthRequired = () => {
      setAuthError({
        kind: 'auth',
        code: 'INSTANCE_AUTH',
        message: '认证凭据失效或目标节点需要 Instance Token，请重新验证。',
      });
      setAuthRequired(true);
    };
    const onAuthForbidden = (ev: Event) => {
      const detail = (ev as CustomEvent<{ code?: string; message?: string }>).detail;
      setAuthError({
        kind: detail?.code === 'ACCOUNT_FROZEN' ? 'frozen' : 'forbidden',
        code: detail?.code,
        message: detail?.message || '当前 QuantumOriginal 账号无权访问该 Orin 实例。',
      });
      setAuthRequired(true);
    };
    window.addEventListener(AUTH_REQUIRED_EVENT, onAuthRequired);
    window.addEventListener(AUTH_FORBIDDEN_EVENT, onAuthForbidden);
    return () => {
      window.removeEventListener(AUTH_REQUIRED_EVENT, onAuthRequired);
      window.removeEventListener(AUTH_FORBIDDEN_EVENT, onAuthForbidden);
    };
  }, []);

  useEffect(() => {
    if (bootstrapping || authRequired) return;
    void refreshAll();
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refreshAll();
    };
    const interval = setInterval(refreshIfVisible, 6000);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [bootstrapping, authRequired, activeInstanceId, refreshAll]);

  // Switching only happens after a successful probe, so a bad node never blanks the console.
  const handleSwitchInstance = async (profile: OrinInstanceProfile) => {
    const probe = await probeInstance(profile);
    handleProbed(profile, probe);
    if (!probe.reachable) {
      showToast(`无法切换到 ${profile.name}: ${probe.error ?? '实例不可达'}`);
      return;
    }
    setActiveInstanceId(profile.id);
    syncInstancesState();
    clearWorkspaceData();
    setAuthError(null);
    showToast(`已切换到 ${profile.name}`);
  };

  // Gate flow: probe, activate, then verify credentials against the instance.
  const handleConnectInstance = async (profile: OrinInstanceProfile) => {
    const probe = await probeInstance(profile);
    handleProbed(profile, probe);
    if (!probe.reachable) {
      setAuthError({ kind: 'auth', message: `无法连接 ${profile.name}: ${probe.error ?? '实例不可达'}` });
      return;
    }
    setActiveInstanceId(profile.id);
    syncInstancesState();
    try {
      await api.getStatus();
      setAuthError(null);
      setAuthRequired(false);
    } catch (err: unknown) {
      setAuthError({ kind: 'auth', message: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSignOut = async () => {
    clearAllInstanceTokens();
    await signOutCas();
    setCasUser(null);
    setCasRefreshRetrySoon(false);
    setCasRenewalError(null);
    setAuthError(null);
    clearWorkspaceData();
    setAuthRequired(true);
  };

  const handleTriggerSuccess = (jobId?: string) => {
    showToast(`流水线已入队${jobId ? `，任务 ID: ${jobId}` : ''}`);
    void refreshAll();
    if (jobId) {
      setSelectedJobId(jobId);
      setView('jobs');
    }
  };

  const handleDeletePipeline = async (name: string) => {
    try {
      await api.deletePipeline(name);
      showToast(`流水线 ${name} 已删除`);
      void refreshAll();
    } catch (err: unknown) {
      showToast(`删除失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleOpenNewScript = () => {
    setScriptModalState({ isOpen: true, mode: 'new', scriptName: null });
  };

  const handleOpenEditScript = (name?: string) => {
    if (name) {
      setScriptModalState({ isOpen: true, mode: 'edit', scriptName: name });
    } else {
      setScriptModalState({ isOpen: true, mode: 'new', scriptName: null });
    }
  };

  if (bootstrapping || authRequired) {
    return (
      <InstanceLogin
        bootstrapping={bootstrapping}
        theme={theme}
        casUser={casUser}
        instances={instances}
        activeInstanceId={activeInstanceId}
        health={health}
        authError={authError}
        casRenewalNotice={casRenewalError}
        onConnect={(profile) => void handleConnectInstance(profile)}
        onInstancesChanged={syncInstancesState}
        onProbed={handleProbed}
        onToggleTheme={toggleTheme}
        onSignOutCas={handleSignOut}
      />
    );
  }

  const activeJobsCount = jobs.filter(
    (j) => j.status === 'RUNNING' || j.status === 'QUEUED'
  ).length;
  const activeInstance = instances.find((instance) => instance.id === activeInstanceId) ?? instances[0];
  const shellUid = typeof casUser?.uid === 'number' && Number.isSafeInteger(casUser.uid) ? casUser.uid : null;

  return (
    <div className="orin-shell">
      <Header
        status={status}
        loading={loading}
        theme={theme}
        casUser={casUser}
        instances={instances}
        activeInstanceId={activeInstanceId}
        health={health}
        onSelectInstance={(id) => {
          const profile = instances.find((p) => p.id === id);
          if (profile) void handleSwitchInstance(profile);
        }}
        onManageInstances={() => setView('settings')}
        onToggleTheme={toggleTheme}
        onRefresh={() => void refreshAll()}
        onSignOut={() => void handleSignOut()}
      />

      <div className="orin-layout">
        <Sidebar
          currentView={view}
          onSelectView={setView}
          jobsCount={jobs.length}
          activeJobsCount={activeJobsCount}
          pipelinesCount={pipelines.length}
          scriptsCount={scripts.length}
        />

        <main id="main-content" className={view === 'shell' ? 'orin-content orin-content--shell' : 'orin-content'} tabIndex={-1}>
          {connectionError && (
            <div
              className="m3-banner m3-banner--error"
              role="alert"
            >
              <span>无法连接到 Orin 服务: {connectionError}</span>
              <button
                type="button"
                className="m3-action-button m3-action-button--outlined"
                onClick={() => void refreshAll()}
              >
                <md-ripple />
                <span className="material-symbols-rounded" aria-hidden="true">
                  refresh
                </span>
                重试
              </button>
            </div>
          )}
          {casRenewalError && (
            <div className="m3-banner m3-banner--warning" role="status">
              {casRenewalError}
            </div>
          )}

          <Suspense fallback={<ViewLoadingSkeleton />}>
            {view === 'dashboard' && (
              <DashboardView
                status={status}
                pipelines={pipelines}
                jobs={jobs}
                testRuns={testRuns}
                codeStats={codeStats}
                metrics={metrics}
                onSelectPipeline={(p) => setTriggerPipeline(p)}
                onSelectJob={(id) => {
                  setSelectedJobId(id);
                  setView('jobs');
                }}
                onNavigate={(target) => setView(target)}
                onOpenEvaluate={() => setIsEvaluateOpen(true)}
              />
            )}

            {view === 'pipelines' && (
              <PipelinesView
                pipelines={pipelines}
                onTriggerPipeline={(p) => setTriggerPipeline(p)}
                onViewPipeline={(p) => setDetailPipeline(p)}
                onEditPipeline={(p) =>
                  setFormModalState({ isOpen: true, mode: 'edit', pipeline: p })
                }
                onNewPipeline={() =>
                  setFormModalState({ isOpen: true, mode: 'new', pipeline: null })
                }
                onDeletePipeline={handleDeletePipeline}
                onOpenEvaluateModal={() => setIsEvaluateOpen(true)}
                onEditScript={handleOpenEditScript}
              />
            )}

            {view === 'scripts' && (
              <ScriptsView
                scripts={scripts}
                loading={loading}
                onRefresh={() => void refreshAll()}
                onNewScript={handleOpenNewScript}
                onEditScript={handleOpenEditScript}
              />
            )}

            {view === 'jobs' && (
              <JobsView
                jobs={jobs}
                selectedJobId={selectedJobId}
                onSelectJob={setSelectedJobId}
                onRefreshJobs={() => void refreshAll()}
              />
            )}

            {view === 'tests' && (
              <TestsView
                testRuns={testRuns}
                codeStats={codeStats}
                onRefresh={() => void refreshAll()}
                onSelectJobLogs={(jobId) => {
                  setSelectedJobId(jobId);
                  setView('jobs');
                }}
              />
            )}

            {view === 'cluster' && activeInstance && (
              <ClusterView
                key={JSON.stringify([activeInstance.id, activeInstance.url, shellUid])}
                instance={activeInstance}
                nodes={clusterNodes}
                onOpenShell={shellUid === null ? undefined : (node) => {
                  setShellTarget({ instance: activeInstance, node });
                  setView('shell');
                }}
                onRefresh={refreshAll}
              />
            )}

            {view === 'compute' && activeInstance && (
              <ComputeView key={JSON.stringify([activeInstance.id,activeInstance.url,shellUid])} instance={activeInstance} loggedIn={shellUid !== null} />
            )}

            {view === 'service-logs' && activeInstance && (
              <ServiceLogsView key={JSON.stringify([activeInstance.id, activeInstance.url])} instance={activeInstance} />
            )}

            {view === 'shell' && activeInstance && (
              <ShellView
                key={JSON.stringify([activeInstance.id, activeInstance.url, shellUid])}
                instance={activeInstance}
                nodes={clusterNodes}
                uid={shellUid}
                selectedNode={shellTarget && isSameInstance(shellTarget.instance, activeInstance) ? shellTarget.node : null}
                onSelectNode={(node) => setShellTarget({ instance: activeInstance, node })}
              />
            )}

            {view === 'settings' && (
              <SettingsView
                casUser={casUser}
                instances={instances}
                activeInstanceId={activeInstanceId}
                health={health}
                seedColor={seedColor}
                seedPresets={seedPresets}
                onSeedColorChange={setSeedColor}
                onCasUserUpdated={(user) => {
                  setCasUser(user);
                  setCasRefreshRetrySoon(false);
                  setCasRenewalError(null);
                }}
                onSignOutCas={handleSignOut}
                onActivateInstance={(profile) => void handleSwitchInstance(profile)}
                onInstancesUpdated={syncInstancesState}
                onProbed={handleProbed}
                onRefreshAll={() => void refreshAll()}
              />
            )}
          </Suspense>
        </main>
      </div>

      <Suspense fallback={<ModalLoadingFallback />}>
        {detailPipeline && (
          <PipelineDetailModal
            pipeline={detailPipeline}
            onClose={() => setDetailPipeline(null)}
            onEdit={(p) => {
              setDetailPipeline(null);
              setFormModalState({ isOpen: true, mode: 'edit', pipeline: p });
            }}
            onTrigger={(p) => {
              setDetailPipeline(null);
              setTriggerPipeline(p);
            }}
            onDelete={handleDeletePipeline}
            onEditScript={handleOpenEditScript}
          />
        )}

        {formModalState.isOpen && (
          <PipelineFormModal
            isOpen={formModalState.isOpen}
            mode={formModalState.mode}
            pipeline={formModalState.pipeline}
            availableActions={availableActions}
            onClose={() => setFormModalState((prev) => ({ ...prev, isOpen: false }))}
            onSaved={() => {
              showToast(
                formModalState.mode === 'new'
                  ? '新流水线创建成功'
                  : '流水线配置已更新'
              );
              void refreshAll();
            }}
            onEditScript={handleOpenEditScript}
          />
        )}

        {scriptModalState.isOpen && (
          <ScriptEditorModal
            isOpen={scriptModalState.isOpen}
            mode={scriptModalState.mode}
            scriptName={scriptModalState.scriptName}
            onClose={() => setScriptModalState((prev) => ({ ...prev, isOpen: false }))}
            onSaved={() => {
              showToast(
                scriptModalState.mode === 'new'
                  ? '动作脚本创建成功'
                  : `脚本 ${scriptModalState.scriptName} 已保存`
              );
              void refreshAll();
            }}
          />
        )}

        {isEvaluateOpen && (
          <DurationEvaluateModal
            isOpen={isEvaluateOpen}
            metrics={metrics}
            onClose={() => setIsEvaluateOpen(false)}
            onRefresh={() => void refreshAll()}
          />
        )}

        {triggerPipeline && (
          <TriggerModal
            pipeline={triggerPipeline}
            onClose={() => setTriggerPipeline(null)}
            onSuccess={handleTriggerSuccess}
          />
        )}
      </Suspense>

      {toast && (
        <aside className="m3-toast" role="status" aria-live="polite">
          {toast}
        </aside>
      )}
    </div>
  );
};
