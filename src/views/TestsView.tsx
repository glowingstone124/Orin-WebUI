import React, { useEffect, useMemo, useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { CodeStats, TestRun, TestRunStatusType } from '../types/orin';

export function formatTestDuration(durationMs: number | null | undefined): string {
  if (durationMs == null || durationMs < 0) return '--';
  const totalSeconds = Math.floor(durationMs / 1000);
  if (totalSeconds < 1) {
    return durationMs > 0 ? '<1s' : '0s';
  }
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  if (minutes < 60) {
    return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

interface TestsViewProps {
  testRuns: TestRun[];
  codeStats: CodeStats[];
  onRefresh: () => void;
  onSelectJobLogs: (jobId: string) => void;
}

const TEST_STATUSES: (TestRunStatusType | 'ALL')[] = ['ALL', 'PASSED', 'FAILED', 'ERROR'];
const TEST_STATUS_LABELS: Record<TestRunStatusType | 'ALL', string> = {
  ALL: '全部',
  PASSED: '通过',
  FAILED: '失败',
  ERROR: '错误',
};

export const TestsView: React.FC<TestsViewProps> = ({
  testRuns,
  codeStats,
  onRefresh,
  onSelectJobLogs,
}) => {
  const [statusFilter, setStatusFilter] = useState<TestRunStatusType | 'ALL'>('ALL');
  const [pipelineFilter, setPipelineFilter] = useState<string>('ALL');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);

  const pipelineOptions = useMemo(
    () => Array.from(new Set(testRuns.map((r) => r.pipelineName))).sort(),
    [testRuns]
  );

  const filteredRuns = useMemo(
    () =>
      testRuns.filter((r) => {
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (pipelineFilter !== 'ALL' && r.pipelineName !== pipelineFilter) return false;
        return true;
      }),
    [testRuns, statusFilter, pipelineFilter]
  );

  // Keep the selection on a run that is still visible; default to the newest one.
  useEffect(() => {
    if (filteredRuns.length === 0) {
      setSelectedRunId(null);
      return;
    }
    if (selectedRunId == null || !filteredRuns.some((r) => r.id === selectedRunId)) {
      setSelectedRunId(filteredRuns[0].id);
    }
  }, [filteredRuns, selectedRunId]);

  const selectedRun = filteredRuns.find((r) => r.id === selectedRunId) || null;
  const selectedStats =
    selectedRun != null
      ? codeStats.find((s) => s.commitSha === selectedRun.commitSha && s.pipelineName === selectedRun.pipelineName)
      : null;

  const summary = useMemo(() => {
    const finished = testRuns.filter((r) => r.status !== 'ERROR');
    const passed = finished.filter((r) => r.status === 'PASSED').length;
    const rate = finished.length > 0 ? Math.round((passed / finished.length) * 100) : null;
    return { total: testRuns.length, rate };
  }, [testRuns]);

  return (
    <div className="orin-page orin-page--tests" style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: 'calc(100vh - 120px)' }}>
      {/* Top Header & Filters */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <h1
          style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            color: 'var(--title-color)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          测试洞察 ({testRuns.length})
          {summary.rate != null && (
            <span
              style={{
                fontSize: '0.875rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginLeft: '12px',
              }}
            >
              通过率 {summary.rate}%
            </span>
          )}
        </h1>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            aria-label="按流水线筛选"
            value={pipelineFilter}
            onChange={(e) => setPipelineFilter(e.target.value)}
            style={{
              padding: '6px 10px',
              backgroundColor: 'var(--card-surface)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
            }}
          >
            <option value="ALL">全部流水线</option>
            {pipelineOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <div style={{ display: 'flex', gap: '4px' }}>
            {TEST_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: '5px 10px',
                  fontSize: '0.75rem',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  backgroundColor: statusFilter === st ? 'var(--primary)' : 'var(--card-surface)',
                  color: statusFilter === st ? 'var(--button-primary-text)' : 'var(--text-secondary)',
                  border: '1px solid var(--split)',
                  cursor: 'pointer',
                }}
              >
                {TEST_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            style={{
              padding: '5px 12px',
              fontSize: '0.75rem',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              backgroundColor: 'var(--card-surface)',
              color: 'var(--text-main)',
              border: '1px solid var(--split)',
              cursor: 'pointer',
            }}
          >
            刷新
          </button>
        </div>
      </div>

      {/* Main Two-Pane View */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(330px, 400px) 1fr',
          gap: '16px',
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* Left Pane: Test Run List */}
        <div
          style={{
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--split)',
              fontSize: '0.75rem',
              fontWeight: 600,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--background-secondary)',
            }}
          >
            测试记录（{filteredRuns.length}
            {filteredRuns.length !== testRuns.length ? ` / ${testRuns.length}` : ''}）
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {filteredRuns.length === 0 ? (
              <div
                style={{
                  padding: '24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.8125rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {testRuns.length === 0
                  ? '暂无测试记录。为流水线启用 autoTest 后，推送将自动产生测试运行。'
                  : '没有匹配当前筛选的测试记录'}
              </div>
            ) : (
              filteredRuns.map((run) => {
                const isSelected = run.id === selectedRunId;
                return (
                  <div
                    key={run.id}
                    onClick={() => setSelectedRunId(run.id)}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid var(--split)',
                      cursor: 'pointer',
                      backgroundColor: isSelected
                        ? 'color-mix(in srgb, var(--primary) 12%, transparent)'
                        : 'transparent',
                      borderLeft: isSelected ? '3px solid var(--primary)' : '3px solid transparent',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--title-color)',
                          fontSize: '0.875rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {run.pipelineName}
                      </span>
                      <StatusBadge status={run.status} />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <span>{run.repository || 'unknown repo'}</span>
                      <span>{new Date(run.createdAt).toLocaleTimeString()}</span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        提交摘要：<strong>{run.commitSha ? run.commitSha.slice(0, 7) : '--'}</strong>
                      </span>
                      <span>{formatTestDuration(run.durationMs)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Selected Run Details */}
        <div
          style={{
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {selectedRun ? (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div
                style={{
                  padding: '16px',
                  borderBottom: '1px solid var(--split)',
                  backgroundColor: 'var(--background-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: '1.125rem',
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--title-color)',
                    }}
                  >
                    {selectedRun.pipelineName}
                  </span>
                  <StatusBadge status={selectedRun.status} />
                  {selectedRun.jobId && (
                    <button
                      type="button"
                      onClick={() => onSelectJobLogs(selectedRun.jobId as string)}
                      style={{
                        padding: '3px 10px',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        backgroundColor: 'var(--card-surface)',
                        color: 'var(--primary)',
                        border: '1px solid var(--primary)',
                        cursor: 'pointer',
                      }}
                    >
                      查看任务日志
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '12px',
                    fontSize: '0.75rem',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>仓库</div>
                    <div style={{ color: 'var(--text-main)' }}>{selectedRun.repository || '--'}</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>提交记录</div>
                    <div style={{ color: 'var(--text-main)' }}>
                      {selectedRun.commitSha ? selectedRun.commitSha.slice(0, 12) : '--'}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>分支</div>
                    <div style={{ color: 'var(--text-main)' }}>{selectedRun.ref || '--'}</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>耗时</div>
                    <div style={{ color: 'var(--text-main)' }}>
                      {formatTestDuration(selectedRun.durationMs)}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>退出码</div>
                    <div style={{ color: 'var(--text-main)' }}>
                      {selectedRun.exitCode != null ? selectedRun.exitCode : '--'}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>创建时间</div>
                    <div style={{ color: 'var(--text-main)' }}>
                      {new Date(selectedRun.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>代码行数</div>
                    <div style={{ color: 'var(--text-main)' }}>
                      {selectedStats
                        ? `${selectedStats.totalLines.toLocaleString()} (${selectedStats.fileCount} files)`
                        : '--'}
                    </div>
                  </div>
                </div>

                {selectedStats && Object.keys(selectedStats.languageBreakdown).length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: '0.6875rem',
                        color: 'var(--text-muted)',
                        fontFamily: 'var(--font-mono)',
                        marginBottom: '4px',
                      }}
                    >
                      语言行数分布
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {Object.entries(selectedStats.languageBreakdown)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 8)
                        .map(([lang, lines]) => (
                          <span
                            key={lang}
                            style={{
                              padding: '2px 8px',
                              backgroundColor: 'var(--background-secondary)',
                              border: '1px solid var(--split)',
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.6875rem',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {lang}: {lines.toLocaleString()}
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                {selectedRun.command && (
                  <div>
                    <div
                      style={{
                        fontSize: '0.6875rem',
                        color: 'var(--text-muted)',
                        fontFamily: 'var(--font-mono)',
                        marginBottom: '4px',
                      }}
                    >
                      命令
                    </div>
                    <code
                      style={{
                        display: 'block',
                        padding: '8px 12px',
                        backgroundColor: 'var(--card-surface)',
                        border: '1px solid var(--split)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        color: 'var(--text-main)',
                        wordBreak: 'break-all',
                      }}
                    >
                      {selectedRun.command}
                    </code>
                  </div>
                )}

                {selectedRun.summary && (
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      fontFamily: 'var(--font-mono)',
                      padding: '8px 12px',
                      border: `1px solid ${
                        selectedRun.status === 'PASSED' ? 'var(--success)' : 'var(--error)'
                      }`,
                      color: selectedRun.status === 'PASSED' ? 'var(--success)' : 'var(--error)',
                    }}
                  >
                    {selectedRun.summary}
                  </div>
                )}
              </div>

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.8125rem',
                  padding: '24px',
                  textAlign: 'center',
                }}
              >
                测试日志位于对应任务的日志中，可跳转到任务详情查看。
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.875rem',
              }}
            >
              请从左侧选择一次测试运行查看详情。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
