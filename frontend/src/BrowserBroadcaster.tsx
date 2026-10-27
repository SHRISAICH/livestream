import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Mic, MicOff, Radio, Square, X } from "lucide-react";
import { publishFromBrowser, stopBrowserBroadcast } from "./browserBroadcast";

type Props = {
  stream: { id: string; title: string };
  onClose: () => void;
  onStateChange: (busy: boolean) => void;
};

export default function BrowserBroadcaster({
  stream,
  onClose,
  onStateChange,
}: Props) {
  const [phase, setPhase] = useState<
    "idle" | "preview" | "connecting" | "live" | "stopping"
  >("idle");
  const [error, setError] = useState("");
  const [acquiring, setAcquiring] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const media = useRef<MediaStream | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const operation = useRef<AbortController | null>(null);
  const pendingStart = useRef<Promise<RTCPeerConnection> | null>(null);
  const active = useRef(false);
  const mounted = useRef(true);
  const deviceRequest = useRef(0);
  const stateCallback = useRef(onStateChange);
  stateCallback.current = onStateChange;

  useEffect(() => {
    mounted.current = true;
    const beforeLogout = (event: Event) => {
      if (media.current || pendingStart.current || active.current)
        (event as CustomEvent<Promise<void>[]>).detail.push(stop());
    };
    window.addEventListener("stratalive:before-logout", beforeLogout);
    const pageHide = () => { void stop(); };
    window.addEventListener("pagehide", pageHide);
    return () => {
      window.removeEventListener("stratalive:before-logout", beforeLogout);
      window.removeEventListener("pagehide", pageHide);
      mounted.current = false;
      deviceRequest.current++;
      operation.current?.abort();
      peer.current?.close();
      media.current?.getTracks().forEach((track) => track.stop());
      if (active.current) void stopBrowserBroadcast(stream.id).catch(() => {});
      stateCallback.current(false);
    };
  }, [stream.id]);

  async function enableDevices() {
    setError("");
    setAcquiring(true);
    const request = ++deviceRequest.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Camera access requires a supported browser on localhost or HTTPS.",
        );
      const captured = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mounted.current || request !== deviceRequest.current) {
        captured.getTracks().forEach((track) => track.stop());
        return;
      }
      media.current = captured;
      if (video.current) video.current.srcObject = captured;
      captured.getTracks().forEach((track) => {
        track.onended = () => {
          if (mounted.current) {
            void stop();
            setError(
              "A camera or microphone disconnected. Enable your devices again to continue.",
            );
          }
        };
      });
      setMicOn(true);
      setCameraOn(true);
      setPhase("preview");
    } catch (e) {
      if (!mounted.current || request !== deviceRequest.current) return;
      const name = e instanceof DOMException ? e.name : "";
      setError(
        name === "NotAllowedError"
          ? "Camera or microphone access was blocked. Allow both in your browser's site settings, then retry."
          : name === "NotFoundError"
            ? "No camera or microphone was found. Connect both devices, then retry."
            : name === "NotReadableError"
              ? "Your camera or microphone is busy. Close any other app using it, then retry."
              : (e as Error).message,
      );
    } finally {
      if (mounted.current && request === deviceRequest.current)
        setAcquiring(false);
    }
  }

  async function goLive() {
    if (!media.current) return;
    setError("");
    setPhase("connecting");
    stateCallback.current(true);
    operation.current = new AbortController();
    try {
      pendingStart.current = publishFromBrowser(
        stream.id,
        media.current,
        operation.current.signal,
        (state) => {
          if (state === "failed") {
            void stop();
            setError(
              "The live connection was lost. Enable your devices and try again.",
            );
          }
        },
      );
      const connection = await pendingStart.current;
      pendingStart.current = null;
      if (!mounted.current) {
        connection.close();
        void stopBrowserBroadcast(stream.id);
        return;
      }
      peer.current = connection;
      active.current = true;
      setPhase("live");
    } catch (e) {
      pendingStart.current = null;
      if (!mounted.current) return;
      setPhase(media.current ? "preview" : "idle");
      stateCallback.current(false);
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
  }

  async function stop() {
    const wasActive = active.current || !!peer.current;
    active.current = false;
    operation.current?.abort();
    peer.current?.close();
    peer.current = null;
    media.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    media.current = null;
    if (video.current) video.current.srcObject = null;
    setPhase("stopping");
    try {
      if (pendingStart.current) await pendingStart.current.catch(() => {});
      if (wasActive) {
        const result = await stopBrowserBroadcast(stream.id);
        if (!result.ok)
          throw new Error(
            "Your devices are off, but the server could not confirm the stop. Refresh the stream status.",
          );
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) {
        setPhase("idle");
        stateCallback.current(false);
      }
    }
  }

  function toggle(kind: "audio" | "video") {
    const tracks =
      kind === "audio"
        ? media.current?.getAudioTracks()
        : media.current?.getVideoTracks();
    const next = kind === "audio" ? !micOn : !cameraOn;
    tracks?.forEach((track) => {
      track.enabled = next;
    });
    if (kind === "audio") setMicOn(next);
    else setCameraOn(next);
  }

  const busy =
    phase === "connecting" || phase === "live" || phase === "stopping";
  return (
    <section
      className="panel browserStudio"
      aria-label="Browser broadcast studio"
    >
      <div className="broadcastHead">
        <div>
          <div className="eyebrow">BROADCAST FROM YOUR BROWSER</div>
          <h2>{stream.title}</h2>
        </div>
        <button
          className="iconButton"
          title="Close broadcast studio"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="muted" aria-live="polite">
        {phase === "live"
          ? "You are live. Viewers can watch and listen on your stream page."
          : phase === "connecting"
            ? "Connecting your camera and microphone…"
            : phase === "preview"
              ? "This preview is private. Choose Go Live when you are ready."
              : phase === "stopping"
                ? "Stopping the broadcast…"
                : acquiring
                  ? "Allow camera and microphone in your browser's permission prompt to prepare your preview."
                  : "Your devices stay off until you enable them."}
      </p>
      <div className="broadcastControls">
        {phase === "idle" && (
          <button
            className="button"
            onClick={enableDevices}
            disabled={acquiring}
          >
            {acquiring ? "Opening devices…" : "Enable camera & microphone"}
          </button>
        )}
        {acquiring && (
          <button
            className="deviceButton"
            onClick={() => {
              deviceRequest.current++;
              setAcquiring(false);
            }}
          >
            Cancel camera request
          </button>
        )}
        {(phase === "preview" || phase === "live") && (
          <>
            <button
              className="deviceButton"
              onClick={() => toggle("audio")}
              aria-pressed={!micOn}
            >
              {micOn ? <Mic size={18} /> : <MicOff size={18} />}{" "}
              {micOn ? "Mute microphone" : "Unmute microphone"}
            </button>
            <button
              className="deviceButton"
              onClick={() => toggle("video")}
              aria-pressed={!cameraOn}
            >
              {cameraOn ? <Camera size={18} /> : <CameraOff size={18} />}{" "}
              {cameraOn ? "Turn camera off" : "Turn camera on"}
            </button>
          </>
        )}
        {phase === "preview" && (
          <>
            <button className="button" onClick={goLive}>
              <Radio size={18} /> Go Live
            </button>
            <button className="deviceButton" onClick={() => void stop()}>
              Turn devices off
            </button>
          </>
        )}
        {phase === "connecting" && (
          <button className="button" disabled>
            Connecting…
          </button>
        )}
        {phase === "live" && (
          <button className="button stopLive" onClick={() => void stop()}>
            <Square size={16} /> Stop Live
          </button>
        )}
        <a
          className="textButton"
          href={"/streams/" + stream.id}
          target="_blank"
          rel="noreferrer"
        >
          Open viewer page ↗
        </a>
      </div>
      <div className="broadcastPreview">
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          aria-label="Your camera preview"
        />
        {phase === "idle" && (
          <div className="previewPlaceholder">
            <Camera size={42} />
            <h3>Ready when you are</h3>
            <p>Enable your camera and microphone to see a private preview.</p>
          </div>
        )}
        {phase === "live" && (
          <span className="badge live broadcastBadge">
            <span className="dot" /> LIVE
          </span>
        )}
      </div>
      <small className="muted">
        Your preview is muted to prevent echo. Viewers use their player's sound
        control to listen. Leaving this studio stops your camera and broadcast.
      </small>
    </section>
  );
}
