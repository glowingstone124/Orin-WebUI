import {
  InstanceHealth,
  InstancesConfigEntry,
  InstancesConfigFile,
  InstanceSource,
  OrinInstanceProfile,
} from '../types/orin';

const KEY_PROFILES = 'orin_instance_profiles';
const KEY_ACTIVE = 'orin_active_instance_id';
const KEY_TOKENS = 'orin_instance_tokens';
const LEGACY_KEY_ENDPOINT = 'orin_api_endpoint';
const LEGACY_KEY_TOKEN = 'orin_manual_token';
const DEV_PROXY_ID = '__dev_proxy__';
const DEFAULT_PROBE_TIMEOUT_MS = 5000;

function generateProfileId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeInstanceUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function deriveProfileName(url: string): string {
  if (!url) return 'Local Dev Proxy';
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Returns an error message, or null when the URL is acceptable. */
export function validateInstanceUrl(url: string, options: { allowDevProxy?: boolean } = {}): string | null {
  const trimmed = normalizeInstanceUrl(url);
  if (!trimmed) {
    return options.allowDevProxy ? null : '请填写完整的 Orin 实例地址，例如 https://orin-1.internal.qoriginal.vip';
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '实例地址不是合法的 URL';
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return '实例地址必须使用 http 或 https';
  }
  if (!parsed.host) {
    return '实例地址缺少主机名';
  }
  if (!import.meta.env.DEV && parsed.protocol !== 'https:') {
    return '生产环境实例地址必须使用 https';
  }
  return null;
}

function isDevProfile(profile: OrinInstanceProfile): boolean {
  return profile.source === 'dev' || profile.id === DEV_PROXY_ID;
}

function devProfile(): OrinInstanceProfile | null {
  if (!import.meta.env.DEV) return null;
  return { id: DEV_PROXY_ID, name: 'Local Dev Proxy', url: '', source: 'dev' };
}

function readStoredProfiles(): OrinInstanceProfile[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY_PROFILES) || '[]');
    if (!Array.isArray(parsed)) return [];
    const validSources: InstanceSource[] = ['deployed', 'imported', 'manual', 'dev'];
    return parsed
      .filter(
        (item): item is OrinInstanceProfile =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as OrinInstanceProfile).id === 'string' &&
          typeof (item as OrinInstanceProfile).name === 'string' &&
          typeof (item as OrinInstanceProfile).url === 'string'
      )
      .filter((item) => !isDevProfile(item))
      .map((item) => ({
        id: item.id,
        name: item.name.trim() || deriveProfileName(item.url),
        url: normalizeInstanceUrl(item.url),
        source: validSources.includes(item.source) ? item.source : 'manual',
      }));
  } catch {
    return [];
  }
}

function writeStoredProfiles(profiles: OrinInstanceProfile[]): void {
  localStorage.setItem(KEY_PROFILES, JSON.stringify(profiles.filter((p) => !isDevProfile(p))));
}

function readTokens(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY_TOKENS) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeTokens(tokens: Record<string, string>): void {
  sessionStorage.setItem(KEY_TOKENS, JSON.stringify(tokens));
}

/**
 * One-time migration from the previous layout: tokens were keyed by endpoint URL
 * and a single legacy endpoint could be seeded. Tokens are re-keyed by profile id.
 */
let migrated = false;
function migrateLegacyStorage(): void {
  if (migrated || typeof localStorage === 'undefined') return;
  migrated = true;

  const legacyTokens = readTokens();
  const profiles = readStoredProfiles();

  if (profiles.length === 0) {
    const legacyEndpoint = normalizeInstanceUrl(localStorage.getItem(LEGACY_KEY_ENDPOINT) || '');
    const envDefault = normalizeInstanceUrl(
      (import.meta.env.VITE_DEFAULT_ORIN_URL as string | undefined) || ''
    );
    const seedUrl = legacyEndpoint || envDefault;
    if (seedUrl) {
      const seeded: OrinInstanceProfile = {
        id: generateProfileId(),
        name: deriveProfileName(seedUrl),
        url: seedUrl,
        source: 'deployed',
      };
      profiles.push(seeded);
      writeStoredProfiles(profiles);
      if (!localStorage.getItem(KEY_ACTIVE)) {
        localStorage.setItem(KEY_ACTIVE, seeded.id);
      }
    }
  }

  // Re-key tokens from endpoint URL to profile id.
  if (Object.keys(legacyTokens).length > 0) {
    const rekeyed: Record<string, string> = {};
    for (const profile of profiles) {
      const byUrl = legacyTokens[profile.url] ?? legacyTokens[normalizeInstanceUrl(profile.url)];
      if (byUrl) {
        rekeyed[profile.id] = byUrl;
      }
    }
    writeTokens(rekeyed);
  }

  localStorage.removeItem(LEGACY_KEY_ENDPOINT);
  localStorage.removeItem(LEGACY_KEY_TOKEN);
}

export function getInstanceProfiles(): OrinInstanceProfile[] {
  migrateLegacyStorage();
  const profiles = readStoredProfiles();
  const dev = devProfile();
  if (dev) {
    profiles.push(dev);
  }
  return profiles;
}

export function getActiveInstanceId(): string {
  return localStorage.getItem(KEY_ACTIVE) || '';
}

export function setActiveInstanceId(id: string): void {
  if (id) {
    localStorage.setItem(KEY_ACTIVE, id);
  } else {
    localStorage.removeItem(KEY_ACTIVE);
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
  source?: InstanceSource;
  activate?: boolean;
}): OrinInstanceProfile {
  migrateLegacyStorage();
  const profiles = readStoredProfiles();
  const url = normalizeInstanceUrl(input.url);
  const target = input.id
    ? profiles.find((p) => p.id === input.id)
    : profiles.find((p) => normalizeInstanceUrl(p.url) === url);
  const name = input.name.trim() || deriveProfileName(url);
  const source = input.source ?? target?.source ?? 'manual';
  const saved: OrinInstanceProfile = target
    ? { ...target, name, url, source }
    : { id: generateProfileId(), name, url, source };
  const next = target ? profiles.map((p) => (p.id === target.id ? saved : p)) : [...profiles, saved];
  writeStoredProfiles(next);
  if (input.activate !== false) {
    setActiveInstanceId(saved.id);
  }
  return saved;
}

/** Removing a profile always drops its token and re-points the active id. */
export function deleteInstanceProfile(id: string): OrinInstanceProfile[] {
  migrateLegacyStorage();
  const profiles = readStoredProfiles().filter((p) => p.id !== id);
  writeStoredProfiles(profiles);
  clearInstanceToken(id);
  if (getActiveInstanceId() === id) {
    setActiveInstanceId(profiles[0]?.id || '');
  }
  return getInstanceProfiles();
}

export function getInstanceToken(profileId?: string): string {
  const id = profileId || getActiveInstanceId();
  if (!id) return '';
  return readTokens()[id] || '';
}

export function setInstanceToken(token: string, profileId?: string): void {
  const id = profileId || getActiveInstanceId();
  if (!id) return;
  const tokens = readTokens();
  const trimmed = token.trim();
  if (trimmed) {
    tokens[id] = trimmed;
  } else {
    delete tokens[id];
  }
  writeTokens(tokens);
}

export function clearInstanceToken(profileId?: string): void {
  const id = profileId || getActiveInstanceId();
  if (!id) return;
  const tokens = readTokens();
  delete tokens[id];
  writeTokens(tokens);
}

export function clearAllInstanceTokens(): void {
  sessionStorage.removeItem(KEY_TOKENS);
}

export function parseInstancesConfig(
  text: string
): { ok: true; instances: InstancesConfigEntry[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: '配置文件不是合法的 JSON' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '配置文件内容无效' };
  }
  const rawList = (parsed as InstancesConfigFile).instances;
  if (!Array.isArray(rawList)) {
    return { ok: false, error: '配置文件缺少 instances 数组' };
  }
  const instances: InstancesConfigEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const url = typeof item.url === 'string' ? normalizeInstanceUrl(item.url) : '';
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : deriveProfileName(url);
    const urlError = validateInstanceUrl(url);
    if (urlError) {
      return { ok: false, error: `${name}: ${urlError}` };
    }
    instances.push({ name, url, default: Boolean(item.default) });
  }
  if (instances.length === 0) {
    return { ok: false, error: '配置文件中没有可用的实例条目' };
  }
  return { ok: true, instances };
}

export function exportInstancesConfig(): string {
  const instances: InstancesConfigEntry[] = readStoredProfiles().map((profile, index) => ({
    name: profile.name,
    url: profile.url,
    default: profile.id === getActiveInstanceId() || (index === 0 && !getActiveInstanceId()),
  }));
  const config: InstancesConfigFile = { version: 1, instances };
  return JSON.stringify(config, null, 2);
}

export function importInstancesConfig(
  text: string
): { imported: number; skipped: number; errors: string[]; defaultId: string | null } {
  const parsed = parseInstancesConfig(text);
  if (!parsed.ok) {
    return { imported: 0, skipped: 0, errors: [parsed.error], defaultId: null };
  }
  const existing = readStoredProfiles();
  let imported = 0;
  let skipped = 0;
  let defaultId: string | null = null;
  for (const entry of parsed.instances) {
    const duplicate = existing.find((p) => normalizeInstanceUrl(p.url) === entry.url);
    if (duplicate) {
      skipped++;
      if (entry.default) defaultId = duplicate.id;
      continue;
    }
    const saved = upsertInstanceProfile({
      name: entry.name,
      url: entry.url,
      source: 'imported',
      activate: false,
    });
    existing.push(saved);
    imported++;
    if (entry.default) defaultId = saved.id;
  }
  if (defaultId) {
    setActiveInstanceId(defaultId);
  }
  return { imported, skipped, errors: [], defaultId };
}

/**
 * Applies the deployment-provided instance list (build-time env or the static
 * `orin-instances.json` served next to the console). User-added entries win.
 */
export async function loadDeployedInstances(): Promise<number> {
  migrateLegacyStorage();
  let raw = (import.meta.env.VITE_ORIN_INSTANCES as string | undefined) || '';
  if (!raw.trim()) {
    try {
      const response = await fetch('/orin-instances.json', { cache: 'no-cache' });
      if (!response.ok) return 0;
      raw = await response.text();
    } catch {
      return 0;
    }
  }
  const parsed = parseInstancesConfig(raw);
  if (!parsed.ok) return 0;

  const existing = readStoredProfiles();
  let applied = 0;
  let defaultId: string | null = null;
  for (const entry of parsed.instances) {
    const match = existing.find((p) => normalizeInstanceUrl(p.url) === entry.url);
    if (match) {
      if (match.source === 'deployed' && match.name !== entry.name) {
        upsertInstanceProfile({ id: match.id, name: entry.name, url: match.url, source: 'deployed', activate: false });
      }
      if (entry.default) defaultId = match.id;
      continue;
    }
    const saved = upsertInstanceProfile({
      name: entry.name,
      url: entry.url,
      source: 'deployed',
      activate: false,
    });
    existing.push(saved);
    applied++;
    if (entry.default) defaultId = saved.id;
  }
  if (defaultId && !getActiveInstanceId()) {
    setActiveInstanceId(defaultId);
  }
  return applied;
}

export async function probeInstance(
  target: { url: string },
  options: { timeoutMs?: number } = {}
): Promise<InstanceHealth> {
  const baseUrl = normalizeInstanceUrl(target.url);
  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/api/auth/info`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    if (!response.ok) {
      return {
        reachable: false,
        latencyMs,
        casEnabled: null,
        allowInstanceToken: null,
        error: `HTTP ${response.status}`,
        checkedAt: Date.now(),
      };
    }
    const info = (await response.json()) as { casEnabled?: boolean; allowInstanceToken?: boolean };
    return {
      reachable: true,
      latencyMs,
      casEnabled: Boolean(info.casEnabled),
      allowInstanceToken: Boolean(info.allowInstanceToken),
      error: null,
      checkedAt: Date.now(),
    };
  } catch (err: unknown) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      reachable: false,
      latencyMs: null,
      casEnabled: null,
      allowInstanceToken: null,
      error: aborted ? '探测超时' : err instanceof Error ? err.message : String(err),
      checkedAt: Date.now(),
    };
  } finally {
    clearTimeout(timer);
  }
}
