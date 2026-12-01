/**
 * Quantum Original - ANSI Color Escape Code Parser & Styler
 * High-performance terminal color parsing and search matching.
 * Adheres strictly to tokens.css CSS variables.
 */

export interface AnsiSpan {
  text: string;
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface AnsiStyleState {
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface ParsedLogLine {
  lineNumber: number;
  rawText: string;
  spans: AnsiSpan[];
}

export interface ParseLineResult {
  spans: AnsiSpan[];
  rawText: string;
  finalState: AnsiStyleState;
}

export interface SearchMatch {
  id: string;
  lineIndex: number;
  start: number;
  end: number;
  globalIndex: number;
}

export interface RenderSpan extends AnsiSpan {
  isMatch?: boolean;
  isActiveMatch?: boolean;
}

// 16 ANSI Standard & Bright Foreground colors mapped to tokens.css variables & terminal palette
export const ANSI_FG_16: Record<number, string> = {
  // Standard 8 colors (30-37)
  30: 'var(--text-muted)',
  31: 'var(--error)',
  32: 'var(--success)',
  33: 'var(--warning)',
  34: 'var(--primary)',
  35: '#C084FC', // Magenta
  36: '#38BDF8', // Cyan
  37: 'var(--code-text)',

  // Bright / High-Intensity 8 colors (90-97)
  90: 'var(--text-secondary)',
  91: 'color-mix(in srgb, var(--error) 80%, white 20%)',
  92: 'color-mix(in srgb, var(--success) 80%, white 20%)',
  93: 'color-mix(in srgb, var(--warning) 80%, white 20%)',
  94: 'var(--primary-light)',
  95: '#E879F9',
  96: '#67E8F9',
  97: '#FFFFFF',
};

// 16 ANSI Standard & Bright Background colors
export const ANSI_BG_16: Record<number, string> = {
  // Standard 8 backgrounds (40-47)
  40: '#000000',
  41: 'color-mix(in srgb, var(--error) 25%, transparent)',
  42: 'color-mix(in srgb, var(--success) 25%, transparent)',
  43: 'color-mix(in srgb, var(--warning) 25%, transparent)',
  44: 'color-mix(in srgb, var(--primary) 25%, transparent)',
  45: 'rgba(192, 132, 252, 0.25)',
  46: 'rgba(56, 189, 248, 0.25)',
  47: 'rgba(229, 231, 235, 0.25)',

  // Bright / High-Intensity 8 backgrounds (100-107)
  100: 'rgba(100, 116, 139, 0.3)',
  101: 'color-mix(in srgb, var(--error) 35%, transparent)',
  102: 'color-mix(in srgb, var(--success) 35%, transparent)',
  103: 'color-mix(in srgb, var(--warning) 35%, transparent)',
  104: 'color-mix(in srgb, var(--primary) 35%, transparent)',
  105: 'rgba(232, 121, 249, 0.35)',
  106: 'rgba(103, 232, 249, 0.35)',
  107: 'rgba(255, 255, 255, 0.35)',
};

/**
 * 256-color palette converter (xterm standard)
 */
export function get256Color(index: number): string {
  if (index < 0 || index > 255) return 'inherit';

  // 0-7: standard colors
  if (index === 0) return 'var(--text-muted)';
  if (index === 1) return 'var(--error)';
  if (index === 2) return 'var(--success)';
  if (index === 3) return 'var(--warning)';
  if (index === 4) return 'var(--primary)';
  if (index === 5) return '#C084FC';
  if (index === 6) return '#38BDF8';
  if (index === 7) return 'var(--code-text)';

  // 8-15: bright colors
  if (index === 8) return 'var(--text-secondary)';
  if (index === 9) return 'color-mix(in srgb, var(--error) 80%, white 20%)';
  if (index === 10) return 'color-mix(in srgb, var(--success) 80%, white 20%)';
  if (index === 11) return 'color-mix(in srgb, var(--warning) 80%, white 20%)';
  if (index === 12) return 'var(--primary-light)';
  if (index === 13) return '#E879F9';
  if (index === 14) return '#67E8F9';
  if (index === 15) return '#FFFFFF';

  // 16-231: 6x6x6 color cube
  if (index <= 231) {
    const code = index - 16;
    const r = Math.floor(code / 36);
    const g = Math.floor((code % 36) / 6);
    const b = code % 6;
    const toVal = (c: number) => (c === 0 ? 0 : c * 40 + 55);
    return `rgb(${toVal(r)}, ${toVal(g)}, ${toVal(b)})`;
  }

  // 232-255: grayscale ramp from black to white
  const gray = (index - 232) * 10 + 8;
  return `rgb(${gray}, ${gray}, ${gray})`;
}

/**
 * Strips all ANSI escape codes from string.
 */
export const ANSI_REGEX = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g;

export function stripAnsi(text: string): string {
  if (!text) return '';
  return text.replace(ANSI_REGEX, '');
}

/**
 * Parses a single line with ANSI escape sequences into styled spans.
 */
export function parseAnsiLine(
  line: string,
  initialState: AnsiStyleState = {}
): ParseLineResult {
  // Fast path: line has no escape sequences
  if (!line.includes('\u001b') && !line.includes('\u009b')) {
    const hasActiveStyle =
      initialState.color ||
      initialState.backgroundColor ||
      initialState.bold ||
      initialState.dim ||
      initialState.italic ||
      initialState.underline;

    if (hasActiveStyle) {
      return {
        rawText: line,
        spans: [
          {
            text: line,
            color: initialState.color,
            backgroundColor: initialState.backgroundColor,
            bold: initialState.bold,
            dim: initialState.dim,
            italic: initialState.italic,
            underline: initialState.underline,
          },
        ],
        finalState: { ...initialState },
      };
    }

    // Semantic keyword fallback for unstyled logs
    let fallbackColor: string | undefined;
    if (/\[(FAILED|ERROR|STDERR|FAIL)\]|\b(FATAL|SEVERE)\b/i.test(line)) {
      fallbackColor = 'var(--error)';
    } else if (/\[(SUCCESS|OK)\]|\b(PASSED)\b/i.test(line)) {
      fallbackColor = 'var(--success)';
    } else if (/\[(WARN|WARNING)\]/i.test(line)) {
      fallbackColor = 'var(--warning)';
    } else if (/\[(Action|STEP)\]/i.test(line)) {
      fallbackColor = 'var(--primary-light)';
    } else if (/\[(RUNNING)\]/i.test(line)) {
      fallbackColor = 'var(--warning)';
    }

    return {
      rawText: line,
      spans: [{ text: line, color: fallbackColor }],
      finalState: {},
    };
  }

  // Parse ANSI escape sequences
  const spans: AnsiSpan[] = [];
  const state: AnsiStyleState = { ...initialState };
  let rawText = '';

  const ESC_CSI_REGEX = /\u001b\[([0-9;]*)([a-zA-Z])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = ESC_CSI_REGEX.exec(line)) !== null) {
    const textBefore = line.substring(lastIndex, match.index);
    if (textBefore.length > 0) {
      rawText += textBefore;
      spans.push({
        text: textBefore,
        color: state.color,
        backgroundColor: state.backgroundColor,
        bold: state.bold,
        dim: state.dim,
        italic: state.italic,
        underline: state.underline,
      });
    }

    lastIndex = ESC_CSI_REGEX.lastIndex;
    const paramStr = match[1];
    const command = match[2];

    if (command === 'm') {
      // SGR sequence
      const params = paramStr
        ? paramStr.split(';').map((p) => (p === '' ? 0 : parseInt(p, 10)))
        : [0];

      for (let i = 0; i < params.length; i++) {
        const code = isNaN(params[i]) ? 0 : params[i];

        if (code === 0) {
          state.color = undefined;
          state.backgroundColor = undefined;
          state.bold = undefined;
          state.dim = undefined;
          state.italic = undefined;
          state.underline = undefined;
        } else if (code === 1) {
          state.bold = true;
        } else if (code === 2) {
          state.dim = true;
        } else if (code === 3) {
          state.italic = true;
        } else if (code === 4) {
          state.underline = true;
        } else if (code === 21) {
          state.bold = false;
        } else if (code === 22) {
          state.bold = false;
          state.dim = false;
        } else if (code === 23) {
          state.italic = false;
        } else if (code === 24) {
          state.underline = false;
        } else if (code >= 30 && code <= 37) {
          state.color = ANSI_FG_16[code];
        } else if (code === 38) {
          // 256 or truecolor foreground
          if (params[i + 1] === 5 && i + 2 < params.length) {
            state.color = get256Color(params[i + 2]);
            i += 2;
          } else if (params[i + 1] === 2 && i + 4 < params.length) {
            state.color = `rgb(${params[i + 2]}, ${params[i + 3]}, ${params[i + 4]})`;
            i += 4;
          }
        } else if (code === 39) {
          state.color = undefined;
        } else if (code >= 40 && code <= 47) {
          state.backgroundColor = ANSI_BG_16[code];
        } else if (code === 48) {
          // 256 or truecolor background
          if (params[i + 1] === 5 && i + 2 < params.length) {
            state.backgroundColor = get256Color(params[i + 2]);
            i += 2;
          } else if (params[i + 1] === 2 && i + 4 < params.length) {
            state.backgroundColor = `rgb(${params[i + 2]}, ${params[i + 3]}, ${params[i + 4]})`;
            i += 4;
          }
        } else if (code === 49) {
          state.backgroundColor = undefined;
        } else if (code >= 90 && code <= 97) {
          state.color = ANSI_FG_16[code];
        } else if (code >= 100 && code <= 107) {
          state.backgroundColor = ANSI_BG_16[code];
        }
      }
    }
  }

  if (lastIndex < line.length) {
    const trailingText = line.substring(lastIndex);
    const cleanTrailing = stripAnsi(trailingText);
    if (cleanTrailing.length > 0) {
      rawText += cleanTrailing;
      spans.push({
        text: cleanTrailing,
        color: state.color,
        backgroundColor: state.backgroundColor,
        bold: state.bold,
        dim: state.dim,
        italic: state.italic,
        underline: state.underline,
      });
    }
  }

  if (spans.length === 0) {
    spans.push({ text: '' });
  }

  return {
    spans,
    rawText,
    finalState: state,
  };
}

/**
 * Parses full multiline raw log string into structured ParsedLogLine objects.
 */
export function parseAnsiLogs(logs: string): ParsedLogLine[] {
  if (!logs) return [];
  const lines = logs.split(/\r\n|\r|\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  const result: ParsedLogLine[] = new Array(lines.length);
  let state: AnsiStyleState = {};

  for (let i = 0; i < lines.length; i++) {
    const parsed = parseAnsiLine(lines[i], state);
    state = parsed.finalState;
    result[i] = {
      lineNumber: i + 1,
      rawText: parsed.rawText,
      spans: parsed.spans,
    };
  }

  return result;
}

/**
 * Finds all case-insensitive search matches across parsed lines.
 */
export function findSearchMatches(
  parsedLines: ParsedLogLine[],
  query: string
): SearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const lowerQuery = trimmed.toLowerCase();
  const queryLen = trimmed.length;
  const matches: SearchMatch[] = [];

  for (let lineIdx = 0; lineIdx < parsedLines.length; lineIdx++) {
    const text = parsedLines[lineIdx].rawText;
    const lowerText = text.toLowerCase();
    let pos = 0;

    while ((pos = lowerText.indexOf(lowerQuery, pos)) !== -1) {
      matches.push({
        id: `match-${lineIdx}-${pos}`,
        lineIndex: lineIdx,
        start: pos,
        end: pos + queryLen,
        globalIndex: matches.length,
      });
      pos += queryLen;
    }
  }

  return matches;
}

/**
 * Slices and tags parsed spans with search match highlighting.
 */
export function highlightLineSpans(
  spans: AnsiSpan[],
  lineMatches: SearchMatch[],
  activeMatchGlobalIndex: number
): RenderSpan[] {
  if (lineMatches.length === 0) {
    return spans;
  }

  const result: RenderSpan[] = [];
  let currentOffset = 0;
  let matchIdx = 0;

  for (const span of spans) {
    const spanText = span.text;
    const spanLen = spanText.length;
    if (spanLen === 0) continue;

    const spanStart = currentOffset;
    const spanEnd = currentOffset + spanLen;
    currentOffset = spanEnd;

    while (matchIdx < lineMatches.length && lineMatches[matchIdx].end <= spanStart) {
      matchIdx++;
    }

    let cursor = spanStart;
    let m = matchIdx;

    while (m < lineMatches.length && lineMatches[m].start < spanEnd) {
      const match = lineMatches[m];
      const matchStart = match.start;
      const matchEnd = match.end;

      if (cursor < matchStart && cursor < spanEnd) {
        const segEnd = Math.min(matchStart, spanEnd);
        result.push({
          ...span,
          text: spanText.substring(cursor - spanStart, segEnd - spanStart),
          isMatch: false,
        });
        cursor = segEnd;
      }

      if (cursor < matchEnd && cursor < spanEnd) {
        const segEnd = Math.min(matchEnd, spanEnd);
        result.push({
          ...span,
          text: spanText.substring(cursor - spanStart, segEnd - spanStart),
          isMatch: true,
          isActiveMatch: match.globalIndex === activeMatchGlobalIndex,
        });
        cursor = segEnd;
      }

      if (matchEnd > spanEnd) {
        break;
      }
      m++;
    }

    if (cursor < spanEnd) {
      result.push({
        ...span,
        text: spanText.substring(cursor - spanStart, spanEnd - spanStart),
        isMatch: false,
      });
    }
  }

  return result.length > 0 ? result : spans;
}
