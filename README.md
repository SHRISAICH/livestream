# StrataLive — local application

StrataLive runs on this Mac with React/Vite, Spring Boot on Java 21, PostgreSQL, Redis, MinIO, SRS, and Nginx.

## Open the running app

[http://localhost:18080](http://localhost:18080)

All six services are managed by the separate **stratalive-local** Compose project. The website, WebRTC media (UDP 18000), and optional RTMP port bind only to localhost. PostgreSQL, Redis, MinIO, and the backend have no published host ports.

## Start or restart

From the project directory:

```sh
cd /Users/shribhagwansaich/Desktop/project
docker compose up -d --build
docker compose ps
```

Docker Desktop must be running. Java, Maven, and Node are supplied by the build containers, so they are not needed on the host for normal startup.

For a fresh copy only, create the configuration before the first startup:

```sh
test -f .env || cp .env.example .env
```

Change the example passwords and JWT secret before initializing a fresh database. The current Mac already has an untracked .env and initialized data volumes: preserve that file. Changing environment passwords later does not reset credentials stored in PostgreSQL or MinIO.

## Sign in and try each feature

1. Register on the website to create a VIEWER account.
2. For administration, use ADMIN_EMAIL and ADMIN_PASSWORD from the local .env. To display these on your own terminal:
   ```sh
   rg '^ADMIN_' .env
   ```
3. In Admin, search for your registered account and set its role to CREATOR. Sign in as that account.
4. In Creator studio, create a stream with a title, description, and optional local scheduled time. Its browser studio opens automatically. For an existing stream, click **Go live**.
5. Click **Enable camera & microphone** and allow both permissions in your browser. Check the private preview, then click **Go Live**. Your browser sends camera video and microphone audio directly to the local server; no separate broadcasting application is needed.
6. Use **Mute microphone**, **Turn camera off**, and **Stop Live** in the studio. Open the viewer page in another tab to watch. It switches to live automatically and retries while the first HLS segments are prepared. Use the viewer player's sound control to unmute audio, and sign in to chat.
7. In Creator studio → Videos, upload an MP4 or WebM (up to 500 MB). Uploads start private. Edit metadata, publish/unpublish, view, or delete your videos.
8. Stream lifecycle notifications arrive live and remain in Notifications. Mark read persists the read state.
9. Report a stream or video from its detail page. Admin can remove a stream, unpublish a reported video, and resolve the report. Removing a live stream disconnects its publisher.
10. Use the header logout icon to revoke the JWT and leave the account.

Disabling or demoting a creator stops their active publishers and prevents subsequent ingest. Rotating a stream key also disconnects its existing publisher.

For browser broadcasting, open localhost on this same Mac in a current Chrome, Edge, or Safari browser. The browser needs camera and microphone access; macOS may also ask for permission. If access is blocked, allow it in the browser's site settings and macOS Privacy & Security settings. Camera capture requires localhost or HTTPS. Advanced encoder keys remain available under each stream's Advanced menu.

## Inspect and stop safely

```sh
docker compose logs -f backend
docker compose logs -f srs
docker compose down
```

The stop command affects only this Compose project and preserves its named data volumes. Restart with docker compose up -d. Do not add --volumes unless you intentionally want to erase this project's data.

## Run tests

Run backend and integration commands from the project root:

```sh
docker run --rm -v "$PWD/backend:/app" -v stratalive_m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-21 mvn test
node tests/integration.mjs
node tests/rtmp.mjs
node tests/moderation.mjs
```

The streaming scripts use jrottenberg/ffmpeg:latest through Docker; that image is already cached on this Mac. The integration suite creates local test accounts and media. Passing runs hide their streams and make their videos private. Repeating tests rapidly can reach the normal 10-login-per-15-minute rate limit.

Browser WebRTC video/audio protocol test:

```sh
cd tests
npm ci
npm run webrtc
```

This test generates synthetic camera video and microphone audio. It verifies authenticated signaling, encrypted WebRTC media, HLS video/audio, and Stop Live without accessing physical devices.

Frontend:

```sh
cd frontend
npm ci
npm run lint
npm test
npm run build
npm audit
```

For frontend development, start the Compose services, then run `npm run dev` from `frontend/`. The Vite server proxies API, WebSocket, and HLS requests through `http://127.0.0.1:18080`.

See [docs/testing.md](docs/testing.md) for the verified flows and limits.

## Local development limits

- This app has not been prepared for public deployment.
- Uploaded videos are not transcoded. Use browser-compatible H.264 MP4 or WebM codecs.
- Private video playback downloads the authorized file into the browser before playing. Public playback uses HTTP ranges directly.
- The first startup seeds the admin account. Changing ADMIN_PASSWORD later does not reset its stored password.
- Test records remain in the local database for inspection; platform statistics count actual stored records.
# stratalive
