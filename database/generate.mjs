import { createRequire } from 'node:module';
import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import internals from '@prisma/internals';
const {getGenerator} = internals;
const require = createRequire(import.meta.url);
const generatorPath = require.resolve('@prisma/client/generator-build/index.js');
await copyFile(join(dirname(require.resolve('prisma/package.json')), 'build/prisma_schema_build_bg.wasm'), join(dirname(generatorPath), 'prisma_schema_build_bg.wasm'));
const generator = await getGenerator({
  schemaPath:'database/prisma/schema.prisma',
  skipDownload:true,
  registry:{'prisma-client-js':{type:'rpc',isNode:true,generatorPath}}
});
try { await generator.generate(); } finally { generator.stop(); }
