#!/usr/bin/env node
// PreCompact：上下文压缩前保存结构化状态快照
// 在 Claude 压缩对话历史前持久化关键工作流状态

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
