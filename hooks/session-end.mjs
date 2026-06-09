#!/usr/bin/env node
// SessionEnd：会话结束时记录轻量元数据
// 必须快速完成，不做 IO 密集操作

import { readFileSync } from 'node:fs';

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf-8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
  });
}

(async () => {
  await readStdin();
  process.exit(0);
})();
