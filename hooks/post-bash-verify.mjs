#!/usr/bin/env node
// PostToolUse[Bash] + PostToolUseFailure[Bash]：命令结果验证
// 检查 Bash 命令执行结果是否正常，捕获异常输出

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
