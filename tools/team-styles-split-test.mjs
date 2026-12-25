/* Byte-exact style extraction, isolated registration and ordered offline loading. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = f => fs.readFileSync(f, 'utf8');
const hash = s => createHash('sha256').update(s).digest('hex');
const map = JSON.parse(read('tools/fixtures/team-styles/split.json'));
const original = gunzipSync(fs.readFileSync('tools/fixtures/team-styles/original.js.gz')).toString();
/* 18 Dec 2026 (page template): the team stylesheet lost the rules of the markup the shared parts replaced and gained the
 * table and avatar rules. The changed hunks are [now, then] pairs in the team-owners since-template fixture, undone here
 * so the frozen original stays untouched. */
const template = JSON.parse(read('tools/fixtures/team-owners/since-template.json'));
/* A version stamp inside a pair moves on every bump: it is not a change of the pair (same rule as since-template.cjs). */
const anyStamp = (now) => new RegExp(now.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\?v=\d+/g, '\\?v=\\d+'), 'g');
const undo = (key, text) => (template[key] || []).reduce((acc, [now, then]) => { assert.equal((acc.match(anyStamp(now)) || []).length, 1, key + ': one template change'); return acc.replace(anyStamp(now), () => then); }, text);
const body = original.slice(map.start, map.end), source = undo('raw:assets/team/styles.js', read('assets/team/styles.js'));
assert.equal(hash(original), map.sha256);
assert.equal(hash(body), map.bodyHash);
assert.equal(source, map.prefix + body + map.suffix, 'entire wrapper and CSS bytes unchanged');
const core = undo('raw:assets/team.js', read('assets/team.js')).replace(/^import \{\} from '\.\/team\/styles\.js\?v=\d+';\n/m, '');
/* The version stamps of the other imports move on every bump. */
const unstamped = (s) => s.replace(/^(import [^\n]*\?v=)\d+/gm, '$10');
assert.equal(unstamped(core), unstamped(original.slice(0, map.start) + map.relay + original.slice(map.end)), 'only the CSS block becomes a relay');
const window = {};
vm.runInNewContext(read('assets/team/styles.js'), { window });
assert.deepEqual(Object.keys(window), ['KiwiTeamParts']);
assert.deepEqual(Object.keys(window.KiwiTeamParts), ['styles']);
assert.ok(Object.isFrozen(window.KiwiTeamParts.styles));
const ref = vm.runInNewContext('(function(){' + body + '\nreturn { PAGE_CSS };})()', {});
const before = {}; vm.runInNewContext(source, { window: before });
assert.deepEqual({ ...before.KiwiTeamParts.styles }, { ...ref }, 'same page CSS once the template hunks are undone');
assert.equal(typeof window.KiwiTeamParts.styles.PAGE_CSS, 'string', 'live page CSS is exported');
assert.match(read('assets/team.js'), /^import \{\} from '\.\/team\/styles\.js\?v=\d+';/);
assert.match(read('kiwi-sw.js'), /'\/assets\/team\/styles\.js\?v=\d+'/);
assert.ok(require('./stamps.js').scan().get('assets/team/styles.js').sites.some(s => s.kind === 'module' && s.file === 'assets/team.js'));
console.log('✓ team styles: exact move, complete wrapper, frozen isolated namespace, ordered module and offline stamp');
