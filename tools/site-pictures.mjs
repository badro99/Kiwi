import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function widthOf(file) {
  const b = fs.readFileSync(file);
  switch (b.toString('ascii', 12, 16)) {
    case 'VP8X': return 1 + b.readUIntLE(24, 3);
    case 'VP8L': return (b.readUInt32LE(21) & 0x3fff) + 1;
    case 'VP8 ': return b.readUInt16LE(26) & 0x3fff;
    default: throw Error(file);
  }
}
function variants(src) {
  const file = src.split('?')[0].slice(1);
  const width = widthOf(file);
  const base = file.startsWith('assets/features/') ? 'feature-' : '';
  return [720,1280].filter(w=>w<width).map(w=>({
    file, w, out:'assets/site/responsive/'+base+w+'-'+path.basename(file)
  })).concat({file,w:width,out:file});
}
export function sources(src, sizes, prefix='') {
  const entries = variants(src);
  // The fingerprint follows every size: a retaken screen is never served stale.
  const print = src.includes('?') ? src.slice(src.indexOf('?')) : '';
  const set = entries.map(({w,out,file})=>(out===file?src:'/'+out+print)+' '+w+'w').join(', ');
  return ` ${prefix}srcset="${set}" ${prefix}sizes="${sizes}"`;
}
// Re-encode only real screenshots needed by the site. No renderer or codec
// is needed for routine builds or checks.
if (process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])) {
  fs.mkdirSync('assets/site/responsive',{recursive:true});
  const originals = new Set();
  for (const file of fs.globSync('{fr,en,ar}/**/index.html')) {
    for(const m of fs.readFileSync(file,'utf8').matchAll(/(?:data-)?src="(\/assets\/(?:site\/shots|features)\/[^"?]+\.webp)/g)) originals.add(m[1]);
  }
  for(const src of originals) for(const {file,w,out} of variants(src)) {
    if(file===out) continue;
    if(fs.existsSync(out) && fs.statSync(out).mtimeMs>fs.statSync(file).mtimeMs) continue;
    execFileSync('cwebp',['-quiet','-q','88','-m','3','-resize',String(w),'0',file,'-o',out]);
  }
}
