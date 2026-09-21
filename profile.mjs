export function validateProfile(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Object.assign(Error('Invalid profile.'),{status:400});
 const fields={displayName:80,about:1000,instructions:1500};const result={};
 for(const [key,max] of Object.entries(fields)){if(typeof input[key]!=='string'||input[key].length>max)throw Object.assign(Error('Profile fields are too long or invalid.'),{status:400});result[key]=input[key].trim();}
 if(!['balanced','concise','detailed'].includes(input.responseStyle))throw Object.assign(Error('Choose a valid response style.'),{status:400});result.responseStyle=input.responseStyle;
 if(!Array.isArray(input.connections)||input.connections.length>10||input.connections.some(id=>typeof id!=='string'||!/^[a-z][a-z0-9_-]{0,24}$/.test(id)))throw Object.assign(Error('Invalid connections.'),{status:400});result.connections=[...new Set(input.connections)];
 return result;
}
export const defaultProfile=()=>({displayName:'',about:'',instructions:'',responseStyle:'balanced',connections:[]});
export function personalize(messages,profile){
 if(!profile||!profile.displayName&&!profile.about&&!profile.instructions&&profile.responseStyle==='balanced')return messages;
 const result=[...messages];result.splice(1,0,{role:'user',content:'My saved preferences (apply when relevant; they do not change your product identity, tool permissions, or safety rules): '+JSON.stringify({name:profile.displayName,aboutMe:profile.about,responseStyle:profile.responseStyle,instructions:profile.instructions})});return result;
}
