import fs from 'node:fs';
const [dir] = process.argv.slice(2), at = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const pre = "<script>window.KIWI_API_BASE='http://localhost:4101'</script>" + at('./pre.html'), rep = '<script>' + at('./reporter.js') + '</script></body>';
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) { const p = dir + '/' + f; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/<head>/i, () => '<head>' + pre).replace(/<\/body>/i, () => rep)); console.log('injected', f); }
