import { casClient } from '../auth/cas';
import {
  getActiveInstance,
  getInstanceToken,
  normalizeInstanceUrl,
} from './instances';
import {
  ActionDetail,
  ActionSavePayload,
  ActionSummary,
  ClusterNodeSystem,
  ClusterShellCreate,
  ClusterShellSize,
  JobDetail,
  JobItem,
  JobLogs,
  OrinAuthInfo,
  OrinAuthMe,
  OrinInstanceProfile,
  OrinStatus,
  OverallDurationMetrics,
  Pipeline,
  PipelineSavePayload,
  RemoteNode,
  RemoteNodeHealth,
  ServiceLogPage,
  ServiceLogQuery,
  ServiceLogSource,
  CodeStats,
  CodeStatsQuery,
  TestRun,
  TestRunQuery,
  TriggerRequest,
  TriggerResponse,
} from '../types/orin';

const INSTANCE_TOKEN_HEADER = 'X-Orin-Instance-Token';

export const AUTH_REQUIRED_EVENT = 'orin:auth-required';
export const AUTH_FORBIDDEN_EVENT = 'orin:auth-forbidden';

export class InstanceAuthError extends Error {
  constructor(message = '需要实例访问凭据或当前会话已失效') {
    super(message);
    this.name = 'InstanceAuthError';
  }
}

export class CasForbiddenError extends Error {
  constructor(
    public readonly code: string,
    message = '当前账号无权访问此 Orin 实例'
  ) {
    super(message);
    this.name = 'CasForbiddenError';
  }
}

export class NoInstanceConfiguredError extends Error {
  constructor(message = '尚未选择或配置 Orin 后端实例地址') {
    super(message);
    this.name = 'NoInstanceConfiguredError';
  }
}

export class OrinHttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
    this.name = 'OrinHttpError';
  }
}

export function isSameInstance(a: OrinInstanceProfile | null, b: OrinInstanceProfile | null): boolean {
  return a === b || Boolean(a && b && a.id === b.id && a.url === b.url && a.source === b.source);
}

async function buildHeaders(initial?: HeadersInit, hasBody = false, instanceId?: string): Promise<Headers> {
  const headers = new Headers(initial || {});
  if (!headers.has('Content-Type') && hasBody) {
    headers.set('Content-Type', 'application/json');
  }
  const casToken = await casClient.getToken();
  if (casToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${casToken}`);
  }
  const instanceToken = getInstanceToken(instanceId);
  if (instanceToken) {
    headers.set(INSTANCE_TOKEN_HEADER, instanceToken);
  }
  return headers;
}

async function failFromResponse(response: Response, assertCurrent?: () => void): Promise<never> {
  const text = await response.text();
  assertCurrent?.();
  let json: { code?: string; message?: string } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (response.status === 401) {
    window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
    throw new InstanceAuthError(json?.message || '认证失效，请重新登录');
  }
  if (
    response.status === 403 &&
    (json?.code === 'USER_NOT_ALLOWED' || json?.code === 'ACCOUNT_FROZEN')
  ) {
    const code = json.code;
    const message = json.message || '当前 QuantumOriginal 账号无权访问此 Orin 实例';
    window.dispatchEvent(
      new CustomEvent(AUTH_FORBIDDEN_EVENT, {
        detail: { code, message },
      })
    );
    throw new CasForbiddenError(code, message);
  }
  throw new OrinHttpError(response.status, json?.message || text || `HTTP ${response.status}: ${response.statusText}`, json?.code);
}

function resolveRequestBaseUrl(active = getActiveInstance()): string {
  if (!active) {
    throw new NoInstanceConfiguredError();
  }
  if (active.source === 'dev') {
    if (!import.meta.env.DEV) {
      throw new NoInstanceConfiguredError('独立前端模式下必须填写完整的 Orin 实例 HTTPS URL');
    }
    // Dev profile means "use the Vite dev proxy", so requests stay relative.
    return '';
  }
  return active.url;
}

async function request<T>(path: string, options: RequestInit = {}, expected?: OrinInstanceProfile): Promise<T> {
  const active = expected ?? getActiveInstance();
  const baseUrl = resolveRequestBaseUrl(active);
  const assertCurrent = () => {
    options.signal?.throwIfAborted();
    if (!isSameInstance(active, getActiveInstance())) throw new DOMException('实例已切换', 'AbortError');
  };
  assertCurrent();
  const headers = await buildHeaders(options.headers, Boolean(options.body), active?.id);
  assertCurrent();
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  assertCurrent();
  if (!response.ok) return failFromResponse(response, assertCurrent);
  const data = await response.json() as T;
  assertCurrent();
  return data;
}

const CLUSTER_SHELL_SESSIONS = '/api/cluster/shell/sessions';

/** Shell never falls back to a node token or follows a redirect. Closing may target the original, now inactive instance. */
export function clusterShellClient(instance: OrinInstanceProfile, uid: number) {
  async function send(
    path: string,
    method: 'GET' | 'POST' | 'DELETE',
    signal: AbortSignal,
    body?: object,
    accept = 'application/json',
  ): Promise<Response> {
    const assertAllowed = () => {
      signal.throwIfAborted();
      if (method !== 'DELETE' && !isSameInstance(instance, getActiveInstance())) {
        throw new DOMException('实例已切换', 'AbortError');
      }
    };
    assertAllowed();
    const [user, token] = await Promise.all([casClient.getUser(), casClient.getToken()]);
    assertAllowed();
    if (!token || user?.uid !== uid || user.token !== token) {
      throw new OrinHttpError(401, 'CAS 会话已失效，请重新登录。');
    }
    const headers = new Headers({ Accept: accept, Authorization: `Bearer ${token}` });
    if (body) headers.set('Content-Type', 'application/json');
    const response = await fetch(`${resolveRequestBaseUrl(instance)}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      keepalive: method === 'DELETE',
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null) as { code?: string } | null;
      throw new OrinHttpError(response.status, `Shell HTTP ${response.status}`, error?.code);
    }
    // Deliver a successful open even if the view switched mid-request so the caller can close it on the original instance.
    return response;
  }

  function sessionPath(sessionId: string): string {
    return `${CLUSTER_SHELL_SESSIONS}/${encodeURIComponent(sessionId)}`;
  }

  return {
    open: async (options: ClusterShellCreate, signal: AbortSignal) =>
      await (await send(CLUSTER_SHELL_SESSIONS, 'POST', signal, options)).json() as {
        sessionId: string;
        inputTicket?: string;
      },
    inputStream: (sessionId: string, ticket: string): WebSocket => {
      const url = new URL(`${resolveRequestBaseUrl(instance)}${sessionPath(sessionId)}/input-stream`, location.href);
      if (url.protocol !== 'https:' &&
          (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
        throw new Error('Terminal input stream requires HTTPS');
      }
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url, ['orin-pty-input-v1', ticket]);
      socket.binaryType = 'arraybuffer';
      return socket;
    },
    events: (sessionId: string, offset: number, signal: AbortSignal) =>
      send(`${sessionPath(sessionId)}/events?offset=${offset}`, 'GET', signal, undefined, 'text/event-stream'),
    input: (sessionId: string, data: string, signal: AbortSignal) =>
      send(`${sessionPath(sessionId)}/input`, 'POST', signal, { data }),
    resize: (sessionId: string, size: ClusterShellSize, signal: AbortSignal) =>
      send(`${sessionPath(sessionId)}/resize`, 'POST', signal, size),
    close: (sessionId: string, signal: AbortSignal) => send(sessionPath(sessionId), 'DELETE', signal),
  };
}

export function computeRequest<T>(instance: OrinInstanceProfile, action = '', data: unknown = {}, signal?: AbortSignal) {
  return request<T>('/api/compute' + (action ? '/' + action : ''), {
    method: action ? 'POST' : 'GET', body: action ? JSON.stringify(data) : undefined,
    cache: 'no-store', redirect: 'error', signal,
  }, instance);
}

export const api = {
  getAuthInfo: async (endpointUrl: string): Promise<OrinAuthInfo> => {
    const base = normalizeInstanceUrl(endpointUrl);
    if (!base && !import.meta.env.DEV) {
      throw new NoInstanceConfiguredError('请输入完整的 Orin 实例 URL');
    }
    const response = await fetch(`${base}/api/auth/info`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json() as Promise<OrinAuthInfo>;
  },
  getAuthMe: (): Promise<OrinAuthMe> => request<OrinAuthMe>('/api/auth/me'),
  getStatus: (): Promise<OrinStatus> => request<OrinStatus>('/api/status'),
  getPipelines: (): Promise<Pipeline[]> => request<Pipeline[]>('/api/pipelines'),
  getPipeline: (name: string): Promise<Pipeline> =>
    request<Pipeline>(`/api/pipelines/${encodeURIComponent(name)}`),
  createPipeline: (pipeline: PipelineSavePayload): Promise<{ message: string }> =>
    request<{ message: string }>('/api/pipelines', {
      method: 'POST',
      body: JSON.stringify(pipeline),
    }),
  updatePipeline: (name: string, pipeline: PipelineSavePayload): Promise<{ message: string }> =>
    request<{ message: string }>(`/api/pipelines/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: JSON.stringify(pipeline),
    }),
  deletePipeline: (name: string): Promise<{ message: string }> =>
    request<{ message: string }>(`/api/pipelines/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  getJobs: (): Promise<JobItem[]> => request<JobItem[]>('/api/jobs'),
  getJobDetail: (jobId: string): Promise<JobDetail> =>
    request<JobDetail>(`/api/jobs/${encodeURIComponent(jobId)}`),
  getJobLogs: (jobId: string): Promise<JobLogs> =>
    request<JobLogs>(`/api/jobs/${encodeURIComponent(jobId)}/logs`),
  getServiceLogSources: (instance: OrinInstanceProfile, signal: AbortSignal) =>
    request<ServiceLogSource[]>('/api/service-logs/sources', { signal, cache: 'no-store', redirect: 'error' }, instance),
  getServiceLogs: (instance: OrinInstanceProfile, query: ServiceLogQuery, signal: AbortSignal) => {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params.set(name, String(value));
    }
    return request<ServiceLogPage>(
      `/api/service-logs?${params}`, { signal, cache: 'no-store', redirect: 'error' }, instance,
    );
  },
  getClusterNodes: (): Promise<RemoteNode[]> => request<RemoteNode[]>('/api/cluster/nodes'),
  getClusterNodesHealth: (instance: OrinInstanceProfile, signal: AbortSignal): Promise<RemoteNodeHealth[]> =>
    request<RemoteNodeHealth[]>('/api/cluster/nodes/health', { signal }, instance),
  getClusterSystem: (instance: OrinInstanceProfile, signal: AbortSignal): Promise<ClusterNodeSystem[]> =>
    request<ClusterNodeSystem[]>('/api/cluster/system', { signal, cache: 'no-store', redirect: 'error' }, instance),
  triggerPipeline: (name: string, payload: TriggerRequest): Promise<TriggerResponse> =>
    request<TriggerResponse>(`/api/pipelines/${encodeURIComponent(name)}/trigger?async=true`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDurationMetrics: (): Promise<OverallDurationMetrics> =>
    request<OverallDurationMetrics>('/api/metrics/evaluate'),
  getTestRuns: (query: TestRunQuery = {}): Promise<TestRun[]> => {
    const params = new URLSearchParams();
    if (query.pipeline) params.set('pipeline', query.pipeline);
    if (query.repository) params.set('repository', query.repository);
    if (query.limit) params.set('limit', String(query.limit));
    if (query.offset) params.set('offset', String(query.offset));
    const queryString = params.toString();
    return request<TestRun[]>(`/api/tests${queryString ? `?${queryString}` : ''}`);
  },
  getTestRun: (id: number): Promise<TestRun> => request<TestRun>(`/api/tests/${id}`),
  getCodeStats: (query: CodeStatsQuery = {}): Promise<CodeStats[]> => {
    const params = new URLSearchParams();
    if (query.pipeline) params.set('pipeline', query.pipeline);
    if (query.repository) params.set('repository', query.repository);
    if (query.limit) params.set('limit', String(query.limit));
    if (query.offset) params.set('offset', String(query.offset));
    const queryString = params.toString();
    return request<CodeStats[]>(`/api/code-stats${queryString ? `?${queryString}` : ''}`);
  },
  getCodeStat: (id: number): Promise<CodeStats> => request<CodeStats>(`/api/code-stats/${id}`),
  getAvailableActions: (): Promise<string[]> => request<string[]>('/api/actions'),
  getActionSummaries: (): Promise<ActionSummary[]> =>
    request<ActionSummary[]>('/api/actions?details=true'),
  getActionDetail: (name: string): Promise<ActionDetail> =>
    request<ActionDetail>(`/api/actions/${encodeURIComponent(name)}`),
  saveAction: (payload: ActionSavePayload): Promise<{ message: string }> =>
    request<{ message: string }>('/api/actions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAction: (name: string, payload: ActionSavePayload): Promise<{ message: string }> =>
    request<{ message: string }>(`/api/actions/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAction: (name: string): Promise<{ message: string }> =>
    request<{ message: string }>(`/api/actions/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  downloadArtifact: async (jobId: string, artifactName: string): Promise<void> => {
    const baseUrl = resolveRequestBaseUrl();
    const url = `${baseUrl}/api/jobs/${encodeURIComponent(jobId)}/artifacts/${encodeURIComponent(artifactName)}`;
    const response = await fetch(url, { headers: await buildHeaders() });
    if (!response.ok) {
      return failFromResponse(response);
    }
    const objectUrl = URL.createObjectURL(await response.blob());
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = artifactName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    }
  },
};
