import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
const env=Object.fromEntries(readFileSync(new URL('../.env',import.meta.url),'utf8').split('\n').filter(x=>x.includes('=')).map(x=>x.split(/=(.*)/s).slice(0,2)))
const root='http://localhost:18080'
const auth=await fetch(root+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD})})
assert.equal(auth.status,200)
const jwt=(await auth.json()).token
const create=await fetch(root+'/api/creator/streams',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt},body:JSON.stringify({title:'Moderation smoke test',description:'Active publisher disconnect test'})})
assert.equal(create.status,200)
const data=await create.json(),sid=data.stream.id
const url=data.publishUrl.replace('localhost:11935','srs:1935')
const proc=spawn('docker',['run','--rm','--network','stratalive-local_default','jrottenberg/ffmpeg:latest','-re','-f','lavfi','-i','testsrc=size=320x180:rate=10','-t','40','-pix_fmt','yuv420p','-c:v','libx264','-preset','ultrafast','-g','20','-an','-f','flv',url],{stdio:['ignore','ignore','pipe']})
let log='';proc.stderr.on('data',d=>log+=d.toString().replaceAll(url,'[publish URL]'))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let live=false
for(let i=0;i<15;i++){await sleep(500);const s=await fetch(root+'/api/streams/'+sid).then(r=>r.json());if(s.status==='LIVE'){live=true;break}}
if(!live){proc.kill('SIGTERM');throw new Error('Publisher did not go live: '+log.slice(-600))}
const remove=await fetch(root+'/api/admin/streams/'+sid+'/remove',{method:'POST',headers:{Authorization:'Bearer '+jwt}})
assert.equal(remove.status,200)
let disconnected=false
for(let i=0;i<16;i++){await sleep(500);if(proc.exitCode!==null){disconnected=true;break}}
if(!disconnected){proc.kill('SIGTERM');throw new Error('Removed stream publisher stayed connected')}
const s=await fetch(root+'/api/streams/'+sid).then(r=>r.json())
assert.equal(s.status,'REMOVED')
console.log('PASS admin removal disconnects an active SRS publisher')

