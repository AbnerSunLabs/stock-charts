#!/usr/bin/env node
/**
 * Architecture Guard — 基于 TypeScript AST 的自动化架构规范守卫
 *
 * 强制校验（零正则误报/盲区）：
 * 1. 无循环依赖（src/ 全图）
 * 2. 严格分层依赖方向（types -> lib -> hooks -> components -> app）
 * 3. 仓储域隔离（src/lib/supabase/** 不得反向依赖 src/lib/index-levels/**）
 * 4. 禁止任意位置的 TypeScript `any` 类型节点（含可选属性、泛型参数、断言）
 * 5. 禁止 `window.confirm / alert / prompt`（破坏性确认须走 App.useApp().modal.confirm）
 * 6. 禁止 `console.log` 调试输出残留
 * 7. 环境变量读取收口（除 src/lib/config/env.ts 外禁止访问 `process.env`）
 * 8. 禁止未在 package.json 声明的幽灵依赖
 * 9. 禁止已废弃的 `src/utils/` 平行目录回流
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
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

function lineOf(sourceFile, pos) {
  return sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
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
    const scriptKind = absFile.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(
      absFile,
      raw,
      ts.ScriptTarget.Latest,
      true,
      scriptKind
    );

    const deps = new Set();

    const recordModuleSpec = spec => {
      if (!spec) return;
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
    };

    const visit = node => {
      // 1. 静态 import / export ... from '...'
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        recordModuleSpec(node.moduleSpecifier.text);
      }

      // 2. 动态 import('...')
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length > 0 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        recordModuleSpec(node.arguments[0].text);
      }

      // 3. 禁止 any 类型（AST 级，覆盖可选参数、泛型、断言、联合类型）
      if (node.kind === ts.SyntaxKind.AnyKeyword) {
        errors.push(
          `[no-any] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止使用 any 类型`
        );
      }

      // 4. 禁止 window.confirm / alert / prompt & console.log
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression)
      ) {
        const obj = node.expression.expression.text;
        const prop = node.expression.name.text;
        if (
          obj === 'window' &&
          (prop === 'confirm' || prop === 'alert' || prop === 'prompt')
        ) {
          errors.push(
            `[no-window-dialog] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止调用 window.${prop}，请使用 App.useApp().modal`
          );
        }
        if (obj === 'console' && prop === 'log') {
          errors.push(
            `[no-console-log] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止在 src/ 残留 console.log`
          );
        }
      }

      // 5. 环境变量读取收口（捕获 process.env.X、process.env['X']、const { X } = process.env）
      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'process' &&
        node.name.text === 'env' &&
        !ALLOWED_ENV_FILES.has(rel)
      ) {
        errors.push(
          `[env-ssot] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止直接访问 process.env，请通过 src/lib/config/env.ts 访问`
        );
      }

      ts.forEachChild(node, visit);
    };

    visit(sf);
    graph.set(rel, [...deps].sort());
  }

  // 6. 分层方向与域边界检查
  for (const [from, deps] of graph.entries()) {
    const fromLayer = layerOf(from);
    const forbidden = FORBIDDEN_LAYERS[fromLayer];
    for (const to of deps) {
      const toLayer = layerOf(to);
      if (forbidden && forbidden.has(toLayer)) {
        errors.push(
          `[layer-boundary] 禁止 ${fromLayer} 依赖 ${toLayer}: ${from} -> ${to}`
        );
      }
      if (
        from.startsWith('src/lib/supabase/') &&
        to.startsWith('src/lib/index-levels/')
      ) {
        errors.push(
          `[domain-boundary] 禁止 supabase 仓储反向依赖 index-levels: ${from} -> ${to}`
        );
      }
    }
  }

  // 7. 循环依赖检测（标准化 cycle 签名）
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
          errors.push(`[no-cycle] 检测到循环依赖: ${canonical}`);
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

  // 8. 禁止平行 src/utils/ 目录回流
  const utilsFiles = walk(path.join(SRC_DIR, 'utils'));
  if (utilsFiles.length > 0) {
    errors.push(
      `[no-legacy-utils] 禁止使用已废弃的 src/utils/ 目录（发现 ${utilsFiles.length} 个文件），请收口至 src/lib/<domain>/`
    );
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
