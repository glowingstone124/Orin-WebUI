import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { Pipeline, PipelineSavePayload } from '../types/orin';

interface PipelineFormModalProps {
  isOpen: boolean;
  mode: 'new' | 'edit';
  pipeline: Pipeline | null;
  availableActions: string[];
  onClose: () => void;
  onSaved: () => void;
  onEditScript?: (name?: string) => void;
}

export const PipelineFormModal: React.FC<PipelineFormModalProps> = ({
  isOpen,
  mode,
  pipeline,
  availableActions,
  onClose,
  onSaved,
  onEditScript,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [pushBranch, setPushBranch] = useState('');
  const [repository, setRepository] = useState('');
  const [triggers, setTriggers] = useState<string[]>(['manual']);
  const [manualToken, setManualToken] = useState('');
  const [clearManualToken, setClearManualToken] = useState(false);
  const [actions, setActions] = useState<string[]>([]);
  const [newActionInput, setNewActionInput] = useState('');
  const [autoTest, setAutoTest] = useState(false);
  const [codeStats, setCodeStats] = useState(false);
  const [testTool, setTestTool] = useState('auto');
  const [testCommand, setTestCommand] = useState('');
  const [testAction, setTestAction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setError(null);
      setSubmitting(false);
      setNewActionInput('');

      if (mode === 'edit' && pipeline) {
        setName(pipeline.name);
        setEnabled(pipeline.enabled);
        setPushBranch(pipeline.pushBranch || '');
        setRepository(pipeline.repository || '');
        setTriggers([...pipeline.triggers]);
        setManualToken('');
        setClearManualToken(false);
        setActions([...pipeline.actions]);
        setAutoTest(Boolean(pipeline.autoTest));
        setCodeStats(Boolean(pipeline.codeStats));
        setTestTool(pipeline.testTool || 'auto');
        setTestCommand(pipeline.testCommand || '');
        setTestAction(pipeline.testAction || '');
      } else {
        setName('');
        setEnabled(true);
        setRepository('');
        setPushBranch('');
        setTriggers(['manual']);
        setManualToken('');
        setClearManualToken(false);
        setActions([]);
        setAutoTest(false);
        setCodeStats(false);
        setTestTool('auto');
        setTestCommand('');
        setTestAction('');
      }

      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [isOpen, mode, pipeline]);

  const handleToggleTrigger = (trigger: string) => {
    if (triggers.includes(trigger)) {
      setTriggers(triggers.filter((t) => t !== trigger));
    } else {
      setTriggers([...triggers, trigger]);
    }
  };

  const handleAddAction = () => {
    const trimmed = newActionInput.trim();
    if (trimmed && !actions.includes(trimmed)) {
      setActions([...actions, trimmed]);
      setNewActionInput('');
    }
  };

  const handleRemoveAction = (index: number) => {
    setActions(actions.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('流水线名称不能为空');
      return;
    }

    if (triggers.length === 0) {
      setError('至少需要勾选一个触发源 (Triggers)');
      return;
    }

    if (autoTest && testTool === 'custom' && !testCommand.trim()) {
      setError('testTool 为 custom 时必须填写测试命令 (testCommand)');
      return;
    }
    if (autoTest && testTool === 'action' && !testAction.trim()) {
      setError('testTool 为 action 时必须填写测试动作名 (testAction)');
      return;
    }

    setSubmitting(true);
    const payload: PipelineSavePayload = {
      name: name.trim(),
      enabled,
      pushBranch: triggers.includes('github.push') ? pushBranch.trim() : '',
      repository: repository.trim() || null,
      triggers,
      manualToken: manualToken.trim() || null,
      clearManualToken: mode === 'edit' ? clearManualToken : undefined,
      actions,
      autoTest,
      codeStats,
      testTool: autoTest ? testTool : 'auto',
      testCommand: autoTest && testTool !== 'action' && testCommand.trim() ? testCommand.trim() : null,
      testAction: autoTest && testTool === 'action' ? testAction.trim() : null,
    };

    try {
      if (mode === 'new') {
        await api.createPipeline(payload);
      } else {
        await api.updatePipeline(name, payload);
      }
      onSaved();
      dialogRef.current?.close();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="pipeline-form-title"
      style={{
        border: '1px solid var(--split)',
        backgroundColor: 'var(--card-surface)',
        color: 'var(--text-main)',
        padding: '24px',
        width: '560px',
        maxWidth: '92vw',
        margin: 'auto',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          borderBottom: '1px solid var(--split)',
          paddingBottom: '12px',
        }}
      >
        <h2
          id="pipeline-form-title"
          style={{
            fontSize: '1.125rem',
            fontWeight: 700,
            color: 'var(--title-color)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {mode === 'new' ? '新建流水线' : `编辑流水线：${pipeline?.name}`}
        </h2>
        <button
          type="button"
          onClick={() => {
            dialogRef.current?.close();
            onClose();
          }}
          aria-label="关闭对话框"
          style={{
            background: 'none',
            border: 'none',
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          关闭
        </button>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <label
            htmlFor="pipeline-name-input"
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
            }}
          >
            流水线名称 *
          </label>
          <input
            id="pipeline-name-input"
            type="text"
            required
            disabled={mode === 'edit'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如: build-and-deploy"
            style={{
              width: '100%',
              padding: '8px 12px',
              backgroundColor: mode === 'edit' ? 'var(--background-secondary)' : 'var(--background)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              cursor: mode === 'edit' ? 'not-allowed' : 'text',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            id="pipeline-enabled-input"
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <label
            htmlFor="pipeline-enabled-input"
            style={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-main)',
              cursor: 'pointer',
            }}
          >
            启用流水线
          </label>
        </div>

        <div>
          <label
            htmlFor="pipeline-repo-input"
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
            }}
          >
            代码仓库（留空则匹配全部）
          </label>
          <input
            id="pipeline-repo-input"
            type="text"
            value={repository}
            onChange={(e) => setRepository(e.target.value)}
            placeholder="例如: QuantumOriginal"
            style={{
              width: '100%',
              padding: '8px 12px',
              backgroundColor: 'var(--background)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
            }}
          />
          {triggers.includes('github.push') && <label style={{ display: 'grid', gap: 6, marginTop: 12 }}>
            推送分支（留空匹配所有分支和标签）
            <input value={pushBranch} onChange={e => setPushBranch(e.target.value)} placeholder="master"
              style={{ padding: '8px 12px', border: '1px solid var(--split)', background: 'var(--background)', color: 'var(--text-main)' }} />
          </label>}
        </div>

        <div>
          <span
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '8px',
            }}
          >
            触发方式 *
          </span>
          <div style={{ display: 'flex', gap: '16px' }}>
            {['manual', 'github.push', 'cluster'].map((tr) => (
              <label
                key={tr}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.8125rem',
                  fontFamily: 'var(--font-mono)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={triggers.includes(tr)}
                  onChange={() => handleToggleTrigger(tr)}
                />
                <span>{tr}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="pipeline-token-input"
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
            }}
          >
            手动触发令牌
          </label>
          <input
            id="pipeline-token-input"
            type="password"
            autoComplete="new-password"
            disabled={clearManualToken}
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder={
              mode === 'edit'
                ? '留空保留现有密钥，输入新值可更换'
                : '输入触发时的鉴权密钥'
            }
            style={{
              width: '100%',
              padding: '8px 12px',
              backgroundColor: 'var(--background)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
            }}
          />
          {mode === 'edit' && pipeline?.hasManualToken && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                marginTop: '8px',
                fontSize: '0.75rem',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={clearManualToken}
                onChange={(e) => setClearManualToken(e.target.checked)}
              />
              <span>清除现有 manualToken</span>
            </label>
          )}
        </div>

        <div>
          <span
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
            }}
          >
            执行动作
          </span>

          <div
            className="pipeline-action-controls"
            style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}
          >
            <input
              type="text"
              list="available-actions-list"
              value={newActionInput}
              onChange={(e) => setNewActionInput(e.target.value)}
              placeholder="选择或输入 action 动作名..."
              style={{
                padding: '6px 10px',
                backgroundColor: 'var(--background)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.8125rem',
              }}
            />
            <datalist id="available-actions-list">
              {availableActions.map((act) => (
                <option key={act} value={act} />
              ))}
            </datalist>
            <button
              type="button"
              onClick={handleAddAction}
              style={{
                padding: '6px 12px',
                backgroundColor: 'var(--background-secondary)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              添加步骤
            </button>
            {onEditScript && (
              <button
                type="button"
                onClick={() => onEditScript(newActionInput.trim() || undefined)}
                style={{
                  padding: '6px 12px',
                  backgroundColor: 'var(--background)',
                  color: 'var(--primary)',
                  border: '1px solid var(--primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                }}
              >
                编辑或新建脚本
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', minHeight: '32px' }}>
            {actions.length === 0 ? (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                (暂未添加任何 Action 步骤)
              </span>
            ) : (
              actions.map((act, index) => (
                <div
                  key={index}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 8px',
                    backgroundColor: 'var(--background-secondary)',
                    border: '1px solid var(--split)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.75rem',
                  }}
                >
                  <span style={{ color: 'var(--primary)', fontWeight: 600 }}>#{index + 1}</span>
                  <span>{act}</span>
                  {onEditScript && (
                    <button
                      type="button"
                      onClick={() => onEditScript(act)}
                      title={`编辑脚本: ${act}`}
                      style={{
                        padding: '1px 5px',
                        fontSize: '0.6875rem',
                        backgroundColor: 'transparent',
                        border: '1px solid var(--split)',
                        color: 'var(--primary)',
                        fontFamily: 'var(--font-mono)',
                        cursor: 'pointer',
                      }}
                    >
                      编辑
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveAction(index)}
                    aria-label={`移除动作 ${act}`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--error)',
                      fontWeight: 700,
                      padding: '0 2px',
                    }}
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <span
            style={{
              display: 'block',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
            }}
          >
            自动测试（推送时运行）
          </span>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
              cursor: 'pointer',
              marginBottom: '10px',
            }}
          >
            <input
              type="checkbox"
              checked={autoTest}
              onChange={(e) => setAutoTest(e.target.checked)}
            />
            <span>启用自动测试 (与部署动作并行执行，互不影响)</span>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.8125rem',
              fontFamily: 'var(--font-mono)',
              cursor: 'pointer',
              marginBottom: '10px',
            }}
          >
            <input
              type="checkbox"
              checked={codeStats}
              onChange={(e) => setCodeStats(e.target.checked)}
            />
            <span>统计代码行数 (每次推送记录总行数、文件数与语言分布)</span>
          </label>

          {autoTest && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label
                  htmlFor="pipeline-test-tool-input"
                  style={{
                    display: 'block',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  测试工具
                </label>
                <select
                  id="pipeline-test-tool-input"
                  value={testTool}
                  onChange={(e) => setTestTool(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    backgroundColor: 'var(--background)',
                    color: 'var(--text-main)',
                    border: '1px solid var(--split)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <option value="auto">auto (按仓库标记自动探测)</option>
                  <option value="gradle">gradle</option>
                  <option value="maven">maven</option>
                  <option value="npm">npm</option>
                  <option value="cargo">cargo</option>
                  <option value="custom">custom (自定义命令)</option>
                  <option value="action">action（Kotlin Script 动作）</option>
                </select>
              </div>

              {testTool === 'custom' && (
                <div>
                  <label
                    htmlFor="pipeline-test-command-input"
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                    }}
                  >
                    测试命令（在仓库根目录执行）*
                  </label>
                  <input
                    id="pipeline-test-command-input"
                    type="text"
                    value={testCommand}
                    onChange={(e) => setTestCommand(e.target.value)}
                    placeholder="例如: ./gradlew test --console=plain"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      backgroundColor: 'var(--background)',
                      color: 'var(--text-main)',
                      border: '1px solid var(--split)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                </div>
              )}

              {testTool === 'action' && (
                <div>
                  <label
                    htmlFor="pipeline-test-action-input"
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                    }}
                  >
                    测试动作（使用 orin.testing 上送结果）*
                  </label>
                  <input
                    id="pipeline-test-action-input"
                    type="text"
                    list="available-actions-list"
                    value={testAction}
                    onChange={(e) => setTestAction(e.target.value)}
                    placeholder="选择或输入 action 动作名..."
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      backgroundColor: 'var(--background)',
                      color: 'var(--text-main)',
                      border: '1px solid var(--split)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                </div>
              )}

              {testTool !== 'custom' && testTool !== 'action' && (
                <div>
                  <label
                    htmlFor="pipeline-test-command-override-input"
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                    }}
                  >
                    覆盖测试命令（可选）
                  </label>
                  <input
                    id="pipeline-test-command-override-input"
                    type="text"
                    value={testCommand}
                    onChange={(e) => setTestCommand(e.target.value)}
                    placeholder="留空使用工具预设命令"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      backgroundColor: 'var(--background)',
                      color: 'var(--text-main)',
                      border: '1px solid var(--split)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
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
            {error}
          </div>
        )}

        <div
          className="pipeline-form-footer"
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '12px',
            borderTop: '1px solid var(--split)',
            paddingTop: '16px',
            marginTop: '8px',
          }}
        >
          <button
            type="button"
            onClick={() => {
              dialogRef.current?.close();
              onClose();
            }}
            style={{
              padding: '8px 16px',
              backgroundColor: 'transparent',
              color: 'var(--text-secondary)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
            }}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: '8px 20px',
              backgroundColor: 'var(--button-primary-bg)',
              color: 'var(--button-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? '正在保存' : mode === 'new' ? '创建流水线' : '保存更改'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
