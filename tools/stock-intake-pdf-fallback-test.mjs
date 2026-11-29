#!/usr/bin/env node
/* A supplier PDF the server cannot read falls back to manual entry. The
 * fallback (the catch) passed `intakeDocId`, declared inside the try: it threw
 * « intakeDocId is not defined » and the manual entry never opened
 * (client_errors, 20 to 27 Nov 2026, Art de Table by Amira among them). */
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../assets/stock/intake.js', import.meta.url), 'utf8');
let passed = 0, failed = 0;
const check = (ok, what) => { if (ok) { passed++; console.log('  ✓ ' + what); } else { failed++; console.error('FAIL ' + what); } };

const branch = src.indexOf('if (isPdf) {');
const read = src.indexOf('const text = await extractPdfText(file);', branch);
const declared = src.indexOf('let intakeDocId', branch);
const tryAt = src.lastIndexOf('try {', read);
const fallback = src.indexOf("renderRealReceiptReview({ supplier: null, intakeDocId })", read);
const catchAt = src.lastIndexOf('} catch (err) {', fallback);

check(branch > 0 && read > branch && fallback > read && catchAt > read, 'the PDF branch, its reading try and its manual fallback are found');
check(declared > branch && declared < tryAt, 'intakeDocId is declared before the try, so the fallback can read it');
check((src.slice(branch, fallback).match(/let intakeDocId\b/g) || []).length === 1, 'intakeDocId is declared once in the PDF branch');
check(!/^\s*(?:let|const|var) intakeDocId\b/m.test(src.slice(tryAt, catchAt)), 'no declaration inside the try shadows it again');

console.log(`stock intake pdf fallback: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
