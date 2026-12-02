#!/usr/bin/env node
/**
 * Architecture Guard — 基于 TypeScript AST 的自动化架构规范守卫
 *
 * 强制校验（覆盖 src/ 下全部 .ts/.tsx/.js/.jsx/.mjs/.cjs 源文件）：
 * 1. 无循环依赖（含静态 import/export、动态 import()、require() 与 import('...') 类型引用）
 * 2. 严格分层依赖方向（types -> lib -> hooks -> components -> app）
 * 3. 仓储域隔离（src/lib/supabase/** 不得反向依赖 src/lib/index-levels/**）
 * 4. 禁止任意位置的 TypeScript `any` 类型节点（含可选属性、泛型参数、断言）
 * 5. 禁止 `window.confirm / alert / prompt`（破坏性确认须走 App.useApp().modal.confirm）
 * 6. 禁止 `console.log` 调试输出残留
 * 7. 环境变量读取收口（除 src/lib/config/env.ts 外禁止访问 `process.env` 或 `process['env']`）
 * 8. 禁止未在 package.json 声明的幽灵依赖（含字符串字面量与无插值模板字面量）
 * 9. 禁止已废弃的 `src/utils/` 平行目录回流
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SOURCE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const ALLOWED_ENV_FILES = new Set(['src/lib/config/env.ts']);

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walk(full));
    } else if (SOURCE_FILE_RE.test(ent.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

function toPosix(rootDir, p) {
  return path.relative(rootDir, p).split(path.sep).join('/');
}

function scriptKindOf(filePath) {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.(js|mjs|cjs)$/.test(filePath)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

/** 提取静态字符串字面量或无插值模板字面量（如 `pkg` / `'env'`）的文本值 */
function readStaticString(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

function resolveImport(rootDir, srcDir, fromFile, spec) {
  let base;
  if (spec.startsWith('@/')) {
    base = path.join(srcDir, spec.slice(2));
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }

  const candidates = [
    base,
    ...RESOLVE_EXTENSIONS.map(ext => `${base}${ext}`),
    ...RESOLVE_EXTENSIONS.map(ext => path.join(base, `index${ext}`)),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return toPosix(rootDir, candidate);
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

export function runArchitectureAudit(rootDir = process.cwd()) {
  const srcDir = path.join(rootDir, 'src');
  const pkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
  );
  const declaredDeps = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  const files = walk(srcDir);
  const graph = new Map();
  const errors = [];

  for (const absFile of files) {
    const rel = toPosix(rootDir, absFile);
    const raw = fs.readFileSync(absFile, 'utf8');
    const sf = ts.createSourceFile(
      absFile,
      raw,
      ts.ScriptTarget.Latest,
      true,
      scriptKindOf(absFile)
    );

    const deps = new Set();

    const recordModuleSpec = spec => {
      if (!spec) return;
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const resolved = resolveImport(rootDir, srcDir, absFile, spec);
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
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const spec = readStaticString(node.moduleSpecifier);
        if (spec) recordModuleSpec(spec);
      }

      // 2. import('...').Type 类型引用
      if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument)
      ) {
        const spec = readStaticString(node.argument.literal);
        if (spec) recordModuleSpec(spec);
      }

      // 3. 动态 import('...') / import(`...`) 与 require('...') / require(`...`)
      if (
        ts.isCallExpression(node) &&
        node.arguments.length > 0 &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === 'require'))
      ) {
        const spec = readStaticString(node.arguments[0]);
        if (spec) recordModuleSpec(spec);
      }

      // 4. 禁止 any 类型（AST 级，覆盖可选参数、泛型、断言、联合类型）
      if (node.kind === ts.SyntaxKind.AnyKeyword) {
        errors.push(
          `[no-any] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止使用 any 类型`
        );
      }

      // 5. 禁止 window.confirm / alert / prompt & console.log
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

      // 6. 环境变量读取收口（捕获 process.env、process['env']、process[`env`]）
      if (!ALLOWED_ENV_FILES.has(rel)) {
        const isDotEnv =
          ts.isPropertyAccessExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'process' &&
          node.name.text === 'env';
        const isBracketEnv =
          ts.isElementAccessExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'process' &&
          readStaticString(node.argumentExpression) === 'env';
        if (isDotEnv || isBracketEnv) {
          errors.push(
            `[env-ssot] ${rel}:${lineOf(sf, node.getStart(sf))} 禁止直接访问 process.env，请通过 src/lib/config/env.ts 访问`
          );
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sf);
    graph.set(rel, [...deps].sort());
  }

  // 7. 分层方向与域边界检查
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

  // 8. 循环依赖检测（标准化 cycle 签名）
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

  // 9. 禁止平行 src/utils/ 目录回流
  const utilsFiles = walk(path.join(srcDir, 'utils'));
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
  const rootFlagIdx = process.argv.indexOf('--root');
  const rootDir =
    rootFlagIdx !== -1 && process.argv[rootFlagIdx + 1]
      ? path.resolve(process.argv[rootFlagIdx + 1])
      : process.cwd();
  const { fileCount, errors } = runArchitectureAudit(rootDir);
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
