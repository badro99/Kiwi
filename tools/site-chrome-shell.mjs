import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './site-chrome.mjs';
const puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core');
const bin = [...fs.globSync(process.env.HOME + '/.cache/puppeteer/chrome-headless-shell/*/*/chrome-headless-shell'), process.env.KIWI_CHROMIUM_BIN,'/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(fs.existsSync);
export const launchShell = () => puppeteer.launch({executablePath:bin,pipe:true,headless:'shell',args:['--no-sandbox','--single-process','--no-zygote','--in-process-gpu','--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--disable-crash-reporter','--disable-breakpad','--no-first-run','--disable-component-update','--disable-sync','--no-default-browser-check']});
