// Bundles each Lambda into dist/<function>/index.js (CommonJS, Node 22).
// Terraform zips these folders (infra/app/aws.tf, data "archive_file").
import { build } from 'esbuild';
import { rm, writeFile } from 'node:fs/promises';

const functions = {
  api: 'src/handlers/api.js',
  'process-note': 'src/handlers/processNote.js',
};

await rm('dist', { recursive: true, force: true });

for (const [name, entry] of Object.entries(functions)) {
  await build({
    entryPoints: [entry],
    outfile: `dist/${name}/index.js`,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    sourcemap: true,
    sourcesContent: false,
    legalComments: 'none',
    logLevel: 'info',
  });

  // This package is "type": "module"; mark the bundle as CommonJS explicitly
  // so Node (locally and in Lambda) loads index.js the same way.
  await writeFile(`dist/${name}/package.json`, '{ "type": "commonjs" }\n');
}
