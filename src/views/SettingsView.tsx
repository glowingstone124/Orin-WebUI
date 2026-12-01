import React, { useState } from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import {
  api,
  clearInstanceToken,
  deleteInstanceProfile,
  getActiveInstanceId,
  getInstanceProfiles,
  getInstanceToken,
  setActiveInstanceId,
  setInstanceToken,
  upsertInstanceProfile,
} from '../api/client';
import { refreshCasSessionNow, startCasLogin } from '../auth/cas';
import { OrinInstanceProfile } from '../types/orin';

interface SettingsViewProps {
  casUser: QoAuthUser | null;
  onCasUserUpdated: (user: QoAuthUser | null) => void;
  onSignOutCas: () => Promise<void>;
  onInstancesUpdated: () => void;
  onRefreshAll: () => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  backgroundColor: 'var(--background)',
  color: 'var(--text-main)',
  border: '1px solid var(--split)',
  fontFamily: 'var(--font-mono)',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.8125rem',
  fontWeight: 600,
  fontFamily: 'var(--font-mono)',
  color: 'var(--title-color)',
  marginBottom: '6px',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  casUser,
  onCasUserUpdated,
  onSignOutCas,
  onInstancesUpdated,
  onRefreshAll,
}) => {
  const [profiles, setProfiles] = useState<OrinInstanceProfile[]>(() => getInstanceProfiles());
  const [activeId, setActiveId] = useState<string>(() => getActiveInstanceId());
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [emergencyToken, setEmergencyToken] = useState(() => getInstanceToken());
  const [testResult, setTestResult] = useState<{ success: boolean; msg: string } | null>(null);
  const [casFeedback, setCasFeedback] = useState<{ success: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [refreshingCas, setRefreshingCas] = useState(false);

  const syncProfiles = () => {
    setProfiles(getInstanceProfiles());
    setActiveId(getActiveInstanceId());
    setEmergencyToken(getInstanceToken());
  };

  const handleAddOrUpdateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = newUrl.trim().replace(/\/+$/, '');
    if (!trimmedUrl && !import.meta.env.DEV) {
      setTestResult({
        success: false,
        msg: '请填写完整的 Orin HTTPS 后端地址，例如 https://orin-1.internal.qoriginal.vip',
      });
      return;
    }
    upsertInstanceProfile({ name: newName, url: trimmedUrl, activate: true });
    setNewName('');
    setNewUrl('');
    syncProfiles();
    setTestResult({ success: true, msg: '节点档案已保存并设为当前活动实例。' });
    onInstancesUpdated();
  };

  const handleActivateProfile = (profile: OrinInstanceProfile) => {
    setActiveInstanceId(profile.id);
    syncProfiles();
    setTestResult(null);
    onInstancesUpdated();
  };

  const handleDeleteProfile = (id: string) => {
    const target = profiles.find((p) => p.id === id);
    if (target) {
      clearInstanceToken(target.url);
    }
    deleteInstanceProfile(id);
    syncProfiles();
    onInstancesUpdated();
  };

  const handleSaveEmergencyToken = () => {
    setInstanceToken(emergencyToken);
    setTestResult({ success: true, msg: '当前实例的应急令牌已更新到本标签页会话。' });
    onRefreshAll();
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const [status, me] = await Promise.all([api.getStatus(), api.getAuthMe()]);
      const identity =
        me.authType === 'cas'
          ? `CAS (${me.username || 'unknown'} / UID ${me.uid ?? '--'})`
          : 'Instance Token';
      setTestResult({
        success: true,
        msg: `连接成功! 鉴权: ${identity}, Orin v${status.version}, 队列 ${status.queue.queuedCount}/${status.queue.capacity}`,
      });
      onRefreshAll();
    } catch (err: unknown) {
      setTestResult({
        success: false,
        msg: `连接失败: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRefreshCas = async () => {
    setRefreshingCas(true);
    setCasFeedback(null);
    try {
      const refreshed = await refreshCasSessionNow();
      onCasUserUpdated(refreshed);
      setCasFeedback({
        success: true,
        msg: `CAS 会话已续期，当前账号: ${refreshed.user} (UID ${refreshed.uid ?? '--'})`,
      });
    } catch (err: unknown) {
      setCasFeedback({
        success: false,
        msg: `CAS 续期失败: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setRefreshingCas(false);
    }
  };

  return (
    <div style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1
          style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            color: 'var(--title-color)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          身份认证与节点管理
        </h1>
      </div>

      {/* QuantumOriginal CAS Session Card */}
      <div
        style={{
          padding: '24px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ fontSize: '0.875rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--title-color)' }}>
          QUANTUMORIGINAL CAS SESSION
        </div>

        {casUser ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '12px',
              backgroundColor: 'var(--background-secondary)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.8125rem',
            }}
          >
            <div>USER: <strong>{casUser.user}</strong></div>
            <div>UID: <strong>{casUser.uid ?? '--'}</strong></div>
            <div>CLIENT ID: <strong>{casUser.clientId}</strong></div>
            <div>ACCOUNT TYPE: <strong>{casUser.accountType.toUpperCase()}</strong></div>
          </div>
        ) : (
          <div style={{ fontSize: '0.8125rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
            当前未登录 QuantumOriginal CAS，正在使用应急 Instance Token 模式。
          </div>
        )}

        {casFeedback && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              backgroundColor: casFeedback.success
                ? 'color-mix(in srgb, var(--success) 10%, transparent)'
                : 'color-mix(in srgb, var(--error) 10%, transparent)',
              border: `1px solid ${casFeedback.success ? 'var(--success)' : 'var(--error)'}`,
              color: casFeedback.success ? 'var(--success)' : 'var(--error)',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {casFeedback.msg}
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {casUser ? (
            <>
              <button
                type="button"
                onClick={() => void handleRefreshCas()}
                disabled={refreshingCas}
                style={{
                  padding: '8px 14px',
                  backgroundColor: 'var(--button-primary-bg)',
                  color: 'var(--button-primary-text)',
                  border: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                }}
              >
                {refreshingCas ? 'REFRESHING...' : 'REFRESH CAS SESSION'}
              </button>
              <button
                type="button"
                onClick={() => void onSignOutCas()}
                style={{
                  padding: '8px 14px',
                  backgroundColor: 'transparent',
                  color: 'var(--error)',
                  border: '1px solid var(--error)',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                }}
              >
                SIGN OUT CAS
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => startCasLogin()}
              style={{
                padding: '8px 16px',
                backgroundColor: 'var(--button-primary-bg)',
                color: 'var(--button-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.75rem',
              }}
            >
              SIGN IN WITH QUANTUMORIGINAL CAS
            </button>
          )}
        </div>
      </div>

      {/* Saved Orin Instances Card */}
      <div
        style={{
          padding: '24px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <div style={{ fontSize: '0.875rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--title-color)' }}>
          ORIN INSTANCES (内网节点配置)
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {profiles.map((profile) => {
            const isActive = profile.id === activeId;
            return (
              <div
                key={profile.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '10px 14px',
                  backgroundColor: 'var(--background-secondary)',
                  border: `1px solid ${isActive ? 'var(--primary)' : 'var(--split)'}`,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--title-color)' }}>
                    {profile.name} {isActive ? '[ACTIVE]' : ''}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                    {profile.url || 'LOCAL DEV PROXY'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => handleActivateProfile(profile)}
                      style={{
                        padding: '5px 10px',
                        backgroundColor: 'var(--card-surface)',
                        color: 'var(--primary)',
                        border: '1px solid var(--primary)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                      }}
                    >
                      USE
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteProfile(profile.id)}
                    style={{
                      padding: '5px 10px',
                      backgroundColor: 'transparent',
                      color: 'var(--error)',
                      border: '1px solid var(--split)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.75rem',
                    }}
                  >
                    REMOVE
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddOrUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid var(--split)', paddingTop: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
            <div>
              <label htmlFor="new-instance-name" style={labelStyle}>NODE NAME</label>
              <input
                id="new-instance-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Node-Main"
                style={inputStyle}
              />
            </div>
            <div>
              <label htmlFor="new-instance-url" style={labelStyle}>DNS-01 HTTPS URL</label>
              <input
                id="new-instance-url"
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://orin-1.internal.qoriginal.vip"
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button
              type="submit"
              style={{
                padding: '8px 16px',
                backgroundColor: 'var(--button-primary-bg)',
                color: 'var(--button-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.75rem',
              }}
            >
              保存并切换节点
            </button>
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={testing}
              style={{
                padding: '8px 16px',
                backgroundColor: 'transparent',
                color: 'var(--primary)',
                border: '1px solid var(--primary)',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.75rem',
              }}
            >
              {testing ? '测试中...' : '测试当前节点连通性'}
            </button>
          </div>
        </form>

        <div style={{ borderTop: '1px solid var(--split)', paddingTop: '16px' }}>
          <label htmlFor="instance-token-setting" style={labelStyle}>
            EMERGENCY INSTANCE TOKEN (当前节点应急令牌，可选)
          </label>
          <div style={{ display: 'flex', gap: '10px' }}>
            <input
              id="instance-token-setting"
              type="password"
              autoComplete="off"
              placeholder="仅在未启用 CAS 或排查故障时填写，存当前标签页会话"
              value={emergencyToken}
              onChange={(e) => setEmergencyToken(e.target.value)}
              style={inputStyle}
            />
            <button
              type="button"
              onClick={handleSaveEmergencyToken}
              style={{
                padding: '8px 14px',
                backgroundColor: 'var(--background-secondary)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              APPLY
            </button>
          </div>
        </div>

        {testResult && (
          <div
            role="alert"
            style={{
              padding: '12px',
              backgroundColor: testResult.success
                ? 'color-mix(in srgb, var(--success) 10%, transparent)'
                : 'color-mix(in srgb, var(--error) 10%, transparent)',
              border: `1px solid ${testResult.success ? 'var(--success)' : 'var(--error)'}`,
              color: testResult.success ? 'var(--success)' : 'var(--error)',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {testResult.msg}
          </div>
        )}
      </div>

      <div
        style={{
          padding: '20px',
          backgroundColor: 'var(--card-surface)',
          border: '1px solid var(--split)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.75rem',
          color: 'var(--text-secondary)',
          lineHeight: '1.6',
        }}
      >
        <div style={{ fontWeight: 700, color: 'var(--title-color)', marginBottom: '8px' }}>
          关于 ORIN CI/CD 引擎
        </div>
        <div>
          Orin 是 Quantum Original 专为自动化更新服务端服务打造的高性能轻量 CI/CD 工具。
        </div>
        <div style={{ marginTop: '4px' }}>
          - 命名源自东方 Project 角色“火焰猫 燐 (Kaenbyou Rin)”
        </div>
        <div>- 采用 Kotlin + Ktor Netty 与 QuantumOriginal CAS 统一认证架构</div>
        <div>- 遵循 Quantum Original Strict Right-Angle 纯直角工业设计系统规范</div>
        <div style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
          Copyright (c) 2026 Quantum Original & Holographic Lab.
        </div>
      </div>
    </div>
  );
};
