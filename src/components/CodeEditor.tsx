import React, { useMemo, useRef } from 'react';
import { Language, tokenize } from '../lib/highlight';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: Language;
  ariaLabel: string;
  placeholder?: string;
  height?: number;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  language,
  ariaLabel,
  placeholder,
  height = 340,
}) => {
  const layerRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const tokens = useMemo(() => tokenize(value, language), [value, language]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => i + 1).join('\n'),
    [lineCount]
  );

  const syncScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (layerRef.current) {
      layerRef.current.scrollTop = scrollTop;
      layerRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const insertText = (el: HTMLTextAreaElement, text: string) => {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
    onChange(el.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.currentTarget;

    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insertText(el, '  ');
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const lineStart = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1;
      const beforeCursor = el.value.slice(lineStart, el.selectionStart);
      const indent = /^[ \t]*/.exec(beforeCursor)?.[0] ?? '';
      const opensBlock = /[{([]\s*$/.test(beforeCursor);
      insertText(el, `\n${indent}${opensBlock ? '  ' : ''}`);
    }
  };

  return (
    <div className="code-editor" style={{ height }}>
      <div ref={gutterRef} className="code-editor__gutter" aria-hidden="true">
        {lineNumbers}
      </div>
      <div className="code-editor__surface">
        <pre ref={layerRef} className="code-editor__layer" aria-hidden="true">
          {tokens.map((token, i) =>
            token.type === 'plain' ? (
              token.text
            ) : (
              <span key={i} className={`tok-${token.type}`}>
                {token.text}
              </span>
            )
          )}
          {'\n'}
        </pre>
        <textarea
          className="code-editor__input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          placeholder={placeholder}
          aria-label={ariaLabel}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
        />
      </div>
    </div>
  );
};
