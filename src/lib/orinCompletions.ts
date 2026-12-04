import { Completion, CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';

const KOTLIN_KEYWORDS: Completion[] = [
  'val', 'var', 'fun', 'if', 'else', 'when', 'for', 'while', 'return',
  'true', 'false', 'null', 'import', 'package', 'object', 'class',
].map((label) => ({ label, type: 'keyword' }));

const SNIPPETS: Completion[] = [
  {
    label: 'orinExecuteByBash',
    type: 'snippet',
    detail: 'run a shell command',
    apply: 'val result = orin.executeByBash("command")\norin.log(result.stdout)',
  },
  {
    label: 'orinTestSubmit',
    type: 'snippet',
    detail: 'upload a test result',
    apply: 'val startedAt = System.currentTimeMillis()\nval result = orin.executeByBash("./gradlew test --console=plain")\norin.testing.submitFrom(result, System.currentTimeMillis() - startedAt)',
  },
  {
    label: 'orinPublishArtifact',
    type: 'snippet',
    detail: 'publish a build artifact',
    apply: 'orin.publishArtifact("name", "path/to/file")',
  },
];

const ORIN_MEMBERS: Completion[] = [
  { label: 'log', type: 'method', detail: '(message: String)', info: 'Log an info message to the job console.' },
  { label: 'warn', type: 'method', detail: '(message: String)', info: 'Log a warning message to the job console.' },
  { label: 'fail', type: 'method', detail: '(message: String): Nothing', info: 'Throw and fail the current action.' },
  {
    label: 'executeByBash',
    type: 'method',
    detail: '(command: String, context: Map<String, String> = emptyMap()): CommandResult',
    info: 'Run a bash command in the action directory. Streams output to the job log.',
  },
  {
    label: 'executeSh',
    type: 'method',
    detail: '(scriptPath: String, context: Map<String, String> = emptyMap()): CommandResult',
    info: 'Run a script from the action directory.',
  },
  { label: 'remote', type: 'method', detail: '(nodeName: String): RemoteNode', info: 'Get a configured remote node.' },
  {
    label: 'remoteByUrl',
    type: 'method',
    detail: '(name: String, url: String, token: String? = null, instanceToken: String? = null): RemoteNode',
    info: 'Build an ad-hoc remote node.',
  },
  {
    label: 'publishArtifact',
    type: 'method',
    detail: '(artifactName: String, filePath: String): Path',
    info: 'Register an existing file as a job artifact.',
  },
  { label: 'testing', type: 'class', detail: ': TestingApi', info: 'Upload aggregate test results from orchestrated commands.' },
];

const TESTING_MEMBERS: Completion[] = [
  {
    label: 'submit',
    type: 'method',
    detail: '(status: String, durationMs: Long, exitCode: Int? = null, command: String? = null, summary: String? = null)',
    info: 'Upload a test result. status is PASSED, FAILED or ERROR.',
  },
  {
    label: 'submitFrom',
    type: 'method',
    detail: '(result: CommandResult, durationMs: Long = result.durationMs, summary: String? = null)',
    info: 'Derive status/exit code/command from a CommandResult and upload it.',
  },
];

const CONTEXT_MEMBERS: Completion[] = [
  { label: 'pipeline', type: 'property', detail: ': PipelineInfo?', info: 'pipeline.name' },
  { label: 'action', type: 'property', detail: ': ActionInfo?', info: 'action.name' },
  { label: 'trigger', type: 'property', detail: ': String?', info: 'manual, github.push, github.auto-test, cluster' },
  { label: 'inputs', type: 'property', detail: ': Map<String, String>', info: 'Trigger inputs, e.g. inputs["commit"]' },
  { label: 'github', type: 'class', detail: ': GithubInfo?', info: 'Push event details when triggered by github.push' },
  {
    label: 'paths',
    type: 'class',
    detail: ': PathsInfo?',
    info: 'workspaceDir, actionDir, entryPath',
  },
  { label: 'jobId', type: 'property', detail: ': String?', info: 'Current job id' },
];

const GITHUB_MEMBERS: Completion[] = [
  { label: 'repository', type: 'property', detail: ': String' },
  { label: 'sender', type: 'property', detail: ': String' },
  { label: 'commitCount', type: 'property', detail: ': Int' },
  { label: 'commits', type: 'property', detail: ': List<CommitInfo>', info: 'commit.message / commit.author' },
  { label: 'ref', type: 'property', detail: ': String?', info: 'e.g. refs/heads/main' },
  { label: 'after', type: 'property', detail: ': String?', info: 'Pushed commit SHA' },
  { label: 'deleted', type: 'property', detail: ': Boolean' },
  { label: 'fullName', type: 'property', detail: ': String?', info: 'owner/name' },
];

const PATHS_MEMBERS: Completion[] = [
  { label: 'workspaceDir', type: 'property', detail: ': String' },
  { label: 'actionDir', type: 'property', detail: ': String' },
  { label: 'entryPath', type: 'property', detail: ': String' },
];

function membersFor(path: String): Completion[] | null {
  switch (path) {
    case 'orin':
      return ORIN_MEMBERS;
    case 'orin.testing':
      return TESTING_MEMBERS;
    case 'context':
      return CONTEXT_MEMBERS;
    case 'context.github':
      return GITHUB_MEMBERS;
    case 'context.paths':
      return PATHS_MEMBERS;
    default:
      return null;
  }
}

/**
 * Static API-aware completion for the injected `orin` and `context` variables plus
 * Kotlin keywords/snippets. It intentionally does not attempt type inference.
 */
export function createOrinCompletionSource(language: string): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);

    // Member access: complete after the last dot of a known receiver path.
    const memberMatch = /(?:\w+(?:\.\w+)*)\.(\w*)$/.exec(before);
    if (memberMatch) {
      const receiverPath = memberMatch[1] === undefined ? '' : before.slice(0, before.length - memberMatch[1].length - 1);
      const options = membersFor(receiverPath);
      if (options && options.length > 0) {
        return {
          from: context.pos - memberMatch[1].length,
          options,
          validFor: /^[\w$]*$/,
        };
      }
      return null;
    }

    // Top level: keywords and snippets (Kotlin only).
    if (language !== 'kotlin') return null;
    const word = context.matchBefore(/[\w$]+/);
    if (!word && (before.trim().length > 0)) return null;
    return {
      from: word ? word.from : context.pos,
      options: [...KOTLIN_KEYWORDS, ...SNIPPETS],
      validFor: /^[\w$]*$/,
    };
  };
}
