import {modelManager} from '../models.mjs';
const manager=modelManager('http://127.0.0.1:11434');
const name='hf-'+process.env.MODEL.slice(6).replace('/','-');
if(!(await manager.installed()).models.some(m=>m.name===name)){
 await manager.pull(process.env.MODEL);
 while(manager.status().state==='running')await new Promise(r=>setTimeout(r,2000));
 if(manager.status().state!=='complete')throw Error(manager.status().error);
}
