#!/usr/bin/env node
// PreToolUse[Bash]：危险命令拦截
// 匹配 rm -rf、force push、DROP TABLE 等高风险操作

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

// 允许删除的安全目录
const SAFE_RM_PATTERNS = [
  /node_modules/,
  /\/dist\b/,
  /\/build\b/,
  /\/\.cache\b/,
  /\/\.tmp\b/,
  /\/__pycache__\b/,
  /\/\.next\b/,
  /\/coverage\b/,
  /\/tmp\b/,
];

// 危险命令检测规则
// 返回 { level: 'deny'|'ask'|null, reason: string }
function checkDangerousCommand(command) {
  const cmd = command.trim();

  // ─── 极端危险：deny ───

  // rm -rf / (根目录)
  if (/^rm\s+(-[a-zA-Z]*f[a-zA-Z]*\s+)?\/\s*$/.test(cmd) || /^rm\s+-rf\s+\/$/.test(cmd)) {
    return { level: 'deny', reason: '拒绝删除根目录（rm -rf /）' };
  }

  // rm -rf /* 或 rm -rf ~
  if (/rm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+[\/~]/.test(cmd) && !SAFE_RM_PATTERNS.some(p => p.test(cmd))) {
    if (/\/\*|\/\.\.|\~\/?\*$/.test(cmd)) {
      return { level: 'deny', reason: `拒绝删除系统目录: ${cmd.slice(0, 80)}` };
    }
  }

  // ─── 高危操作：ask ───

  // rm -rf / rm -r（非安全目录）
  const rmMatch = cmd.match(/^rm\s+-(?:[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*|[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*)\s+(.+)/);
  if (rmMatch) {
    const target = rmMatch[1].trim();
    if (!SAFE_RM_PATTERNS.some(p => p.test(target))) {
      return { level: 'ask', reason: `检测到递归强制删除: rm -rf/r ${target}` };
    }
  }

  // git push --force / git push -f
  if (/git\s+push\s+(-(f|\S*force\S*)|--force)/.test(cmd)) {
    return { level: 'ask', reason: '检测到强制推送（git push --force/-f），可能覆盖远程提交' };
  }

  // git push --force-with-lease（相对安全但仍提醒）
  if (/git\s+push\s+--force-with-lease/.test(cmd)) {
    return { level: 'ask', reason: '检测到 force-with-lease 推送，请注意远程是否有新提交' };
  }

  // git reset --hard
  if (/git\s+reset\s+--hard/.test(cmd)) {
    return { level: 'ask', reason: '检测到硬重置（git reset --hard），将丢弃未提交的更改' };
  }

  // git clean -f（未指定路径）
  if (/git\s+clean\s+(-[a-zA-Z]*f)/.test(cmd) && !/-d/.test(cmd)) {
    return { level: 'ask', reason: '检测到 git clean -f，将删除未跟踪的文件' };
  }

  // git clean -fd / git clean -df
  if (/git\s+clean\s+-[a-zA-Z]*d[a-zA-Z]*f/.test(cmd)) {
    return { level: 'ask', reason: '检测到 git clean -fd，将递归删除未跟踪的文件和目录' };
  }

  // git checkout -- . / git restore .
  if (/git\s+(checkout|restore|switch)\s+--?\.\s*$/.test(cmd)) {
    return { level: 'ask', reason: '检测到丢弃所有工作区更改（git checkout/restore -- .）' };
  }

  // DROP TABLE / DROP DATABASE / DROP SCHEMA
  if (/\b(DROP\s+(TABLE|DATABASE|SCHEMA|SCHEMA))\b/i.test(cmd)) {
    return { level: 'ask', reason: '检测到数据库删除操作（DROP TABLE/DATABASE/SCHEMA）' };
  }

  // TRUNCATE TABLE
  if (/\bTRUNCATE\s+TABLE?\b/i.test(cmd)) {
    return { level: 'ask', reason: '检测到清空表操作（TRUNCATE）' };
  }

  // chmod / chown 递归到系统目录
  if (/(chmod|chown)\s+-R\s+(\/|\/etc|\/usr|\/var|\/sys)/.test(cmd)) {
    return { level: 'deny', reason: '拒绝递归修改系统目录权限' };
  }

  // curl/wget 管道到 sh（一键脚本）
  if (/(curl|wget)\s+.*\|\s*(sudo\s+)?(sh|bash|zsh)/.test(cmd)) {
    return { level: 'ask', reason: '检测到远程脚本直接执行（curl|sh），存在安全风险' };
  }

  // sudo rm
  if (/sudo\s+rm\s+-/.test(cmd)) {
    return { level: 'ask', reason: '检测到 sudo rm，将以 root 权限删除文件' };
  }

  // 删除 .git 目录
  if (/rm\s+.*(-r|-rf|-fr)\s+.*\.git\/?$/.test(cmd)) {
    return { level: 'deny', reason: '拒绝删除 .git 目录，将丢失所有版本历史' };
  }

  return null;
}

(async () => {
  const input = await readStdin();
  let command = '';

  try {
    const parsed = JSON.parse(input);
    command = parsed.tool_input?.command || '';
  } catch {
    // 无法解析输入，放行
  }

  const result = checkDangerousCommand(command);

  const output = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: result ? result.level : 'allow',
      permissionDecisionReason: result ? result.reason : '',
    },
  };

  process.stdout.write(JSON.stringify(output));
})();
