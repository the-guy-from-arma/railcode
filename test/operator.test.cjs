const {test}=require('node:test'),assert=require('node:assert/strict');
const {actionArgs}=require('../desktop/operator.cjs');
test('desktop actions require recent observations and bounded targets',()=>{
 const observation={at:Date.now(),windows:[{title:'Untitled - Notepad'}],window:'Notepad',controls:[{title:'Text editor'}]};
 assert.throws(()=>actionArgs({action:'click',window:'Browser',x:.5,y:.5},{vision:true,observation}),/observed/);
 assert.throws(()=>actionArgs({action:'click',window:'Notepad',x:.5,y:.5},{observation}),/vision/);
 assert.throws(()=>actionArgs({action:'type',window:'Notepad',control:'Unseen',text:'hi'},{observation}),/visible/);
 assert.throws(()=>actionArgs({action:'focus',window:'Notepad'},{observation:{...observation,at:0}}),/Observe/);
 assert.deepEqual(actionArgs({action:'type',window:'Notepad',control:'Text editor',text:'hello'},{observation}),['uia-type','--window-title-contains','Notepad','--control-text','Text editor','--text','hello']);
 assert.throws(()=>actionArgs({action:'launch',app:'powershell -command malicious'}),/executable/);
});
