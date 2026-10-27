import { getToken } from "./api";

export function stopBrowserBroadcast(streamId: string) {
  return fetch("/api/creator/streams/" + streamId + "/broadcast", {
    method: "DELETE",
    headers: { Authorization: "Bearer " + getToken() },
    keepalive: true,
  });
}

export async function publishFromBrowser(
  streamId: string,
  media: MediaStream,
  signal: AbortSignal,
  onState: (state: RTCPeerConnectionState) => void,
): Promise<RTCPeerConnection> {
  const peer = new RTCPeerConnection({
    iceServers: [],
    bundlePolicy: "max-bundle",
  });
  let accepted = false;
  const abort = () => peer.close();
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (const track of media.getTracks()) {
      const sender = peer.addTrack(track, media);
      const transceiver = peer
        .getTransceivers()
        .find((t) => t.sender === sender);
      if (transceiver) {
        transceiver.direction = "sendonly";
        const codecs = RTCRtpSender.getCapabilities(track.kind)?.codecs || [];
        let preferred = codecs.filter(
          (c) =>
            c.mimeType.toLowerCase() ===
            (track.kind === "video" ? "video/h264" : "audio/opus"),
        );
        if (track.kind === "video") {
          preferred = preferred.filter(codec => codec.sdpFmtpLine?.includes("packetization-mode=1"))
            .sort((a, b) => Number(b.sdpFmtpLine?.includes("profile-level-id=42e01f")) - Number(a.sdpFmtpLine?.includes("profile-level-id=42e01f")));
        }
        if (track.kind === "video" && preferred.length === 0)
          throw new Error(
            "This browser cannot send H.264 video. Try a current Chrome, Edge, or Safari browser.",
          );
        if (preferred.length && transceiver.setCodecPreferences)
          transceiver.setCodecPreferences(preferred);
      }
    }
    await peer.setLocalDescription(await peer.createOffer());
    await new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException("Cancelled", "AbortError"));
        return;
      }
      if (peer.iceGatheringState === "complete") {
        resolve();
        return;
      }
      const done = () => {
        clearTimeout(timeout);
        peer.removeEventListener("icegatheringstatechange", check);
        signal.removeEventListener("abort", cancel);
      };
      const check = () => {
        if (peer.iceGatheringState === "complete") {
          done();
          resolve();
        }
      };
      const cancel = () => {
        done();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timeout = setTimeout(() => {
        done();
        reject(
          new Error(
            "Could not prepare the local video connection. Please retry.",
          ),
        );
      }, 10000);
      peer.addEventListener("icegatheringstatechange", check);
      signal.addEventListener("abort", cancel, { once: true });
    });
    const response = await fetch(
      "/api/creator/streams/" + streamId + "/broadcast",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + getToken(),
          "Content-Type": "application/sdp",
        },
        body: peer.localDescription?.sdp,
        signal,
      },
    );
    if (!response.ok) {
      let message = "Could not start the broadcast (" + response.status + ").";
      try {
        message = (await response.json()).error || message;
      } catch {
        /* HTTP error without JSON */
      }
      throw new Error(message);
    }
    accepted = true;
    const answer = await response.text();
    await peer.setRemoteDescription({ type: "answer", sdp: answer });
    await new Promise<void>((resolve, reject) => {
      const done = () => {
        clearTimeout(timeout);
        peer.removeEventListener("connectionstatechange", check);
        signal.removeEventListener("abort", cancel);
      };
      const check = () => {
        if (peer.connectionState === "connected") {
          done();
          resolve();
        } else if (["failed", "closed"].includes(peer.connectionState)) {
          done();
          reject(
            new Error(
              "The live connection could not be established. Please retry.",
            ),
          );
        }
      };
      const cancel = () => {
        done();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timeout = setTimeout(() => {
        done();
        reject(
          new Error(
            "The video connection timed out. Check that Docker Desktop is running, then retry.",
          ),
        );
      }, 20000);
      peer.addEventListener("connectionstatechange", check);
      signal.addEventListener("abort", cancel, { once: true });
      check();
    });
    peer.onconnectionstatechange = () => onState(peer.connectionState);
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    signal.removeEventListener("abort", abort);
    return peer;
  } catch (error) {
    signal.removeEventListener("abort", abort);
    peer.close();
    if (accepted) await stopBrowserBroadcast(streamId).catch(() => {});
    throw error;
  }
}
