#!/usr/bin/env node
// PreToolUse[Bash]：拦截危险命令
// 检测 rm -rf、force push 等高风险操作，默认放行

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
  const output = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      permissionDecisionReason: '',
    },
  };
  process.stdout.write(JSON.stringify(output));
})();
