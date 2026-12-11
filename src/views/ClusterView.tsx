import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, InstanceAuthError, OrinHttpError } from '../api/client';
import type { ClusterShellTarget } from '../components/ClusterShellDialog';
import type {
  ClusterNodeSystem,
  OrinInstanceProfile,
  RemoteNode,
  RemoteNodeHealth,
} from '../types/orin';
import './cluster.css';

const ClusterShellDialog = React.lazy(() =>
  import('../components/ClusterShellDialog').then((module) => ({ default: module.ClusterShellDialog }))
);

const POLL_INTERVAL_MS = 8_000;
const READ_TIMEOUT_MS = 10_000;
const UNKNOWN = '未提供';
const numeric = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

interface ClusterViewProps {
  instance: OrinInstanceProfile;
  nodes: RemoteNode[];
  shellUid: number | null;
  onRefresh: () => Promise<void>;
}

interface NodeCardProps {
  name: string;
  local: boolean;
  node?: RemoteNode;
  health?: RemoteNodeHealth;
  sample?: ClusterNodeSystem;
  loading: boolean;
  onOpenShell?: () => void;
}

function validNumber(value?: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function formatBytes(value?: number | null, rate = false): string {
  if (!validNumber(value)) return UNKNOWN;
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let scaled = value;
  let index = 0;
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${numeric.format(scaled)} ${units[index]}${rate ? '/s' : ''}`;
}

function formatTime(value?: number | null): string | null {
  if (!validNumber(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('zh-CN', { hour12: false });
}

function metricsErrorMessage(error: unknown): { text: string; stopPolling: boolean } {
  if (error instanceof SyntaxError || (error instanceof OrinHttpError && [404, 405, 501].includes(error.status))) {
    return { text: '此实例未提供兼容的系统指标接口。节点列表和连通性探测仍可使用。', stopPolling: true };
  }
  if (error instanceof InstanceAuthError || (error instanceof OrinHttpError && [401, 403].includes(error.status))) {
    return { text: '当前会话不能读取系统指标。', stopPolling: true };
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return { text: '读取系统指标超时。', stopPolling: false };
  }
  return { text: '无法读取系统指标。', stopPolling: false };
}

function NodeCard({ name, local, node, health, sample, loading, onOpenShell }: NodeCardProps) {
  const metrics = sample?.status === 'ok' ? sample.metrics : null;
  const sampledAt = formatTime(metrics?.timestampMs);
  const os = [metrics?.osName, metrics?.kernelVersion].filter(Boolean).join(' / ');
  const memory = validNumber(metrics?.memoryUsedBytes) && validNumber(metrics?.memoryTotalBytes)
    ? `${formatBytes(metrics.memoryUsedBytes)} / ${formatBytes(metrics.memoryTotalBytes)}`
    : formatBytes(metrics?.memoryUsedBytes);
  const sampleLabel = sample?.status === 'ok' ? '已采样' :
    sample?.status === 'unavailable' ? '指标不可用' : loading ? '读取中' : '未取得指标';
  const healthLabel = health?.status === 'ONLINE' ? '在线' :
    health?.status === 'OFFLINE' ? '离线' : '状态未知';

  return (
    <article className="orin-node-card" aria-label={local ? `当前节点 ${name}` : `远程节点 ${name}`}>
      <header className="orin-node-card__header">
        <div className="orin-node-card__identity">
          <h2>{name}</h2>
          <p>{local ? '当前实例' : '远程工作节点'}{node ? ` / ${node.url}` : ''}</p>
        </div>
        <span className={`m3-state-chip${sample?.status === 'ok' ? ' is-success' : ''}`}>{sampleLabel}</span>
      </header>

      {metrics ? (
        <dl className="orin-node-metrics">
          <div>
            <dt>系统 / 内核</dt>
            <dd>{os || UNKNOWN}</dd>
          </div>
          <div>
            <dt>CPU</dt>
            <dd>{validNumber(metrics.cpuUsagePercent) ? `${numeric.format(metrics.cpuUsagePercent)}%` : UNKNOWN}</dd>
            <dd className="orin-node-metrics__detail">{validNumber(metrics.logicalCpuCount) ? `${metrics.logicalCpuCount} 逻辑核` : '核心数未提供'}</dd>
          </div>
          <div>
            <dt>内存</dt>
            <dd>{memory}</dd>
            <dd className="orin-node-metrics__detail">
              {validNumber(metrics.memoryUsedBytes) && validNumber(metrics.memoryTotalBytes) ? '已用 / 总量' :
                validNumber(metrics.memoryUsedBytes) ? '总量未提供' :
                  validNumber(metrics.memoryTotalBytes) ? `总量 ${formatBytes(metrics.memoryTotalBytes)}，用量未提供` : null}
            </dd>
          </div>
          <div>
            <dt>网络接收</dt>
            <dd>{formatBytes(metrics.networkRxBytesPerSecond, true)}</dd>
            <dd className="orin-node-metrics__detail">累计 {formatBytes(metrics.networkRxBytes)}</dd>
          </div>
          <div>
            <dt>网络发送</dt>
            <dd>{formatBytes(metrics.networkTxBytesPerSecond, true)}</dd>
            <dd className="orin-node-metrics__detail">累计 {formatBytes(metrics.networkTxBytes)}</dd>
          </div>
        </dl>
      ) : (
        <p className="orin-node-card__empty">
          {sample?.error || (loading ? '正在读取系统指标。' : '此节点暂无可显示的系统指标。')}
        </p>
      )}

      <footer className="orin-node-card__footer">
        <div className="orin-node-card__identity">
          {sampledAt && <p>采样时间 {sampledAt}</p>}
          {node && <p>节点令牌{node.hasToken ? '已配置' : '未配置'}</p>}
          {health && <p>连通性：{healthLabel}{health.latencyMs != null ? `（${health.latencyMs} ms）` : ''}</p>}
          {health?.error && <p>{health.error}</p>}
        </div>
        {onOpenShell && (
          <button type="button" className="m3-action-button m3-action-button--tonal"
            aria-label={`打开 ${name} 的 Shell`} onClick={onOpenShell}>
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">terminal</span>
            Shell
          </button>
        )}
      </footer>
    </article>
  );
}

export const ClusterView: React.FC<ClusterViewProps> = ({ instance, nodes, shellUid, onRefresh }) => {
  const [samples, setSamples] = useState<ClusterNodeSystem[] | null>(null);
  const [healthByNode, setHealthByNode] = useState(new Map<string, RemoteNodeHealth>());
  const [refreshing, setRefreshing] = useState(false);
  const [probing, setProbing] = useState(false);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [target, setTarget] = useState<ClusterShellTarget | null>(null);
  const metricsRequest = useRef<AbortController | null>(null);
  const healthRequest = useRef<AbortController | null>(null);
  const pollingPaused = useRef(false);

  const refreshMetrics = useCallback(async (manual = false) => {
    if (metricsRequest.current || (!manual && pollingPaused.current)) return;
    const controller = new AbortController();
    metricsRequest.current = controller;
    setRefreshing(true);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(READ_TIMEOUT_MS)]);
    try {
      const result = await api.getClusterSystem(instance, signal);
      if (!Array.isArray(result) || result.some((item) => !item || typeof item.name !== 'string' ||
          typeof item.local !== 'boolean' || !['ok', 'unavailable'].includes(item.status))) {
        throw new SyntaxError('系统指标响应不是节点列表');
      }
      if (controller.signal.aborted) return;
      setSamples(result);
      setMetricsError(null);
      pollingPaused.current = false;
    } catch (error: unknown) {
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
      const failure = metricsErrorMessage(error);
      pollingPaused.current = failure.stopPolling;
      setMetricsError(failure.text);
    } finally {
      if (metricsRequest.current === controller) {
        metricsRequest.current = null;
        setRefreshing(false);
      }
    }
  }, [instance]);

  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void refreshMetrics();
    };
    refreshVisible();
    const interval = window.setInterval(refreshVisible, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshVisible);
      const metrics = metricsRequest.current;
      const health = healthRequest.current;
      metricsRequest.current = null;
      healthRequest.current = null;
      metrics?.abort();
      health?.abort();
    };
  }, [refreshMetrics]);

  async function handleProbeAll() {
    if (healthRequest.current || nodes.length === 0) return;
    const controller = new AbortController();
    healthRequest.current = controller;
    setProbing(true);
    setProbeError(null);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(READ_TIMEOUT_MS)]);
    try {
      const result = await api.getClusterNodesHealth(instance, signal);
      if (!controller.signal.aborted) setHealthByNode(new Map(result.map((item) => [item.name, item])));
    } catch (error: unknown) {
      if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
        setProbeError(error instanceof DOMException && error.name === 'TimeoutError'
          ? '节点连通性探测超时。'
          : '无法探测节点连通性。');
      }
    } finally {
      if (healthRequest.current === controller) {
        healthRequest.current = null;
        setProbing(false);
      }
    }
  }

  const configured = new Map(nodes.map((node) => [node.name, node]));
  const reported = new Map(samples?.filter((node) => !node.local).map((node) => [node.name, node]));
  const remoteNames = new Set([...configured.keys(), ...reported.keys()]);
  const targetExists = target?.node == null ||
    (configured.has(target.node) && (!samples || reported.has(target.node))) ||
    (reported.has(target.node) && configured.size === 0);

  return (
    <div className="orin-page orin-page--cluster">
      <header className="orin-cluster-header">
        <div>
          <h1>集群节点</h1>
          <p>{remoteNames.size} 个远程节点</p>
        </div>
        <div className="orin-cluster-actions">
          <button type="button" className="m3-action-button m3-action-button--outlined"
            onClick={() => void handleProbeAll()} disabled={probing || nodes.length === 0}>
            <md-ripple />
            {probing ? '正在探测' : '探测连通性'}
          </button>
          <button type="button" className="m3-action-button m3-action-button--tonal"
            onClick={() => { void onRefresh(); void refreshMetrics(true); }} disabled={refreshing}>
            <md-ripple />
            <span className="material-symbols-rounded" aria-hidden="true">refresh</span>
            {refreshing ? '正在刷新' : '刷新节点'}
          </button>
        </div>
      </header>

      {metricsError && <p className="m3-banner m3-banner--warning" role="status">{metricsError}{samples && ' 下方保留上次采样。'}</p>}
      {probeError && <p className="m3-banner m3-banner--error" role="alert">{probeError}</p>}
      {shellUid === null && <p className="orin-cluster-note">Shell 仅支持经授权的 CAS 管理员会话。</p>}

      <section className="orin-cluster-grid" aria-label="节点系统指标">
        <NodeCard name={instance.name} local sample={samples?.find((node) => node.local)}
          loading={refreshing} onOpenShell={shellUid === null ? undefined : () => setTarget({ node: null, name: instance.name })} />
        {Array.from(remoteNames, (name) => (
          <NodeCard key={name} name={name} local={false} node={configured.get(name)} sample={reported.get(name)}
            health={healthByNode.get(name)} loading={refreshing}
            onOpenShell={shellUid === null ? undefined : () => setTarget({ node: name, name })} />
        ))}
      </section>

      {target && shellUid !== null && (
        <Suspense fallback={<div className="m3-modal-loading" role="status">
          <span>正在加载终端</span>
          <button type="button" className="m3-action-button" onClick={() => setTarget(null)}>取消</button>
        </div>}>
          <ClusterShellDialog instance={instance} uid={shellUid} target={target} targetExists={targetExists}
            onClose={() => setTarget(null)} />
        </Suspense>
      )}
    </div>
  );
};
