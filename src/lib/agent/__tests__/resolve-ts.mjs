// Test-only resolve hook: lets Node's native TypeScript support load the
// agent modules, which use extensionless relative imports (bundler style).
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !/\\.[cm]?[jt]sx?$|\\.json$/.test(specifier)) {
    try { return await next(specifier + '.ts', context); } catch {}
  }
  return next(specifier, context);
}`));
