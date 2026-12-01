/**
 * 守卫：每一处 `modal.confirm / info / warning / error / success(...)` 的返回值都必须被消费。
 *
 * onOk 抛错用来保留弹窗供重试时，antd 对未消费的 confirm 返回值会把该错误
 * 冒泡成 unhandledrejection；写成 `.then(() => undefined, () => undefined)` 才会
 * 切换为静默模式。靠人眼逐个调用点核对容易漏，这里按语法树逐个检查。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const SOURCE_ROOT = join(__dirname, '..', 'src');

/** 递归收集 src/ 下的 .ts / .tsx 源文件 */
function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listSourceFiles(path) : [path];
  });
}

interface ConfirmCall {
  consumed: boolean;
  line: number;
  /** 静态 Modal.confirm：返回值没有 then，没法进入静默模式 */
  staticUse: boolean;
}

/** 找出文件里所有 `modal.confirm(...)` / `Modal.confirm(...)` 调用及其是否被消费 */
function findConfirmCalls(sourceFile: ts.SourceFile): ConfirmCall[] {
  const calls: ConfirmCall[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { expression, name } = node.expression;
      const isConfirm =
        /^(confirm|info|warning|warn|error|success)$/.test(name.getText(sourceFile)) &&
        ts.isIdentifier(expression) &&
        /^(modal|Modal)$/.test(expression.text);
      if (isConfirm) {
        const staticUse = expression.text === 'Modal';
        // 被消费：调用结果是一个属性访问 `.then` 的主体，且该 `.then(...)` 本身被调用
        const parent = node.parent;
        const consumed =
          parent != null &&
          ts.isPropertyAccessExpression(parent) &&
          parent.name.getText(sourceFile) === 'then' &&
          ts.isCallExpression(parent.parent);
        calls.push({
          consumed: consumed && !staticUse,
          line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
          staticUse,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return calls;
}

describe('破坏性确认弹窗的返回值必须被消费', () => {
  const sourceFiles = listSourceFiles(SOURCE_ROOT)
    .filter(path => /\.tsx?$/.test(path) && !path.endsWith('.d.ts'))
    .map(path => ({ path, source: readFileSync(path, 'utf8') }))
    // 先用正则筛一遍：绝大多数文件里没有这类调用，不必都走语法树解析
    .filter(({ source }) =>
      /\b(modal|Modal)\.(confirm|info|warning|warn|error|success)\s*\(/.test(source)
    );
  const scanned = sourceFiles.map(({ path, source }) => ({
    path: relative(join(__dirname, '..'), path),
    calls: findConfirmCalls(
      ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
    ),
  }));

  it('每一处 modal.confirm 都紧接着 .then(...)，且不用静态 Modal.confirm', () => {
    const offenders = scanned.flatMap(({ path, calls }) =>
      calls
        .filter(call => !call.consumed)
        .map(call =>
          call.staticUse
            ? // 报错里写清怎么改
              `${path}:${call.line} 静态 Modal.confirm 的返回值没法消费，请改用 App.useApp() 的 modal.confirm`
            : `${path}:${call.line} 请在调用外层补 .then(() => undefined, () => undefined)`
        )
    );
    expect(offenders).toEqual([]);
  });

  it('确认弹窗确实有调用点，守卫不是空转', () => {
    const total = scanned.reduce((sum, { calls }) => sum + calls.length, 0);
    expect(total).toBeGreaterThan(0);
  });
});
