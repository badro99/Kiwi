// Conservative AST classification. Imports, comments, strings and merely
// constructing a loader/context are not evidence that a target ran.
const ts = require('../app/node_modules/typescript');
function sourceOnly(text) {
  const ast = ts.createSourceFile('suite.js',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  let reads=false, executes=false;
  const imported = new Set(), called = new Set();
  function calls(n) {
    if(ts.isCallExpression(n) && ts.isIdentifier(n.expression)) called.add(n.expression.text);
    ts.forEachChild(n,calls);
  }
  calls(ast);
  function imports(n) {
    if (ts.isImportDeclaration(n) && /\.\.\/(functions|assets|app)\//.test(n.moduleSpecifier.text)) {
      const c=n.importClause;
      if(c?.name) imported.add(c.name.text);
      if(c?.namedBindings && ts.isNamedImports(c.namedBindings)) for(const e of c.namedBindings.elements) imported.add(e.name.text);
    }
    if(ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isCallExpression(n.initializer) && n.initializer.expression.getText(ast)==='require' && /assets\//.test(n.initializer.getText(ast))) imported.add(n.name.text);
    /* const { summary, link } = require('../assets/x.js'): the bound names are the module's own functions. */
    if(ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer && ts.isCallExpression(n.initializer) && n.initializer.expression.getText(ast)==='require' && /assets\//.test(n.initializer.getText(ast))) for(const b of n.name.elements) if(ts.isIdentifier(b.name)) imported.add(b.name.text);
    /* tools/agent-harness.cjs loads the real assistant files into a VM: what it hands back runs them. */
    if(ts.isVariableDeclaration(n) && n.initializer && ts.isCallExpression(n.initializer) && n.initializer.expression.getText(ast)==='require' && /agent-harness/.test(n.initializer.getText(ast))) {
      if(ts.isIdentifier(n.name)) imported.add(n.name.text);
      else if(ts.isObjectBindingPattern(n.name)) for(const b of n.name.elements) if(ts.isIdentifier(b.name)) imported.add(b.name.text);
    }
    ts.forEachChild(n,imports);
  }
  imports(ast);
  /* const db = new DatabaseSync(...): SQL handed to db.exec / db.prepare runs in
     SQLite (a schema, its triggers, a query plan). That is code running, not
     text matched. Only names bound to a DatabaseSync count. */
  const sqlite = new Set();
  function databases(n) {
    if(ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isNewExpression(n.initializer)
        && ts.isIdentifier(n.initializer.expression) && n.initializer.expression.text==='DatabaseSync') sqlite.add(n.name.text);
    ts.forEachChild(n,databases);
  }
  databases(ast);
  function walk(n) {
    if(ts.isFunctionDeclaration(n) && n.name && !called.has(n.name.text)) return;
    if(ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const e=n.expression, name=ts.isIdentifier(e)?e.text:ts.isPropertyAccessExpression(e)?e.name.text:'';
      if(name==='readFileSync') reads=true;
      if (e.kind === ts.SyntaxKind.ImportKeyword) executes=true;
      if (name === 'Function' && (ts.isCallExpression(n.parent)
          || ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) && called.has(n.parent.name.text))) executes=true;
      if (/^(runInContext|runInNewContext|runInThisContext|evaluate|launch|spawnSync|execFileSync|spawn|execFile|eval)$/.test(name) || imported.has(name) || (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && imported.has(e.expression.text)) || (name==='run' && /text2Require|text2-runtime/.test(e.getText(ast))) || name==='runNativeRuntime' || name==='sourceOnly') executes=true;
      if ((name==='exec' || name==='prepare') && ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && sqlite.has(e.expression.text)) executes=true;
    }
    ts.forEachChild(n,walk);
  }
  walk(ast);
  return reads && !executes;
}
function assertions(text) {
  const ast=ts.createSourceFile('suite.js',text,ts.ScriptTarget.Latest,true), found=[];
  function walk(n) {
    if(ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)
        && n.expression.expression.getText(ast)==='assert') found.push(n.getText(ast));
    ts.forEachChild(n,walk);
  }
  walk(ast);
  return found;
}
module.exports = {sourceOnly, assertions};
