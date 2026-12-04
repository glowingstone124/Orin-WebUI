import React from 'react';
import { JobStatusType } from '../types/orin';

interface StatusBadgeProps {
  status: JobStatusType | string;
}

function getTone(status: string): string {
  const normalized = status.toUpperCase();
  if (normalized === 'SUCCESS' || normalized === 'PASSED') return 'success';
  if (normalized === 'FAILED' || normalized === 'ERROR') return 'error';
  if (normalized === 'RUNNING') return 'primary';
  if (normalized === 'QUEUED') return 'warning';
  return 'neutral';
}

function getLabel(status: string): string {
  const normalized = status.toUpperCase();
  if (normalized === 'SUCCESS') return '成功';
  if (normalized === 'PASSED') return '通过';
  if (normalized === 'FAILED') return '失败';
  if (normalized === 'ERROR') return '错误';
  if (normalized === 'RUNNING') return '运行中';
  if (normalized === 'QUEUED') return '排队中';
  return status;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const normalized = status.toUpperCase();
  const tone = getTone(normalized);
  const label = getLabel(status);

  return (
    <span className={`m3-status-badge is-${tone}`} aria-label={`状态：${label}`}>
      <span className="m3-status-badge__dot" aria-hidden="true" />
      {label}
    </span>
  );
};
