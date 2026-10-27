import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

const env=Object.fromEntries(readFileSync(new URL('../.env',import.meta.url),'utf8').split('\n').filter(x=>x&&!x.startsWith('#')).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),x.slice(i+1)]}))
const root=process.env.BASE_URL||'http://localhost:18080'
async function call(path,method='GET',body,token){
 const headers={};if(token)headers.Authorization='Bearer '+token
 if(body!==undefined)headers['Content-Type']='application/json'
 const r=await fetch(root+'/api'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)})
 let data;try{data=await r.json()}catch{data=null}
 return {status:r.status,data}
}
function ok(x,code=200){assert.equal(x.status,code,JSON.stringify(x.data));return x.data}
async function stomp(jwt){
 const socket=new WebSocket(root.replace(/^http/,'ws')+'/ws')
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
 const wait=needle=>new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{socket.removeEventListener('message',receive);reject(new Error('STOMP timeout: '+needle))},5000)
  function receive(e){if(String(e.data).includes(needle)){clearTimeout(timeout);socket.removeEventListener('message',receive);resolve(String(e.data))}}
  socket.addEventListener('message',receive)
 })
 const send=(command,headers={},body='')=>socket.send(command+'\n'+Object.entries(headers).map(([k,v])=>k+':'+v).join('\n')+'\n\n'+body+'\0')
 const connected=wait('CONNECTED');send('CONNECT',{'accept-version':'1.2',host:'localhost',Authorization:'Bearer '+jwt});await connected
 return {socket,wait,send}
}
const admin=ok(await call('/auth/login','POST',{email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD})).token
const suffix=randomUUID().slice(0,8), email='integration-'+suffix+'@local.test'
assert.equal((await call('/auth/register','POST',{email,password:null,displayName:'Invalid user'})).status,400)
assert.equal((await call('/auth/register','POST',{email,password:'😀'.repeat(30),displayName:'Invalid user'})).status,400)
const viewer=ok(await call('/auth/register','POST',{email,password:'Testing123!',displayName:'Integration Viewer'})).token
assert.equal((await call('/creator/streams','GET',undefined,viewer)).status,403)
const people=ok(await call('/admin/users','GET',undefined,admin))
const uid=people.find(x=>x.email===email).id
ok(await call('/admin/users/'+uid+'/role','POST',{role:'CREATOR'},admin),200)
const creator=ok(await call('/auth/login','POST',{email,password:'Testing123!'})).token
const viewerAccount=ok(await call('/auth/register','POST',{email:'viewer-'+suffix+'@local.test',password:'Testing123!',displayName:'Integration Viewer Two'}))
const viewerToken=viewerAccount.token
const invalidUpload=new FormData()
invalidUpload.set('title','Bad upload')
invalidUpload.set('file',new File([new Uint8Array([0,1,2,3])],'bad.mp4',{type:'video/mp4'}))
const invalidResult=await fetch(root+'/api/creator/videos',{method:'POST',headers:{Authorization:'Bearer '+creator},body:invalidUpload})
assert.equal(invalidResult.status,400)
const upload=new FormData()
upload.set('title','Integration video')
upload.set('description','Storage and range test')
const sample=readFileSync(new URL('./sample.mp4',import.meta.url))
upload.set('file',new File([sample],'sample.mp4',{type:'video/mp4'}))
const uploadResult=await fetch(root+'/api/creator/videos',{method:'POST',headers:{Authorization:'Bearer '+creator},body:upload})
assert.equal(uploadResult.status,200)
const vid=(await uploadResult.json()).id
assert.equal((await call('/videos/'+vid,'GET',undefined,viewerToken)).status,403)
const privateRange=await fetch(root+'/api/videos/'+vid+'/content',{headers:{Authorization:'Bearer '+creator,Range:'bytes=0-7'}})
assert.equal(privateRange.status,206)
assert.equal((await privateRange.arrayBuffer()).byteLength,8)
const suffixRange=await fetch(root+'/api/videos/'+vid+'/content',{headers:{Authorization:'Bearer '+creator,Range:'bytes=-4'}})
assert.equal(suffixRange.status,206)
assert.equal((await suffixRange.arrayBuffer()).byteLength,4)
ok(await call('/creator/videos/'+vid,'PUT',{title:'Integration video',description:'Storage and range test',published:true},creator))
assert.equal((await call('/videos/'+vid,'GET',undefined,viewerToken)).status,200)
const playback=await fetch(root+'/api/videos/'+vid+'/content')
assert.equal(playback.status,200)
assert.deepEqual(Buffer.from(await playback.arrayBuffer()),sample)
ok(await call('/admin/videos/'+vid+'/unpublish','POST',undefined,admin))
assert.equal((await call('/videos/'+vid,'GET',undefined,viewerToken)).status,403)
ok(await call('/creator/videos/'+vid,'PUT',{title:'Integration video',description:'Storage and range test',published:true},creator))
const scheduledAt='2026-10-26T13:00:00Z'
const created=ok(await call('/creator/streams','POST',{title:'Integration stream',description:'Automated check',scheduledAt},creator))
assert.equal(new Date(created.stream.scheduled_at).toISOString(),new Date(scheduledAt).toISOString())
const sid=created.stream.id
const cameraRequest=jwt=>fetch(root+'/api/creator/streams/'+sid+'/broadcast',{method:'POST',headers:{'Content-Type':'application/sdp',...(jwt?{Authorization:'Bearer '+jwt}:{})},body:'invalid offer'})
assert.equal((await cameraRequest()).status,403)
assert.equal((await cameraRequest(viewerToken)).status,403)
assert.equal((await cameraRequest(creator)).status,400)
const rescheduledAt='2026-10-27T14:30:00Z'
const edited=ok(await call('/creator/streams/'+sid,'PUT',{title:'Integration stream',description:'Edited schedule',scheduledAt:rescheduledAt},creator))
assert.equal(new Date(edited.scheduled_at).toISOString(),new Date(rescheduledAt).toISOString())
assert.equal((await call('/creator/streams/'+sid+'/key','GET',undefined,viewerToken)).status,403)
const publicStream=ok(await call('/streams/'+sid))
assert.equal(publicStream.status,'UPCOMING')
const bad=await call('/internal/srs/publish','POST',{stream:sid,param:'?token=wrong'})
assert.equal(bad.status,403)
const rotated=ok(await call('/creator/streams/'+sid+'/rotate-key','POST',undefined,creator))
const oldToken=new URL(created.publishUrl).searchParams.get('token')
assert.equal((await call('/internal/srs/publish','POST',{stream:sid,param:'?token='+oldToken})).status,403)
const token=new URL(rotated.publishUrl).searchParams.get('token')
const notificationSocket=await stomp(creator)
notificationSocket.send('SUBSCRIBE',{id:'notifications',destination:'/user/queue/notifications'})
await new Promise(resolve=>setTimeout(resolve,100))
const notification=notificationSocket.wait('Your stream is live')
ok(await call('/internal/srs/publish','POST',{stream:sid,param:'?token='+token}))
assert.match(await notification,/"created_at"/)
assert.equal(ok(await call('/streams/'+sid)).status,'LIVE')
const ws=new WebSocket(root.replace(/^http/,'ws')+'/ws')
await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})})
const frame=(command,headers={},body='')=>ws.send(command+'\n'+Object.entries(headers).map(([k,v])=>k+':'+v).join('\n')+'\n\n'+body+'\0')
const received=(needle)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{ws.removeEventListener('message',onMessage);reject(new Error('STOMP timeout: '+needle))},8000);function onMessage(e){if(String(e.data).includes(needle)){clearTimeout(timeout);ws.removeEventListener('message',onMessage);resolve(e.data)}}ws.addEventListener('message',onMessage)})
const connected=received('CONNECTED')
frame('CONNECT',{'accept-version':'1.2',host:'localhost',Authorization:'Bearer '+viewerToken})
await connected
frame('SUBSCRIBE',{id:'chat-test',destination:'/topic/streams/'+sid+'/chat'})
frame('SUBSCRIBE',{id:'chat-errors',destination:'/user/queue/errors'})
await new Promise(resolve=>setTimeout(resolve,100))
const invalidChat=received('Invalid message')
frame('SEND',{destination:'/app/chat/'+sid,'content-type':'application/json'},JSON.stringify({body:' '}))
await invalidChat
const chatMessage=received('Hello from integration')
frame('SEND',{destination:'/app/chat/'+sid,'content-type':'application/json'},JSON.stringify({body:'Hello from integration'}))
await chatMessage
const chatLimit=received('Too many requests')
for(let i=0;i<10;i++)frame('SEND',{destination:'/app/chat/'+sid,'content-type':'application/json'},JSON.stringify({body:'Rate test '+i}))
await chatLimit
const forbidden=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Private notification subscription was not rejected')),5000);ws.addEventListener('message',e=>{if(String(e.data).startsWith('ERROR')){clearTimeout(timeout);resolve()}})})
frame('SUBSCRIBE',{id:'private-target',destination:'/user/'+created.stream.creator_id+'/queue/notifications'})
await forbidden
ws.close()
const intruder=new WebSocket(root.replace(/^http/,'ws')+'/ws')
await new Promise((resolve,reject)=>{intruder.addEventListener('open',resolve,{once:true});intruder.addEventListener('error',reject,{once:true})})
const denied=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Unauthenticated STOMP was not rejected')),5000);intruder.addEventListener('message',e=>{if(String(e.data).startsWith('ERROR')){clearTimeout(timeout);resolve()}})})
intruder.send('CONNECT\naccept-version:1.2\nhost:localhost\n\n\0')
await denied
intruder.close()
const history=ok(await call('/streams/'+sid+'/chat'))
assert(history.some(m=>m.body==='Hello from integration'))
const notes=ok(await call('/notifications','GET',undefined,creator))
assert(notes.some(n=>String(n.body).includes('live')))
const viewerNotes=ok(await call('/notifications','GET',undefined,viewerToken))
assert(!viewerNotes.some(n=>String(n.body).includes('Integration stream')))
assert.equal((await call('/admin/stats','GET',undefined,viewerToken)).status,403)
const report=ok(await call('/reports','POST',{streamId:sid,videoId:null,reason:'Integration report'},viewerToken))
const reports=ok(await call('/admin/reports','GET',undefined,admin))
assert(reports.some(r=>r.id===report.id))
ok(await call('/admin/reports/'+report.id+'/resolve','POST',undefined,admin))
ok(await call('/internal/srs/unpublish','POST',{stream:sid,param:'?token='+token}))
notificationSocket.socket.close()
assert.equal(ok(await call('/streams/'+sid)).status,'ENDED')
ok(await call('/admin/users/'+uid+'/enabled','POST',{enabled:false},admin))
assert.equal((await call('/internal/srs/publish','POST',{stream:sid,param:'?token='+token})).status,403)
ok(await call('/admin/users/'+uid+'/enabled','POST',{enabled:true},admin))
ok(await call('/admin/users/'+uid+'/role','POST',{role:'VIEWER'},admin))
assert.equal((await call('/internal/srs/publish','POST',{stream:sid,param:'?token='+token})).status,403)
ok(await call('/admin/users/'+uid+'/role','POST',{role:'CREATOR'},admin))
ok(await call('/admin/users/'+viewerAccount.user.id+'/enabled','POST',{enabled:false},admin))
assert.equal((await call('/me','GET',undefined,viewerToken)).status,403)
ok(await call('/admin/users/'+viewerAccount.user.id+'/enabled','POST',{enabled:true},admin))
ok(await call('/creator/videos/'+vid,'PUT',{title:'Integration video',description:'Storage and range test',published:false},creator))
ok(await call('/creator/streams/'+sid,'DELETE',undefined,creator))
const revokedSocket=await stomp(viewerToken)
ok(await call('/auth/logout','POST',undefined,viewerToken))
assert.equal((await call('/me','GET',undefined,viewerToken)).status,403)
const revoked=revokedSocket.wait('ERROR')
revokedSocket.send('SUBSCRIBE',{id:'revoked',destination:'/user/queue/notifications'})
await revoked
revokedSocket.socket.close()
console.log('PASS auth/logout, roles, stream lifecycle, callbacks, WebSocket chat, notifications, reports, admin protection, real MP4 upload and byte ranges')

