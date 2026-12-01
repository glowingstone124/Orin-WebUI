import { casClient } from '../auth/cas';
import {
  ActionDetail,
  ActionSavePayload,
  ActionSummary,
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
  TriggerRequest,
  TriggerResponse,
} from '../types/orin';

const LEGACY_STORAGE_KEY_ENDPOINT = 'orin_api_endpoint';
const LEGACY_STORAGE_KEY_TOKEN = 'orin_manual_token';
const STORAGE_KEY_INSTANCES = 'orin_instance_profiles';
const STORAGE_KEY_ACTIVE_INSTANCE = 'orin_active_instance_id';
const STORAGE_KEY_INSTANCE_TOKENS = 'orin_instance_tokens';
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

export function normalizeEndpointUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function deriveProfileName(url: string): string {
  if (!url) return 'Local Proxy';
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function generateProfileId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Clear legacy plaintext manual trigger token and migrate single endpoint if present.
function initializeInstanceStorage(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(LEGACY_STORAGE_KEY_TOKEN);

  const rawProfiles = localStorage.getItem(STORAGE_KEY_INSTANCES);
  if (rawProfiles) return;

  const seeded: OrinInstanceProfile[] = [];
  const legacyEndpoint = normalizeEndpointUrl(localStorage.getItem(LEGACY_STORAGE_KEY_ENDPOINT) || '');
  const envDefault = normalizeEndpointUrl((import.meta.env.VITE_DEFAULT_ORIN_URL as string | undefined) || '');

  if (legacyEndpoint) {
    seeded.push({
      id: generateProfileId(),
      name: deriveProfileName(legacyEndpoint),
      url: legacyEndpoint,
    });
  } else if (envDefault) {
    seeded.push({
      id: generateProfileId(),
      name: deriveProfileName(envDefault),
      url: envDefault,
    });
  }

  if (seeded.length > 0) {
    localStorage.setItem(STORAGE_KEY_INSTANCES, JSON.stringify(seeded));
    localStorage.setItem(STORAGE_KEY_ACTIVE_INSTANCE, seeded[0].id);
  }
}

initializeInstanceStorage();

export function getInstanceProfiles(): OrinInstanceProfile[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY_INSTANCES) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is OrinInstanceProfile =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as OrinInstanceProfile).id === 'string' &&
          typeof (item as OrinInstanceProfile).name === 'string' &&
          typeof (item as OrinInstanceProfile).url === 'string'
      )
      .map((item) => ({
        id: item.id,
        name: item.name.trim() || deriveProfileName(item.url),
        url: normalizeEndpointUrl(item.url),
      }));
  } catch {
    return [];
  }
}

function writeInstanceProfiles(profiles: OrinInstanceProfile[]): void {
  localStorage.setItem(STORAGE_KEY_INSTANCES, JSON.stringify(profiles));
}

export function getActiveInstanceId(): string {
  return localStorage.getItem(STORAGE_KEY_ACTIVE_INSTANCE) || '';
}

export function setActiveInstanceId(id: string): void {
  if (id) {
    localStorage.setItem(STORAGE_KEY_ACTIVE_INSTANCE, id);
  } else {
    localStorage.removeItem(STORAGE_KEY_ACTIVE_INSTANCE);
  }
}

export function getActiveInstance(): OrinInstanceProfile | null {
  const profiles = getInstanceProfiles();
  if (profiles.length === 0) return null;
  const activeId = getActiveInstanceId();
  return profiles.find((p) => p.id === activeId) || profiles[0];
}

export function upsertInstanceProfile(input: {
  id?: string;
  name: string;
  url: string;
  activate?: boolean;
}): OrinInstanceProfile {
  const normalizedUrl = normalizeEndpointUrl(input.url);
  const name = input.name.trim() || deriveProfileName(normalizedUrl);
  const profiles = getInstanceProfiles();

  let saved: OrinInstanceProfile;
  const existingById = input.id ? profiles.find((p) => p.id === input.id) : undefined;
  const existingByUrl = !existingById
    ? profiles.find((p) => p.url.toLowerCase() === normalizedUrl.toLowerCase())
    : undefined;
  const target = existingById || existingByUrl;

  if (target) {
    saved = { id: target.id, name, url: normalizedUrl };
    writeInstanceProfiles(profiles.map((p) => (p.id === target.id ? saved : p)));
  } else {
    saved = { id: generateProfileId(), name, url: normalizedUrl };
    writeInstanceProfiles([...profiles, saved]);
  }

  if (input.activate !== false || profiles.length === 0) {
    setActiveInstanceId(saved.id);
  }
  return saved;
}

export function deleteInstanceProfile(id: string): OrinInstanceProfile[] {
  const remaining = getInstanceProfiles().filter((p) => p.id !== id);
  writeInstanceProfiles(remaining);
  if (getActiveInstanceId() === id) {
    setActiveInstanceId(remaining[0]?.id || '');
  }
  return remaining;
}

export function getStoredEndpoint(): string {
  return getActiveInstance()?.url || '';
}

function instanceKey(endpointOverride?: string): string {
  const resolved = normalizeEndpointUrl(endpointOverride ?? getStoredEndpoint());
  return resolved || '__dev_proxy__';
}

function readInstanceTokens(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY_INSTANCE_TOKENS) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getInstanceToken(endpointOverride?: string): string {
  return readInstanceTokens()[instanceKey(endpointOverride)] || '';
}

export function setInstanceToken(token: string, endpointOverride?: string): void {
  const tokens = readInstanceTokens();
  const trimmed = token.trim();
  const key = instanceKey(endpointOverride);
  if (trimmed) {
    tokens[key] = trimmed;
  } else {
    delete tokens[key];
  }
  sessionStorage.setItem(STORAGE_KEY_INSTANCE_TOKENS, JSON.stringify(tokens));
}

export function clearInstanceToken(endpointOverride?: string): void {
  setInstanceToken('', endpointOverride);
}

export function clearAllInstanceTokens(): void {
  sessionStorage.removeItem(STORAGE_KEY_INSTANCE_TOKENS);
}

async function buildHeaders(
  initial?: HeadersInit,
  hasBody = false,
  endpointOverride?: string
): Promise<Headers> {
  const headers = new Headers(initial || {});
  if (!headers.has('Content-Type') && hasBody) {
    headers.set('Content-Type', 'application/json');
  }
  const casToken = await casClient.getToken();
  if (casToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${casToken}`);
  }
  const instanceToken = getInstanceToken(endpointOverride);
  if (instanceToken) {
    headers.set(INSTANCE_TOKEN_HEADER, instanceToken);
  }
  return headers;
}

async function failFromResponse(response: Response): Promise<never> {
  const text = await response.text();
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
  throw new Error(json?.message || text || `HTTP ${response.status}: ${response.statusText}`);
}

function resolveRequestBaseUrl(): string {
  const active = getActiveInstance();
  if (!active) {
    throw new NoInstanceConfiguredError();
  }
  if (!active.url && !import.meta.env.DEV) {
    throw new NoInstanceConfiguredError('独立前端模式下必须填写完整的 Orin 实例 HTTPS URL');
  }
  return active.url;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const baseUrl = resolveRequestBaseUrl();
  const headers = await buildHeaders(options.headers, Boolean(options.body), baseUrl);
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    return failFromResponse(response);
  }

  return response.json() as Promise<T>;
}

export const api = {
  getAuthInfo: async (endpointUrl: string): Promise<OrinAuthInfo> => {
    const base = normalizeEndpointUrl(endpointUrl);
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
  getClusterNodes: (): Promise<RemoteNode[]> => request<RemoteNode[]>('/api/cluster/nodes'),
  getClusterNodesHealth: (): Promise<RemoteNodeHealth[]> =>
    request<RemoteNodeHealth[]>('/api/cluster/nodes/health'),
  triggerPipeline: (name: string, payload: TriggerRequest): Promise<TriggerResponse> =>
    request<TriggerResponse>(`/api/pipelines/${encodeURIComponent(name)}/trigger?async=true`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDurationMetrics: (): Promise<OverallDurationMetrics> =>
    request<OverallDurationMetrics>('/api/metrics/evaluate'),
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
    const response = await fetch(url, { headers: await buildHeaders(undefined, false, baseUrl) });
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
