/** Records the live WebGL view into a downloadable clip. Frames are copied
 *  in the same turn as the draw, because the drawing buffer is not preserved. */

export interface CanvasRecorder {
  mime: string;
  grab(source: HTMLCanvasElement): void;
  stop(): Promise<{ blob: Blob; mime: string; durationMs: number; poster: string }>;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function evenSize(source: HTMLCanvasElement): { width: number; height: number } {
  const long = Math.max(source.width, source.height, 2);
  const scale = long > 1280 ? 1280 / long : 1;
  return {
    width: Math.max(2, Math.round((source.width * scale) / 2) * 2),
    height: Math.max(2, Math.round((source.height * scale) / 2) * 2),
  };
}

export function startCanvasRecorder(source: HTMLCanvasElement, caption: string): CanvasRecorder | null {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") return null;
  const mime = pickRecorderMime();
  if (!mime) return null;
  const canvas = document.createElement("canvas");
  const size = evenSize(source);
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  let stream: MediaStream;
  try {
    stream = canvas.captureStream(30);
  } catch {
    return null;
  }
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 2_500_000,
    });
  } catch {
    for (const track of stream.getTracks()) track.stop();
    return null;
  }
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const started = performance.now();
  let poster = "";
  recorder.start(200);
  return {
    mime: recorder.mimeType || mime || "video/webm",
    grab(frame) {
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(15,23,42,0.62)";
      ctx.fillRect(0, canvas.height - 58, canvas.width, 58);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 26px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(caption, 22, canvas.height - 22);
      if (!poster) poster = canvas.toDataURL("image/jpeg", 0.72);
    },
    stop() {
      return new Promise((resolve, reject) => {
        const finish = () => {
          const type = recorder.mimeType || mime || "video/webm";
          const blob = new Blob(chunks, { type });
          for (const track of stream.getTracks()) track.stop();
          resolve({ blob, mime: type, durationMs: performance.now() - started, poster });
        };
        recorder.onstop = finish;
        recorder.onerror = () => reject(new Error("record"));
        if (recorder.state === "inactive") finish();
        else recorder.stop();
      });
    },
  };
}
