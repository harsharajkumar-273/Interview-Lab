import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { paths } from '../core/paths.js';

// Only resolve exercise modules from the supplied snapshot. Vendor imports are fixed.
export async function bundle(files, classes) {
  const output = path.join(classes, 'static');
  const result = await build({
    entryPoints: ['./main.jsx'],
    bundle: true,
    write: false,
    jsx: 'automatic',
    minify: true,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'exercise',
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) => {
            if (args.namespace === 'file' && args.kind !== 'entry-point') return;
            if (['react', 'react-dom/client', 'react/jsx-runtime'].includes(args.path)) {
              return builder.resolve(args.path, {
                kind: 'import-statement',
                resolveDir: paths.root,
                namespace: 'file',
              });
            }
            const file = path.posix.join(args.importer ? path.posix.dirname(args.importer) : 'src/ui', args.path);
            if (!file.startsWith('src/ui/') || !Object.hasOwn(files, file))
              throw Error('Missing UI module ' + args.path);
            return { namespace: 'exercise', path: file };
          });
          builder.onLoad({ filter: /.*/, namespace: 'exercise' }, (args) => ({
            contents: files[args.path],
            loader: 'jsx',
          }));
        },
      },
    ],
  });
  fs.writeFileSync(path.join(output, 'bundle.js'), result.outputFiles[0].contents);
}

export async function uiScenario(app, input) {
  if (
    !Array.isArray(input.ui) ||
    input.ui.length > 12 ||
    !Array.isArray(input.read) ||
    !input.read.length ||
    input.read.length > 15
  )
    throw Error('Provide ui steps and read targets.');
  app.browser ??= await chromium.launch({ channel: process.env.LAB_BROWSER || 'chrome', headless: true });
  const context = await app.browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  try {
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === app.url ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(2500);
    await page.goto(app.url);
    const ready = () => page.locator('[data-ready="true"]').waitFor();
    await ready();
    for (const step of input.ui) {
      if (step.reload) await page.reload();
      else if (step.click) await page.getByTestId(step.click).click();
      else if (step.fill) await page.getByTestId(step.fill).fill(String(step.value));
      else if (step.select) await page.getByTestId(step.select).selectOption(String(step.value));
      else throw Error('Unknown browser step.');
      await ready();
    }
    const view = {};
    for (const key of input.read) {
      if (typeof key !== 'string' || !/^[-a-zA-Z0-9_]+$/.test(key)) throw Error('Invalid read target');
      view[key] = (await page.getByTestId(key).innerText()).trim();
    }
    return view;
  } finally {
    await context.close();
  }
}
