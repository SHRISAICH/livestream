import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createSocket } from "node:dgram";
import { spawn, execFileSync } from "node:child_process";
import { RTCPeerConnection, RTCRtpCodecParameters, MediaStreamTrack, MediaStream } from "werift";

const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").trim().split("\n").map(line => {
  const i = line.indexOf("="); return [line.slice(0, i), line.slice(i + 1)];
}));
const root = "http://localhost:18080";
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function api(path, method = "GET", body, jwt) {
  const r = await fetch(root + "/api" + path, { method, headers: {
    ...(jwt ? { Authorization: "Bearer " + jwt } : {}),
    ...(body ? { "Content-Type": "application/json" } : {}),
  }, body: body ? JSON.stringify(body) : undefined });
  assert.equal(r.status, 200, path + " returned " + r.status);
  const text = await r.text(); return text ? JSON.parse(text) : null;
}
const auth = await api("/auth/login", "POST", { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
const created = await api("/creator/streams", "POST", { title: "Browser WebRTC protocol test", description: "Synthetic H.264 camera and Opus microphone" }, auth.token);
const sid = created.stream.id;
const video = new MediaStreamTrack({ kind: "video" });
const audio = new MediaStreamTrack({ kind: "audio" });
const peer = new RTCPeerConnection({
  bundlePolicy: "max-bundle",
  iceServers: [], iceUseIpv6: false, iceUseTcp: false, iceAdditionalHostAddresses: ["127.0.0.1"],
  codecs: {
    video: [new RTCRtpCodecParameters({ mimeType: "video/H264", clockRate: 90000, payloadType: 96, parameters: "packetization-mode=1;profile-level-id=42e01f;level-asymmetry-allowed=1", rtcpFeedback: [{ type: "nack" }, { type: "nack", parameter: "pli" }] })],
    audio: [new RTCRtpCodecParameters({ mimeType: "audio/opus", clockRate: 48000, channels: 2, payloadType: 111 })],
  },
});
const source = new MediaStream([video, audio]);
peer.addTrack(video, source);
peer.addTrack(audio, source);
for (const transceiver of peer.getTransceivers()) transceiver.direction = "sendonly";
const videoSocket = createSocket("udp4"), audioSocket = createSocket("udp4");
let videoPackets = 0, audioPackets = 0, encoder, encoderError = "";
const segmentFile = fileURLToPath(new URL(".runtime/webrtc-segment.ts", import.meta.url));
try {
  await peer.setLocalDescription(await peer.createOffer());
  const response = await fetch(root + "/api/creator/streams/" + sid + "/broadcast", {
    method: "POST", headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/sdp" },
    body: peer.localDescription.sdp,
  });
  const answer = await response.text();
  assert.equal(response.status, 201, answer);
  assert.match(answer, /127\.0\.0\.1 18000/);
  assert(!answer.includes(new URL(created.publishUrl).searchParams.get("token")), "Publish secret leaked in SDP");
  await peer.setRemoteDescription({ type: "answer", sdp: answer });
  for (let i = 0; i < 80 && peer.connectionState !== "connected"; i++) {
    assert.notEqual(peer.connectionState, "failed", "WebRTC failed");
    await wait(250);
  }
  assert.equal(peer.connectionState, "connected", "WebRTC did not connect to local SRS");
  console.log("PASS authenticated WHIP signaling, ICE and DTLS connection");
  await Promise.all([
    new Promise((resolve, reject) => { videoSocket.once("error", reject); videoSocket.bind(19004, resolve); }),
    new Promise((resolve, reject) => { audioSocket.once("error", reject); audioSocket.bind(19006, resolve); }),
  ]);
  videoSocket.on("message", packet => { videoPackets++; video.writeRtp(packet); });
  audioSocket.on("message", packet => { audioPackets++; audio.writeRtp(packet); });
  encoder = spawn("docker", ["run", "--rm", "jrottenberg/ffmpeg:latest",
    "-loglevel", "error", "-re", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=10",
    "-re", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
    "-map", "0:v", "-t", "25", "-c:v", "libx264", "-profile:v", "baseline", "-preset", "ultrafast", "-tune", "zerolatency",
    "-pix_fmt", "yuv420p", "-g", "20", "-an", "-payload_type", "96", "-f", "rtp", "rtp://host.docker.internal:19004?pkt_size=1100",
    "-map", "1:a", "-t", "25", "-c:a", "libopus", "-ac", "2", "-ar", "48000", "-b:a", "64k", "-vn",
    "-payload_type", "111", "-f", "rtp", "rtp://host.docker.internal:19006?pkt_size=1100",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  encoder.stderr.on("data", data => { encoderError += data; });
  let playlist = "";
  for (let i = 0; i < 30; i++) {
    await wait(500);
    const masterResponse = await fetch(root + "/hls/" + sid + ".m3u8");
    if (!masterResponse.ok) continue;
    const master = await masterResponse.text();
    const child = master.split("\n").find(line => line.startsWith("/live/"));
    const mediaResponse = child ? await fetch(root + child) : null;
    playlist = mediaResponse?.ok ? await mediaResponse.text() : master;
    if (playlist.includes("#EXTINF")) break;
  }
  assert(videoPackets > 0 && audioPackets > 0, "No generated camera/microphone RTP received: " + encoderError);
  assert(playlist.includes("#EXTINF"), "No WebRTC-to-HLS segments: " + encoderError);
  const segment = playlist.split("\n").find(line => line && !line.startsWith("#") && line.includes(".ts"));
  assert(segment);
  const segmentResponse = await fetch(root + (segment.startsWith("/") ? segment : "/live/" + segment));
  assert.equal(segmentResponse.status, 200);
  mkdirSync(fileURLToPath(new URL(".runtime", import.meta.url)), { recursive: true });
  writeFileSync(segmentFile, Buffer.from(await segmentResponse.arrayBuffer()));
  const probe = JSON.parse(execFileSync("docker", ["run", "--rm", "-v", fileURLToPath(new URL(".runtime", import.meta.url)) + ":/sample:ro",
    "--entrypoint", "ffprobe", "jrottenberg/ffmpeg:latest", "-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "json", "/sample/webrtc-segment.ts"], { encoding: "utf8" }));
  assert(probe.streams.some(stream => stream.codec_name === "h264" && stream.codec_type === "video"), "HLS video missing");
  assert(probe.streams.some(stream => stream.codec_name === "aac" && stream.codec_type === "audio"), "HLS microphone audio missing");
  console.log("PASS camera H.264 and microphone Opus media -> HLS H.264/AAC playback");
  await api("/creator/streams/" + sid + "/broadcast", "DELETE", undefined, auth.token);
  assert.equal((await api("/streams/" + sid)).status, "ENDED");
  const clients = JSON.parse(execFileSync("docker", ["compose", "exec", "-T", "backend", "curl", "-fsS", "http://srs:1985/api/v1/clients/"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8",
  })).clients;
  assert(!clients.some(client => client.publish && (client.url?.split("?")[0] === "/live/" + sid || client.name === sid)), "Stop did not disconnect WebRTC publisher");
  console.log("PASS Stop Live disconnects browser publisher and ends stream");
} finally {
  encoder?.kill("SIGTERM");
  try { videoSocket.close(); } catch {}
  try { audioSocket.close(); } catch {}
  video.stop(); audio.stop();
  await peer.close();
  await api("/creator/streams/" + sid + "/broadcast", "DELETE", undefined, auth.token).catch(() => {});
  await api("/creator/streams/" + sid, "DELETE", undefined, auth.token).catch(() => {});
  try { unlinkSync(segmentFile); } catch {}
}
