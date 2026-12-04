import React, { useState, type CSSProperties } from 'react';
import { QoAuthUser } from '@quantumoriginal/login-sdk';
import { api } from '../api/client';
import { InstanceManager } from '../components/InstanceManager';
import { refreshCasSessionNow, startCasLogin } from '../auth/cas';
import type { ThemeSeedPreset } from '../theme/m3Theme';
import { InstanceHealth, OrinInstanceProfile } from '../types/orin';

interface SettingsViewProps {
  casUser: QoAuthUser | null;
  seedColor: string;
  seedPresets: ThemeSeedPreset[];
  instances: OrinInstanceProfile[];
  activeInstanceId: string;
  health: Record<string, InstanceHealth>;
  onSeedColorChange: (color: string) => void;
  onCasUserUpdated: (user: QoAuthUser | null) => void;
  onSignOutCas: () => Promise<void>;
  onActivateInstance: (profile: OrinInstanceProfile) => void | Promise<void>;
  onInstancesUpdated: () => void;
  onProbed: (profile: OrinInstanceProfile, health: InstanceHealth) => void;
  onRefreshAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  casUser,
  seedColor,
  seedPresets,
  instances,
  activeInstanceId,
  health,
  onSeedColorChange,
  onCasUserUpdated,
  onSignOutCas,
  onActivateInstance,
  onInstancesUpdated,
  onProbed,
  onRefreshAll,
}) => {
  const [testResult, setTestResult] = useState<{ success: boolean; msg: string } | null>(null);
  const [casFeedback, setCasFeedback] = useState<{ success: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [refreshingCas, setRefreshingCas] = useState(false);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const [status, me] = await Promise.all([api.getStatus(), api.getAuthMe()]);
      const identity =
        me.authType === 'cas'
          ? `CAS 用户 ${me.username || '未知'}（ID ${me.uid ?? '--'}）`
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
        msg: `CAS 会话已续期，当前账号：${refreshed.user}（ID ${refreshed.uid ?? '--'}）`,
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
    <div className="orin-page orin-page--settings" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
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

      <section className="orin-theme-settings">
        <h2>Material Design 3 外观</h2>
        <div className="orin-theme-seeds" role="group" aria-label="主题种子色">
          {seedPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="orin-theme-seed"
              style={{ '--seed-color': preset.color } as CSSProperties}
              aria-pressed={seedColor.toLowerCase() === preset.color.toLowerCase()}
              onClick={() => onSeedColorChange(preset.color)}
            >
              <md-ripple />
              <span className="orin-theme-seed__swatch" aria-hidden="true" />
              <span>{preset.label}</span>
            </button>
          ))}
          <label className="orin-theme-picker">
            <span>自定义种子色</span>
            <input
              type="color"
              value={seedColor}
              aria-label="选择自定义 Material Design 3 种子色"
              onChange={(event) => onSeedColorChange(event.target.value)}
            />
            <code>{seedColor.toUpperCase()}</code>
          </label>
        </div>
      </section>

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
          QuantumOriginal CAS 会话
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
            <div>账号：<strong>{casUser.user}</strong></div>
            <div>用户 ID：<strong>{casUser.uid ?? '--'}</strong></div>
            <div>客户端：<strong>{casUser.clientId}</strong></div>
            <div>账号类型：<strong>{casUser.accountType}</strong></div>
          </div>
        ) : (
          <div style={{ fontSize: '0.8125rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
            当前未登录 QuantumOriginal CAS，正在使用应急实例令牌。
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
                {refreshingCas ? '正在续期' : '续期 CAS 会话'}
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
                退出 CAS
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
              使用 QuantumOriginal CAS 登录
            </button>
          )}
        </div>
      </div>

      {/* Orin Instances Card */}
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
          Orin 实例配置
        </div>

        <InstanceManager
          mode="settings"
          instances={instances}
          activeId={activeInstanceId}
          health={health}
          onActivate={onActivateInstance}
          onProfilesChanged={onInstancesUpdated}
          onProbed={onProbed}
        />

        <div style={{ borderTop: '1px solid var(--split)', paddingTop: '16px' }}>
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
          关于 Orin
        </div>
        <div>
          Orin 是 Quantum Original 专为自动化更新服务端服务打造的高性能轻量 CI/CD 工具。
        </div>
        <div style={{ marginTop: '4px' }}>
          - 命名源自东方 Project 角色“火焰猫 燐 (Kaenbyou Rin)”
        </div>
        <div>        - 采用 Kotlin + Ktor Netty 与 QuantumOriginal CAS 统一认证</div>
        <div>- 遵循 Quantum Original Material Design 3 设计系统规范</div>
        <div style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
          Copyright (c) 2026 Quantum Original & Holographic Lab.
        </div>
      </div>
    </div>
  );
};
