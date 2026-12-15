import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = resolve(root, 'src');
const distDir = resolve(root, 'dist');
const outFile = resolve(distDir, 'HTML5VE.user.js');
const minOutFile = resolve(distDir, 'HTML5VE.min.user.js');
const checkOnly = process.argv.includes('--check');
const minifyOnly = process.argv.includes('--minify');
const pretty = process.argv.includes('--pretty');
const mode = pretty ? 'pretty' : 'readable';

const FORBIDDEN_PATTERNS = [
  'prototype.addEventListener =',
  '.attachShadow =',
  'history.pushState =',
  'history.replaceState =',
  'prototype.play =',
  '.innerHTML ='
];

// ---- CSS minifier (preserves descendant combinator before :is / ::after) ----

const minifyCss = css => css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{};,>~])\s*/g, '$1')
  .replace(/:\s+/g, ':')
  .replace(/\s+!important/g, '!important')
  .replace(/;}/g, '}')
  .trim();

const looksLikeCss = text =>
  text.includes('{') && text.includes('}') && /(?:!important|position:|display:|--bg:|@media|@keyframes)/.test(text);

// Compact, human-readable CSS: one rule per line, preserves descendant combinators before :is() / ::after.
const formatCompactCss = css => {
  const min = minifyCss(css);
  let out = '';
  let depth = 0;
  for (let i = 0; i < min.length; i++) {
    const ch = min[i];
    if (ch === '{') {
      depth++;
      out += ' { ';
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      out += depth === 0 ? ' }\n' : ' } ';
    } else if (ch === ';' && min[i + 1] !== '}') {
      out += '; ';
    } else {
      out += ch;
    }
  }
  return '\n' + out.trim().split('\n').map(l => `  ${l.trim()}`).join('\n') + '\n';
};

// State-machine stripper for readable compact mode: strips comments & excess blank lines,
// compacts CSS templates into 1-rule-per-line, and preserves all identifiers, strings, regexes & indentation.
const formatReadableJs = code => {
  let out = '';
  const n = code.length;
  let i = 0;
  let lastSig = '';
  let lastWord = '';
  const parenCond = [];
  const tplBraces = [];
  let braceDepth = 0;

  const canStartRegex = () => {
    if (!lastSig) return true;
    if (lastSig === 'ident') return REGEX_PREV_KW.has(lastWord);
    if (lastSig === 'tpl') return true;
    if (lastSig === 'condClose') return true;
    return lastSig !== ')' && lastSig !== ']' && lastSig !== '++' && lastSig !== '--' && lastSig !== 'lit';
  };

  const readTpl = isHead => {
    const start = i;
    i++;
    while (i < n) {
      const c = code[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') {
        i++;
        const raw = code.slice(start, i);
        out += isHead && looksLikeCss(raw.slice(1, -1)) ? `\`${formatCompactCss(raw.slice(1, -1))}\`` : raw;
        lastSig = 'lit';
        return;
      }
      if (c === '$' && code[i + 1] === '{') {
        i += 2;
        tplBraces.push(braceDepth);
        out += code.slice(start, i);
        lastSig = 'tpl';
        return;
      }
      i++;
    }
  };

  while (i < n) {
    const ch = code[i];
    if (ch === '/' && code[i + 1] === '/') {
      const e = code.indexOf('\n', i + 2);
      i = e < 0 ? n : e;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      const e = code.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const start = i++;
      while (i < n) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === ch) { i++; break; }
        i++;
      }
      out += code.slice(start, i);
      lastSig = 'lit';
      continue;
    }
    if (ch === '`') { readTpl(true); continue; }
    if (ch === '}' && tplBraces.length && tplBraces[tplBraces.length - 1] === braceDepth) {
      tplBraces.pop();
      readTpl(false);
      continue;
    }
    if (ch === '/' && canStartRegex()) {
      const start = i++;
      let inClass = false;
      while (i < n) {
        const c = code[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) { i++; break; }
        i++;
      }
      while (i < n && /[a-z]/i.test(code[i])) i++;
      out += code.slice(start, i);
      lastSig = 'lit';
      continue;
    }
    if (isIdentStart(ch)) {
      const start = i++;
      while (i < n && isIdentPart(code[i])) i++;
      const word = code.slice(start, i);
      out += word;
      lastSig = 'ident';
      lastWord = word;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const start = i++;
      while (i < n && /[0-9a-fA-FxXbBoO._eE]/.test(code[i])) i++;
      out += code.slice(start, i);
      lastSig = 'lit';
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      out += ch;
      i++;
      continue;
    }
    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth--;
    if (ch === '(') {
      parenCond.push(lastSig === 'ident' && COND_KW.has(lastWord));
      lastSig = '(';
    } else if (ch === ')') {
      lastSig = parenCond.pop() ? 'condClose' : ')';
    } else if ((ch === '+' && code[i + 1] === '+') || (ch === '-' && code[i + 1] === '-')) {
      out += ch + ch;
      i += 2;
      lastSig = ch + ch;
      continue;
    } else {
      lastSig = ch;
    }
    out += ch;
    i++;
  }

  // Collapse consecutive blank lines to at most 1 blank line for airy, clean readability.
  const lines = out.split('\n').map(l => l.replace(/[ \t]+$/g, ''));
  const compact = [];
  let prevBlank = true;
  for (const line of lines) {
    const blank = line.trim().length === 0;
    if (blank) {
      if (!prevBlank) compact.push('');
      prevBlank = true;
    } else {
      compact.push(line);
      prevBlank = false;
    }
  }
  while (compact.length && compact[compact.length - 1] === '') compact.pop();
  return compact.join('\n');
};

const indentLines = (text, spaces = 2) => {
  const pad = ' '.repeat(spaces);
  return text.split('\n').map(l => (l.length ? pad + l : '')).join('\n');
};

const readableModName = rel => `mod_${rel.replace(/\.js$/, '').replace(/[^A-Za-z0-9]+/g, '_')}`;

// ---- Tokenizer with first-class template literal tokens ----

const REGEX_PREV_KW = new Set([
  'return', 'throw', 'case', 'delete', 'void', 'typeof', 'in', 'instanceof',
  'new', 'of', 'else', 'do', 'yield', 'await'
]);
const COND_KW = new Set(['if', 'while', 'for', 'with']);
const NO_NL_AFTER_KW = new Set(['return', 'throw', 'break', 'continue', 'yield']);
const RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'null', 'of', 'return', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'async', 'await', 'get', 'set',
  'undefined', 'NaN', 'Infinity', 'arguments', 'eval'
]);
const MULTI_OPS = [
  '>>>=', '===', '!==', '>>>', '<<=', '>>=', '**=', '&&=', '||=', '??=', '...',
  '==', '!=', '<=', '>=', '<<', '>>', '++', '--', '&&', '||', '??', '=>', '?.',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**'
];
const NO_ASI_AFTER = new Set([
  ';', ',', '(', '[', '{', '?', ':', '=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**=', '&&=', '||=', '??=',
  '+', '-', '*', '/', '%', '**', '&', '|', '^', '~', '!', '<', '>', '<=', '>=', '==', '!=', '===', '!==',
  '&&', '||', '??', '=>', '.', '?.', '...'
]);
const NO_ASI_BEFORE = new Set([';', ',', ')', ']', '}', '.', '?.', ':', '?', '&&', '||', '??']);
const AFTER_BRACE_NEEDS_SEP = new Set(['(', '[', '/', '`', '+', '-']);
const DECL_OR_CTRL_KW = new Set(['else', 'do', 'try', 'finally', 'async', 'export', 'const', 'let', 'var', 'function', 'class']);
const SHORT_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$';

const shortName = idx => {
  let n = idx;
  let out = '';
  do {
    out = SHORT_ALPHA[n % SHORT_ALPHA.length] + out;
    n = Math.floor(n / SHORT_ALPHA.length) - 1;
  } while (n >= 0);
  return out;
};

const isIdentStart = ch => /[A-Za-z_$]/.test(ch);
const isIdentPart = ch => /[A-Za-z0-9_$]/.test(ch);

const tokenizeJs = code => {
  const tokens = [];
  const parenStack = [];
  const tplBraceStack = [];
  let braceDepth = 0;
  let i = 0;
  const n = code.length;
  let sawNewline = false;

  const lastSig = () => tokens[tokens.length - 1] || null;
  const canStartRegex = () => {
    const prev = lastSig();
    if (!prev) return true;
    if (prev.type === 'ident') return REGEX_PREV_KW.has(prev.value);
    if (prev.type === 'tplHead' || prev.type === 'tplMid') return true;
    if (prev.type === 'punct') {
      if (prev.value === ')' && prev.condClose) return true;
      return prev.value !== ')' && prev.value !== ']' && prev.value !== '++' && prev.value !== '--';
    }
    return false;
  };

  const push = (type, value, extra = {}) => {
    tokens.push({ type, value, nlBefore: sawNewline, ...extra });
    sawNewline = false;
  };

  const readString = quote => {
    let j = i + 1;
    while (j < n) {
      if (code[j] === '\\') { j += 2; continue; }
      if (code[j] === quote) { j++; break; }
      j++;
    }
    const raw = code.slice(i, j);
    i = j;
    return raw;
  };

  const readRegex = () => {
    let j = i + 1;
    let inClass = false;
    while (j < n) {
      const c = code[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) { j++; break; }
      j++;
    }
    while (j < n && /[a-z]/i.test(code[j])) j++;
    const raw = code.slice(i, j);
    i = j;
    return raw;
  };

  const readTemplateChunk = isHead => {
    const start = i;
    i++;
    while (i < n) {
      const c = code[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') {
        i++;
        const raw = code.slice(start, i);
        if (isHead && looksLikeCss(raw.slice(1, -1))) {
          push('tplNoSub', `\`${minifyCss(raw.slice(1, -1))}\``);
        } else {
          push(isHead ? 'tplNoSub' : 'tplTail', raw);
        }
        return;
      }
      if (c === '$' && code[i + 1] === '{') {
        i += 2;
        tplBraceStack.push(braceDepth);
        push(isHead ? 'tplHead' : 'tplMid', code.slice(start, i));
        return;
      }
      i++;
    }
  };

  while (i < n) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v') { i++; continue; }
    if (ch === '\n') { sawNewline = true; i++; continue; }
    if (ch === '/' && code[i + 1] === '/') { const e = code.indexOf('\n', i + 2); i = e < 0 ? n : e; continue; }
    if (ch === '/' && code[i + 1] === '*') {
      const e = code.indexOf('*/', i + 2);
      if (code.slice(i, e < 0 ? n : e + 2).includes('\n')) sawNewline = true;
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (ch === "'" || ch === '"') { push('string', readString(ch)); continue; }
    if (ch === '`') { readTemplateChunk(true); continue; }
    if (ch === '}' && tplBraceStack.length && tplBraceStack[tplBraceStack.length - 1] === braceDepth) {
      tplBraceStack.pop();
      readTemplateChunk(false);
      continue;
    }
    if (ch === '/' && canStartRegex()) { push('regex', readRegex()); continue; }

    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(code[j])) j++;
      push('ident', code.slice(i, j));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
      let j = i;
      if (code[j] === '0' && /[xXbBoO]/.test(code[j + 1] || '')) {
        j += 2;
        while (j < n && /[0-9a-fA-F_]/.test(code[j])) j++;
      } else {
        while (j < n && /[0-9._]/.test(code[j])) j++;
        if (/[eE]/.test(code[j] || '')) {
          j++;
          if (code[j] === '+' || code[j] === '-') j++;
          while (j < n && /[0-9_]/.test(code[j])) j++;
        }
      }
      push('number', code.slice(i, j));
      i = j;
      continue;
    }

    let op = ch;
    for (const cand of MULTI_OPS) {
      if (code.startsWith(cand, i)) { op = cand; break; }
    }
    if (op === '{') braceDepth++;
    else if (op === '}') braceDepth--;
    if (op === '(') {
      const prev = lastSig();
      parenStack.push(prev?.type === 'ident' && COND_KW.has(prev.value));
      push('punct', op);
    } else if (op === ')') {
      push('punct', op, { condClose: parenStack.pop() || false });
    } else {
      push('punct', op);
    }
    i += op.length;
  }
  return tokens;
};

// ---- Scope-Tree Lexical Mangler (Module + Function + Block + Param Scopes) ----

const mangleScopes = (tokens, globalUsed) => {
  const len = tokens.length;
  const match = new Int32Array(len).fill(-1);
  const st = [];
  for (let i = 0; i < len; i++) {
    const t = tokens[i];
    if (t.type === 'punct' && (t.value === '(' || t.value === '[' || t.value === '{')) st.push(i);
    else if (t.type === 'punct' && (t.value === ')' || t.value === ']' || t.value === '}')) {
      const open = st.pop();
      if (open !== undefined) { match[open] = i; match[i] = open; }
    } else if (t.type === 'tplHead') st.push(i);
    else if (t.type === 'tplTail') {
      const open = st.pop();
      if (open !== undefined) { match[open] = i; match[i] = open; }
    }
  }

  const findArrowExprEnd = start => {
    let d = 0;
    for (let i = start; i < len; i++) {
      const t = tokens[i];
      if (t.type === 'punct') {
        if (t.value === '(' || t.value === '[' || t.value === '{') d++;
        else if (t.value === ')' || t.value === ']' || t.value === '}') {
          if (d === 0) return i - 1;
          d--;
        } else if (d === 0 && (t.value === ',' || t.value === ';')) return i - 1;
      } else if (t.type === 'tplHead') d++;
      else if (t.type === 'tplTail') {
        if (d === 0) return i - 1;
        d--;
      }
    }
    return len - 1;
  };

  const findForEnd = openParen => {
    const closeParen = match[openParen];
    if (closeParen < 0) return len - 1;
    const bodyStart = closeParen + 1;
    if (tokens[bodyStart]?.type === 'punct' && tokens[bodyStart].value === '{' && match[bodyStart] > bodyStart) {
      return match[bodyStart];
    }
    // Single-statement loop body: scan until top-level `;` or statement block end
    let d = 0;
    for (let i = bodyStart; i < len; i++) {
      const t = tokens[i];
      if (t.type === 'punct') {
        if (t.value === '(' || t.value === '[' || t.value === '{') d++;
        else if (t.value === ')' || t.value === ']' || t.value === '}') {
          if (d === 0) return i - 1;
          d--;
          if (d === 0 && t.value === '}') return i;
        } else if (d === 0 && t.value === ';') return i;
      }
    }
    return len - 1;
  };

  const isBlockOpener = idx => {
    const prev = tokens[idx - 1];
    if (!prev) return true;
    if (prev.type === 'punct') {
      if (prev.value === '=>' || prev.value === ';' || prev.value === '{' || prev.value === '}') return true;
      if (prev.value === ')') {
        const openP = match[idx - 1];
        const beforeP = tokens[openP - 1];
        if (!beforeP) return false;
        if (beforeP.type === 'ident') return true;
        if (beforeP.type === 'punct' && beforeP.value === ']') return true;
        return false;
      }
      return false;
    }
    if (prev.type === 'ident') {
      if (['else', 'try', 'finally', 'do', 'catch'].includes(prev.value)) return true;
      for (let k = idx - 1; k >= Math.max(0, idx - 6); k--) {
        if (tokens[k].type === 'ident' && tokens[k].value === 'class') return 'class';
        if (tokens[k].type === 'punct' && (tokens[k].value === ';' || tokens[k].value === '{' || tokens[k].value === '}')) break;
      }
    }
    return false;
  };

  const braceKind = new Map();
  const rootScope = { start: 0, end: len - 1, parent: null, children: [], decls: new Set(), rename: new Map(), isFunc: true };
  const scopesAt = new Map(); // token index -> scope[] opening there

  const addScope = (parent, start, end, isFunc = false) => {
    const sc = { start, end, parent, children: [], decls: new Set(), rename: new Map(), isFunc };
    parent.children.push(sc);
    let arr = scopesAt.get(start);
    if (!arr) scopesAt.set(start, (arr = []));
    arr.push(sc);
    return sc;
  };

  const skipDefault = (start, limit) => {
    let j = start;
    let d = 0;
    while (j < limit) {
      const tk = tokens[j];
      if (tk.type === 'punct' && (tk.value === '(' || tk.value === '[' || tk.value === '{')) d++;
      else if (tk.type === 'punct' && (tk.value === ')' || tk.value === ']' || tk.value === '}')) {
        if (d === 0) break;
        d--;
      } else if (d === 0 && tk.type === 'punct' && tk.value === ',') break;
      j++;
    }
    return j;
  };

  const collectPattern = (start, end, targetSet) => {
    let i = start;
    while (i < end) {
      const t = tokens[i];
      if (t.type === 'punct' && t.value === '...') {
        i++;
        continue;
      }
      if (t.type === 'punct' && t.value === '{' && match[i] > i) {
        const close = match[i];
        braceKind.set(i, 'destr');
        let j = i + 1;
        while (j < close) {
          if (tokens[j].type === 'punct' && tokens[j].value === '...') {
            j++;
            if (j < close && tokens[j].type === 'ident') targetSet.add(tokens[j].value);
            j++;
          } else if (tokens[j].type === 'ident') {
            if (tokens[j + 1]?.type === 'punct' && tokens[j + 1].value === ':') {
              j += 2;
              if (tokens[j]?.type === 'punct' && (tokens[j].value === '{' || tokens[j].value === '[')) {
                const ic = match[j];
                collectPattern(j, ic + 1, targetSet);
                j = ic + 1;
              } else if (tokens[j]?.type === 'ident') {
                targetSet.add(tokens[j].value);
                j++;
              }
            } else {
              targetSet.add(tokens[j].value);
              j++;
            }
          }
          if (j < close && tokens[j].type === 'punct' && tokens[j].value === '=') j = skipDefault(j + 1, close);
          if (j < close && tokens[j].type === 'punct' && tokens[j].value === ',') j++;
          else if (j < close && tokens[j].type !== 'ident' && tokens[j].value !== '...') j++;
        }
        i = close + 1;
      } else if (t.type === 'punct' && t.value === '[' && match[i] > i) {
        const close = match[i];
        let j = i + 1;
        while (j < close) {
          if (tokens[j].type === 'punct' && (tokens[j].value === '{' || tokens[j].value === '[')) {
            const ic = match[j];
            collectPattern(j, ic + 1, targetSet);
            j = ic + 1;
          } else if (tokens[j].type === 'punct' && tokens[j].value === '...') {
            j++;
            if (j < close && tokens[j].type === 'ident') targetSet.add(tokens[j].value);
            j++;
          } else if (tokens[j].type === 'ident') {
            targetSet.add(tokens[j].value);
            j++;
          }
          if (j < close && tokens[j].type === 'punct' && tokens[j].value === '=') j = skipDefault(j + 1, close);
          if (j < close && tokens[j].type === 'punct' && tokens[j].value === ',') j++;
          else if (j < close && tokens[j].type !== 'ident' && tokens[j].value !== '...') j++;
        }
        i = close + 1;
      } else if (t.type === 'ident' && !RESERVED.has(t.value)) {
        targetSet.add(t.value);
        i++;
      } else {
        i++;
        continue;
      }
      if (i < end && tokens[i].type === 'punct' && tokens[i].value === '=') i = skipDefault(i + 1, end);
      if (i < end && tokens[i].type === 'punct' && tokens[i].value === ',') i++;
    }
  };

  // Pass 1: Build scope tree & collect declarations
  const scopeStack = [rootScope];
  const braceStack = []; // { kind, close }
  const curScope = () => scopeStack[scopeStack.length - 1];
  const curKind = () => (braceStack.length ? braceStack[braceStack.length - 1].kind : 'top');
  const funcScope = () => {
    for (let k = scopeStack.length - 1; k >= 0; k--) if (scopeStack[k].isFunc) return scopeStack[k];
    return rootScope;
  };
  const handledBlock = new Set();

  for (let i = 0; i < len; i++) {
    while (scopeStack.length > 1 && i > scopeStack[scopeStack.length - 1].end) scopeStack.pop();
    while (braceStack.length && i > braceStack[braceStack.length - 1].close) braceStack.pop();
    const t = tokens[i];

    // Single-param arrow: `x => ...`
    if (t.type === 'ident' && !RESERVED.has(t.value) && tokens[i + 1]?.type === 'punct' && tokens[i + 1].value === '=>') {
      const bodyIdx = i + 2;
      let endIdx;
      if (tokens[bodyIdx]?.type === 'punct' && tokens[bodyIdx].value === '{' && match[bodyIdx] > bodyIdx) {
        endIdx = match[bodyIdx];
        braceKind.set(bodyIdx, 'block');
        handledBlock.add(bodyIdx);
      } else {
        endIdx = findArrowExprEnd(bodyIdx);
      }
      const sc = addScope(curScope(), i, endIdx, true);
      sc.decls.add(t.value);
      scopeStack.push(sc);
      continue;
    }

    // `for (...)` scope
    if (t.type === 'ident' && t.value === 'for' && tokens[i + 1]?.type === 'punct' && tokens[i + 1].value === '(') {
      const endIdx = findForEnd(i + 1);
      const bodyStart = match[i + 1] + 1;
      if (tokens[bodyStart]?.type === 'punct' && tokens[bodyStart].value === '{') handledBlock.add(bodyStart);
      const sc = addScope(curScope(), i, endIdx, false);
      scopeStack.push(sc);
      continue;
    }

    // `catch (err) { ... }` scope
    if (t.type === 'ident' && t.value === 'catch' && tokens[i + 1]?.type === 'punct' && tokens[i + 1].value === '(') {
      const closeP = match[i + 1];
      const bodyIdx = closeP + 1;
      if (tokens[bodyIdx]?.type === 'punct' && tokens[bodyIdx].value === '{' && match[bodyIdx] > bodyIdx) {
        braceKind.set(bodyIdx, 'block');
        handledBlock.add(bodyIdx);
        const sc = addScope(curScope(), i + 1, match[bodyIdx], false);
        collectPattern(i + 2, closeP, sc.decls);
        scopeStack.push(sc);
        continue;
      }
    }

    // Multi-param arrow / function / method `(params) => ...` or `(params) { ... }`
    if (t.type === 'punct' && t.value === '(' && match[i] > i) {
      const closeP = match[i];
      const after = tokens[closeP + 1];
      const before = tokens[i - 1];
      const isCtrl = before?.type === 'ident' && (COND_KW.has(before.value) || before.value === 'switch' || before.value === 'catch');
      if (!isCtrl && after?.type === 'punct' && after.value === '=>') {
        const bodyIdx = closeP + 2;
        let endIdx;
        if (tokens[bodyIdx]?.type === 'punct' && tokens[bodyIdx].value === '{' && match[bodyIdx] > bodyIdx) {
          endIdx = match[bodyIdx];
          braceKind.set(bodyIdx, 'block');
          handledBlock.add(bodyIdx);
        } else {
          endIdx = findArrowExprEnd(bodyIdx);
        }
        const sc = addScope(curScope(), i, endIdx, true);
        collectPattern(i + 1, closeP, sc.decls);
        scopeStack.push(sc);
      } else if (!isCtrl && after?.type === 'punct' && after.value === '{' && match[closeP + 1] > closeP + 1) {
        const bodyIdx = closeP + 1;
        braceKind.set(bodyIdx, 'block');
        handledBlock.add(bodyIdx);
        const sc = addScope(curScope(), i, match[bodyIdx], true);
        collectPattern(i + 1, closeP, sc.decls);
        scopeStack.push(sc);
      }
    }

    // `const` / `let` / `var` declarations
    if (t.type === 'ident' && (t.value === 'const' || t.value === 'let' || t.value === 'var') && curKind() !== 'obj') {
      const target = t.value === 'var' ? funcScope().decls : curScope().decls;
      let j = i + 1;
      while (j < len) {
        if (tokens[j].type === 'punct' && (tokens[j].value === '{' || tokens[j].value === '[')) {
          const c = match[j];
          collectPattern(j, c + 1, target);
          j = c + 1;
        } else if (tokens[j].type === 'ident') {
          target.add(tokens[j].value);
          j++;
        } else break;
        if (tokens[j]?.type === 'punct' && tokens[j].value === '=') {
          j++;
          let d = 0;
          while (j < len) {
            const tk = tokens[j];
            if (tk.type === 'punct' && (tk.value === '(' || tk.value === '[' || tk.value === '{')) d++;
            else if (tk.type === 'punct' && (tk.value === ')' || tk.value === ']' || tk.value === '}')) {
              if (d === 0) break;
              d--;
            } else if (d === 0 && tk.type === 'punct' && (tk.value === ',' || tk.value === ';')) break;
            else if (d === 0 && tk.type === 'ident' && (tk.value === 'in' || tk.value === 'of')) break;
            j++;
          }
        }
        if (tokens[j]?.type === 'punct' && tokens[j].value === ',') { j++; continue; }
        break;
      }
    } else if (t.type === 'ident' && (t.value === 'function' || t.value === 'class') && tokens[i + 1]?.type === 'ident' && curKind() !== 'obj') {
      curScope().decls.add(tokens[i + 1].value);
    }

    if (t.type === 'punct' && t.value === '{' && match[i] > i) {
      let kind = braceKind.get(i);
      if (!kind) {
        const res = isBlockOpener(i);
        kind = res === 'class' ? 'class' : (res ? 'block' : 'obj');
        braceKind.set(i, kind);
      }
      braceStack.push({ kind, close: match[i] });
      if (kind === 'block' && !handledBlock.has(i)) {
        const sc = addScope(curScope(), i, match[i], false);
        scopeStack.push(sc);
      }
    }
  }

  // Compute all free (never-declared) identifiers in this module so mangled names NEVER shadow any global.
  const allDeclared = new Set();
  const collectAllDecls = sc => {
    for (const d of sc.decls) allDeclared.add(d);
    for (const ch of sc.children) collectAllDecls(ch);
  };
  collectAllDecls(rootScope);

  const BUILTIN_GLOBALS = new Set([
    'window', 'document', 'location', 'navigator', 'localStorage', 'console', 'Math', 'Date', 'JSON',
    'Number', 'String', 'Boolean', 'Object', 'Array', 'Set', 'Map', 'WeakMap', 'WeakSet', 'Promise',
    'Error', 'Event', 'MouseEvent', 'MutationObserver', 'URL', 'fetch', 'alert', 'confirm',
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'unsafeWindow',
    'GM_addStyle', 'GM_getValue', 'GM_setValue', 'GM_registerMenuCommand', 'GM_xmlhttpRequest', 'GM_info'
  ]);
  for (const g of BUILTIN_GLOBALS) {
    if (allDeclared.has(g)) throw new Error(`Mangler bug: builtin global "${g}" collected as local declaration!`);
  }

  const forbiddenNames = new Set([...RESERVED, ...BUILTIN_GLOBALS, ...globalUsed]);
  for (const t of tokens) {
    if (t.type === 'ident' && !allDeclared.has(t.value)) forbiddenNames.add(t.value);
  }

  // Count identifier frequency in tokens to assign 1-char names to most-used bindings first.
  const freq = new Map();
  for (const t of tokens) if (t.type === 'ident') freq.set(t.value, (freq.get(t.value) || 0) + 1);

  // Pass 2: Assign short names top-down per scope (reusing short names across sibling scopes!).
  const assignNames = (sc, ancestorTaken) => {
    const taken = new Set(ancestorTaken);
    let seq = 0;
    const sorted = Array.from(sc.decls).sort((a, b) => (freq.get(b) || 0) - (freq.get(a) || 0));
    for (const name of sorted) {
      if (RESERVED.has(name)) continue;
      let cand;
      do { cand = shortName(seq++); } while (forbiddenNames.has(cand) || taken.has(cand));
      taken.add(cand);
      sc.rename.set(name, cand);
    }
    for (const ch of sc.children) assignNames(ch, taken);
  };
  assignNames(rootScope, new Set());

  // Pass 3: Rewrite identifier tokens using exact active scope chain & brace context.
  const out = [];
  const activeScopes = [rootScope];
  const rBrace = [];
  const rKind = () => (rBrace.length ? rBrace[rBrace.length - 1].kind : 'top');
  const lookup = name => {
    for (let k = activeScopes.length - 1; k >= 0; k--) {
      if (activeScopes[k].rename.has(name)) return activeScopes[k].rename.get(name);
    }
    return null;
  };

  for (let i = 0; i < len; i++) {
    while (activeScopes.length > 1 && i > activeScopes[activeScopes.length - 1].end) activeScopes.pop();
    while (rBrace.length && i > rBrace[rBrace.length - 1].close) rBrace.pop();
    const opened = scopesAt.get(i);
    if (opened) for (const sc of opened) activeScopes.push(sc);

    const t = tokens[i];
    const prev = tokens[i - 1];
    const next = tokens[i + 1];

    if (t.type === 'punct' && (t.value === '(' || t.value === '[') && match[i] > i) {
      rBrace.push({ kind: t.value === '(' ? 'paren' : 'bracket', close: match[i] });
      out.push(t);
      continue;
    }

    if (t.type === 'punct' && t.value === '{' && match[i] > i) {
      rBrace.push({ kind: braceKind.get(i) || 'block', close: match[i] });
      out.push(t);
      continue;
    }

    if (t.type === 'ident') {
      const m = lookup(t.value);
      if (m && m !== t.value) {
        const kind = rKind();
        // Property access `.foo` / `?.foo`
        if (prev?.type === 'punct' && (prev.value === '.' || prev.value === '?.')) {
          out.push(t);
          continue;
        }
        // Class method/field/getter/setter name (only directly in class body, NOT inside param parens!)
        if (kind === 'class' && next?.type === 'punct' && (next.value === '(' || next.value === '=' || next.value === ';')) {
          out.push(t);
          continue;
        }
        if (kind === 'obj') {
          const isPropStart = prev?.type === 'punct' && (prev.value === '{' || prev.value === ',');
          const isAccessor = prev?.type === 'ident' && (prev.value === 'get' || prev.value === 'set' || prev.value === 'async') &&
            tokens[i - 2]?.type === 'punct' && (tokens[i - 2].value === '{' || tokens[i - 2].value === ',');
          if ((isPropStart || isAccessor) && next?.type === 'punct' && (next.value === ':' || next.value === '(')) {
            out.push(t);
            continue;
          }
          if (isPropStart && next?.type === 'punct' && (next.value === ',' || next.value === '}')) {
            out.push(t, { type: 'punct', value: ':', nlBefore: false }, { type: 'ident', value: m, nlBefore: false });
            continue;
          }
        }
        if (kind === 'destr') {
          const isKeyStart = prev?.type === 'punct' && (prev.value === '{' || prev.value === ',');
          if (isKeyStart && next?.type === 'punct' && next.value === ':') {
            out.push(t);
            continue;
          }
          if (isKeyStart && next?.type === 'punct' && (next.value === ',' || next.value === '}' || next.value === '=')) {
            out.push(t, { type: 'punct', value: ':', nlBefore: false }, { type: 'ident', value: m, nlBefore: false });
            continue;
          }
        }
        if ((kind === 'block' || kind === 'top') && next?.type === 'punct' && next.value === ':' &&
            (!prev || (prev.type === 'punct' && (prev.value === ';' || prev.value === '{' || prev.value === '}')))) {
          out.push(t);
          continue;
        }
        // Simplify redundant `{ k: k }` when property key equals mangled local name
        if ((kind === 'obj' || kind === 'destr') && prev?.type === 'punct' && prev.value === ':' &&
            out.length >= 2 && out[out.length - 2].type === 'ident' && out[out.length - 2].value === m &&
            (!tokens[i - 3] || (tokens[i - 3].type === 'punct' && (tokens[i - 3].value === '{' || tokens[i - 3].value === ','))) &&
            next?.type === 'punct' && (next.value === ',' || next.value === '}' || next.value === '=')) {
          out.pop(); // drop `:` — keep the already-pushed key `m`!
          continue;
        }
        out.push({ ...t, value: m });
        continue;
      }
    }
    out.push(t);
  }
  return out;
};

// ---- Token-level micro-optimizations (!0, !1, drop `;` before `}`, merge consecutive `const`) ----

const optimizeTokens = tokens => {
  const out = [];
  let parenDepth = 0;
  let inConstStmt = false;
  let constBraceDepth = 0;
  let braceDepth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = out[out.length - 1];
    const next = tokens[i + 1];

    if (t.type === 'punct') {
      if (t.value === '(') parenDepth++;
      else if (t.value === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (t.value === '{') braceDepth++;
      else if (t.value === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (braceDepth < constBraceDepth) inConstStmt = false;
      }
    }

    // Drop redundant `;` right before `}`
    if (t.type === 'punct' && t.value === ';' && next?.type === 'punct' && next.value === '}') {
      inConstStmt = false;
      continue;
    }

    // Merge consecutive `const a=1;const b=2;` -> `const a=1,b=2;` (only outside parens and at same brace depth)
    if (inConstStmt && parenDepth === 0 && braceDepth === constBraceDepth &&
        t.type === 'punct' && t.value === ';' && next?.type === 'ident' && next.value === 'const') {
      out.push({ type: 'punct', value: ',', nlBefore: false });
      i++; // skip the second `const`
      continue;
    }

    if (parenDepth === 0 && t.type === 'ident' && t.value === 'const' &&
        (!prev || (prev.type === 'punct' && (prev.value === ';' || prev.value === '{' || prev.value === '}')))) {
      inConstStmt = true;
      constBraceDepth = braceDepth;
    } else if (parenDepth === 0 && braceDepth === constBraceDepth && t.type === 'punct' && t.value === ';') {
      inConstStmt = false;
    }

    // `true` -> `!0`, `false` -> `!1`
    if (t.type === 'ident' && (t.value === 'true' || t.value === 'false') &&
        !(prev?.type === 'punct' && (prev.value === '.' || prev.value === '?.')) &&
        !(next?.type === 'punct' && next.value === ':')) {
      out.push({ type: 'punct', value: '!', nlBefore: t.nlBefore }, { type: 'number', value: t.value === 'true' ? '0' : '1', nlBefore: false });
      continue;
    }

    // Collapse redundant `{ a: a }` -> `{ a }`
    if (t.type === 'ident' && prev?.type === 'punct' && prev.value === ':' &&
        out.length >= 2 && out[out.length - 2].type === 'ident' && out[out.length - 2].value === t.value &&
        out.length >= 3 && out[out.length - 3].type === 'punct' && (out[out.length - 3].value === '{' || out[out.length - 3].value === ',') &&
        next?.type === 'punct' && (next.value === ',' || next.value === '}')) {
      out.pop();
      continue;
    }

    out.push(t);
  }
  return out;
};

const isWord = tok => tok.type === 'ident' || tok.type === 'number';

const printTokens = tokens => {
  let out = '';
  let prev = null;
  for (const tok of tokens) {
    if (prev) {
      const needNl = tok.nlBefore && (
        (prev.type === 'ident' && NO_NL_AFTER_KW.has(prev.value) && tok.value !== ';' && tok.value !== '}') ||
        (prev.value === '}' && AFTER_BRACE_NEEDS_SEP.has(tok.value)) ||
        (prev.value !== '}' && prev.type !== 'tplHead' && prev.type !== 'tplMid' && tok.type !== 'tplMid' && tok.type !== 'tplTail' &&
          !NO_ASI_AFTER.has(prev.value) && !NO_ASI_BEFORE.has(tok.value) &&
          !(prev.type === 'ident' && DECL_OR_CTRL_KW.has(prev.value)))
      );
      if (needNl) {
        out += '\n';
      } else if (
        (isWord(prev) && isWord(tok)) ||
        (prev.type === 'ident' && tok.type === 'regex') ||
        ((prev.value === '+' || prev.value === '++') && (tok.value === '+' || tok.value === '++')) ||
        ((prev.value === '-' || prev.value === '--') && (tok.value === '-' || tok.value === '--')) ||
        (prev.value === '/' && tok.value === '/') ||
        (prev.type === 'number' && tok.value === '.')
      ) {
        out += ' ';
      }
    }
    out += tok.value;
    prev = tok;
  }
  return out;
};

// ---- Native ESM Bundler ----

const IMPORT_RE = /^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?/gm;

const parseImports = (source, filePath) => {
  const imports = [];
  const cleaned = source.replace(IMPORT_RE, (_, spec, rel) => {
    const abs = resolve(dirname(filePath), rel);
    const trimmed = spec.trim();
    if (trimmed.startsWith('* as ')) {
      imports.push({ kind: 'ns', local: trimmed.slice(5).trim(), abs });
    } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const items = trimmed.slice(1, -1).split(',').map(s => s.trim()).filter(Boolean).map(s => {
        const [imported, local] = s.split(/\s+as\s+/);
        return { imported: imported.trim(), local: (local || imported).trim() };
      });
      imports.push({ kind: 'named', items, abs });
    } else {
      throw new Error(`Unsupported import syntax in ${filePath}: ${trimmed}`);
    }
    return '';
  });
  return { imports, cleaned };
};

const collectGraph = async entryFile => {
  const order = [];
  const state = new Map();
  const parsed = new Map();
  const usedExports = new Map();

  const markUsed = (abs, name) => {
    if (usedExports.get(abs) === '*') return;
    if (name === '*') { usedExports.set(abs, '*'); return; }
    let set = usedExports.get(abs);
    if (!set) usedExports.set(abs, (set = new Set()));
    set.add(name);
  };

  const visit = async file => {
    if (state.get(file) === 2) return;
    if (state.get(file) === 1) throw new Error(`Circular dependency at ${file}`);
    state.set(file, 1);
    const text = await readFile(file, 'utf8');
    for (const forbidden of FORBIDDEN_PATTERNS) {
      if (text.includes(forbidden)) throw new Error(`Forbidden pattern "${forbidden}" in ${relative(root, file)}`);
    }
    const info = parseImports(text, file);
    parsed.set(file, info);
    for (const imp of info.imports) {
      if (imp.kind === 'ns') markUsed(imp.abs, '*');
      else for (const it of imp.items) markUsed(imp.abs, it.imported);
      await visit(imp.abs);
    }
    state.set(file, 2);
    order.push(file);
  };

  await visit(entryFile);
  return { order, parsed, usedExports };
};

const extractExports = cleaned => {
  const exported = [];
  const body = cleaned
    .replace(/^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (_, name) => {
      exported.push({ exportName: name, localName: name });
      return `const ${name}`;
    })
    .replace(/^\s*export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm, (m, name) => {
      exported.push({ exportName: name, localName: name });
      return m.replace(/^\s*export\s+/, '');
    })
    .replace(/^\s*export\s+class\s+([A-Za-z_$][\w$]*)/gm, (_, name) => {
      exported.push({ exportName: name, localName: name });
      return `class ${name}`;
    })
    .replace(/^\s*export\s*\{([^}]+)\}\s*;?/gm, (_, list) => {
      for (const item of list.split(',').map(s => s.trim()).filter(Boolean)) {
        const [local, alias] = item.split(/\s+as\s+/);
        exported.push({ exportName: (alias || local).trim(), localName: local.trim() });
      }
      return '';
    });
  return { body: body.trim(), exported };
};

// ---- Build execution ----

const meta = (await readFile(resolve(srcDir, 'meta.user.js'), 'utf8')).trim();
if (!meta.startsWith('// ==UserScript==') || !meta.includes('// ==/UserScript==')) {
  throw new Error('src/meta.user.js must contain a complete userscript metadata block.');
}
for (const req of ['*://challenges.cloudflare.com/*', '*://*/cdn-cgi/challenge-platform/*']) {
  if (!meta.includes(req)) throw new Error(`src/meta.user.js missing required @exclude ${req}`);
}

const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const metaVersion = meta.match(/^\/\/ @version\s+(\S+)\s*$/m)?.[1];
if (!metaVersion || pkg.version !== metaVersion) {
  throw new Error(`Version mismatch: package.json=${pkg.version}, userscript=${metaVersion}`);
}

const entryFile = resolve(srcDir, 'main.js');
const { order, parsed, usedExports } = await collectGraph(entryFile);
const buildReadableBundle = ({ order, parsed, usedExports, meta }) => {
  const modIds = new Map(order.map(f => [f, readableModName(relative(srcDir, f).replace(/\\/g, '/'))]));
  const exportAliases = new Map();
  const modBodies = new Map();

  for (const file of order) {
    const { exported, body } = extractExports(parsed.get(file).cleaned);
    modBodies.set(file, { exported, body });
    const used = usedExports.get(file);
    const aliasMap = new Map();
    for (const { exportName } of exported) {
      if (used !== '*' && !used?.has(exportName)) continue;
      aliasMap.set(exportName, exportName);
    }
    exportAliases.set(file, aliasMap);
  }

  const chunks = [];
  for (const file of order) {
    const rel = relative(srcDir, file).replace(/\\/g, '/');
    const { imports } = parsed.get(file);
    const { exported, body } = modBodies.get(file);
    const importLines = imports.map(imp => {
      const id = modIds.get(imp.abs);
      if (imp.kind === 'ns') return `const ${imp.local} = ${id};`;
      const pairs = imp.items.map(({ imported, local }) => (imported === local ? local : `${imported}: ${local}`));
      return `const { ${pairs.join(', ')} } = ${id};`;
    });

    if (file === entryFile) {
      const inner = `${importLines.join('\n')}\n\n${body}`;
      chunks.push(pretty
        ? `// ============================================================================\n// Entry: ${rel}\n// ============================================================================\n${inner}`
        : `// ============================================================================\n// Entry: ${rel}\n// ============================================================================\n${formatReadableJs(inner)}`);
    } else {
      const aliases = exportAliases.get(file);
      const retPairs = [];
      for (const { exportName, localName } of exported) {
        if (!aliases.has(exportName)) continue;
        retPairs.push(exportName === localName ? localName : `${exportName}: ${localName}`);
      }
      const inner = `${importLines.join('\n')}\n\n${body}\n\nreturn { ${retPairs.join(', ')} };`;
      const id = modIds.get(file);
      chunks.push(pretty
        ? `// === ${rel} ===\nconst ${id} = (() => {\n${indentLines(inner, 2)}\n})();`
        : `// === ${rel} ===\nconst ${id} = (() => {\n${indentLines(formatReadableJs(inner), 2)}\n})();`);
    }
  }

  const moduleIndex = order
    .map((f, idx) => `//   ${String(idx + 1).padStart(2, '0')}. ${relative(srcDir, f).replace(/\\/g, '/')}`)
    .join('\n');
  const compiledBody = `// Built from ${order.length} ES modules (mode=${mode}).\n// Module index:\n${moduleIndex}\n\n(function () {\n'use strict';\n\n${chunks.join('\n\n')}\n})();`;
  return `${meta}\n\n${compiledBody}\n`;
};

const collectSafeInternalPropRegex = async files => {
  const SAFE_RECEIVERS = new Set([
    'this', 'ctx', 'actions', 'session', 'panel', 'hotkeys', 'mouse', 'registry', 'bridge',
    'rotator', 'tip', 'seeker', 'boost', 'actionsReg', 'SettingsPanel', 'ActionRegistry',
    'PlayerSession', 'HotkeyManager', 'MouseHotkeyManager', 'VideoRegistry', 'RuntimeContext',
    'RotationController', 'FrameBridge'
  ]);
  const BUILTIN_KEEP = new Set([
    'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty', 'toJSON',
    'responseType', 'overrideMimeType', 'hardwareAcceleration', 'optimizeForLatency',
    'codedWidth', 'codedHeight', 'displayWidth', 'displayHeight', 'defaultPrevented',
    'playbackRate', 'currentTime', 'documentElement', 'addEventListener', 'removeEventListener',
    'getBoundingClientRect', 'requestFullscreen', 'exitFullscreen', 'requestPictureInPicture',
    'exitPictureInPicture', 'pictureInPictureElement', 'fullscreenElement', 'webkitFullscreenElement',
    'isConnected', 'textContent', 'querySelector', 'querySelectorAll', 'createElement',
    'appendChild', 'removeChild', 'getAttribute', 'setAttribute', 'removeAttribute',
    'dispatchEvent', 'getVideo', 'isWebFullscreen', 'onVideoChange', 'wakeControls',
    'canBoostMediaSource', 'isForcedLive'
  ]);
  const thisProps = new Set();
  const strWords = new Set();
  const externalProps = new Set();

  for (const file of files) {
    const raw = await readFile(file, 'utf8');
    // Strip comments using formatReadableJs before scanning receivers/strings
    const text = formatReadableJs(raw);
    for (const m of text.matchAll(/(['"`])(?:\\[\s\S]|(?!\1)[^\\])*\1/g)) {
      for (const w of m[0].matchAll(/[A-Za-z_$][\w$]*/g)) strWords.add(w[0]);
    }
    for (const m of text.matchAll(/\bthis\.([A-Za-z_$][\w$]*)\b/g)) thisProps.add(m[1]);
    for (const m of text.matchAll(/([A-Za-z_$][\w$]*|\)|\]|\?)\s*\.([A-Za-z_$][\w$]*)/g)) {
      if (!SAFE_RECEIVERS.has(m[1])) externalProps.add(m[2]);
    }
  }

  const safe = [...thisProps].filter(p =>
    (p.startsWith('_') || (p.length >= 8 && /[A-Z]/.test(p))) &&
    !strWords.has(p) &&
    !externalProps.has(p) &&
    !BUILTIN_KEEP.has(p)
  );
  return safe.length ? new RegExp(`^(${safe.join('|')})$`) : null;
};

const minifySourceCssTemplates = async (code, esbuildMod) => {
  const tokens = tokenizeJs(code);
  let out = '';
  let prev = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'tplFull') {
      const inner = t.value.slice(1, -1);
      if (looksLikeCss(inner)) {
        const res = esbuildMod
          ? (await esbuildMod.transform(inner, { loader: 'css', minify: true })).code.trim()
          : minifyCss(inner);
        out += `\`${res}\``;
        prev = t;
        continue;
      }
    }
    if (prev) {
      const needNl = t.nlBefore && (
        (prev.type === 'ident' && NO_NL_AFTER_KW.has(prev.value) && t.value !== ';' && t.value !== '}') ||
        (prev.value === '}' && AFTER_BRACE_NEEDS_SEP.has(t.value)) ||
        (prev.value !== '}' && prev.type !== 'tplHead' && prev.type !== 'tplMid' && t.type !== 'tplMid' && t.type !== 'tplTail' &&
          !NO_ASI_AFTER.has(prev.value) && !NO_ASI_BEFORE.has(t.value) &&
          !(prev.type === 'ident' && DECL_OR_CTRL_KW.has(prev.value)))
      );
      if (needNl) out += '\n';
      else if (
        (isWord(prev) && isWord(t)) ||
        (prev.type === 'ident' && t.type === 'regex') ||
        ((prev.value === '+' || prev.value === '++') && (t.value === '+' || t.value === '++')) ||
        ((prev.value === '-' || prev.value === '--') && (t.value === '-' || t.value === '--')) ||
        (prev.value === '/' && t.value === '/') ||
        (prev.type === 'number' && t.value === '.')
      ) out += ' ';
    }
    out += t.value;
    prev = t;
  }
  return out;
};

const buildBuiltinMinifiedBundle = ({ order, parsed, usedExports, meta }) => {
  const modIds = new Map(order.map((f, idx) => [f, `_${shortName(idx)}`]));
  const allModIdSet = new Set(modIds.values());
  const exportAliases = new Map();
  const modBodies = new Map();

  for (const file of order) {
    const { exported, body } = extractExports(parsed.get(file).cleaned);
    modBodies.set(file, { exported, body });
    const used = usedExports.get(file);
    const aliasMap = new Map();
    let idx = 0;
    for (const { exportName } of exported) {
      if (used !== '*' && !used?.has(exportName)) continue;
      aliasMap.set(exportName, used === '*' ? exportName : shortName(idx++));
    }
    exportAliases.set(file, aliasMap);
  }

  const chunks = [];
  for (const file of order) {
    const { imports } = parsed.get(file);
    const { exported, body } = modBodies.get(file);
    const importLines = imports.map(imp => {
      const id = modIds.get(imp.abs);
      if (imp.kind === 'ns') return `const ${imp.local} = ${id};`;
      const aliases = exportAliases.get(imp.abs);
      const pairs = imp.items.map(({ imported, local }) => {
        const key = aliases.get(imported) || imported;
        return key === local ? local : `${key}: ${local}`;
      });
      return `const { ${pairs.join(', ')} } = ${id};`;
    });

    if (file === entryFile) {
      const inner = `${importLines.join('\n')}\n\n${body}`;
      chunks.push(printTokens(optimizeTokens(mangleScopes(tokenizeJs(inner), allModIdSet))));
    } else {
      const aliases = exportAliases.get(file);
      const retPairs = [];
      for (const { exportName, localName } of exported) {
        if (!aliases.has(exportName)) continue;
        const key = aliases.get(exportName);
        retPairs.push(key === localName ? localName : `${key}: ${localName}`);
      }
      const inner = `${importLines.join('\n')}\n\n${body}\n\nreturn { ${retPairs.join(', ')} };`;
      const id = modIds.get(file);
      const compiled = printTokens(optimizeTokens(mangleScopes(tokenizeJs(inner), allModIdSet)));
      chunks.push(`const ${id}=(()=>{${compiled}})();`);
    }
  }

  return `${meta}\n\n(()=>{'use strict';${chunks.join('')}})();\n`;
};

const buildExtremeMinifiedBundle = async ({ order, parsed, usedExports, meta }) => {
  let esbuildMod = null;
  let terserMod = null;
  try { esbuildMod = await import('esbuild'); } catch {}
  try { terserMod = await import('terser'); } catch {}
  if (!esbuildMod || !terserMod) {
    return buildBuiltinMinifiedBundle({ order, parsed, usedExports, meta });
  }

  const cssPrepped = new Map();
  for (const file of order) {
    const raw = await readFile(file, 'utf8');
    cssPrepped.set(resolve(file), await minifySourceCssTemplates(raw, esbuildMod));
  }

  const preppedPlugin = {
    name: 'h5ve-prepped',
    setup(build) {
      build.onLoad({ filter: /\.js$/ }, args => {
        const contents = cssPrepped.get(resolve(args.path));
        return contents != null ? { contents, loader: 'js' } : null;
      });
    }
  };

  const bundled = await esbuildMod.build({
    entryPoints: [entryFile],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    plugins: [preppedPlugin]
  });

  const propRegex = await collectSafeInternalPropRegex(order);
  const res = await terserMod.minify(bundled.outputFiles[0].text, {
    ecma: 2022,
    compress: {
      passes: 5,
      toplevel: true,
      pure_getters: true,
      unsafe_arrows: true,
      unsafe_methods: true,
      drop_debugger: true
    },
    mangle: {
      toplevel: true,
      ...(propRegex ? { properties: { regex: propRegex } } : {})
    },
    format: {
      comments: false,
      semicolons: true
    }
  });
  if (!res.code) throw new Error('Terser returned empty code');
  return `${meta}\n\n${res.code.trim()}\n`;
};

const verifyOrWrite = async (targetPath, output, label) => {
  for (const forbidden of FORBIDDEN_PATTERNS) {
    if (output.includes(forbidden)) throw new Error(`Forbidden pattern "${forbidden}" generated in ${relative(root, targetPath)}`);
  }
  if (checkOnly) {
    let existing = '';
    try { existing = await readFile(targetPath, 'utf8'); } catch {
      throw new Error(`${relative(root, targetPath)} is missing; run npm run build.`);
    }
    if (existing !== output) throw new Error(`${relative(root, targetPath)} is stale; run npm run build.`);
  } else {
    await mkdir(distDir, { recursive: true });
    await writeFile(targetPath, output, 'utf8');
  }
  const lines = output.split('\n').length - 1;
  const kb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`${checkOnly ? 'Verified' : 'Built'} ${relative(root, targetPath)} (${order.length} modules, ${lines} lines, ${kb} KB, ${label})`);
};

if (!minifyOnly) {
  const readableOutput = buildReadableBundle({ order, parsed, usedExports, meta });
  await verifyOrWrite(outFile, readableOutput, `mode=${mode}`);
}
const minOutput = await buildExtremeMinifiedBundle({ order, parsed, usedExports, meta });
await verifyOrWrite(minOutFile, minOutput, 'mode=extreme-minified');
