import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import {
  api,
  AUTH_FORBIDDEN_EVENT,
  AUTH_REQUIRED_EVENT,
  CasForbiddenError,
  clearAllInstanceTokens,
  getActiveInstance,
  getActiveInstanceId,
  getInstanceProfiles,
  getInstanceToken,
  InstanceAuthError,
  NoInstanceConfiguredError,
  setActiveInstanceId,
} from './api/client';
import { bootstrapCasSession, signOutCas } from './auth/cas';
import { Header } from './components/Header';
import { AuthErrorState, InstanceLogin } from './components/InstanceLogin';
import { Sidebar, ViewType } from './components/Sidebar';
import {
  ActionSummary,
  JobItem,
  OrinInstanceProfile,
  OrinStatus,
  OverallDurationMetrics,
  Pipeline,
  RemoteNode,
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
const ScriptsView = React.lazy(() =>
  import('./views/ScriptsView').then((m) => ({ default: m.ScriptsView }))
);
const ClusterView = React.lazy(() =>
  import('./views/ClusterView').then((m) => ({ default: m.ClusterView }))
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
          ORIN_ASYNC_MODULE // LOADING_CHUNK
        </span>
      </div>
      <span
        style={{
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.05em',
        }}
      >
        SYS.IO.PULLING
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
  <div
    role="status"
    aria-label="正在加载弹窗"
    style={{
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      backgroundColor: 'var(--card-surface)',
      border: '1px solid var(--primary)',
      padding: '14px 20px',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.8125rem',
      color: 'var(--primary)',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      zIndex: 9999,
    }}
  >
    <span
      style={{
        display: 'inline-block',
        width: '6px',
        height: '6px',
        backgroundColor: 'var(--primary)',
      }}
    />
    <span>LOADING MODAL...</span>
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
  '5': 'cluster',
  '6': 'settings',
};

export const App: React.FC = () => {
  const [view, setView] = useState<ViewType>('dashboard');
  const [status, setStatus] = useState<OrinStatus | null>(null);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [scripts, setScripts] = useState<ActionSummary[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [clusterNodes, setClusterNodes] = useState<RemoteNode[]>([]);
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
  const [authRequired, setAuthRequired] = useState(true);
  const [authError, setAuthError] = useState<AuthErrorState | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem('theme')) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const syncInstancesState = useCallback(() => {
    setInstances(getInstanceProfiles());
    setActiveInstanceIdState(getActiveInstanceId());
  }, []);

  const clearWorkspaceData = useCallback(() => {
    setStatus(null);
    setPipelines([]);
    setJobs([]);
    setScripts([]);
    setAvailableActions([]);
    setClusterNodes([]);
    setMetrics(null);
    setSelectedJobId(null);
    setConnectionError(null);
  }, []);

  // Bootstrap CAS login callback or restore saved QO session on initial load.
  useEffect(() => {
    let mounted = true;
    void bootstrapCasSession().then((res) => {
      if (!mounted) return;
      setCasUser(res.user);
      syncInstancesState();
      const activeInst = getActiveInstance();
      const hasCredential = Boolean(res.user) || Boolean(activeInst && getInstanceToken(activeInst.url));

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
          setConnectionError(res.error);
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

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
      if (e.code && /^Digit[1-6]$/.test(e.code)) {
        digit = e.code.replace('Digit', '');
      } else if (e.key >= '1' && e.key <= '6') {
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
    setLoading(true);
    try {
      const [st, pList, jList, nList, mMetrics, aList, sList] = await Promise.allSettled([
        api.getStatus(),
        api.getPipelines(),
        api.getJobs(),
        api.getClusterNodes(),
        api.getDurationMetrics(),
        api.getAvailableActions(),
        api.getActionSummaries(),
      ]);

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
      if (nList.status === 'fulfilled') setClusterNodes(nList.value);
      if (mMetrics.status === 'fulfilled') setMetrics(mMetrics.value);
      if (aList.status === 'fulfilled') setAvailableActions(aList.value);
      if (sList.status === 'fulfilled') setScripts(sList.value);
    } finally {
      setLoading(false);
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

  const handleSelectInstance = (id: string) => {
    setActiveInstanceId(id);
    syncInstancesState();
    clearWorkspaceData();
    setAuthError(null);
    showToast('已切换目标 Orin 实例');
  };

  const handleSignOut = async () => {
    clearAllInstanceTokens();
    await signOutCas();
    setCasUser(null);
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
        casUser={casUser}
        instances={instances}
        activeInstanceId={activeInstanceId}
        authError={authError}
        onConnected={() => {
          syncInstancesState();
          setAuthError(null);
          setAuthRequired(false);
        }}
        onInstancesChanged={syncInstancesState}
        onSignOutCas={handleSignOut}
      />
    );
  }

  const activeJobsCount = jobs.filter(
    (j) => j.status === 'RUNNING' || j.status === 'QUEUED'
  ).length;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        width: '100vw',
        overflow: 'hidden',
        backgroundColor: 'var(--background)',
      }}
    >
      <Header
        status={status}
        loading={loading}
        theme={theme}
        casUser={casUser}
        instances={instances}
        activeInstanceId={activeInstanceId}
        onSelectInstance={handleSelectInstance}
        onManageInstances={() => setView('settings')}
        onToggleTheme={toggleTheme}
        onRefresh={() => void refreshAll()}
        onSignOut={() => void handleSignOut()}
      />

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar
          currentView={view}
          onSelectView={setView}
          jobsCount={jobs.length}
          activeJobsCount={activeJobsCount}
          pipelinesCount={pipelines.length}
          scriptsCount={scripts.length}
        />

        <main
          id="main-content"
          tabIndex={-1}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '24px 32px',
            backgroundColor: 'var(--background-secondary)',
          }}
        >
          {connectionError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                marginBottom: '16px',
                padding: '10px 14px',
                border: '1px solid var(--error)',
                backgroundColor: 'color-mix(in srgb, var(--error) 10%, transparent)',
                color: 'var(--error)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.8125rem',
              }}
            >
              <span>无法连接到 Orin 服务: {connectionError}</span>
              <button
                type="button"
                onClick={() => void refreshAll()}
                style={{
                  padding: '4px 10px',
                  backgroundColor: 'var(--card-surface)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--split)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                }}
              >
                RETRY
              </button>
            </div>
          )}

          <Suspense fallback={<ViewLoadingSkeleton />}>
            {view === 'dashboard' && (
              <DashboardView
                status={status}
                pipelines={pipelines}
                jobs={jobs}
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

            {view === 'cluster' && (
              <ClusterView
                nodes={clusterNodes}
                onRefresh={() => void refreshAll()}
              />
            )}

            {view === 'settings' && (
              <SettingsView
                casUser={casUser}
                onCasUserUpdated={setCasUser}
                onSignOutCas={handleSignOut}
                onInstancesUpdated={() => {
                  syncInstancesState();
                  clearWorkspaceData();
                  void refreshAll();
                }}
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
        <aside
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            padding: '12px 20px',
            backgroundColor: 'var(--title-color)',
            color: 'var(--background)',
            border: '1px solid var(--split)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.8125rem',
            zIndex: 9999,
          }}
        >
          {toast}
        </aside>
      )}
    </div>
  );
};
