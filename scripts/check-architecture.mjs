#!/usr/bin/env node
/**
 * Architecture Guard — 自动化架构规范检查脚本
 *
 * 强制校验：
 * 1. 无循环依赖（src/ 全图）
 * 2. 严格分层依赖方向（types -> lib -> hooks -> components -> app）
 * 3. 无 `any` 类型注解与 `as any` 强转
 * 4. 无 `window.confirm / alert / prompt`（破坏性确认须走 App.useApp().modal.confirm）
 * 5. 无 `console.log` 调试输出残留
 * 6. 环境变量读取收口（除 src/lib/config/env.ts 外禁止直接访问 process.env）
 * 7. 无未在 package.json 声明的幽灵依赖
 * 8. 禁止遗留平行目录（收敛后禁止 src/utils/ 回流）
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

// 渐进收紧基线（随各批次迁移归零，禁止新增条目）
const BASELINE_ALLOWLIST = {
  cycles: new Set([
    'src/lib/index-levels/index-essays.ts -> src/lib/index-levels/a500-essays.ts -> src/lib/index-levels/index-essays.ts',
  ]),
  layerViolations: new Set([
    'src/components/index-levels/index-strategy-cards.tsx -> src/app/(research)/view/grid/grid.css',
    'src/types/grid-strategy-storage.ts -> src/lib/grid-run-calculation.ts',
  ]),
  envAccessFiles: new Set([
    'src/app/api/index-levels/pe/route.ts',
    'src/app/auth/callback/route.ts',
    'src/app/layout.tsx',
    'src/lib/supabase/client.ts',
    'src/lib/supabase/server.ts',
  ]),
  allowLegacyUtilsDir: true,
};

const ALLOWED_ENV_FILES = new Set(['src/lib/config/env.ts']);

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(ent.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

function toPosix(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith('@/')) {
    base = path.join(SRC_DIR, spec.slice(2));
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return toPosix(candidate);
    }
  }
  return null;
}

function layerOf(relPath) {
  if (relPath.startsWith('src/types/')) return 'types';
  if (relPath.startsWith('src/utils/')) return 'utils';
  if (relPath.startsWith('src/lib/')) return 'lib';
  if (relPath.startsWith('src/hooks/')) return 'hooks';
  if (relPath.startsWith('src/components/')) return 'components';
  if (relPath.startsWith('src/app/')) return 'app';
  return 'other';
}

const FORBIDDEN_LAYERS = {
  types: new Set(['lib', 'utils', 'hooks', 'components', 'app']),
  utils: new Set(['hooks', 'components', 'app']),
  lib: new Set(['hooks', 'components', 'app']),
  hooks: new Set(['components', 'app']),
  components: new Set(['app']),
};

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

export function runArchitectureAudit() {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')
  );
  const declaredDeps = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  const files = walk(SRC_DIR);
  const graph = new Map();
  const errors = [];

  for (const absFile of files) {
    const rel = toPosix(absFile);
    const raw = fs.readFileSync(absFile, 'utf8');
    const code = stripComments(raw);
    const lines = code.split('\n');

    // 1. 禁止 any / window.confirm / console.log / 散落 process.env
    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      if (/\b:\s*any\b|\bas\s+any\b|<any>|Array<any>|Record<[^,]+,\s*any>/.test(line)) {
        errors.push(`[no-any] ${rel}:${lineNo} 禁止使用 any 类型`);
      }
      if (/\bwindow\.(confirm|alert|prompt)\s*\(/.test(line)) {
        errors.push(
          `[no-window-dialog] ${rel}:${lineNo} 禁止调用 window.confirm/alert/prompt，请使用 App.useApp().modal`
        );
      }
      if (/\bconsole\.log\s*\(/.test(line)) {
        errors.push(`[no-console-log] ${rel}:${lineNo} 禁止在 src/ 残留 console.log`);
      }
      if (
        /\bprocess\.env\./.test(line) &&
        !ALLOWED_ENV_FILES.has(rel) &&
        !BASELINE_ALLOWLIST.envAccessFiles.has(rel)
      ) {
        errors.push(
          `[env-ssot] ${rel}:${lineNo} 禁止直接读取 process.env，请通过 src/lib/config/env.ts 访问`
        );
      }
    });

    // 2. 解析内部与外部依赖
    const deps = new Set();
    const importRe =
      /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
    let match;
    while ((match = importRe.exec(code)) !== null) {
      const spec = match[1] || match[2];
      if (!spec) continue;

      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const resolved = resolveImport(absFile, spec);
        if (resolved) deps.add(resolved);
      } else if (!spec.startsWith('node:')) {
        const pkgName = spec.startsWith('@')
          ? spec.split('/').slice(0, 2).join('/')
          : spec.split('/')[0];
        if (!declaredDeps.has(pkgName)) {
          errors.push(
            `[phantom-dep] ${rel} 直接导入未在 package.json 声明的依赖 "${pkgName}"`
          );
        }
      }
    }
    graph.set(rel, [...deps].sort());
  }

  // 3. 分层方向检查
  for (const [from, deps] of graph.entries()) {
    const fromLayer = layerOf(from);
    const forbidden = FORBIDDEN_LAYERS[fromLayer];
    if (!forbidden) continue;
    for (const to of deps) {
      const toLayer = layerOf(to);
      if (forbidden.has(toLayer)) {
        const edge = `${from} -> ${to}`;
        if (!BASELINE_ALLOWLIST.layerViolations.has(edge)) {
          errors.push(
            `[layer-boundary] 禁止 ${fromLayer} 依赖 ${toLayer}: ${edge}`
          );
        }
      }
    }
  }

  // 4. 循环依赖检测（标准化 cycle 签名）
  const visited = new Set();
  const inStack = new Set();
  const seenCycles = new Set();
  function dfs(node, trail) {
    visited.add(node);
    inStack.add(node);
    for (const next of graph.get(node) ?? []) {
      if (inStack.has(next)) {
        const start = trail.indexOf(next);
        const ring = trail.slice(start);
        const minIdx = ring.reduce(
          (best, cur, i) => (cur < ring[best] ? i : best),
          0
        );
        const canonical = [
          ...ring.slice(minIdx),
          ...ring.slice(0, minIdx),
          ring[minIdx],
        ].join(' -> ');
        if (!seenCycles.has(canonical)) {
          seenCycles.add(canonical);
          const rawSig = [...ring, next].join(' -> ');
          if (
            !BASELINE_ALLOWLIST.cycles.has(canonical) &&
            !BASELINE_ALLOWLIST.cycles.has(rawSig)
          ) {
            errors.push(`[no-cycle] 检测到循环依赖: ${canonical}`);
          }
        }
      } else if (!visited.has(next)) {
        dfs(next, [...trail, next]);
      }
    }
    inStack.delete(node);
  }
  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node, [node]);
  }

  // 5. 禁止平行 src/utils/ 目录回流
  if (!BASELINE_ALLOWLIST.allowLegacyUtilsDir) {
    const utilsFiles = walk(path.join(SRC_DIR, 'utils'));
    if (utilsFiles.length > 0) {
      errors.push(
        `[no-legacy-utils] 禁止使用已废弃的 src/utils/ 目录（发现 ${utilsFiles.length} 个文件），请收口至 src/lib/<domain>/`
      );
    }
  }

  return {
    fileCount: files.length,
    errors,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { fileCount, errors } = runArchitectureAudit();
  if (errors.length > 0) {
    console.error(
      `[check:arch] 发现 ${errors.length} 项架构规范违规（扫描 ${fileCount} 个文件）：`
    );
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`[check:arch] 通过：已扫描 ${fileCount} 个源文件，0 项违规。`);
}
