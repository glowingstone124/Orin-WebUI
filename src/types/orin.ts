export interface QueueStatus {
  capacity: number;
  queuedCount: number;
  activeCount: number;
  completedCount: number;
}

export interface OrinStatus {
  status: string;
  version: string;
  queue: QueueStatus;
  pipelinesCount: number;
  remotesCount: number;
}

export interface OrinAuthInfo {
  casEnabled: boolean;
  allowInstanceToken: boolean;
  qapiBaseUrl: string | null;
  clientId: string;
}

export interface OrinAuthMe {
  authType: 'cas' | 'instance';
  uid?: number | null;
  username?: string;
  clientId?: string;
}

export interface OrinInstanceProfile {
  id: string;
  name: string;
  url: string;
}

export interface PipelineDurationMetrics {
  pipelineName: string;
  runsCount: number;
  successfulCount: number;
  failedCount: number;
  avgDurationMs: number;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  lastDurationMs: number | null;
  successRate: number;
}

export interface OverallDurationMetrics {
  totalRuns: number;
  avgDurationMs: number;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  successRate: number;
  byPipeline: Record<string, PipelineDurationMetrics>;
}

export interface Pipeline {
  name: string;
  enabled: boolean;
  repository: string | null;
  triggers: string[];
  hasManualToken: boolean;
  actions: string[];
  metrics?: PipelineDurationMetrics;
}

export interface PipelineSavePayload {
  name: string;
  enabled: boolean;
  repository: string | null;
  triggers: string[];
  manualToken?: string | null;
  clearManualToken?: boolean;
  actions: string[];
}

export type JobStatusType = 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED';

export interface JobItem {
  id: string;
  pipelineName: string;
  trigger: string;
  inputs: Record<string, string>;
  status: JobStatusType;
  message: string | null;
  artifacts: string[];
  createdAt: number;
  completedAt: number | null;
  durationMs: number | null;
}

export interface JobDetail extends JobItem {
  logs: string;
}

export interface JobLogs {
  jobId: string;
  logs: string;
  logLines: string[];
}

export interface RemoteNode {
  name: string;
  url: string;
  hasToken: boolean;
}

export interface RemoteNodeHealth extends RemoteNode {
  status: string;
  httpStatus?: number | null;
  latencyMs?: number | null;
  error?: string | null;
}

export interface TriggerRequest {
  token?: string;
  inputs?: Record<string, string>;
}

export interface TriggerResponse {
  jobId?: string;
  status: string;
  message: string;
}

export interface ActionSummary {
  name: string;
  entry: string;
  entryType: 'kts' | 'sh' | 'unknown';
  lastModified: number;
  size: number;
}

export interface ActionDetail {
  name: string;
  entry: string;
  entryType: 'kts' | 'sh' | 'unknown';
  content: string;
  manifestContent: string;
  lastModified: number;
  size: number;
}

export interface ActionSavePayload {
  name: string;
  entry?: string;
  scriptContent: string;
  manifestContent?: string;
}
