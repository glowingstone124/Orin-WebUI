import React, { useState } from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import {
  api,
  clearInstanceToken,
  deleteInstanceProfile,
  setActiveInstanceId,
  setInstanceToken,
  upsertInstanceProfile,
} from '../api/client';
import { startCasLogin } from '../auth/cas';
import { OrinInstanceProfile } from '../types/orin';

export interface AuthErrorState {
  kind: 'forbidden' | 'frozen' | 'auth' | 'callback';
  code?: string;
  message: string;
}

interface InstanceLoginProps {
  bootstrapping: boolean;
  casUser: QoAuthUser | null;
  instances: OrinInstanceProfile[];
  activeInstanceId: string;
  authError: AuthErrorState | null;
  onConnected: () => void;
  onInstancesChanged: () => void;
  onSignOutCas: () => Promise<void>;
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.75rem',
  fontWeight: 600,
  fontFamily: 'var(--font-mono)',
  color: 'var(--text-secondary)',
  marginBottom: '6px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  backgroundColor: 'var(--background)',
  color: 'var(--text-main)',
  border: '1px solid var(--split)',
  fontFamily: 'var(--font-mono)',
};

export const InstanceLogin: React.FC<InstanceLoginProps> = ({
  bootstrapping,
  casUser,
  instances,
  activeInstanceId,
  authError,
  onConnected,
  onInstancesChanged,
  onSignOutCas,
}) => {
  const [name, setName] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [instanceToken, setInstanceTokenInput] = useState('');
  const [showEmergencyToken, setShowEmergencyToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (bootstrapping) {
    return (
      <main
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
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--title-color)' }}>
            ORIN
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--primary)' }}>
            VERIFYING QUANTUMORIGINAL CAS SESSION...
          </div>
        </div>
      </main>
    );
  }

  const displayedError = localError || authError?.message || null;

  const handleSelectSaved = async (profile: OrinInstanceProfile) => {
    setLocalError(null);
    setActiveInstanceId(profile.id);
    if (instanceToken.trim()) {
      setInstanceToken(instanceToken, profile.url);
    }
    onInstancesChanged();
    setSubmitting(true);
    try {
      await api.getStatus();
      onConnected();
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedUrl = endpoint.trim().replace(/\/+$/, '');
    if (!trimmedUrl && !import.meta.env.DEV) {
      setLocalError('请输入 Orin 实例的完整 HTTPS 地址，例如 https://orin-1.internal.qoriginal.vip');
      return;
    }
    if (!casUser && !instanceToken.trim()) {
      setLocalError('请先通过 QuantumOriginal CAS 登录，或输入该节点的实例令牌');
      return;
    }

    setSubmitting(true);
    try {
      const authInfo = await api.getAuthInfo(trimmedUrl);
      if (!authInfo.casEnabled && !instanceToken.trim()) {
        setShowEmergencyToken(true);
        setLocalError('目标 Orin 实例未启用 CAS，请输入该实例的 Instance Token。');
        setSubmitting(false);
        return;
      }

      const saved = upsertInstanceProfile({
        name: name.trim(),
        url: trimmedUrl,
        activate: true,
      });
      if (instanceToken.trim()) {
        setInstanceToken(instanceToken, saved.url);
      } else {
        clearInstanceToken(saved.url);
      }
      onInstancesChanged();
      await api.getStatus();
      onConnected();
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveSaved = (id: string) => {
    deleteInstanceProfile(id);
    onInstancesChanged();
  };

  return (
    <main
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
        style={{
          width: '480px',
          maxWidth: '100%',
          padding: '28px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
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
              ORIN CONSOLE
            </div>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {casUser
                ? `已通过 CAS 登录为 ${casUser.user}${casUser.uid ? ` (UID ${casUser.uid})` : ''}`
                : '使用 QuantumOriginal CAS 登录以连接内网 Orin 实例'}
            </p>
          </div>
          {casUser && (
            <button
              type="button"
              onClick={() => void onSignOutCas()}
              style={{
                padding: '6px 10px',
                backgroundColor: 'transparent',
                color: 'var(--text-secondary)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              SWITCH QO
            </button>
          )}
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
              SIGN IN WITH QUANTUMORIGINAL CAS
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
              SIGN IN WITH QQ AUTH
            </button>
          </div>
        )}

        {instances.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={labelStyle}>SAVED ORIN INSTANCES (已保存节点)</div>
            {instances.map((profile) => {
              const isActive = profile.id === activeInstanceId;
              return (
                <div
                  key={profile.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '10px 12px',
                    backgroundColor: 'var(--background-secondary)',
                    border: `1px solid ${isActive ? 'var(--primary)' : 'var(--split)'}`,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--title-color)' }}>
                      {profile.name}
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {profile.url || 'LOCAL DEV PROXY'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSelectSaved(profile)}
                      style={{
                        padding: '5px 10px',
                        backgroundColor: 'var(--button-primary-bg)',
                        color: 'var(--button-primary-text)',
                        border: 'none',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                      }}
                    >
                      CONNECT
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSaved(profile.id)}
                      aria-label={`移除节点 ${profile.name}`}
                      style={{
                        padding: '5px 8px',
                        backgroundColor: 'transparent',
                        color: 'var(--error)',
                        border: '1px solid var(--split)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                      }}
                    >
                      DEL
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(casUser || showEmergencyToken) && (
          <form onSubmit={handleConnectNew} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ borderTop: '1px solid var(--split)', paddingTop: '16px' }}>
              <label htmlFor="orin-instance-name" style={labelStyle}>
                INSTANCE LABEL (节点别名，可选)
              </label>
              <input
                id="orin-instance-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如: Node-Main"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="orin-instance-url" style={labelStyle}>
                ORIN ENDPOINT URL (节点反代 HTTPS 地址)
              </label>
              <input
                id="orin-instance-url"
                type="text"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="例如: https://orin-1.internal.qoriginal.vip"
                style={inputStyle}
              />
            </div>

            {showEmergencyToken && (
              <div>
                <label htmlFor="emergency-instance-token" style={labelStyle}>
                  INSTANCE TOKEN (应急令牌，仅存当前标签页会话)
                </label>
                <input
                  id="emergency-instance-token"
                  type="password"
                  autoComplete="off"
                  value={instanceToken}
                  onChange={(e) => setInstanceTokenInput(e.target.value)}
                  placeholder="config.toml [Instance] token"
                  style={inputStyle}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '10px 16px',
                backgroundColor: 'var(--button-primary-bg)',
                color: 'var(--button-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.8125rem',
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.7 : 1,
              }}
            >
              {submitting ? 'CONNECTING...' : 'ADD AND CONNECT'}
            </button>
          </form>
        )}

        {!showEmergencyToken && (
          <button
            type="button"
            onClick={() => setShowEmergencyToken(true)}
            style={{
              alignSelf: 'flex-start',
              background: 'none',
              border: 'none',
              padding: 0,
              color: 'var(--text-secondary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              textDecoration: 'underline',
            }}
          >
            使用 Instance Token 应急连接
          </button>
        )}

        {displayedError && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              border: '1px solid var(--error)',
              backgroundColor: 'color-mix(in srgb, var(--error) 10%, transparent)',
              color: 'var(--error)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.8125rem',
            }}
          >
            {displayedError}
          </div>
        )}
      </div>
    </main>
  );
};
