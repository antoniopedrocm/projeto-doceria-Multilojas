const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {gzipSync} = require('node:zlib');

const [previousBuild, liveManifestPath] = process.argv.slice(2);
assert(previousBuild && liveManifestPath, 'Informe a pasta do build publicado e o manifesto do Hosting.');
const build = path.resolve('crm/build');
const output = path.resolve('release-artifacts/hosting');
assert(!fs.existsSync(output), 'A pasta do candidato já existe. Preserve o pacote anterior.');
const live = JSON.parse(fs.readFileSync(liveManifestPath, 'utf8'));
assert.equal(live.release, 'sites/ana-guimaraes/releases/1791948493957000');
assert.equal(live.version, 'sites/ana-guimaraes/versions/36c7f92683db3946');
const sha = value => createHash('sha256').update(value).digest('hex');
const decode = (root, urlPath) => {
  assert.match(urlPath, /^\/[a-zA-Z0-9._/-]+$/);
  assert.equal(path.posix.normalize(urlPath), urlPath);
  return path.join(root, urlPath.slice(1));
};

function files(root, dir = root) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const item = path.join(dir, entry.name);
    return entry.isDirectory() ? files(root, item) : '/' + path.relative(root, item).split(path.sep).join('/');
  });
}

const reserved = new Set(['/__/firebase/init.js', '/__/firebase/init.json']);
const publicFiles = live.files.filter(file => !reserved.has(file.path));
const old = new Map(publicFiles.map(file => {
  const content = fs.readFileSync(decode(previousBuild, file.path));
  assert.equal(sha(gzipSync(content, {level: 9})), file.hash, file.path);
  return [file.path, content];
}));

const entry = new Set(['/index.html', '/asset-manifest.json']);
const oldMain = /^\/static\/js\/main\.[a-f0-9]+\.js(?:\.map|\.LICENSE\.txt)?$/;
const chunk = /^\/static\/js\/\d+\.[a-f0-9]+\.chunk\.js(?:\.map)?$/;
const currentPaths = files(build);
const rewriteCandidates = currentPaths.filter(file => !old.has(file));
assert(rewriteCandidates.every(file => oldMain.test(file) || chunk.test(file)), 'Artefato novo fora do CRM.');
const next = new Map(currentPaths.map(file => [file, fs.readFileSync(decode(build, file))]));
for (const [file, bytes] of old) {
  if (entry.has(file)) continue;
  if (next.has(file)) {
    assert.equal(sha(next.get(file)), sha(bytes), file);
  } else if (chunk.test(file)) {
    // Keep the lazy chunk used by tabs that have already loaded the previous CRM.
    next.set(file, bytes);
  } else {
    assert.match(file, oldMain);
  }
}

function single(files, pattern) {
  const matches = Array.from(files).filter(file => pattern.test(file));
  assert.equal(matches.length, 1, String(pattern));
  return matches[0];
}
const main = /^\/static\/js\/main\.[a-f0-9]+\.js$/;
const previousMain = single(old.keys(), main);
const candidateMain = single(currentPaths, main);

const bundle = next.get(candidateMain).toString('utf8');
for (const text of ['ana-guimaraes', 'ana-guimaraes.firebasestorage.app', 'uploadProductImage']) assert(bundle.includes(text));
assert(!bundle.includes('crmdoceria-9959e'));
assert(next.get('/index.html').toString().includes(candidateMain));
assert(next.get('/asset-manifest.json').toString().includes(candidateMain));

function sources(contents) {
  const map = JSON.parse(contents);
  return new Map(map.sources.map((file, index) => {
    const name = file.includes('/node_modules/') ? 'node_modules/' + file.split('/node_modules/').slice(1).join('/node_modules/') : file;
    return [name, map.sourcesContent?.[index]?.replace(/\r\n/g, '\n')];
  }));
}
const priorSources = sources(old.get(previousMain + '.map'));
const newSources = sources(next.get(candidateMain + '.map'));
const changed = [...newSources].filter(([file, content]) => priorSources.get(file) !== content).map(([file]) => file);
assert(changed.includes('App.js'));
assert(changed.every(file => file === 'App.js' || file === '../webpack/runtime/get javascript chunk filename'), changed.join(', '));
for (const file of priorSources.keys()) assert(newSources.has(file) || file.startsWith('node_modules/'), file);
const previousChunkMap = single(old.keys(), /^\/static\/js\/\d+\.[a-f0-9]+\.chunk\.js\.map$/);
const candidateChunkMap = single(currentPaths, /^\/static\/js\/\d+\.[a-f0-9]+\.chunk\.js\.map$/);
assert.deepEqual(sources(old.get(previousChunkMap)), sources(next.get(candidateChunkMap)));

for (const [file, content] of next) {
  const destination = decode(output, file);
  fs.mkdirSync(path.dirname(destination), {recursive: true});
  fs.writeFileSync(destination, content);
}
const retained = [...old].filter(([file, content]) => next.has(file) && sha(next.get(file)) === sha(content)).length;
const evidence = {
  previousRelease: live.release,
  previousVersion: live.version,
  unchangedFiles: retained,
  validatedPreviousFiles: old.size,
  reservedHostingPaths: [...reserved],
  previousMain,
  candidateMain,
  changedBundleSources: changed,
  files: [...next].sort(([a], [b]) => a.localeCompare(b)).map(([file, content]) => ({file, sha256: sha(content)})),
};
fs.writeFileSync(path.resolve('release-artifacts/hosting-integrity.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({candidateMain, sha256: sha(next.get(candidateMain)), unchangedFiles: retained, totalFiles: next.size}));
