# Architecture

Browser -> Nginx (host port 18080) -> React assets, Spring API/WebSocket, SRS HLS.

Browser broadcasting uses getUserMedia for webcam/microphone capture and RTCPeerConnection for encrypted WebRTC media. The authenticated POST /api/creator/streams/{id}/broadcast endpoint exchanges SDP with SRS's private WHIP API after creator and ownership checks. The stream key stays on the server. Media travels to SRS over localhost UDP 18000, and SRS converts Opus audio to AAC for the existing HLS viewer. DELETE on the broadcast endpoint disconnects the publisher. Studio cleanup stops devices and closes the connection when leaving, stopping, or logging out.

Spring Boot handles JWT identities, role checks, stream metadata, SRS callbacks, chat persistence and STOMP delivery, notifications, MinIO video storage, and reports. Flyway creates tables in PostgreSQL. Redis holds short rate limit counters. MinIO is private to the Compose network. SRS accepts RTMP on host port 11935 and calls Spring to validate publish tokens and update stream status.
Stream removal uses SRS's internal client API to disconnect an active publisher.

## Main API routes

- POST /api/auth/register and /api/auth/login; GET and PUT /api/me
- GET /api/streams and /api/streams/{id}; GET /api/streams/{id}/chat
- GET and POST /api/creator/streams; PUT and DELETE /api/creator/streams/{id}; key and rotate-key subroutes
- POST /api/creator/streams/{id}/broadcast with application/sdp starts browser publishing; DELETE stops it.
- GET /api/videos and /api/videos/{id}; GET /api/videos/{id}/content
- GET and POST /api/creator/videos; PUT and DELETE /api/creator/videos/{id}
- GET /api/notifications; POST /api/notifications/{id}/read
- POST /api/reports and /api/admin/* for admin operations
- STOMP /ws: subscribe /topic/streams/{id}/chat and /user/queue/notifications; send /app/chat/{id}
- Chat validation and rate limit errors return privately on /user/queue/errors.

JWTs expire after 24 hours. Log out revokes the JWT in Redis for its remaining lifetime and removes the browser token. Each protected request rechecks revocation, account enabled status, and current role. HLS playback is public by design.
STOMP checks JWTs on connect and on each send or subscribe. Its broker uses /topic for public chat and /queue for resolved private user destinations. Disabling or demoting a creator rejects new ingest and disconnects active publishers.
