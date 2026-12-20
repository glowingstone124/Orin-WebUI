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

export type InstanceSource = 'deployed' | 'imported' | 'manual' | 'dev';

export interface OrinInstanceProfile {
  id: string;
  name: string;
  url: string;
  source: InstanceSource;
}

export interface InstancesConfigEntry {
  name: string;
  url: string;
  default?: boolean;
}

export interface InstancesConfigFile {
  version: 1;
  instances: InstancesConfigEntry[];
}

export interface InstanceHealth {
  reachable: boolean;
  latencyMs: number | null;
  casEnabled: boolean | null;
  allowInstanceToken: boolean | null;
  error: string | null;
  checkedAt: number;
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
  autoTest?: boolean;
  codeStats?: boolean;
  pushBranch?: string | null;
  testTool?: string;
  testCommand?: string | null;
  testAction?: string | null;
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
  autoTest?: boolean;
  codeStats?: boolean;
  pushBranch?: string | null;
  testTool?: string;
  testCommand?: string | null;
  testAction?: string | null;
}

export type TestRunStatusType = 'PASSED' | 'FAILED' | 'ERROR';

export interface TestRun {
  id: number;
  jobId: string | null;
  pipelineName: string;
  repository: string;
  ref: string | null;
  commitSha: string;
  status: TestRunStatusType;
  exitCode: number | null;
  durationMs: number;
  command: string;
  summary: string | null;
  createdAt: number;
}

export interface TestRunQuery {
  pipeline?: string;
  repository?: string;
  limit?: number;
  offset?: number;
}

export interface CodeStats {
  id: number;
  jobId: string | null;
  pipelineName: string;
  repository: string;
  ref: string | null;
  commitSha: string;
  totalLines: number;
  fileCount: number;
  languageBreakdown: Record<string, number>;
  createdAt: number;
}

export interface CodeStatsQuery {
  pipeline?: string;
  repository?: string;
  limit?: number;
  offset?: number;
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
  actionRuns?: ActionRun[];
}

export interface ActionRun {
  id: number;
  jobId: string;
  pipelineName: string;
  actionName: string;
  actionIndex: number;
  status: 'SUCCESS' | 'FAILED' | string;
  error: string | null;
  startedAt: number;
  completedAt: number;
  durationMs: number;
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

export interface ClusterSystemMetrics {
  osName?: string | null;
  kernelVersion?: string | null;
  logicalCpuCount?: number | null;
  cpuUsagePercent?: number | null;
  memoryTotalBytes?: number | null;
  memoryUsedBytes?: number | null;
  networkRxBytes?: number | null;
  networkTxBytes?: number | null;
  networkRxBytesPerSecond?: number | null;
  networkTxBytesPerSecond?: number | null;
  timestampMs?: number | null;
}

export interface ClusterNodeSystem {
  name: string;
  local: boolean;
  status: 'ok' | 'unavailable';
  metrics?: ClusterSystemMetrics | null;
  error?: string | null;
}

export interface ClusterShellSize {
  rows: number;
  cols: number;
}

export interface ClusterShellCreate extends ClusterShellSize {
  node: string | null;
}

export interface ClusterShellOutput {
  data: string;
  offset: number;
  closed: boolean;
  exitCode?: number | null;
  dropped?: boolean;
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
export interface ServiceLogSource {
  node: string;
  services: string[];
}

export interface ServiceLogEntry {
  id: number;
  timestamp: number;
  node: string;
  service: string;
  level: string;
  message: string;
}

export interface ServiceLogPage {
  entries: ServiceLogEntry[];
  cursor: number;
  hasMore: boolean;
}

export interface ServiceLogQuery {
  node?: string;
  service?: string;
  level?: string;
  q?: string;
  before?: number;
  after?: number;
  limit?: number;
}
