// Run after tests and Windows packaging. Never commit the publishing credential.
import {createReadStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const {version}=JSON.parse(await readFile(new URL('./code/package.json',import.meta.url),'utf8'));
const file=process.argv[2];if(!file||!process.env.THUNDERLINK_RELEASE_KEY)throw Error('Usage: THUNDERLINK_RELEASE_KEY=<server ACCESS_KEY> node desktop/publish-code.mjs <tested Windows installer>');
const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);
const sha256=hash.digest('hex'),size=(await stat(file)).size;
const response=await fetch('https://ai.thunderlink.online/api/admin/code-release',{method:'PUT',redirect:'error',duplex:'half',headers:{Authorization:'Bearer '+process.env.THUNDERLINK_RELEASE_KEY,'Content-Type':'application/octet-stream','Content-Length':String(size),'X-Code-Version':version,'X-Code-Minimum-Version':process.env.THUNDERLINK_MINIMUM_VERSION||'0.4.0','X-Content-SHA256':sha256},body:createReadStream(file),signal:AbortSignal.timeout(600000)});
const result=await response.json();if(!response.ok)throw Error(result.error||'Release publish failed');console.log(JSON.stringify(result));
