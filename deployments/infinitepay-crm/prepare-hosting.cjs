const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {gzipSync}=require('node:zlib');
const base=__dirname;
const build=path.join(base,'crm/build');
const baseline=require('./hosting-baseline.json');
const old=Object.fromEntries(baseline.files.map(x=>[x.path,x.hash]));
assert.equal(baseline.version.name,'sites/ana-guimaraes/versions/38e41ae0aa508ab1');
assert.equal(Object.keys(old).length,40);
const manifest=require('./crm/build/asset-manifest.json');
const main=manifest.files['main.js'],css=manifest.files['main.css'];
assert.match(main,/^\/static\/js\/main\.[a-f0-9]{8}\.js$/);
assert.match(css,/^\/static\/css\/main\.[a-f0-9]{8}\.css$/);
const sha=b=>createHash('sha256').update(b).digest('hex');
const normalized=s=>s.replace(/\r\n/g,'\n');
const jsOld=JSON.parse(fs.readFileSync(process.argv[2]));
const jsNew=JSON.parse(fs.readFileSync(path.join(build,main+'.map')));
const appSource=m=>new Map(m.sources.flatMap((name,i)=>!name.startsWith('../')&&!name.includes('node_modules')&&typeof m.sourcesContent[i]==='string'?[[name,normalized(m.sourcesContent[i])]]:[]));
const vendorSource=m=>new Map(m.sources.flatMap((name,i)=>name.includes('node_modules/')&&typeof m.sourcesContent[i]==='string'?[[name.split('node_modules/').pop(),normalized(m.sourcesContent[i])]]:[]));
const a=appSource(jsOld),b=appSource(jsNew);
assert.deepEqual([...a.keys()].filter(k=>!b.has(k)),[]);
assert.deepEqual([...b.keys()].filter(k=>!a.has(k)).sort(),['payments/InfinitePayCredentialForm.js','payments/InfinitePaySettings.js']);
assert.deepEqual([...a.keys()].filter(k=>a.get(k)!==b.get(k)),['App.js']);
const vOld=vendorSource(jsOld),vNew=vendorSource(jsNew);
assert.deepEqual([...vOld.keys()].filter(k=>!vNew.has(k)||vOld.get(k)!==vNew.get(k)),[]);
const vendorAdded=[...vNew.keys()].filter(k=>!vOld.has(k));
assert.ok(vendorAdded.every(k=>k==='@firebase/util/src/constants.ts'),vendorAdded.join(','));
const postcss=require(process.argv[3]);
function cssRules(bytes){
  const out=new Map();
  postcss.parse(bytes).walkRules(rule=>{
    const key=(rule.parent.type==='atrule'?rule.parent.name+':'+rule.parent.params+'|':'')+rule.selector;
    out.set(key,rule.nodes.filter(n=>n.type==='decl').map(n=>n.prop+':'+n.value+':'+!!n.important).join(';'));
  });
  return out;
}
const oldCss=cssRules(fs.readFileSync(path.join(base,'hosting-baseline-bytes/main.e87c2f83.css')));
const newCss=cssRules(fs.readFileSync(path.join(build,css)));
assert.deepEqual([...oldCss.keys()].filter(k=>!newCss.has(k)||oldCss.get(k)!==newCss.get(k)),[]);
assert.deepEqual([...newCss.keys()].filter(k=>oldCss.has(k)),[...oldCss.keys()]);
const files={...old},deltas={};
const out=path.join(base,'hosting-overlay');
const upload=path.join(base,'hosting-upload');
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(upload,{recursive:true});
function add(name,bytes){
  const gzip=gzipSync(bytes,{level:9}),hash=sha(gzip);
  files[name]=hash;
  if(old[name]===hash)return;
  const target=path.join(out,name);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);
  fs.writeFileSync(path.join(upload,hash+'.gz'),gzip);
  deltas[name]={before:old[name]||null,after:hash,rawSha256:sha(bytes)};
}
let html=fs.readFileSync(path.join(base,'hosting-baseline-bytes/index.html'),'utf8');
const swap=(before,after)=>{
  assert.equal(html.split(before).length,2);
  html=html.replace(before,after);
};
swap('/static/js/main.dce99ec5.js',main);
swap('/static/css/main.e87c2f83.css',css);
add('/index.html',Buffer.from(html));
const oldManifest=JSON.parse(fs.readFileSync(path.join(base,'hosting-baseline-bytes/asset-manifest.json')));
const merged={...oldManifest,files:{...oldManifest.files,...manifest.files},entrypoints:manifest.entrypoints};
add('/asset-manifest.json',Buffer.from(JSON.stringify(merged,null,2)+'\n'));
for(const name of [main,main+'.map',main+'.LICENSE.txt',css,css+'.map','/static/js/177.a5b0a357.chunk.js','/static/js/177.a5b0a357.chunk.js.map']){
  add(name,fs.readFileSync(path.join(build,name)));
}
assert.deepEqual(Object.keys(old).filter(k=>files[k]!==old[k]).sort(),['/asset-manifest.json','/index.html']);
fs.writeFileSync(path.join(base,'hosting-plan.json'),JSON.stringify({baseVersion:baseline.version.name,baseRelease:baseline.release.name,config:baseline.version.config,files,deltas,main,css,vendorAdded,oldSelectors:oldCss.size,newSelectors:newCss.size},null,2));
console.log('Prepared source map: 49 original application sources, only App.js changed; two payment components added.');
console.log('Preserved CSS declarations and order:',oldCss.size);
console.log('Scope:',Object.keys(deltas),'path count',Object.keys(files).length);

