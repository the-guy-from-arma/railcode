const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {assetPath}=require('../desktop/code/assets.cjs');
test('desktop asset protocol exposes UI assets, never main-process files or arbitrary disk paths',()=>{
 const base=path.resolve('desktop/code');
 for(const name of ['renderer/index.html','renderer/app.js','node_modules/monaco-editor/min/vs/editor/editor.main.js','node_modules/@xterm/xterm/lib/xterm.js'])assert.equal(assetPath(base,'thunder-code://app/'+name),path.resolve(base,name));
 for(const url of ['file:///C:/Windows/win.ini','thunder-code://other/renderer/app.js','thunder-code://app/main.cjs','thunder-code://app/auth.cjs','thunder-code://app/renderer/../../session.bin','thunder-code://app/renderer/%2e%2e%2fmain.cjs','thunder-code://app/renderer/%5c..%5cmain.cjs','thunder-code://app/renderer/C:/Windows/win.ini','thunder-code://app/renderer/a%00.js','thunder-code://user:password@app/renderer/app.js'])assert.equal(assetPath(base,url),null,url);
 assert.equal(assetPath(base,'thunder-code://app/renderer/app.js','POST'),null);
});
