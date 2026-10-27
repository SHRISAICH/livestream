# Local verification

Verified on this Mac on 25 October 2026.

## Automated checks

| Check | Result |
| --- | --- |
| Maven JWT signature, revocation, and tampering test | Passed |
| Frontend API client and browser broadcast lifecycle tests | 6 passed |
| TypeScript and Vite production build | Passed |
| ESLint | Passed |
| npm dependency audit | 0 vulnerabilities at last run |
| Flyway V1 migration and PostgreSQL startup | Passed |
| Redis rate limits and JWT revocation | Passed |
| MinIO real MP4 upload, retrieval, and HTTP ranges | Passed |
| Auth, role checks, disabled accounts, and protected admin APIs | Passed |
| Scheduled stream creation and editing | Passed |
| Stream key rotation and old-key rejection | Passed |
| SRS rejection of disabled/demoted creators | Passed |
| STOMP live chat, validation errors, and rate limits | Passed |
| STOMP live notification delivery and private destination rejection | Passed |
| Logged-out STOMP session rejection | Passed |
| RTMP publish/unpublish callbacks and HLS media segments | Passed |
| Admin removal of an active SRS publisher | Passed |
| Authenticated browser WHIP signaling, ICE and DTLS connection | Passed |
| Synthetic H.264 camera and Opus microphone -> HLS H.264/AAC | Passed |
| Stop Live disconnects the WebRTC publisher and ends the stream | Passed |

The browser broadcast protocol check is tests/webrtc.mjs (install its isolated test dependencies with npm ci in tests/). It does not access physical camera or microphone devices. Physical device permissions are controlled by the user when enabling the studio preview.

Commands are in the README. The build emits a nonblocking bundle size warning. Maven emits a Mockito agent warning on Java 21.

## Browser evidence

The local browser was used to sign in as a temporary creator, create a stream, edit its title and scheduled time, publish/unpublish a video, play a private MP4 to completion, watch HLS, send chat, mark a notification read, and log out.

The live page first showed its upcoming state, switched to live without a reload, recovered from the initial missing HLS playlist, and decoded the stream. A live notification appeared at the same time.

- [Decoded live HLS screenshot](live-browser.png)
- [Completed private VOD playback screenshot](vod-browser.png)
- [Direct webcam/microphone studio screenshot](browser-studio.png)

The browser test account was disabled afterward. Its streams were hidden and its video kept private.

## Webcam and microphone check

Open Creator studio in a browser on this Mac, choose a stream's Go live button, and click Enable camera & microphone. Allow both permissions, check your private preview, and click Go Live. Open the viewer page and unmute its player. Stop Live must end the stream and release both devices. Automated protocol tests use generated camera/video and microphone/audio rather than capturing the user's physical devices.

## Limits

These checks establish local operation; they are not a load test or a production security review. Private VOD currently downloads in full before playback, and uploaded videos are not transcoded.
