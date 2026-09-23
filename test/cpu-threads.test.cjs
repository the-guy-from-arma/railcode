const test=require('node:test');
const assert=require('node:assert/strict');
test('inference honors explicit threads without exceeding host or container CPU quota',async()=>{
 const {cpuThreadBudget}=await import('../inference.mjs');
 assert.equal(cpuThreadBudget(64,'24','2400000 100000'),24);
 assert.equal(cpuThreadBudget(64,'24','1600000 100000'),16);
 assert.equal(cpuThreadBudget(12,'24','2400000 100000'),12);
 assert.equal(cpuThreadBudget(64,undefined,'2400000 100000'),8);
 assert.equal(cpuThreadBudget(64,'8','2400000 100000'),8);
 assert.equal(cpuThreadBudget(64,'999','150000 100000'),1);
 assert.equal(cpuThreadBudget(64,'24','max 100000'),24);
 for(const bad of ['NaN','Infinity','-4','0',''])assert.equal(cpuThreadBudget(32,bad),8);
 assert.equal(cpuThreadBudget(64,'3.9'),3);
 assert.equal(cpuThreadBudget(0,'24'),1);
});
