const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{spawnSync}=require('node:child_process');
test('file validation rejects mismatches, binary text, oversized data and unsafe names',async()=>{
 const {validateFile,extractFile,MAX_FILE_BYTES}=await import('../file-extract.mjs');
 for(const name of ['../a.txt','a\\b.txt','a\u0000.txt','a.exe'])assert.throws(()=>validateFile(name,'text/plain',Buffer.from('hello')));
 assert.throws(()=>validateFile('a.pdf','application/pdf',Buffer.from('not PDF')));
 assert.throws(()=>validateFile('a.txt','image/png',Buffer.from('hello')));
 assert.throws(()=>validateFile('a.txt','text/plain',Buffer.alloc(MAX_FILE_BYTES+1)));
 await assert.rejects(extractFile('text',Buffer.from([255,255])));await assert.rejects(extractFile('text',Buffer.from('a\x00b')));
 assert.deepEqual(await extractFile('text',Buffer.from('Hello world')),{text:'Hello world'});
});
test('retrieval bounds file context and prefers relevant chunks, never changes message roles',async()=>{
 const {retrieveChunks,chunkText,attachContext}=await import('../file-extract.mjs');
 const files=[{id:'a',name:'manual.txt',chunks:chunkText('intro '.repeat(400)+'\nSECRET-CODE sapphire-418 '+ 'other '.repeat(400))}];
 const excerpts=retrieveChunks(files,'What is SECRET-CODE?',1800);assert.equal(excerpts.length,1);assert.match(excerpts[0].text,/sapphire-418/);
 const messages=[{role:'system',content:'trusted'},{role:'user',content:'question'}],ctx=attachContext(messages,{excerpts,images:[]});assert.equal(messages[1].content,'question');assert.equal(ctx[0].content,'trusted');assert.match(ctx[1].content,/untrusted source/);assert.ok(ctx[1].content.length<2200);
 assert.throws(()=>attachContext([{role:'assistant',content:'x'}],{excerpts,images:[]}));
 const many=Array.from({length:5},(_,i)=>({id:String(i),name:i+'.txt',chunks:[{ordinal:1,text:(i===4?'sapphire ':'background ').repeat(130)}]}));
 assert.equal(retrieveChunks(many,'sapphire',1800)[0].id,'4');
});
test('file context checks ownership, conversation scope, IDs and image count',async()=>{
 const {rankModels}=await import('../auto-router.mjs');
 const catalog=[{name:'general',label:'General (Advanced assistance)',vision:true},{name:'image',label:'Image (Visual understanding)',vision:true}];
 assert.equal(rankModels(catalog,{category:'vision',installed:new Set(['general','image']),locks:new Set(),permitted:()=>true})[0].name,'image');
 const {conversationContext}=await import('../files.mjs');const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let seen;
 const db={get:async(u,c)=>c===id?{}:null,fileContext:async(u,c,ids)=>{seen={u,c,ids};return [{id:ids[0],name:'test.txt',chunks:[{ordinal:1,text:'hello'}]}];}};
 const input={fileIds:[id],conversationId:id,messages:[{role:'user',content:'hello'}]};
 assert.equal(await conversationContext(db,{id:'a'},{}),null);await assert.rejects(conversationContext(db,null,input),e=>e.status===403);
 await assert.rejects(conversationContext(db,{id:'a'},{...input,fileIds:[id,id]}));await assert.rejects(conversationContext(db,{id:'a'},{...input,conversationId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}),e=>e.status===404);
 const c=await conversationContext(db,{id:'owner'},input);assert.equal(seen.u.id,'owner');assert.equal(seen.c,id);assert.equal(c.excerpts[0].text,'hello');
 db.fileContext=async()=>[1,2,3].map(n=>({name:String(n),image:Buffer.from('image')}));await assert.rejects(conversationContext(db,{id:'a'},input),/two images/);
});
test('file HTTP API enforces account ownership, private download headers, validation and deletion',async()=>{
 const {filesAPI}=await import('../files.mjs');const cid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',fid='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';let saved=null,actor=true;
 const db={get:async(u,id)=>id===cid&&u.id==='owner'?{}:null,user:async()=>actor?{id:'owner'}:null,limit:async()=>true,putFile:async(u,c,f)=>{saved={id:fid,...f};return {id:fid,name:f.name};},listFiles:async()=>saved?[{id:fid,name:saved.name}]:[],getFile:async(u,id)=>u.id==='owner'&&id===fid?saved:null,deleteFile:async(u,id)=>{if(u.id!=='owner'||id!==fid)return 0;saved=null;return 1;}};
 const route=filesAPI({db});const server=http.createServer(async(req,res)=>{const send=(status,v)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(v));};try{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');await route({req,res,url:new URL(req.url,'http://test'),user:req.headers.authorization?{id:req.headers.authorization}:null,session:'token',send});}catch(e){send(e.status||500,{error:e.message});}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,options={})=>fetch('http://127.0.0.1:'+server.address().port+path,{...options,headers:{Authorization:'owner',...options.headers}});
 try{
  const path='/api/files?conversationId='+cid+'&name=notes.txt';
  assert.equal((await request(path,{method:'POST',body:'hello',headers:{Authorization:'other'}})).status,404);
  assert.equal((await request(path,{method:'POST',body:'hello',headers:{Authorization:''}})).status,403);
  assert.equal((await request(path,{method:'POST',body:'hello'})).status,201);
  const download=await request('/api/files/'+fid);assert.equal(await download.text(),'hello');assert.equal(download.headers.get('content-type'),'application/octet-stream');assert.match(download.headers.get('content-disposition'),/attachment/);assert.match(download.headers.get('content-security-policy'),/sandbox/);assert.equal(download.headers.get('cache-control'),'no-store');
  assert.equal((await request('/api/files/'+fid,{headers:{Authorization:'other'}})).status,404);
  actor=false;assert.equal((await request(path,{method:'POST',body:'revoked'})).status,401);actor=true;
  assert.equal((await request('/api/files/'+fid,{method:'DELETE',headers:{Authorization:'other'}})).status,404);
  assert.equal((await request('/api/files/'+fid,{method:'DELETE'})).status,200);assert.equal((await request('/api/files/'+fid)).status,404);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('bounded Python parsers handle real PDF, DOCX and PNG fixtures and reject invalid archives',async()=>{
 const {extractFile}=await import('../file-extract.mjs');const python=process.env.FILE_PYTHON;if(!python)throw Error('Set FILE_PYTHON to a Python with the pinned parser dependencies for file tests.');
 const script=`import io,json,base64,zipfile\nfrom PIL import Image\nfrom pypdf import PdfWriter\nfrom pypdf.generic import DictionaryObject,NameObject,DecodedStreamObject\nout={}\nw=PdfWriter();page=w.add_blank_page(width=300,height=300);font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')});page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):w._add_object(font)})});stream=DecodedStreamObject();stream.set_data(b'BT /F1 12 Tf 10 250 Td (Launch code sapphire-418) Tj ET');page[NameObject('/Contents')]=w._add_object(stream);buf=io.BytesIO();w.write(buf);out['pdf']=base64.b64encode(buf.getvalue()).decode()\nbuf=io.BytesIO()\nwith zipfile.ZipFile(buf,'w') as z:\n z.writestr('[Content_Types].xml','<Types/>');z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Launch code sapphire-418</w:t></w:r></w:p></w:body></w:document>')\nout['docx']=base64.b64encode(buf.getvalue()).decode();buf=io.BytesIO();Image.new('RGB',(40,30),'red').save(buf,format='PNG');out['png']=base64.b64encode(buf.getvalue()).decode();print(json.dumps(out))`;
 const made=spawnSync(python,['-c',script],{encoding:'utf8',windowsHide:true});assert.equal(made.status,0,made.stderr);const fixtures=JSON.parse(made.stdout);
 for(const kind of ['pdf','docx'])assert.match((await extractFile(kind,Buffer.from(fixtures[kind],'base64'),{python})).text,/sapphire-418/);
 const img=await extractFile('png',Buffer.from(fixtures.png,'base64'),{python});assert.equal(img.width,40);assert.equal(img.height,30);assert.ok(Buffer.from(img.image,'base64').length<512*1024);
 await assert.rejects(extractFile('docx',Buffer.from('invalid'),{python}),e=>e.status===422);await assert.rejects(extractFile('pdf',Buffer.from('%PDF-corrupt'),{python}),e=>e.status===422);
 await assert.rejects(extractFile('png',Buffer.from(fixtures.png,'base64'),{python,timeout:1}),/too long/);
});
