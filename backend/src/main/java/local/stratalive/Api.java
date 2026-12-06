package local.stratalive;

import io.minio.*;
import jakarta.annotation.PostConstruct;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestClientException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.MessageExceptionHandler;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.core.io.InputStreamResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.Principal;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api")
public class Api {
  private final JdbcTemplate db; private final PasswordEncoder passwords; private final SecurityConfig jwt;
  private final StringRedisTemplate redis; private final SimpMessagingTemplate ws; private final MinioClient minio;
  private final String srsApi;
  private static final String BUCKET="videos";
  Api(JdbcTemplate db,PasswordEncoder passwords,SecurityConfig jwt,StringRedisTemplate redis,SimpMessagingTemplate ws,
      @Value("${app.minio-endpoint}") String endpoint,@Value("${app.minio-user}") String user,@Value("${app.minio-password}") String password,
      @Value("${app.srs-api}") String srsApi) {
    this.db=db;this.passwords=passwords;this.jwt=jwt;this.redis=redis;this.ws=ws;
    this.srsApi=srsApi;
    this.minio=MinioClient.builder().endpoint(endpoint).credentials(user,password).build();
  }
  @PostConstruct void bucket() throws Exception {
    for(int i=0;i<30;i++) try {
      if(!minio.bucketExists(BucketExistsArgs.builder().bucket(BUCKET).build())) minio.makeBucket(MakeBucketArgs.builder().bucket(BUCKET).build());
      return;
    } catch(Exception e) { if(i==29) throw e; Thread.sleep(1000); }
  }
  record Register(@Email @NotBlank String email,@NotBlank @Size(min=8,max=72) String password,@NotBlank @Size(max=80) String displayName) {}
  record Login(@NotBlank @Email String email,@NotBlank @Size(max=72) String password) {}
  record Profile(@NotBlank @Size(max=80) String displayName) {}
  record StreamInput(@NotBlank @Size(max=150) String title,@Size(max=5000) String description,Instant scheduledAt) {}
  record VideoInput(@NotBlank @Size(max=150) String title,@Size(max=5000) String description,boolean published) {}
  record ChatInput(@NotBlank @Size(max=500) String body) {}
  record ReportInput(UUID streamId,UUID videoId,@NotBlank @Size(max=500) String reason) {}
  record EnabledInput(@NotNull Boolean enabled) {}
  UUID id(Authentication a) { if(a==null || !(a.getPrincipal() instanceof UUID)) throw new ApiError(HttpStatus.UNAUTHORIZED,"Login required"); return (UUID)a.getPrincipal(); }
  String role(UUID id) { var r=db.queryForList("select role from users where id=? and enabled=true",id); if(r.isEmpty()) throw new ApiError(HttpStatus.UNAUTHORIZED,"Account disabled"); return (String)r.getFirst().get("role"); }
  void creator(UUID id) { if(!Set.of("CREATOR","ADMIN").contains(role(id))) throw new ApiError(HttpStatus.FORBIDDEN,"Creator account required"); }
  void admin(UUID id) { if(!role(id).equals("ADMIN")) throw new ApiError(HttpStatus.FORBIDDEN,"Admin required"); }
  void limit(String key,int max,Duration window) {
    Long n=redis.opsForValue().increment("rate:"+key);
    if(n!=null && n==1) redis.expire("rate:"+key,window);
    if(n!=null && n>max) throw new ApiError(HttpStatus.TOO_MANY_REQUESTS,"Too many requests");
  }
  Map<String,Object> user(UUID id) { return db.queryForMap("select id,email,display_name,role,enabled,created_at from users where id=?",id); }
  Map<String,Object> stream(UUID id) {
    var r=db.queryForList("select s.id,s.creator_id,u.display_name as creator_name,s.title,s.description,s.scheduled_at,s.status,s.created_at from streams s join users u on u.id=s.creator_id where s.id=?",id);
    if(r.isEmpty()) throw new ApiError(HttpStatus.NOT_FOUND,"Stream not found");
    return r.getFirst();
  }
  void ownStream(UUID sid,UUID uid) { if(!stream(sid).get("creator_id").equals(uid) && !role(uid).equals("ADMIN")) throw new ApiError(HttpStatus.FORBIDDEN,"Not your stream"); }
  Map<String,Object> video(UUID id) { var r=db.queryForList("select v.id,v.creator_id,u.display_name as creator_name,v.title,v.description,v.content_type,v.size_bytes,v.published,v.created_at from videos v join users u on u.id=v.creator_id where v.id=?",id); if(r.isEmpty()) throw new ApiError(HttpStatus.NOT_FOUND,"Video not found"); return r.getFirst(); }
  void videoAccess(Map<String,Object> v,Authentication a) {
    if(Boolean.TRUE.equals(v.get("published"))) return;
    UUID uid=id(a); if(!v.get("creator_id").equals(uid) && !role(uid).equals("ADMIN")) throw new ApiError(HttpStatus.FORBIDDEN,"Private video");
  }
  void ownVideo(UUID vid,UUID uid) { var v=video(vid); if(!v.get("creator_id").equals(uid) && !role(uid).equals("ADMIN")) throw new ApiError(HttpStatus.FORBIDDEN,"Not your video"); }

  @PostMapping("/auth/register") Map<String,Object> register(@Valid @RequestBody Register x) {
    if(x.password().getBytes(StandardCharsets.UTF_8).length>72) throw new ApiError(HttpStatus.BAD_REQUEST,"Password must be at most 72 UTF-8 bytes");
    limit("register:"+x.email().toLowerCase(),5,Duration.ofHours(1));
    UUID id=UUID.randomUUID();
    try { db.update("insert into users(id,email,display_name,password_hash) values (?,?,?,?)",id,x.email().toLowerCase(),x.displayName().trim(),passwords.encode(x.password())); }
    catch(DuplicateKeyException e) { throw new ApiError(HttpStatus.CONFLICT,"Email already registered"); }
    return Map.of("token",jwt.token(id),"user",user(id));
  }
  @PostMapping("/auth/login") Map<String,Object> login(@Valid @RequestBody Login x) {
    limit("login:"+x.email().toLowerCase(),10,Duration.ofMinutes(15));
    if(x.password().getBytes(StandardCharsets.UTF_8).length>72) throw new ApiError(HttpStatus.UNAUTHORIZED,"Invalid login");
    var r=db.queryForList("select id,password_hash,enabled from users where email=?",x.email().toLowerCase());
    if(r.isEmpty() || !passwords.matches(x.password(),(String)r.getFirst().get("password_hash")) || !Boolean.TRUE.equals(r.getFirst().get("enabled")))
      throw new ApiError(HttpStatus.UNAUTHORIZED,"Invalid login");
    UUID id=(UUID)r.getFirst().get("id");return Map.of("token",jwt.token(id),"user",user(id));
  }
  @PostMapping("/auth/logout") void logout(Authentication a,@RequestHeader("Authorization") String authorization) {
    id(a);
    if(!authorization.startsWith("Bearer ")) throw new ApiError(HttpStatus.UNAUTHORIZED,"Token required");
    jwt.revoke(authorization.substring(7));
  }
  @GetMapping("/me") Object me(Authentication a) { return user(id(a)); }
  @PutMapping("/me") Object profile(Authentication a,@Valid @RequestBody Profile x) { UUID id=id(a);db.update("update users set display_name=? where id=?",x.displayName().trim(),id);return user(id); }
  @GetMapping("/streams") Object streams() { return db.queryForList("select s.id,s.creator_id,u.display_name as creator_name,s.title,s.description,s.scheduled_at,s.status,s.created_at from streams s join users u on u.id=s.creator_id where u.enabled=true and s.status<>'REMOVED' order by case s.status when 'LIVE' then 0 when 'UPCOMING' then 1 else 2 end,s.scheduled_at nulls last,s.created_at desc limit 100"); }
  @GetMapping("/streams/{sid}") Object streamDetail(@PathVariable UUID sid) { return stream(sid); }
  @GetMapping("/creator/streams") Object myStreams(Authentication a) { creator(id(a));return db.queryForList("select id,title,description,scheduled_at,status,created_at from streams where creator_id=? order by created_at desc",id(a)); }
  @PostMapping("/creator/streams") Object createStream(Authentication a,@Valid @RequestBody StreamInput x) {
    UUID uid=id(a);creator(uid);UUID sid=UUID.randomUUID();byte[] random=new byte[32];new SecureRandom().nextBytes(random);
    String key=HexFormat.of().formatHex(random);
    db.update("insert into streams(id,creator_id,title,description,scheduled_at,stream_key) values (?,?,?,?,?,?)",sid,uid,x.title().trim(),Objects.toString(x.description(),""),x.scheduledAt()==null?null:java.sql.Timestamp.from(x.scheduledAt()),key);
    return Map.of("stream",stream(sid),"publishUrl","rtmp://localhost:11935/live/"+sid+"?token="+key);
  }
  @PutMapping("/creator/streams/{sid}") Object editStream(Authentication a,@PathVariable UUID sid,@Valid @RequestBody StreamInput x) {
    ownStream(sid,id(a));db.update("update streams set title=?,description=?,scheduled_at=? where id=?",x.title().trim(),Objects.toString(x.description(),""),x.scheduledAt()==null?null:java.sql.Timestamp.from(x.scheduledAt()),sid);return stream(sid);
  }
  @PostMapping("/creator/streams/{sid}/rotate-key") Object rotateKey(Authentication a,@PathVariable UUID sid) {
    ownStream(sid,id(a));byte[] b=new byte[32];new SecureRandom().nextBytes(b);String key=HexFormat.of().formatHex(b);
    db.update("update streams set stream_key=?,status=case when status='LIVE' then 'ENDED' else status end where id=?",key,sid);
    disconnectPublisher(sid);
    return Map.of("publishUrl","rtmp://localhost:11935/live/"+sid+"?token="+key);
  }
  @GetMapping("/creator/streams/{sid}/key") Object key(Authentication a,@PathVariable UUID sid) {
    ownStream(sid,id(a));String key=db.queryForObject("select stream_key from streams where id=?",String.class,sid);
    return Map.of("publishUrl","rtmp://localhost:11935/live/"+sid+"?token="+key);
  }
  @PostMapping(value="/creator/streams/{sid}/broadcast",consumes="application/sdp",produces="application/sdp")
  ResponseEntity<String> browserBroadcast(Authentication a,@PathVariable UUID sid,@RequestBody String offer) {
    UUID uid=id(a);creator(uid);ownStream(sid,uid);
    limit("broadcast:"+uid,20,Duration.ofMinutes(1));
    var current=stream(sid);
    if("REMOVED".equals(current.get("status"))) throw new ApiError(HttpStatus.CONFLICT,"This stream was removed");
    if("LIVE".equals(current.get("status"))) throw new ApiError(HttpStatus.CONFLICT,"This stream is already live. Stop the current broadcast first.");
    if(offer==null || offer.length()>65536 || !offer.startsWith("v=0") || !offer.contains("m=video") || !offer.contains("m=audio"))
      throw new ApiError(HttpStatus.BAD_REQUEST,"A valid camera and microphone offer is required");
    String key=db.queryForObject("select stream_key from streams where id=?",String.class,sid);
    try {
      var factory=new org.springframework.http.client.SimpleClientHttpRequestFactory();
      factory.setConnectTimeout(3000);factory.setReadTimeout(10000);
      var answer=RestClient.builder().requestFactory(factory).build().post().uri(srsApi+"/rtc/v1/whip/?app=live&stream="+sid+"&token="+key)
        .contentType(MediaType.parseMediaType("application/sdp")).body(offer).retrieve().toEntity(String.class);
      if(answer.getBody()==null || !answer.getBody().startsWith("v=0") || !answer.getBody().contains("m=video") || !answer.getBody().contains("m=audio")) {
        disconnectPublisher(sid);
        db.update("update streams set status='ENDED' where id=? and status='LIVE'",sid);
        throw new ApiError(HttpStatus.BAD_GATEWAY,"The streaming server did not return a valid connection");
      }
      return ResponseEntity.status(HttpStatus.CREATED).contentType(MediaType.parseMediaType("application/sdp"))
        .cacheControl(CacheControl.noStore()).body(answer.getBody());
    } catch(RestClientResponseException e) {
      throw new ApiError(HttpStatus.BAD_GATEWAY,"Could not start browser streaming. Check the camera connection and try again.");
    } catch(RestClientException e) {
      throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE,"The streaming server is unavailable. Check that Docker Desktop is running, then retry.");
    }
  }
  @DeleteMapping("/creator/streams/{sid}/broadcast") void stopBrowserBroadcast(Authentication a,@PathVariable UUID sid) {
    UUID uid=id(a);creator(uid);ownStream(sid,uid);
    disconnectPublisher(sid);
    if(db.update("update streams set status='ENDED' where id=? and status='LIVE'",sid)>0)
      notifyUser((UUID)stream(sid).get("creator_id"),"Your stream is ended: "+stream(sid).get("title"));
  }
  @DeleteMapping("/creator/streams/{sid}") void deleteStream(Authentication a,@PathVariable UUID sid) { ownStream(sid,id(a));db.update("update streams set status='REMOVED' where id=?",sid);disconnectPublisher(sid); }
  void disconnectPublisher(UUID sid) {
    try {
      var client=RestClient.create();
      Map<?,?> result=client.get().uri(srsApi+"/api/v1/clients/").retrieve().body(Map.class);
      if(result==null || !(result.get("clients") instanceof List<?> clients)) return;
      for(Object item:clients) if(item instanceof Map<?,?> entry && Boolean.TRUE.equals(entry.get("publish"))
        && (Objects.toString(entry.get("url"),"").split("\\?",2)[0].equals("/live/"+sid)
          || Objects.toString(entry.get("name"),"").equals(sid.toString()))) {
        String cid=Objects.toString(entry.get("id"),"");
        if(cid.matches("[a-zA-Z0-9_-]+")) client.method(HttpMethod.DELETE).uri(srsApi+"/api/v1/clients/"+cid).retrieve().toBodilessEntity();
      }
    } catch(Exception e) { System.err.println("Could not disconnect SRS publisher for "+sid+": "+e.getMessage()); }
  }
  @PostMapping("/internal/srs/{event}") Object srs(@PathVariable String event,@RequestBody Map<String,Object> body) {
    if(!Set.of("publish","unpublish").contains(event)) throw new ApiError(HttpStatus.NOT_FOUND,"Unknown callback");
    UUID sid;try {sid=UUID.fromString(Objects.toString(body.get("stream")));}catch(Exception e){throw new ApiError(HttpStatus.FORBIDDEN,"Invalid stream");}
    String param=Objects.toString(body.get("param"),"");String supplied="";
    for(String piece:param.replaceFirst("^\\?","").split("&")) if(piece.startsWith("token=")) supplied=URLDecoder.decode(piece.substring(6),StandardCharsets.UTF_8);
    var rows=db.queryForList("select s.stream_key,s.creator_id,s.status,u.enabled,u.role from streams s join users u on u.id=s.creator_id where s.id=?",sid);
    if(rows.isEmpty() || !MessageDigest.isEqual(supplied.getBytes(StandardCharsets.UTF_8),((String)rows.getFirst().get("stream_key")).getBytes(StandardCharsets.UTF_8)) || "REMOVED".equals(rows.getFirst().get("status")))
      throw new ApiError(HttpStatus.FORBIDDEN,"Invalid stream key");
    if(event.equals("publish") && (!Boolean.TRUE.equals(rows.getFirst().get("enabled")) ||
      !Set.of("CREATOR","ADMIN").contains(rows.getFirst().get("role"))))
      throw new ApiError(HttpStatus.FORBIDDEN,"Creator account is not active");
    String status=event.equals("publish")?"LIVE":"ENDED";
    int changed=db.update("update streams set status=? where id=? and status<>?",status,sid,status);
    UUID owner=(UUID)rows.getFirst().get("creator_id");
    if(changed>0) notifyUser(owner,"Your stream is "+status.toLowerCase()+": "+stream(sid).get("title"));
    return Map.of("code",0);
  }
  void notifyUser(UUID uid,String body) {
    UUID nid=UUID.randomUUID();db.update("insert into notifications(id,user_id,body) values (?,?,?)",nid,uid,body);
    ws.convertAndSendToUser(uid.toString(),"/queue/notifications",Map.of("id",nid,"body",body,"is_read",false,"created_at",Instant.now().toString()));
  }
  @GetMapping("/streams/{sid}/chat") Object history(@PathVariable UUID sid) {
    stream(sid);return db.queryForList("select m.id,m.stream_id,m.user_id,u.display_name,m.body,m.created_at from chat_messages m join users u on u.id=m.user_id where m.stream_id=? order by m.created_at desc limit 100",sid);
  }
  @MessageMapping("/chat/{sid}") void chat(@DestinationVariable UUID sid,ChatInput x,Principal p) {
    if(p==null) throw new ApiError(HttpStatus.UNAUTHORIZED,"Login required");
    UUID uid=UUID.fromString(p.getName());role(uid);
    if(x==null || x.body()==null || x.body().isBlank() || x.body().length()>500) throw new ApiError(HttpStatus.BAD_REQUEST,"Invalid message");
    if(!"LIVE".equals(stream(sid).get("status"))) throw new ApiError(HttpStatus.BAD_REQUEST,"Stream is offline");
    limit("chat:"+uid+":"+sid,10,Duration.ofMinutes(1));
    UUID mid=UUID.randomUUID();String body=x.body().trim();
    db.update("insert into chat_messages(id,stream_id,user_id,body) values (?,?,?,?)",mid,sid,uid,body);
    ws.convertAndSend("/topic/streams/"+sid+"/chat",Map.of("id",mid,"stream_id",sid,"user_id",uid,"display_name",user(uid).get("display_name"),"body",body,"created_at",Instant.now().toString()));
  }
  @MessageExceptionHandler(ApiError.class)
  @SendToUser(value="/queue/errors",broadcast=false)
  Map<String,String> chatError(ApiError error) { return Map.of("error",error.getMessage()); }
  @GetMapping("/notifications") Object notifications(Authentication a) { return db.queryForList("select id,body,is_read,created_at from notifications where user_id=? order by created_at desc limit 100",id(a)); }
  @PostMapping("/notifications/{nid}/read") void read(Authentication a,@PathVariable UUID nid) { db.update("update notifications set is_read=true where id=? and user_id=?",nid,id(a)); }
  @GetMapping("/videos") Object videos() {return db.queryForList("select v.id,v.creator_id,u.display_name as creator_name,v.title,v.description,v.size_bytes,v.created_at from videos v join users u on u.id=v.creator_id where v.published=true and u.enabled=true order by v.created_at desc limit 100");}
  @GetMapping("/videos/{vid}") Object videoDetail(@PathVariable UUID vid,Authentication a) { var v=video(vid);videoAccess(v,a);return v; }
  @GetMapping("/creator/videos") Object myVideos(Authentication a) {creator(id(a));return db.queryForList("select id,title,description,size_bytes,published,created_at from videos where creator_id=? order by created_at desc",id(a));}
  @PostMapping(value="/creator/videos",consumes=MediaType.MULTIPART_FORM_DATA_VALUE) Object upload(Authentication a,@RequestParam String title,@RequestParam(defaultValue="") String description,@RequestPart MultipartFile file) throws Exception {
    UUID uid=id(a);creator(uid);limit("upload:"+uid,20,Duration.ofHours(1));
    if(title.isBlank() || title.length()>150 || description.length()>5000) throw new ApiError(HttpStatus.BAD_REQUEST,"Invalid metadata");
    String type=Objects.toString(file.getContentType(),"");
    if(file.isEmpty() || file.getSize()>500_000_000L || !Set.of("video/mp4","video/webm").contains(type))
      throw new ApiError(HttpStatus.BAD_REQUEST,"Upload an MP4 or WebM file up to 500 MB");
    byte[] header;
    try(var input=file.getInputStream()) { header=input.readNBytes(12); }
    boolean valid=type.equals("video/mp4") && header.length>=8 && new String(header,4,4,StandardCharsets.US_ASCII).equals("ftyp")
      || type.equals("video/webm") && header.length>=4 && (header[0]&255)==0x1a && (header[1]&255)==0x45 && (header[2]&255)==0xdf && (header[3]&255)==0xa3;
    if(!valid) throw new ApiError(HttpStatus.BAD_REQUEST,"File contents do not match the selected video format");
    UUID vid=UUID.randomUUID();String key=uid+"/"+vid;
    minio.putObject(PutObjectArgs.builder().bucket(BUCKET).object(key).stream(file.getInputStream(),file.getSize(),-1).contentType(type).build());
    db.update("insert into videos(id,creator_id,title,description,object_key,content_type,size_bytes) values (?,?,?,?,?,?,?)",vid,uid,title.trim(),description,key,type,file.getSize());
    return video(vid);
  }
  @PutMapping("/creator/videos/{vid}") Object editVideo(Authentication a,@PathVariable UUID vid,@Valid @RequestBody VideoInput x) {
    ownVideo(vid,id(a));db.update("update videos set title=?,description=?,published=? where id=?",x.title().trim(),Objects.toString(x.description(),""),x.published(),vid);return video(vid);
  }
  @DeleteMapping("/creator/videos/{vid}") void deleteVideo(Authentication a,@PathVariable UUID vid) throws Exception {
    ownVideo(vid,id(a));String key=db.queryForObject("select object_key from videos where id=?",String.class,vid);
    db.update("delete from reports where video_id=?",vid);db.update("delete from videos where id=?",vid);
    minio.removeObject(RemoveObjectArgs.builder().bucket(BUCKET).object(key).build());
  }
  @GetMapping("/videos/{vid}/content") ResponseEntity<InputStreamResource> content(Authentication a,@PathVariable UUID vid,@RequestHeader(value="Range",required=false) String range) throws Exception {
    var v=video(vid);videoAccess(v,a);long size=(Long)v.get("size_bytes"),start=0,end=size-1;
    if(range!=null) {
      if(!range.matches("bytes=\\d*-\\d*")) throw new ApiError(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,"Invalid range");
      String[] parts=range.substring(6).split("-",2);
      try {
        if(parts[0].isEmpty()) {
          if(parts[1].isEmpty()) throw new NumberFormatException();
          long suffix=Long.parseLong(parts[1]);
          if(suffix<=0) throw new NumberFormatException();
          start=Math.max(0,size-suffix);
        } else {
          start=Long.parseLong(parts[0]);
          if(!parts[1].isEmpty()) end=Long.parseLong(parts[1]);
        }
      } catch(NumberFormatException e) { throw new ApiError(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,"Invalid range"); }
      if(start>=size || end<start) throw new ApiError(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,"Invalid range");
      end=Math.min(end,size-1);
    }
    String key=db.queryForObject("select object_key from videos where id=?",String.class,vid);
    var in=minio.getObject(GetObjectArgs.builder().bucket(BUCKET).object(key).offset(start).length(end-start+1).build());
    return ResponseEntity.status(range==null?200:206).contentType(MediaType.parseMediaType((String)v.get("content_type")))
      .header(HttpHeaders.ACCEPT_RANGES,"bytes").header(HttpHeaders.CONTENT_RANGE,"bytes "+start+"-"+end+"/"+size)
      .contentLength(end-start+1).body(new InputStreamResource(in));
  }
  @PostMapping("/reports") Object report(Authentication a,@Valid @RequestBody ReportInput x) {
    UUID uid=id(a);if((x.streamId()==null)==(x.videoId()==null)) throw new ApiError(HttpStatus.BAD_REQUEST,"Choose one target");
    if(x.streamId()!=null) stream(x.streamId()); else video(x.videoId());
    UUID rid=UUID.randomUUID();db.update("insert into reports(id,reporter_id,stream_id,video_id,reason) values (?,?,?,?,?)",rid,uid,x.streamId(),x.videoId(),x.reason());return Map.of("id",rid);
  }
  @GetMapping("/admin/stats") Object stats(Authentication a) {admin(id(a));return Map.of("users",db.queryForObject("select count(*) from users",Long.class),"streams",db.queryForObject("select count(*) from streams",Long.class),"live",db.queryForObject("select count(*) from streams where status='LIVE'",Long.class),"videos",db.queryForObject("select count(*) from videos",Long.class),"openReports",db.queryForObject("select count(*) from reports where status='OPEN'",Long.class));}
  @GetMapping("/admin/users") Object users(Authentication a,@RequestParam(defaultValue="") String q) {admin(id(a));return db.queryForList("select id,email,display_name,role,enabled,created_at from users where lower(email) like ? or lower(display_name) like ? order by created_at desc limit 100","%"+q.toLowerCase()+"%","%"+q.toLowerCase()+"%");}
  void stopCreatorStreams(UUID uid) {
    for(var row:db.queryForList("select id from streams where creator_id=? and status='LIVE'",uid)) {
      UUID sid=(UUID)row.get("id");
      db.update("update streams set status='ENDED' where id=?",sid);
      disconnectPublisher(sid);
    }
  }
  @PostMapping("/admin/users/{uid}/role") void setRole(Authentication a,@PathVariable UUID uid,@RequestBody Map<String,String> x) {
    admin(id(a));String requested=Objects.toString(x.get("role"),"");
    if(!Set.of("VIEWER","CREATOR","ADMIN").contains(requested)) throw new ApiError(HttpStatus.BAD_REQUEST,"Invalid role");
    if(uid.equals(id(a)) && !requested.equals("ADMIN")) throw new ApiError(HttpStatus.BAD_REQUEST,"Cannot demote yourself");
    db.update("update users set role=? where id=?",requested,uid);
    if(requested.equals("VIEWER")) stopCreatorStreams(uid);
  }
  @PostMapping("/admin/users/{uid}/enabled") void setEnabled(Authentication a,@PathVariable UUID uid,@Valid @RequestBody EnabledInput x) {
    admin(id(a));if(uid.equals(id(a))) throw new ApiError(HttpStatus.BAD_REQUEST,"Cannot disable yourself");
    boolean enabled=x.enabled();
    db.update("update users set enabled=? where id=?",enabled,uid);
    if(!enabled) stopCreatorStreams(uid);
  }
  @GetMapping("/admin/streams") Object allStreams(Authentication a) {admin(id(a));return db.queryForList("select id,creator_id,title,status,created_at from streams order by created_at desc limit 100");}
  @PostMapping("/admin/streams/{sid}/remove") void removeStream(Authentication a,@PathVariable UUID sid) {admin(id(a));db.update("update streams set status='REMOVED' where id=?",sid);disconnectPublisher(sid);}
  @PostMapping("/admin/videos/{vid}/unpublish") void unpublishVideo(Authentication a,@PathVariable UUID vid) {admin(id(a));db.update("update videos set published=false where id=?",vid);}
  @GetMapping("/admin/reports") Object reports(Authentication a) {admin(id(a));return db.queryForList("select * from reports order by created_at desc limit 100");}
  @PostMapping("/admin/reports/{rid}/resolve") void resolve(Authentication a,@PathVariable UUID rid) {admin(id(a));db.update("update reports set status='RESOLVED' where id=?",rid);}
}
class ApiError extends RuntimeException {
  final HttpStatus status;
  ApiError(HttpStatus status,String message) { super(message);this.status=status; }
}
@RestControllerAdvice
class Errors {
  @ExceptionHandler(ApiError.class) ResponseEntity<?> known(ApiError e) {return ResponseEntity.status(e.status).body(Map.of("error",e.getMessage()));}
  @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class) ResponseEntity<?> invalid(Exception e) {return ResponseEntity.badRequest().body(Map.of("error","Invalid input"));}
  @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class) ResponseEntity<?> tooLarge(Exception e) {return ResponseEntity.status(413).body(Map.of("error","Upload too large"));}
}

