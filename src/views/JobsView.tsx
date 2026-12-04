import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { LogViewer } from '../components/LogViewer';
import { StatusBadge } from '../components/StatusBadge';
import { JobDetail, JobItem, JobStatusType } from '../types/orin';

interface JobsViewProps {
  jobs: JobItem[];
  selectedJobId: string | null;
  onSelectJob: (id: string) => void;
  onRefreshJobs: () => void;
}

/**
 * Compute elapsed job time from its timestamps, duration, or active status.
 */
export function computeJobDurationMs(job: {
  createdAt: number;
  completedAt: number | null;
  durationMs: number | null;
  status: JobStatusType | string;
}): number | null {
  if (job.durationMs != null && job.durationMs >= 0) {
    return job.durationMs;
  }
  if (job.completedAt != null && job.createdAt != null && job.completedAt >= job.createdAt) {
    return job.completedAt - job.createdAt;
  }
  if ((job.status === 'RUNNING' || job.status === 'QUEUED') && job.createdAt != null) {
    return Math.max(0, Date.now() - job.createdAt);
  }
  return null;
}

/**
 * Format a job duration for compact status and history views.
 */
export function formatDuration(durationMs: number | null | undefined): string {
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

export const JobsView: React.FC<JobsViewProps> = ({
  jobs,
  selectedJobId,
  onSelectJob,
  onRefreshJobs,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [jobDetail, setJobDetail] = useState<JobDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [retriggeringId, setRetriggeringId] = useState<string | null>(null);
  const [retriggerNotice, setRetriggerNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Live timer tick every second for active jobs so displayed duration updates live
  const [, setTick] = useState(0);
  useEffect(() => {
    const hasActive = jobs.some((j) => j.status === 'RUNNING' || j.status === 'QUEUED');
    if (!hasActive) return;
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [jobs]);

  const handleDownload = async (jobId: string, artifact: string) => {
    setDownloading(artifact);
    setDownloadError(null);
    try {
      await api.downloadArtifact(jobId, artifact);
    } catch (err: unknown) {
      setDownloadError(`下载 ${artifact} 失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDownloading(null);
    }
  };

  const handleRetrigger = async (job: JobItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRetriggeringId(job.id);
    setRetriggerNotice(null);
    try {
      const resp = await api.triggerPipeline(job.pipelineName, {
        inputs: job.inputs,
      });
      setRetriggerNotice({
        type: 'success',
        text: `已重新触发流水线 ${job.pipelineName}${resp.jobId ? ` (任务 ID: ${resp.jobId})` : ''}`,
      });
      onRefreshJobs();
      if (resp.jobId) {
        onSelectJob(resp.jobId);
      }
    } catch (err: unknown) {
      setRetriggerNotice({
        type: 'error',
        text: `重新触发失败: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setRetriggeringId(null);
    }
  };

  // Auto-select first job if none selected
  useEffect(() => {
    if (!selectedJobId && jobs.length > 0) {
      onSelectJob(jobs[0].id);
    }
  }, [jobs, selectedJobId, onSelectJob]);

  // Fetch job details and logs when selectedJobId changes
  useEffect(() => {
    if (!selectedJobId) {
      setJobDetail(null);
      return;
    }

    let isMounted = true;
    const fetchDetail = async () => {
      try {
        setLoadingDetail(true);
        const detail = await api.getJobDetail(selectedJobId);
        if (isMounted) {
          setJobDetail(detail);
        }
      } catch (err) {
        console.error('Failed to fetch job detail', err);
      } finally {
        if (isMounted) {
          setLoadingDetail(false);
        }
      }
    };

    fetchDetail();

    // Poll if job is active (RUNNING or QUEUED)
    const activeJob = jobs.find((j) => j.id === selectedJobId);
    let interval: ReturnType<typeof setInterval> | null = null;
    if (activeJob && (activeJob.status === 'RUNNING' || activeJob.status === 'QUEUED')) {
      interval = setInterval(fetchDetail, 2000);
    }

    return () => {
      isMounted = false;
      if (interval) clearInterval(interval);
    };
  }, [selectedJobId, jobs]);

  // Combined status and search filter (by pipeline name, branch, or trigger type)
  const filteredJobs = jobs.filter((j) => {
    if (statusFilter !== 'ALL' && j.status !== statusFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    const matchPipeline = j.pipelineName.toLowerCase().includes(q);
    const matchId = j.id.toLowerCase().includes(q);
    const matchTrigger = j.trigger.toLowerCase().includes(q);
    const matchBranch = Boolean(j.inputs?.branch && j.inputs.branch.toLowerCase().includes(q));
    const matchInputs = Object.entries(j.inputs || {}).some(
      ([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q)
    );
    const matchMessage = Boolean(j.message && j.message.toLowerCase().includes(q));

    return matchPipeline || matchId || matchTrigger || matchBranch || matchInputs || matchMessage;
  });

  const statuses: (JobStatusType | 'ALL')[] = ['ALL', 'RUNNING', 'QUEUED', 'SUCCESS', 'FAILED'];
  const statusLabels: Record<JobStatusType | 'ALL', string> = {
    ALL: '全部',
    RUNNING: '运行中',
    QUEUED: '排队中',
    SUCCESS: '成功',
    FAILED: '失败',
  };

  return (
    <div className="orin-page orin-page--jobs" style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: 'calc(100vh - 120px)' }}>
      {/* Keyframe animation for subtle industrial live pulse (zero glow, 0px radius) */}
      <style>{`
        @keyframes livePulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.25; }
        }
      `}</style>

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
          任务运行与日志 ({jobs.length})
        </h1>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Search/filter input: pipeline name, branch, or trigger type */}
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="搜索流水线、分支、触发方式..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '6px 12px',
                width: '230px',
                backgroundColor: 'var(--card-surface)',
                color: 'var(--text-main)',
                border: '1px solid var(--split)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.75rem',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                title="清空搜索"
                style={{
                  padding: '6px 8px',
                  backgroundColor: 'var(--card-surface)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--split)',
                  borderLeft: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                清空
              </button>
            )}
          </div>

          {/* Status filters */}
          <div style={{ display: 'flex', gap: '4px' }}>
            {statuses.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: '5px 10px',
                  fontSize: '0.75rem',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  backgroundColor:
                    statusFilter === st
                      ? 'var(--primary)'
                      : 'var(--card-surface)',
                  color:
                    statusFilter === st
                      ? 'var(--button-primary-text)'
                      : 'var(--text-secondary)',
                  border: '1px solid var(--split)',
                  cursor: 'pointer',
                }}
              >
                {statusLabels[st]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefreshJobs}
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
        {/* Left Pane: Job List */}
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
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>
              任务记录（{filteredJobs.length}
              {filteredJobs.length !== jobs.length ? ` / ${jobs.length}` : ''}）
            </span>
            {searchQuery && (
              <span style={{ fontSize: '0.6875rem', color: 'var(--primary)', fontWeight: 600 }}>
                已筛选
              </span>
            )}
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {filteredJobs.length === 0 ? (
              <div
                style={{
                  padding: '24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.8125rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {jobs.length === 0 ? '无记录' : '未找到匹配的任务记录'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {filteredJobs.map((j) => {
                  const isSelected = j.id === selectedJobId;
                  const isActive = j.status === 'RUNNING' || j.status === 'QUEUED';
                  const isFinished = j.status === 'SUCCESS' || j.status === 'FAILED';
                  const durationMs = computeJobDurationMs(j);
                  const formattedDur = formatDuration(durationMs);
                  const isRetriggering = retriggeringId === j.id;

                  return (
                    <div
                      key={j.id}
                      onClick={() => onSelectJob(j.id)}
                      style={{
                        padding: '12px 16px',
                        borderBottom: '1px solid var(--split)',
                        cursor: 'pointer',
                        backgroundColor: isSelected
                          ? 'color-mix(in srgb, var(--primary) 12%, transparent)'
                          : 'transparent',
                        borderLeft: isSelected
                          ? '3px solid var(--primary)'
                          : '3px solid transparent',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      {/* Row 1: Pipeline Name & Status / Live Pulse Indicator */}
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
                          {j.pipelineName}
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          {isActive && (
                            <span
                              title={j.status === 'RUNNING' ? '任务正在运行' : '任务正在排队'}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.625rem',
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 700,
                                padding: '1px 5px',
                                border: `1px solid ${
                                  j.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)'
                                }`,
                                backgroundColor:
                                  j.status === 'RUNNING'
                                    ? 'color-mix(in srgb, var(--primary) 10%, transparent)'
                                    : 'color-mix(in srgb, var(--warning) 10%, transparent)',
                                color: j.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)',
                                letterSpacing: '0.05em',
                              }}
                            >
                              <span
                                style={{
                                  width: '6px',
                                  height: '6px',
                                  backgroundColor:
                                    j.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)',
                                  animation: 'livePulse 1.2s ease-in-out infinite',
                                }}
                              />
                              {j.status === 'RUNNING' ? '执行中' : '排队中'}
                            </span>
                          )}
                          <StatusBadge status={j.status} />
                        </div>
                      </div>

                      {/* Row 2: Trigger Mode & Branch metadata */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.75rem',
                          color: 'var(--text-secondary)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        <span>
                          触发：<strong>{j.trigger === 'MANUAL' ? '手动' : j.trigger === 'GITHUB' ? 'GitHub' : j.trigger}</strong>
                          {j.inputs?.branch && ` / 分支 ${j.inputs.branch}`}
                        </span>
                        <span>{new Date(j.createdAt).toLocaleTimeString()}</span>
                      </div>

                      {/* Row 3: Duration & Quick Re-trigger Button */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.75rem',
                          fontFamily: 'var(--font-mono)',
                          paddingTop: '2px',
                        }}
                      >
                        <span style={{ color: 'var(--text-muted)' }}>
                          耗时：{' '}
                          <strong
                            style={{
                              color: isActive ? 'var(--primary)' : 'var(--text-main)',
                              fontWeight: 600,
                            }}
                          >
                            {formattedDur}
                          </strong>
                        </span>

                        {isFinished && (
                          <button
                            type="button"
                            onClick={(e) => handleRetrigger(j, e)}
                            disabled={isRetriggering}
                            title={`重新触发流水线 ${j.pipelineName}`}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.6875rem',
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 600,
                              backgroundColor: 'var(--card-surface)',
                              color: 'var(--primary)',
                              border: '1px solid var(--primary)',
                              cursor: isRetriggering ? 'progress' : 'pointer',
                              opacity: isRetriggering ? 0.6 : 1,
                            }}
                          >
                            {isRetriggering ? '正在触发' : '再次运行'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Selected Job Details & Logs */}
        <div
          style={{
            backgroundColor: 'var(--card-surface)',
            border: '1px solid var(--split)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {jobDetail ? (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              {/* Job Meta Bar */}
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '1.125rem',
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--title-color)',
                        }}
                      >
                        {jobDetail.pipelineName}
                      </span>
                      {(jobDetail.status === 'RUNNING' || jobDetail.status === 'QUEUED') && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.6875rem',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            padding: '2px 6px',
                            border: `1px solid ${
                              jobDetail.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)'
                            }`,
                            backgroundColor:
                              jobDetail.status === 'RUNNING'
                                ? 'color-mix(in srgb, var(--primary) 10%, transparent)'
                                : 'color-mix(in srgb, var(--warning) 10%, transparent)',
                            color: jobDetail.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)',
                            letterSpacing: '0.05em',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              backgroundColor:
                                jobDetail.status === 'RUNNING' ? 'var(--primary)' : 'var(--warning)',
                              animation: 'livePulse 1.2s ease-in-out infinite',
                            }}
                          />
                          {jobDetail.status === 'RUNNING' ? '执行中' : '排队中'}
                        </span>
                      )}
                      <StatusBadge status={jobDetail.status} />

                      {/* Re-trigger button for finished jobs */}
                      {(jobDetail.status === 'SUCCESS' || jobDetail.status === 'FAILED') && (
                        <button
                          type="button"
                          onClick={() => handleRetrigger(jobDetail)}
                          disabled={retriggeringId === jobDetail.id}
                          style={{
                            padding: '3px 10px',
                            fontSize: '0.75rem',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 600,
                            backgroundColor: 'var(--card-surface)',
                            color: 'var(--primary)',
                            border: '1px solid var(--primary)',
                            cursor: retriggeringId === jobDetail.id ? 'progress' : 'pointer',
                          }}
                        >
                          {retriggeringId === jobDetail.id ? '正在触发' : '再次运行'}
                        </button>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-muted)',
                        marginTop: '4px',
                      }}
                    >
                      任务 ID：{jobDetail.id}
                    </div>
                  </div>

                  <div
                    style={{
                      textAlign: 'right',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <div>
                      开始时间：{new Date(jobDetail.createdAt).toLocaleString()}
                    </div>
                    {jobDetail.completedAt && (
                      <div>
                        完成时间：{new Date(jobDetail.completedAt).toLocaleString()}
                      </div>
                    )}
                    <div>
                      耗时：{' '}
                      <strong style={{ color: 'var(--title-color)' }}>
                        {formatDuration(computeJobDurationMs(jobDetail))}
                      </strong>
                    </div>
                  </div>
                </div>

                {retriggerNotice && (
                  <div
                    role="status"
                    style={{
                      fontSize: '0.8125rem',
                      fontFamily: 'var(--font-mono)',
                      padding: '8px 12px',
                      border: `1px solid ${
                        retriggerNotice.type === 'success' ? 'var(--success)' : 'var(--error)'
                      }`,
                      backgroundColor:
                        retriggerNotice.type === 'success'
                          ? 'color-mix(in srgb, var(--success) 10%, transparent)'
                          : 'color-mix(in srgb, var(--error) 10%, transparent)',
                      color:
                        retriggerNotice.type === 'success' ? 'var(--success)' : 'var(--error)',
                    }}
                  >
                    {retriggerNotice.text}
                  </div>
                )}

                {jobDetail.message && (
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      fontFamily: 'var(--font-mono)',
                      padding: '8px 12px',
                      backgroundColor: 'var(--card-surface)',
                      border: '1px solid var(--split)',
                      color:
                        jobDetail.status === 'FAILED'
                          ? 'var(--error)'
                          : 'var(--text-main)',
                    }}
                  >
                    {jobDetail.message}
                  </div>
                )}

                {downloadError && (
                  <div
                    role="alert"
                    style={{
                      fontSize: '0.8125rem',
                      fontFamily: 'var(--font-mono)',
                      padding: '8px 12px',
                      border: '1px solid var(--error)',
                      color: 'var(--error)',
                    }}
                  >
                    {downloadError}
                  </div>
                )}

                {/* Per-action node-style analysis (borrowed from cluster node health cards) */}
                {jobDetail.actionRuns && jobDetail.actionRuns.length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-secondary)',
                        marginBottom: '8px',
                      }}
                    >
                      执行步骤
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      {jobDetail.actionRuns.map((run) => (
                        <div
                          key={`${run.actionIndex}-${run.id}`}
                          style={{
                            padding: '10px 14px',
                            backgroundColor: 'var(--card-surface)',
                            border: '1px solid var(--split)',
                            fontFamily: 'var(--font-mono)',
                            minWidth: '220px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '10px',
                              marginBottom: '6px',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.8125rem',
                                fontWeight: 600,
                                color: 'var(--title-color)',
                              }}
                            >
                              #{run.actionIndex + 1} {run.actionName}
                            </span>
                            <StatusBadge status={run.status} />
                          </div>
                          <div
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--text-secondary)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: '10px',
                            }}
                          >
                            <span>
                              {new Date(run.startedAt).toLocaleTimeString()} →{' '}
                              {new Date(run.completedAt).toLocaleTimeString()}
                            </span>
                            <span
                              style={{
                                color: run.status === 'FAILED' ? 'var(--error)' : 'var(--primary)',
                                fontWeight: 600,
                              }}
                            >
                              {formatDuration(run.durationMs)}
                            </span>
                          </div>
                          {run.error && (
                            <div
                              style={{
                                marginTop: '6px',
                                fontSize: '0.75rem',
                                color: 'var(--error)',
                                wordBreak: 'break-word',
                              }}
                            >
                              {run.error}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inputs & Artifacts Row */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '20px',
                    fontSize: '0.75rem',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {Object.keys(jobDetail.inputs).length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>输入：</span>
                      {Object.entries(jobDetail.inputs).map(([k, v]) => (
                        <span
                          key={k}
                          style={{
                            padding: '2px 6px',
                            backgroundColor: 'var(--card-surface)',
                            border: '1px solid var(--split)',
                          }}
                        >
                          {k}={v}
                        </span>
                      ))}
                    </div>
                  )}

                  {jobDetail.artifacts.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>构建产物：</span>
                      {jobDetail.artifacts.map((art) => (
                        <button
                          key={art}
                          type="button"
                          onClick={() => handleDownload(jobDetail.id, art)}
                          disabled={downloading === art}
                          style={{
                            padding: '2px 8px',
                            backgroundColor: 'var(--card-surface)',
                            border: '1px solid var(--primary)',
                            color: 'var(--primary)',
                            fontFamily: 'inherit',
                            fontSize: 'inherit',
                            fontWeight: 600,
                            cursor: downloading === art ? 'progress' : 'pointer',
                          }}
                        >
                          {downloading === art ? `正在下载：${art}` : `下载：${art}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Logs Area */}
              <div style={{ flex: 1, minHeight: 0 }}>
                <LogViewer
                  logs={jobDetail.logs || ''}
                  loading={loadingDetail}
                  onRefresh={async () => {
                    const detail = await api.getJobDetail(jobDetail.id);
                    setJobDetail(detail);
                  }}
                />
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
              请从左侧选择一个任务查看运行详情与实时控制台日志。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
