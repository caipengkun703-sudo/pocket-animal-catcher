import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
await build({absWorkingDir:process.cwd(),entryPoints:['verify-source.mjs'],bundle:true,platform:'node',format:'esm',target:'node22',outfile:'verify-175.mjs'})
