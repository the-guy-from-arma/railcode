function bounded(value,fallback,min,max){const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;}
export function modelBudget(env=process.env){return {num_ctx:bounded(env.MODEL_CONTEXT,8192,512,8192),num_predict:bounded(env.MODEL_OUTPUT_TOKENS,4096,64,4096)};}
