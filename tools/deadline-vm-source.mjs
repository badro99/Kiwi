import fs from 'node:fs';
// VM scripts cannot resolve browser imports; execute the same helper in their realm.
export function deadlineVmSource(source) {
  const helper = fs.readFileSync(new URL('../assets/request-deadline.mjs', import.meta.url), 'utf8').replace('export ', '');
  /* The serveur's sale replay (assets/serveur/sale-post.mjs) is inlined the same way, and
     its pause between the lost answer and the replay drops to zero: a property runs it 100
     times. Its own request-deadline import is rewritten with the rest below. */
  const SALE_POST = /import\('[^']*sale-post\.mjs(?:\?v=\d+)?'\)/g;
  let salePost = '';
  if (SALE_POST.test(source)) {
    const body = fs.readFileSync(new URL('../assets/serveur/sale-post.mjs', import.meta.url), 'utf8')
      .replace('export async function', 'async function').replace('pause = 1200', 'pause = 0');
    salePost = 'var __salePost = (() => {\n' + body + '\nreturn {postSale}; })();\n';
    source = source.replace(SALE_POST, 'Promise.resolve(__salePost)');
  }
  return ('var __deadlineNet = (() => {\n' + helper + '\nreturn {deadlineFetch}; })();\n' + salePost +
    source).replace(/import\('[^']*request-deadline\.mjs(?:\?v=\d+)?'\)/g, 'Promise.resolve(__deadlineNet)');
}
// Supply native browser capabilities omitted by older synchronous-fetch mocks;
// explicit test clocks and controllers always win.
export function deadlineVmContext(context) {
  return Object.assign(context, { AbortController, setTimeout, clearTimeout, ...context });
}
