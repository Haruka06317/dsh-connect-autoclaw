import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const fail=message=>{throw new Error(message)};
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const pkg=JSON.parse(read('package.json'));
if(pkg.name!=='dsh-connect-autoclaw'||pkg.version!=='0.2.0')fail('Unexpected package identity');
for(const file of ['index.js','client.js','cordis.patch.yml','icon.svg','README.md','LICENSE','THIRD_PARTY_NOTICES.md','locale/en.json','locale/zh.json'])if(!fs.existsSync(path.join(root,file)))fail('Missing: '+file);
for(const lang of ['en','zh']){const resource=JSON.parse(read('locale/'+lang+'.json'));if(!resource.meta.title||!resource.meta.description)fail('Missing localized metadata');if(resource.meta.detail&&!fs.existsSync(path.join(root,resource.meta.detail)))fail('Missing detail document')}
const svg=read('icon.svg');if(!svg.includes('<svg')||!svg.includes('viewBox="0 0 36 36"')||/<(?:script|image|foreignObject)\b/i.test(svg)||Buffer.byteLength(svg)>262144)fail('Icon resource failed validation');
const files=['index.js','client.js',...fs.readdirSync(path.join(root,'src')).filter(n=>n.endsWith('.js')).map(n=>'src/'+n)];
for(const file of files){const check=spawnSync(process.execPath,['--check',path.join(root,file)],{stdio:'inherit'});if(check.status!==0)fail('Syntax check failed: '+file)}
const {Config,apply}=await import('../index.js');if(typeof apply!=='function'||Config({}).get().refreshIntervalSeconds!==60)fail('Host exports failed');
console.log(JSON.stringify({ok:true,version:pkg.version,syntaxFiles:files.length,locales:2,metadata:'valid',icon:'valid SVG',dependencies:'importable'}));
