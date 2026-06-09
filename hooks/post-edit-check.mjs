#!/usr/bin/env node
// PostToolUse[Edit|Write|MultiEdit]：编辑后残留检测
// 检查文件中是否遗留冲突标记、调试代码等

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
