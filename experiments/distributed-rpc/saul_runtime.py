"""Memory-balanced contiguous layer allocation and Mixtral instruction formatting."""
from functools import lru_cache

def allocation(sizes, maximum=6_000_000_000):
    layers = {int(k):int(v) for k,v in sizes['layers'].items()}
    if sorted(layers)!=list(range(32)): raise ValueError('Expected 32 transformer layers')
    other=sizes['other']
    cpu=int(other.get('token_embd.weight',0))
    output=sum(int(v) for k,v in other.items() if k!='token_embd.weight')
    prefix=[0]
    for i in range(32): prefix.append(prefix[-1]+layers[i])
    target=(prefix[-1]+cpu+output)/7
    @lru_cache(None)
    def solve(node,start):
        if node==7: return (0,()) if start==32 else (float('inf'),())
        best=(float('inf'),())
        for end in range(start+1,33-(6-node)):
            if node==6 and end!=32: continue
            weight=prefix[end]-prefix[start]+(cpu if node==0 else output if node==6 else 0)
            if weight>maximum: continue
            cost,rest=solve(node+1,end)
            candidate=((weight-target)**2+cost,((end-start,weight),)+rest)
            if candidate[0]<best[0]: best=candidate
        return best
    cost,groups=solve(0,0)
    if len(groups)!=7: raise ValueError('Model cannot fit safely on seven workers')
    units=[g[0] for g in groups[1:]]; units[-1]+=1
    return {'cpuLayers':groups[0][0], 'rpcUnits':units, 'weightBytes':[g[1] for g in groups]}

def prompt_from(messages):
    if not isinstance(messages,list) or not 1<=len(messages)<=64: raise ValueError('Messages required')
    system=[]; turns=[]
    for m in messages:
        if not isinstance(m,dict) or m.get('role') not in ('system','user','assistant') or not isinstance(m.get('content'),str):
            raise ValueError('Valid text messages required')
        if m.get('images') or m.get('tool_calls'): raise ValueError('Text-only model')
        if m['role']=='system': system.append(m['content'])
        elif turns and turns[-1]['role']==m['role']: turns[-1]['content']+='\n\n'+m['content']
        else: turns.append(dict(role=m['role'],content=m['content']))
    if not turns or turns[0]['role']!='user' or turns[-1]['role']!='user': raise ValueError('Conversation must start and end with user input')
    result='<s>'
    for i,m in enumerate(turns):
        content=m['content']
        if i==0 and system: content='\n\n'.join(system)+'\n\n'+content
        result+=(' [INST] '+content+' [/INST]') if m['role']=='user' else (' '+content+'</s>')
    return result
