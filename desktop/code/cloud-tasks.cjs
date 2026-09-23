'use strict';
function cloudRequest(action,input={}){
 const id=input.id;if(JSON.stringify(input).length>16000)throw Error('Cloud task request too large');
 if(action==='list')return {route:'/api/agents'};
 if(action==='create')return {route:'/api/agents',body:input};
 if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('Invalid cloud task identifier');
 const routes={get:['/api/agents/'+id,undefined],cancel:['/api/agents/'+id+'/cancel',{}],approve:['/api/agents/approvals/'+id,{decision:input.decision}],execute:['/api/agents/'+id+'/execute',{digest:input.digest,connections:input.connections}],recover:['/api/agents/'+id+'/recovery-plan',{}]};
 if(!Object.hasOwn(routes,action))throw Error('Unknown cloud task action');return {route:routes[action][0],body:routes[action][1]};
}
module.exports={cloudRequest};
