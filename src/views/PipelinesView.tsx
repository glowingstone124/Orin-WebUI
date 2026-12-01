import React, { useState } from 'react';
import { Pipeline } from '../types/orin';

interface PipelinesViewProps {
  pipelines: Pipeline[];
  onTriggerPipeline: (pipeline: Pipeline) => void;
  onViewPipeline: (pipeline: Pipeline) => void;
  onEditPipeline: (pipeline: Pipeline) => void;
  onNewPipeline: () => void;
  onDeletePipeline: (name: string) => void;
  onOpenEvaluateModal: () => void;
  onEditScript?: (name: string) => void;
}

export const PipelinesView: React.FC<PipelinesViewProps> = ({
  pipelines,
  onTriggerPipeline,
  onViewPipeline,
  onEditPipeline,
  onNewPipeline,
  onDeletePipeline,
  onOpenEvaluateModal,
  onEditScript,
}) => {
  const [filter, setFilter] = useState('');
  const [triggerFilter, setTriggerFilter] = useState<string>('ALL');

  // Search filter by pipeline name, action name, repository, or trigger mode
  const filtered = pipelines.filter((p) => {
    if (triggerFilter !== 'ALL') {
      const hasTrigger = p.triggers.some(
        (t) => t.toUpperCase() === triggerFilter.toUpperCase()
      );
      if (!hasTrigger) return false;
    }

    const q = filter.trim().toLowerCase();
    if (!q) return true;

    const matchName = p.name.toLowerCase().includes(q);
    const matchRepo = Boolean(p.repository && p.repository.toLowerCase().includes(q));
    const matchActions = Boolean(p.actions && p.actions.some((a) => a.toLowerCase().includes(q)));
    const matchTriggers = Boolean(p.triggers && p.triggers.some((t) => t.toLowerCase().includes(q)));

    return matchName || matchRepo || matchActions || matchTriggers;
  });

  const renderTriggerBadges = (triggers: string[]) => {
    if (!triggers || triggers.length === 0) {
      return (
        <span
          style={{
            padding: '2px 6px',
            fontSize: '0.6875rem',
            fontFamily: 'var(--font-mono)',
            border: '1px solid var(--split)',
            color: 'var(--text-muted)',
          }}
        >
          NONE
        </span>
      );
    }

    return triggers.map((trig) => {
      const norm = trig.toUpperCase();
      let color = 'var(--text-main)';
      let border = 'var(--split)';
      let bg = 'var(--background-secondary)';

      if (norm === 'MANUAL') {
        color = 'var(--primary)';
        border = 'var(--primary)';
        bg = 'color-mix(in srgb, var(--primary) 10%, transparent)';
      } else if (norm === 'GITHUB') {
        color = 'var(--info)';
        border = 'var(--info)';
        bg = 'color-mix(in srgb, var(--info) 10%, transparent)';
      } else if (norm === 'CRON') {
        color = 'var(--warning)';
        border = 'var(--warning)';
        bg = 'color-mix(in srgb, var(--warning) 10%, transparent)';
      }

      return (
        <span
          key={trig}
          style={{
            padding: '2px 6px',
            fontSize: '0.6875rem',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            border: `1px solid ${border}`,
            backgroundColor: bg,
            color,
          }}
        >
          {norm}
        </span>
      );
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header & Search / Filters */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: '1.5rem',
              fontWeight: 700,
              color: 'var(--title-color)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            流水线管理 ({pipelines.length})
          </h1>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Search filter input (by pipeline name or action name) */}
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="搜索流水线名称或 Action 步骤..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              style={{
                padding: '8px 12px',
                width: '260px',
                backgroundColor: 'var(--card-surface)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.8125rem',
              }}
            />
            {filter && (
              <button
                type="button"
                onClick={() => setFilter('')}
                title="清空搜索"
                style={{
                  padding: '8px 10px',
                  backgroundColor: 'var(--card-surface)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--split)',
                  borderLeft: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                CLEAR
              </button>
            )}
          </div>

          {/* Trigger Mode Filter Chips */}
          <div style={{ display: 'flex', gap: '4px' }}>
            {(['ALL', 'MANUAL', 'GITHUB', 'CRON'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTriggerFilter(mode)}
                style={{
                  padding: '7px 10px',
                  fontSize: '0.75rem',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  backgroundColor:
                    triggerFilter === mode ? 'var(--primary)' : 'var(--card-surface)',
                  color:
                    triggerFilter === mode
                      ? 'var(--button-primary-text)'
                      : 'var(--text-secondary)',
                  border: '1px solid var(--split)',
                  cursor: 'pointer',
                }}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenEvaluateModal}
            style={{
              padding: '8px 14px',
              backgroundColor: 'var(--card-surface)',
              color: 'var(--primary)',
              border: '1px solid var(--primary)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              fontSize: '0.75rem',
              cursor: 'pointer',
            }}
          >
            EVALUATE AVERAGE DURATION
          </button>

          <button
            type="button"
            onClick={onNewPipeline}
            style={{
              padding: '8px 16px',
              backgroundColor: 'var(--button-primary-bg)',
              color: 'var(--button-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              fontSize: '0.75rem',
              cursor: 'pointer',
            }}
          >
            + NEW PIPELINE
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          style={{
            padding: '32px',
            textAlign: 'center',
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {pipelines.length === 0
            ? '未找到流水线配置。点击上方 "+ NEW PIPELINE" 快速创建。'
            : '未找到匹配的流水线。可尝试清空搜索条件或切换触发模式过滤。'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {filtered.map((pipeline) => {
            const m = pipeline.metrics;

            return (
              <div
                key={pipeline.name}
                style={{
                  backgroundColor: 'var(--card-surface)',
                  border: '1px solid var(--split)',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '1.125rem',
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--title-color)',
                          cursor: 'pointer',
                        }}
                        onClick={() => onViewPipeline(pipeline)}
                      >
                        {pipeline.name}
                      </span>

                      <span
                        style={{
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 6px',
                          backgroundColor: pipeline.enabled
                            ? 'color-mix(in srgb, var(--success) 12%, transparent)'
                            : 'color-mix(in srgb, var(--text-muted) 12%, transparent)',
                          color: pipeline.enabled ? 'var(--success)' : 'var(--text-muted)',
                          border: `1px solid ${
                            pipeline.enabled ? 'var(--success)' : 'var(--split)'
                          }`,
                        }}
                      >
                        {pipeline.enabled ? 'ENABLED' : 'DISABLED'}
                      </span>

                      {/* Trigger Mode Badges */}
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {renderTriggerBadges(pipeline.triggers)}
                      </div>

                      {/* Average Duration Evaluation Badge */}
                      <span
                        style={{
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 8px',
                          backgroundColor: 'var(--background-secondary)',
                          color: m && m.runsCount > 0 ? 'var(--primary)' : 'var(--text-muted)',
                          border: '1px solid var(--split)',
                        }}
                      >
                        {m && m.runsCount > 0
                          ? `AVG: ${(m.avgDurationMs / 1000).toFixed(2)}s (${m.runsCount}次运行)`
                          : 'AVG: 无历史运行'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '16px',
                        alignItems: 'center',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-secondary)',
                        marginTop: '8px',
                      }}
                    >
                      <div>
                        REPOSITORY: <strong>{pipeline.repository || 'ALL (ANY)'}</strong>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>MANUAL AUTH:</span>
                        <strong
                          style={{
                            color: pipeline.hasManualToken ? 'var(--success)' : 'var(--warning)',
                          }}
                        >
                          {pipeline.hasManualToken ? 'CONFIGURED' : 'NOT SET'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Pipeline Actions: VIEW, EDIT, TRIGGER, DELETE */}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => onViewPipeline(pipeline)}
                      style={{
                        padding: '6px 12px',
                        backgroundColor: 'var(--background-secondary)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--split)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      VIEW (查看)
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditPipeline(pipeline)}
                      style={{
                        padding: '6px 12px',
                        backgroundColor: 'var(--background-secondary)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--split)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      EDIT (编辑)
                    </button>

                    <button
                      type="button"
                      onClick={() => onTriggerPipeline(pipeline)}
                      disabled={!pipeline.enabled}
                      style={{
                        padding: '6px 16px',
                        backgroundColor: 'var(--button-primary-bg)',
                        color: 'var(--button-primary-text)',
                        border: 'none',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        fontSize: '0.75rem',
                        cursor: pipeline.enabled ? 'pointer' : 'not-allowed',
                        opacity: pipeline.enabled ? 1 : 0.5,
                      }}
                    >
                      TRIGGER (触发)
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`确定删除流水线 ${pipeline.name} 吗？`)) {
                          onDeletePipeline(pipeline.name);
                        }
                      }}
                      style={{
                        padding: '6px 10px',
                        backgroundColor: 'transparent',
                        color: 'var(--error)',
                        border: '1px solid var(--split)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      DELETE
                    </button>
                  </div>
                </div>

                {/* Actions list */}
                <div
                  style={{
                    borderTop: '1px solid var(--split)',
                    paddingTop: '12px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-muted)',
                      marginBottom: '8px',
                      textTransform: 'uppercase',
                    }}
                  >
                    Action Execution Steps ({pipeline.actions.length}):
                  </div>
                  {pipeline.actions.length === 0 ? (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      (无配置 Action 步骤)
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {pipeline.actions.map((act, index) => (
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
                            color: 'var(--text-main)',
                          }}
                        >
                          <span style={{ color: 'var(--primary)', fontWeight: 600 }}>
                            #{index + 1}
                          </span>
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
                              EDIT SCRIPT
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
