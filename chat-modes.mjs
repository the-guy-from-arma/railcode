// Conversation styles do not create agent tasks or authorize tools.
export function validateChatMode(value,allowed=true){
 const mode=value??'chat';
 if(!['chat','plan','research'].includes(mode))throw Object.assign(Error('Choose Chat, Plan or Research for this conversation.'),{status:400});
 if(mode!=='chat'&&!allowed)throw Object.assign(Error('This conversation mode is not available for your account.'),{status:403});
 return mode;
}
export function applyChatMode(messages,mode,references=[]){
 if(mode==='chat')return messages;
 const instruction=mode==='plan'
 ? 'Conversation mode: Plan. Continue in the current conversation. Produce a practical proposed plan with assumptions, steps, risks and ways to verify success. Ask a focused question if essential facts are missing. This is planning only: do not execute actions, claim changes were made, or imply tools ran.'
 : 'Conversation mode: Research. Continue in the current conversation. Analyze the question using relevant supplied evidence, distinguish supported facts from inference, and acknowledge uncertainty. Cite only supplied source URLs that support your claims; never invent sources or quotations. Reference excerpts marked live were fetched from the web; archive excerpts are offline snapshots. Distinguish publication dates from retrieval dates. '+(references.length?'Evaluate the supplied excerpts for relevance; omit irrelevant excerpts and explain any evidence gaps.':'No shared-library excerpts were retrieved. State that source verification was unavailable; do not claim to have searched or verified current sources.');
 const result=messages.map(m=>({...m}));
 if(result[0]?.role==='system')result[0].content+='\n\n'+instruction;else result.unshift({role:'system',content:instruction});
 return result;
}
