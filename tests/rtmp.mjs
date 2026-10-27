import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
const env=Object.fromEntries(readFileSync(new URL('../.env',import.meta.url),'utf8').split('\n').filter(x=>x.includes('=')).map(x=>x.split(/=(.*)/s).slice(0,2)))
const root='http://localhost:18080'
const login=await fetch(root+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD})})
assert.equal(login.status,200)
const jwt=(await login.json()).token
const create=await fetch(root+'/api/creator/streams',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt},body:JSON.stringify({title:'RTMP smoke test',description:'Local ingest check'})})
assert.equal(create.status,200)
const created=await create.json(),id=created.stream.id
const publish=created.publishUrl.replace('localhost:11935','srs:1935')
const args=['run','--rm','--network','stratalive-local_default','jrottenberg/ffmpeg:latest','-re','-f','lavfi','-i','testsrc=size=320x180:rate=10','-t','25','-pix_fmt','yuv420p','-c:v','libx264','-preset','ultrafast','-g','20','-keyint_min','20','-sc_threshold','0','-an','-f','flv',publish]
const proc=spawn('docker',args,{stdio:['ignore','ignore','pipe']})
let stderr='';proc.stderr.on('data',d=>stderr+=d.toString().replaceAll(publish,'[publish URL]'))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let playlist='',live=false
for(let i=0;i<20;i++){
 await sleep(1000)
 const s=await fetch(root+'/api/streams/'+id).then(r=>r.json())
 live ||= s.status==='LIVE'
 const res=await fetch(root+'/hls/'+id+'.m3u8')
 if(res.ok){
   const master=await res.text()
   const child=master.split('\n').find(line=>line.startsWith('/live/'))
   if(child){const media=await fetch(root+child);if(media.ok)playlist=await media.text()}
   else playlist=master
   if(playlist.includes('#EXTINF'))break
 }
 if(proc.exitCode!==null)break
}
if(!live||!playlist.includes('#EXTINF')){proc.kill('SIGTERM');throw new Error('RTMP/HLS failed: live='+live+' playlist='+playlist.slice(0,100)+' ffmpeg='+stderr.slice(-1500))}
const segment=playlist.split('\n').find(line=>line&&!line.startsWith('#')&&line.includes('.ts'))
assert(segment)
const segmentResponse=await fetch(root+(segment.startsWith('/')?segment:'/live/'+segment))
assert.equal(segmentResponse.status,200)
assert((await segmentResponse.arrayBuffer()).byteLength>0)
proc.kill('SIGTERM')
let ended=false
for(let i=0;i<10;i++){await sleep(500);const s=await fetch(root+'/api/streams/'+id).then(r=>r.json());if(s.status==='ENDED'){ended=true;break}}
assert(ended,'SRS unpublish callback did not end stream')
const hide=await fetch(root+'/api/admin/streams/'+id+'/remove',{method:'POST',headers:{Authorization:'Bearer '+jwt}})
assert.equal(hide.status,200)
console.log('PASS RTMP publish/unpublish callbacks, HLS playlist and media segment')

