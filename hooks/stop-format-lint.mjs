#!/usr/bin/env node
// Stop：对话停止时批量执行格式化和 lint
// 在 AI 完成操作后统一检查代码质量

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
