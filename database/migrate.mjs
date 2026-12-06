import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { bindMigrationAwareSqlAdapterFactory } from "@prisma/driver-adapter-utils";
import { SchemaEngine } from '@prisma/schema-engine-wasm';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
const path = resolve('database/prisma/schema.prisma');
const content = await readFile(path,'utf8');
const filters = {externalTables:[],externalEnums:[]};
const adapter = new PrismaPg({connectionString:process.env.DATABASE_URL});
const engine = await SchemaEngine.new({datamodels:[[path,content]]},()=>{},bindMigrationAwareSqlAdapterFactory(adapter));
try {
  if (process.argv.includes('--initial-sql')) {
    const result = await engine.diff({from:{tag:'empty'},to:{tag:'schemaDatamodel',files:[{path,content}]},script:true,exitCode:null,filters});
    process.stdout.write(result.stdout);
  } else {
    const baseDir = resolve('database/prisma/migrations');
    const paths = (await readdir(baseDir,{withFileTypes:true})).filter(entry=>entry.isDirectory()).map(entry=>entry.name).sort();
    const migrationDirectories = await Promise.all(paths.map(async path=>({
      path,migrationFile:{path:'migration.sql',content:{tag:'ok',value:await readFile(join(baseDir,path,'migration.sql'),'utf8')}}
    })));
    const result = await engine.applyMigrations({filters,migrationsList:{
      baseDir,shadowDbInitScript:'',migrationDirectories,
      lockfile:{path:'migration_lock.toml',content:await readFile(join(baseDir,'migration_lock.toml'),'utf8')}
    }});
    console.log(result.appliedMigrationNames.length ? result.appliedMigrationNames.join('\n') : 'Database is up to date');
  }
} finally {engine.free();}
