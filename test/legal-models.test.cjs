const {test}=require('node:test'),assert=require('node:assert/strict');
test('Thunder Law previews enforce developer access independently of model access rows',async()=>{
 const {roleCanUse}=await import('../admin-api.mjs');const {legalModels,legalComingSoon}=await import('../legal-models.mjs');
 for(const model of legalModels){assert.equal(roleCanUse({role:'member'},model.name,new Map()),false);assert.equal(roleCanUse({role:'admin'},model.name,new Map()),false);assert.equal(roleCanUse({role:'developer'},model.name,new Map()),true);assert.equal(roleCanUse(null,model.name,new Map()),false);assert.equal(model.auto,false);}
 assert.equal(legalComingSoon(legalModels,[]).length,3);assert.equal(legalComingSoon(legalModels,[legalModels[0]]).length,2);
 assert.equal(roleCanUse({role:'member'},'ordinary-model',new Map()),true);
});
