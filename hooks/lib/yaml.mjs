/**
 * 内嵌 YAML 解析/序列化工具
 *
 * 替代 js-yaml 依赖，支持 state.yml 的读写场景。
 * 仅覆盖 YAML 子集：标量、映射、序列、null、布尔、数字。
 * 不支持：多文档、锚点/引用、复杂键、flow 序列。
 */

// ─── 解析 ───

export function load(text) {
  if (typeof text !== 'string') return null;
  const doc = { value: null };
  const root = { type: 'map', value: {}, indent: -1, doc };
  const stack = [root];
  let current = root;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*$/, ''); // 去尾注释
    const trimmed = line.trimEnd();
    if (!trimmed) continue;

    const indent = rawLine.length - rawLine.trimStart().length;
    const content = trimmed.trimStart();

    // 弹栈回到合适的父级
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    current = stack[stack.length - 1];

    // 序列项（- 开头）
    const seqMatch = content.match(/^-\s+(.*)$/);
    if (seqMatch && current.type === 'seq') {
      current.value.push(parseScalar(seqMatch[1]));
      continue;
    }
    if (seqMatch && current.type === 'map') {
      continue;
    }

    // 键值对
    const kvMatch = content.match(/^([\w][\w_-]*)\s*:\s*(.*)$/);
    if (!kvMatch) continue;

    const key = kvMatch[1];
    let val = kvMatch[2].trim();

    if (val === '' || val === '|' || val === '>') {
      // 嵌套映射
      const child = { type: 'map', value: {}, indent, doc };
      current.value[key] = child.value;
      stack.push(child);
    } else if (val.startsWith('[')) {
      // 行内序列
      current.value[key] = parseInlineSeq(val);
    } else {
      current.value[key] = parseScalar(val);
    }
  }

  return root.value;
}

function parseScalar(s) {
  if (s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
  return s;
}

function parseInlineSeq(s) {
  // 简易 [a, b, c] 解析
  const inner = s.slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(',').map(v => parseScalar(v.trim()));
}

// ─── 序列化 ───

export function dump(obj, opts = {}) {
  const lines = [];
  serialize(obj, 0, lines);
  return lines.join('\n');
}

function serialize(obj, depth, lines) {
  if (obj === null || obj === undefined) return;
  const prefix = '  '.repeat(depth);

  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (typeof item === 'object' && item !== null) {
        lines.push(`${prefix}-`);
        serialize(item, depth + 1, lines);
      } else {
        lines.push(`${prefix}- ${formatScalar(item)}`);
      }
    }
  } else if (typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      if (value === null) {
        lines.push(`${prefix}${key}: null`);
      } else if (typeof value === 'boolean') {
        lines.push(`${prefix}${key}: ${value}`);
      } else if (typeof value === 'number') {
        lines.push(`${prefix}${key}: ${value}`);
      } else if (typeof value === 'string') {
        lines.push(`${prefix}${key}: ${formatScalar(value)}`);
      } else if (Array.isArray(value)) {
        lines.push(`${prefix}${key}:`);
        serialize(value, depth + 1, lines);
      } else if (typeof value === 'object') {
        const entries = Object.entries(value);
        if (entries.length === 0) {
          lines.push(`${prefix}${key}: {}`);
        } else {
          lines.push(`${prefix}${key}:`);
          serialize(value, depth + 1, lines);
        }
      }
    }
  }
}

function formatScalar(s) {
  if (s === '') return '""';
  if (typeof s !== 'string') return String(s);
  if (/[:#{}[\],&*?|>!%@`]/.test(s) || s.startsWith(' ') || s.endsWith(' ')) {
    return `"${s.replace(/"/g, '\\"')}"`;
  }
  return s;
}
