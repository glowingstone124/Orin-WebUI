import React from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import { InstanceManager } from './InstanceManager';
import { startCasLogin } from '../auth/cas';
import { InstanceHealth, OrinInstanceProfile } from '../types/orin';

export interface AuthErrorState {
  kind: 'forbidden' | 'frozen' | 'auth' | 'callback';
  code?: string;
  message: string;
}

interface InstanceLoginProps {
  bootstrapping: boolean;
  theme: 'light' | 'dark';
  casUser: QoAuthUser | null;
  instances: OrinInstanceProfile[];
  activeInstanceId: string;
  health: Record<string, InstanceHealth>;
  authError: AuthErrorState | null;
  casRenewalNotice: string | null;
  onConnect: (profile: OrinInstanceProfile) => void | Promise<void>;
  onInstancesChanged: () => void;
  onProbed: (profile: OrinInstanceProfile, health: InstanceHealth) => void;
  onToggleTheme: () => void;
  onSignOutCas: () => Promise<void>;
}

export const InstanceLogin: React.FC<InstanceLoginProps> = ({
  bootstrapping,
  theme,
  casUser,
  instances,
  activeInstanceId,
  health,
  authError,
  casRenewalNotice,
  onConnect,
  onInstancesChanged,
  onProbed,
  onToggleTheme,
  onSignOutCas,
}) => {
  if (bootstrapping) {
    return (
      <main
        className="orin-login-page"
        style={{
          height: '100vh',
          width: '100vw',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--background-secondary)',
          padding: '24px',
        }}
      >
        <div
          className="orin-login-card"
          role="status"
          style={{
            width: '440px',
            maxWidth: '100%',
            padding: '28px',
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            fontFamily: 'var(--font-mono)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div className="orin-login-card__top">
            <h1 className="orin-login-card__brand">Orin Console</h1>
            <button
              type="button"
              className="m3-theme-button"
              onClick={onToggleTheme}
              aria-label={`切换到${theme === 'light' ? '暗色' : '亮色'}主题`}
            >
              <md-ripple />
              <span className="material-symbols-rounded" aria-hidden="true">
                {theme === 'light' ? 'dark_mode' : 'light_mode'}
              </span>
            </button>
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--primary)' }}>
            正在验证 QuantumOriginal CAS 会话
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      className="orin-login-page"
      style={{
        minHeight: '100vh',
        width: '100vw',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--background-secondary)',
        padding: '24px',
      }}
    >
      <div
        className="orin-login-card"
        style={{
          width: '560px',
          maxWidth: '100%',
          padding: '28px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        <div className="orin-login-card__top">
          <div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '1.125rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: 'var(--title-color)',
              }}
            >
              Orin
            </div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {casUser
                ? `已通过 CAS 登录为 ${casUser.user}${casUser.uid ? `（用户 ID ${casUser.uid}）` : ''}`
                : '使用 QuantumOriginal CAS 登录，或以实例令牌连接'}
            </p>
          </div>
          <div className="orin-login-card__actions">
            <button
              type="button"
              className="m3-theme-button"
              onClick={onToggleTheme}
              aria-label={`切换到${theme === 'light' ? '暗色' : '亮色'}主题`}
            >
              <md-ripple />
              <span className="material-symbols-rounded" aria-hidden="true">
                {theme === 'light' ? 'dark_mode' : 'light_mode'}
              </span>
            </button>
            {casUser && (
              <button
                type="button"
                className="m3-action-button"
                onClick={() => void onSignOutCas()}
              >
                <md-ripple />
                切换 QO 账号
              </button>
            )}
          </div>
        </div>

        {!casUser && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              type="button"
              onClick={() => startCasLogin()}
              style={{
                padding: '10px 16px',
                backgroundColor: 'var(--button-primary-bg)',
                color: 'var(--button-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.8125rem',
              }}
            >
              使用 QuantumOriginal CAS 登录
            </button>
            <button
              type="button"
              onClick={() => startCasLogin('qq')}
              style={{
                padding: '9px 16px',
                backgroundColor: 'var(--background-secondary)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.8125rem',
              }}
            >
              使用 QQ 认证登录
            </button>
          </div>
        )}

        <div style={{ borderTop: '1px solid var(--split)', paddingTop: '16px' }}>
          <div
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '10px',
            }}
          >
            选择 Orin 实例
          </div>
          <InstanceManager
            mode="gate"
            instances={instances}
            activeId={activeInstanceId}
            health={health}
            onActivate={onConnect}
            onProfilesChanged={onInstancesChanged}
            onProbed={onProbed}
          />
        </div>

        {authError?.message && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              backgroundColor: 'color-mix(in srgb, var(--error) 10%, transparent)',
              border: '1px solid var(--error)',
              color: 'var(--error)',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {authError.message}
          </div>
        )}
        {casRenewalNotice && (
          <div className="m3-banner m3-banner--warning" role="status">
            {casRenewalNotice}
          </div>
        )}
      </div>
    </main>
  );
};
