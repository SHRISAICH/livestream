import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishFromBrowser } from "./browserBroadcast";

class Peer extends EventTarget {
  static instances: Peer[] = [];
  static failAnswer = false;
  iceGatheringState = "complete";
  connectionState = "connected";
  localDescription: { sdp: string } | null = null;
  closed = false;
  onconnectionstatechange: (() => void) | null = null;
  constructor() {
    super();
    Peer.instances.push(this);
  }
  addTrack() {
    return {};
  }
  getTransceivers() {
    return [];
  }
  async createOffer() {
    return { type: "offer", sdp: "v=0\r\nm=video\r\nm=audio\r\n" };
  }
  async setLocalDescription(offer: { sdp: string }) {
    this.localDescription = offer;
  }
  async setRemoteDescription() {
    if (Peer.failAnswer) throw new Error("Invalid answer");
  }
  close() {
    this.closed = true;
  }
}

describe("browser broadcasting connection lifecycle", () => {
  const media = {
    getTracks: () => [{ kind: "video" }, { kind: "audio" }],
  } as unknown as MediaStream;
  beforeEach(() => {
    vi.unstubAllGlobals();
    Peer.instances = [];
    Peer.failAnswer = false;
    vi.stubGlobal("RTCPeerConnection", Peer);
    vi.stubGlobal("localStorage", { getItem: () => "creator-jwt" });
  });

  it("sends authenticated SDP and returns a connected peer", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response("v=0\r\n", { status: 201 }));
    vi.stubGlobal("fetch", request);
    const peer = await publishFromBrowser(
      "stream-id",
      media,
      new AbortController().signal,
      vi.fn(),
    );
    expect(request).toHaveBeenCalledWith(
      "/api/creator/streams/stream-id/broadcast",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer creator-jwt",
          "Content-Type": "application/sdp",
        },
      }),
    );
    expect(Peer.instances[0].closed).toBe(false);
    peer.close();
  });

  it("does not stop an existing broadcast when a new start is rejected", async () => {
    const request = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Already live" }), {
        status: 409,
      }),
    );
    vi.stubGlobal("fetch", request);
    await expect(
      publishFromBrowser(
        "stream-id",
        media,
        new AbortController().signal,
        vi.fn(),
      ),
    ).rejects.toThrow("Already live");
    expect(Peer.instances[0].closed).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("closes the peer and stops an accepted session if negotiation fails", async () => {
    Peer.failAnswer = true;
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response("v=0\r\n", { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", request);
    await expect(
      publishFromBrowser(
        "stream-id",
        media,
        new AbortController().signal,
        vi.fn(),
      ),
    ).rejects.toThrow("Invalid answer");
    expect(Peer.instances[0].closed).toBe(true);
    expect(request).toHaveBeenLastCalledWith(
      "/api/creator/streams/stream-id/broadcast",
      expect.objectContaining({ method: "DELETE", keepalive: true }),
    );
  });
});
