export type Language = 'kotlin' | 'shell' | 'toml' | 'plain';

export type TokenType =
  | 'plain'
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword'
  | 'type'
  | 'function'
  | 'variable'
  | 'annotation'
  | 'key'
  | 'table'
  | 'operator';

export interface Token {
  type: TokenType;
  text: string;
}

interface Rule {
  type: TokenType | 'ident';
  // Sticky expression: it is only ever tried at the current scan position.
  pattern: RegExp;
  guard?: (code: string, pos: number) => boolean;
  classify?: (word: string, code: string, end: number) => TokenType;
}

const words = (list: string): Set<string> => new Set(list.split(' '));

const KOTLIN_KEYWORDS = words(
  'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while by catch constructor delegate dynamic field file finally get import init param property receiver set setparam value where abstract actual annotation companion const crossinline data enum expect external final infix inline inner internal lateinit noinline open operator out override private protected public reified sealed suspend tailrec vararg'
);
const SHELL_KEYWORDS = words(
  'if then else elif fi for while until do done case esac in function return exit break continue local export readonly declare unset set source select time'
);
const SHELL_BUILTINS = words(
  'echo printf cd pwd read eval exec shift trap test true false alias kill wait'
);

const nextChar = (code: string, end: number): string => {
  let i = end;
  while (i < code.length && (code[i] === ' ' || code[i] === '\t')) i++;
  return code[i] ?? '';
};

const classifyKotlin = (word: string, code: string, end: number): TokenType => {
  if (KOTLIN_KEYWORDS.has(word)) return 'keyword';
  if (nextChar(code, end) === '(') return 'function';
  if (/^[A-Z]/.test(word)) return 'type';
  return 'plain';
};

const classifyShell = (word: string, code: string, end: number): TokenType => {
  if (SHELL_KEYWORDS.has(word)) return 'keyword';
  if (code[end] === '=') return 'variable';
  if (SHELL_BUILTINS.has(word)) return 'function';
  return 'plain';
};

const WHITESPACE: Rule = { type: 'plain', pattern: /\s+/y };

const RULES: Record<Language, Rule[]> = {
  kotlin: [
    WHITESPACE,
    { type: 'comment', pattern: /\/\*[\s\S]*?(?:\*\/|$)/y },
    { type: 'comment', pattern: /\/\/[^\n]*/y },
    { type: 'string', pattern: /"""[\s\S]*?(?:"""|$)/y },
    { type: 'string', pattern: /"(?:\\.|[^"\\\n])*"?/y },
    { type: 'string', pattern: /'(?:\\.|[^'\\\n])*'?/y },
    { type: 'annotation', pattern: /@[A-Za-z_]\w*/y },
    { type: 'ident', pattern: /[A-Za-z_]\w*/y, classify: classifyKotlin },
    { type: 'number', pattern: /0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[fFLuU]*/y },
    { type: 'operator', pattern: /[{}()[\].,;:+\-*/%=<>!&|?^~]+/y },
  ],
  shell: [
    WHITESPACE,
    {
      type: 'comment',
      pattern: /#[^\n]*/y,
      guard: (code, pos) => pos === 0 || /[\s;|&(]/.test(code[pos - 1]),
    },
    { type: 'string', pattern: /"(?:\\[\s\S]|[^"\\])*"?/y },
    { type: 'string', pattern: /'[^']*'?/y },
    { type: 'variable', pattern: /\$(?:\{[^}\n]*\}?|\(\(?|[A-Za-z_]\w*|[0-9@#?$!*-])/y },
    {
      type: 'annotation',
      pattern: /--?[A-Za-z][\w-]*/y,
      guard: (code, pos) => pos === 0 || /\s/.test(code[pos - 1]),
    },
    { type: 'ident', pattern: /[A-Za-z_][\w-]*/y, classify: classifyShell },
    { type: 'number', pattern: /\d+/y },
    { type: 'operator', pattern: /[|&;<>(){}[\]=!]+/y },
  ],
  toml: [
    WHITESPACE,
    { type: 'comment', pattern: /#[^\n]*/y },
    { type: 'table', pattern: /^[ \t]*\[\[?[^\]\n]*\]?\]?/my },
    { type: 'string', pattern: /"""[\s\S]*?(?:"""|$)/y },
    { type: 'string', pattern: /'''[\s\S]*?(?:'''|$)/y },
    { type: 'string', pattern: /"(?:\\.|[^"\\\n])*"?/y },
    { type: 'string', pattern: /'[^'\n]*'?/y },
    { type: 'key', pattern: /[A-Za-z0-9_.-]+(?=[ \t]*=)/y },
    { type: 'keyword', pattern: /(?:true|false)\b/y },
    { type: 'number', pattern: /[+-]?\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?/y },
    { type: 'plain', pattern: /[A-Za-z_]\w*/y },
    { type: 'operator', pattern: /[=,[\]{}]/y },
  ],
  plain: [],
};

export function tokenize(code: string, language: Language): Token[] {
  const rules = RULES[language];
  const tokens: Token[] = [];
  const push = (type: TokenType, text: string) => {
    const last = tokens[tokens.length - 1];
    if (last && last.type === type) {
      last.text += text;
    } else {
      tokens.push({ type, text });
    }
  };

  let pos = 0;
  while (pos < code.length) {
    let matched = false;
    for (const rule of rules) {
      if (rule.guard && !rule.guard(code, pos)) continue;
      rule.pattern.lastIndex = pos;
      const match = rule.pattern.exec(code);
      if (!match || match[0].length === 0) continue;
      const end = pos + match[0].length;
      const type = rule.type === 'ident' ? (rule.classify?.(match[0], code, end) ?? 'plain') : rule.type;
      push(type, match[0]);
      pos = end;
      matched = true;
      break;
    }
    if (!matched) {
      push('plain', code[pos]);
      pos++;
    }
  }
  return tokens;
}
