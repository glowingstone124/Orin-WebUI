import {
  AccountFrozenError,
  extractTicketFromUrl,
  LocalStorageTokenStorage,
  LoginClientId,
  QoAuthClient,
  QoAuthError,
  QoAuthUser,
  stripTicketFromUrl,
} from '@quantumoriginal/login-sdk';

const PENDING_SERVICE_KEY = 'orin.cas.pending_service';
const STORAGE_PREFIX = 'orin.cas.';

const QAPI_BASE_URL: string =
  (import.meta.env.VITE_QAPI_BASE_URL as string | undefined) || 'https://api.qoriginal.vip';
const CAS_PORTAL_URL: string =
  (import.meta.env.VITE_CAS_PORTAL_URL as string | undefined) || 'https://qoriginal.vip/cas';

export const casClient = new QoAuthClient({
  apiBaseUrl: QAPI_BASE_URL,
  authPortalUrl: CAS_PORTAL_URL,
  // Upstream SDK de829ff does not yet include 'orin' in LoginClientId; runtime accepts it verbatim.
  clientId: 'orin' as LoginClientId,
  storage: new LocalStorageTokenStorage(STORAGE_PREFIX),
});

export interface CasBootstrapResult {
  user: QoAuthUser | null;
  error: string | null;
  frozen: boolean;
}

let bootstrapPromise: Promise<CasBootstrapResult> | null = null;

function buildBaseCallbackUrl(): URL {
  const url = new URL(window.location.origin + window.location.pathname);
  return url;
}

export function prepareCasCallbackUrl(): string {
  const service = buildBaseCallbackUrl();
  service.searchParams.set('state', crypto.randomUUID());
  sessionStorage.setItem(PENDING_SERVICE_KEY, service.href);
  return service.href;
}

export function consumeCasCallbackUrl(callbackUrl: string): boolean {
  const parsed = new URL(callbackUrl);
  parsed.searchParams.delete('ticket');
  const expected = sessionStorage.getItem(PENDING_SERVICE_KEY);
  sessionStorage.removeItem(PENDING_SERVICE_KEY);
  return Boolean(expected) && parsed.href === expected;
}

export function startCasLogin(method?: 'qq'): void {
  const serviceUrl = prepareCasCallbackUrl();
  casClient.redirectToLogin(serviceUrl, method ? { method } : undefined);
}

async function runCasBootstrap(): Promise<CasBootstrapResult> {
  const currentUrl = window.location.href;
  const ticket = extractTicketFromUrl(currentUrl);

  if (ticket) {
    const cleanTicketUrl = stripTicketFromUrl(currentUrl);
    window.history.replaceState(window.history.state, '', cleanTicketUrl);

    if (!consumeCasCallbackUrl(currentUrl)) {
      window.history.replaceState(window.history.state, '', buildBaseCallbackUrl().href);
      return {
        user: null,
        error: 'CAS 登录回调状态校验失败，请重新发起登录。',
        frozen: false,
      };
    }

    try {
      await casClient.logout();
      const user = await casClient.validateTicket(ticket, cleanTicketUrl);
      window.history.replaceState(window.history.state, '', buildBaseCallbackUrl().href);
      return { user, error: null, frozen: false };
    } catch (err: unknown) {
      window.history.replaceState(window.history.state, '', buildBaseCallbackUrl().href);
      if (err instanceof AccountFrozenError) {
        return {
          user: null,
          error: '当前 QuantumOriginal 账号已被冻结，无法访问 Orin。',
          frozen: true,
        };
      }
      return {
        user: null,
        error: err instanceof Error ? err.message : String(err),
        frozen: false,
      };
    }
  }

  const savedToken = await casClient.getToken();
  if (!savedToken) {
    return { user: null, error: null, frozen: false };
  }

  try {
    const user = await casClient.refreshSession();
    return { user, error: null, frozen: false };
  } catch (err: unknown) {
    if (err instanceof AccountFrozenError) {
      await casClient.logout();
      return {
        user: null,
        error: '当前 QuantumOriginal 账号已被冻结，已自动退出登录。',
        frozen: true,
      };
    }
    if (err instanceof QoAuthError && err.code === 'INVALID_TOKEN') {
      await casClient.logout();
      return { user: null, error: null, frozen: false };
    }
    const cachedUser = await casClient.getUser();
    if (cachedUser) {
      return {
        user: cachedUser,
        error: '暂时无法连接 QAPI3 刷新会话，当前沿用本地缓存凭据。',
        frozen: false,
      };
    }
    return {
      user: null,
      error: err instanceof Error ? err.message : String(err),
      frozen: false,
    };
  }
}

export function bootstrapCasSession(): Promise<CasBootstrapResult> {
  if (!bootstrapPromise) {
    bootstrapPromise = runCasBootstrap();
  }
  return bootstrapPromise;
}

export async function refreshCasSessionNow(): Promise<QoAuthUser> {
  return casClient.refreshSession();
}

export async function signOutCas(): Promise<void> {
  sessionStorage.removeItem(PENDING_SERVICE_KEY);
  await casClient.logout();
}
