// The code editor, built into src/renderer/vendor/editor.js by `npm run editor` (esbuild). Colours come from the
// app's CSS variables, so it follows the light and dark themes.
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, placeholder as ph, Decoration } from '@codemirror/view';
import { EditorState, EditorSelection, Compartment, StateEffect, StateField } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentMore, indentLess } from '@codemirror/commands';
import { indentUnit, bracketMatching, indentOnInput, syntaxTree, syntaxHighlighting, HighlightStyle, StreamLanguage } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion, acceptCompletion } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { cpp } from '@codemirror/lang-cpp';
import { csharp } from '@codemirror/legacy-modes/mode/clike';

const style = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.modifier, t.operatorKeyword], color: 'var(--code-keyword)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--code-number)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--code-function)' },
  { tag: [t.typeName, t.className, t.namespace, t.tagName], color: 'var(--code-type)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--code-property)' },
  { tag: [t.processingInstruction, t.meta], color: 'var(--code-comment)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--code-size)', backgroundColor: 'var(--code-bg)', color: 'var(--ink)' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.65' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '12px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--ink-3)', border: 'none', borderRight: '1px solid var(--rule)' },
  '.cm-activeLine': { backgroundColor: 'var(--code-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--code-line)', color: 'var(--ink)' },
  // Only CodeMirror's own selection layer: colouring ::selection too paints a second, ragged highlight on top.
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: 'var(--code-select)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--code-match)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-matchingBracket': { backgroundColor: 'var(--code-select)', outline: '1px solid var(--rule-strong)' },
  '.cm-placeholder': { color: 'var(--ink-3)' },
  '.cm-error-line': { backgroundColor: 'var(--bad-soft)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface)', border: '1px solid var(--rule-strong)', color: 'var(--ink)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--ink)' },
});

// Words worth completing in each language. Nothing clever: a fixed list plus the words already in the file.
const WORDS = {
  python: 'print input int float str len range list dict set tuple return def class import from while for if elif else and or not in True False None try except finally break continue append sorted sum min max enumerate split join lower upper strip replace items keys values self __init__ round abs isinstance'.split(' '),
  javascript: 'console.log prompt const let function return if else for while of in class new this true false null undefined length push pop map filter reduce forEach join split slice includes indexOf Math.floor Math.round Math.max Math.min Number String JSON.parse JSON.stringify Object.entries Object.keys break continue'.split(' '),
  csharp: 'Console.WriteLine Console.ReadLine Console.Write int.Parse double.Parse string int double bool char var class static void public private return if else for foreach while new List Dictionary using System Length Count Add Remove Contains ToUpper ToLower Substring Split Join Math.Max Math.Min try catch true false null'.split(' '),
  cpp: 'std::cout std::cin std::string std::vector std::map std::getline using namespace std include iostream vector string map algorithm int double char bool auto const return if else for while class struct public private void true false size push_back begin end sort'.split(' '),
  html: 'div span p h1 h2 h3 a img ul ol li table tr td th form input label button section header footer nav main article strong em href src alt class id style'.split(' '),
  css: 'color background-color font-size font-family font-weight margin padding border border-radius display flex grid gap justify-content align-items width height text-align line-height'.split(' '),
};

// Words already in the file, leaving out the one being typed.
function wordsIn(doc, from, to) {
  return doc.slice(0, from).concat(' ', doc.slice(to)).match(/[A-Za-z_]\w{2,}/g) ?? [];
}

function completion(lang) {
  const fixed = WORDS[lang] ?? [];
  return autocompletion({
    activateOnTyping: true,
    interactionDelay: 0, // Tab accepts as soon as the list is visible
    override: [
      (ctx) => {
        let word = ctx.matchBefore(/[A-Za-z_]\w*(?:(?:\.|::)\w*)*/);
        if (!word && !ctx.explicit) return null;
        if (!ctx.explicit && /Comment|String/.test(syntaxTree(ctx.state).resolveInner(ctx.pos, -1).name)) return null;
        let { from, text } = word ?? { from: ctx.pos, text: '' };
        // "items.app" matches no dotted word in the list, so complete just "app".
        if (!fixed.some((w) => w.startsWith(text))) {
          const tail = text.match(/\w*$/)[0];
          from += text.length - tail.length;
          text = tail;
        }
        if (!text && !ctx.explicit) return null;
        const words = new Set([...fixed, ...wordsIn(ctx.state.doc.toString(), from, ctx.pos)]);
        // A finished word closes the list, so Enter makes a new line instead of re-inserting it.
        if (!ctx.explicit && words.has(text)) return null;
        return { from, options: [...words].map((label) => ({ label, type: fixed.includes(label) ? 'keyword' : 'variable' })) };
      },
    ],
  });
}

const LANGS = {
  python: () => python(),
  javascript: () => javascript(),
  html: () => html(),
  css: () => css(),
  cpp: () => cpp(),
  csharp: () => StreamLanguage.define(csharp),
};
const INDENT = { python: '    ', csharp: '    ', cpp: '    ', javascript: '  ', html: '  ', css: '  ' };

// Tab as in VS Code: with no selection it types spaces up to the next stop, with a selection it indents the lines.
function tab(view) {
  const { state } = view;
  if (state.readOnly) return false;
  if (state.selection.ranges.some((r) => !r.empty)) return indentMore(view);
  const unit = state.facet(indentUnit).length;
  view.dispatch(
    state.changeByRange((r) => {
      const column = r.head - state.doc.lineAt(r.head).from;
      const spaces = ' '.repeat(unit - (column % unit));
      return { changes: { from: r.head, insert: spaces }, range: EditorSelection.cursor(r.head + spaces.length) };
    }),
    { scrollIntoView: true, userEvent: 'input' },
  );
  return true;
}

// Click or drag on the line numbers to select whole lines.
function selectLines(view, block, event) {
  if (event.button !== 0) return false;
  const anchor = view.state.doc.lineAt(block.from);
  const select = (y) => {
    const line = view.state.doc.lineAt(view.lineBlockAtHeight(y - view.documentTop).from);
    const down = line.from >= anchor.from;
    const end = (l) => Math.min(l.to + 1, view.state.doc.length);
    view.dispatch({ selection: down ? { anchor: anchor.from, head: end(line) } : { anchor: end(anchor), head: line.from } });
  };
  const move = (e) => (e.buttons & 1 ? select(e.clientY) : stop());
  const stop = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', stop);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', stop);
  select(event.clientY);
  view.focus();
  event.preventDefault();
  return true;
}

// A marked line, for errors.
const markLine = StateEffect.define();
const lineMarks = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(markLine)) {
        if (e.value == null || e.value < 1 || e.value > tr.state.doc.lines) marks = Decoration.none;
        else marks = Decoration.set([Decoration.line({ class: 'cm-error-line' }).range(tr.state.doc.line(e.value).from)]);
      }
    }
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function createEditor(parent, { lang = 'python', doc = '', onChange, onRun, readOnly = false, placeholder = '', wrap = false, gutter = true } = {}) {
  const wrapping = new Compartment();
  const extensions = [
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true), // Alt+click and Ctrl+D
    EditorView.clickAddsSelectionRange.of((e) => e.altKey && !e.shiftKey),
    rectangularSelection({ eventFilter: (e) => e.altKey && e.shiftKey && e.button === 0 }),
    crosshairCursor({ key: 'Shift' }),
    highlightSelectionMatches(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    syntaxHighlighting(style),
    indentUnit.of(INDENT[lang] ?? '    '),
    EditorState.tabSize.of(4),
    theme,
    lineMarks,
    wrapping.of(wrap ? EditorView.lineWrapping : []),
    LANGS[lang]?.() ?? [],
    completion(lang),
    keymap.of([
      { key: 'Mod-Enter', run: () => (onRun?.(), true) },
      { key: 'F5', run: () => (onRun?.(), true) },
      { key: 'Tab', run: acceptCompletion },
      { key: 'Tab', run: tab, shift: indentLess },
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
    ]),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onChange?.(u.state.doc.toString());
    }),
  ];
  if (gutter) extensions.push(lineNumbers({ domEventHandlers: { mousedown: selectLines } }), highlightActiveLineGutter());
  if (placeholder) extensions.push(ph(placeholder));
  if (readOnly) extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
  return {
    view,
    get value() {
      return view.state.doc.toString();
    },
    set(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    mark(line) {
      view.dispatch({ effects: markLine.of(line ?? null) });
      if (line && line <= view.state.doc.lines) view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(line).from, { y: 'center' }) });
    },
    setWrap(on) {
      view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}

// Read-only code with highlighting, for lesson text.
export function highlight(parent, code, lang) {
  return createEditor(parent, { lang, doc: code, readOnly: true, gutter: false });
}
