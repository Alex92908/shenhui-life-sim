import { createHash, randomUUID } from "node:crypto";
import WebSocket from "ws";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "130.0.2849.68";
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_OFFSET_SEC = 11644473600;
const EDGE_WS_BASE = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";

export const ALLOWED_NEURAL_VOICES = new Set([
  "zh-CN-XiaoxiaoNeural",
  "zh-CN-YunxiNeural",
  "zh-CN-XiaoyiNeural",
  "zh-CN-YunjianNeural",
  "zh-HK-HiuGaaiNeural",
  "zh-HK-WanLungNeural",
]);

const DEFAULT_VOICE = "zh-CN-XiaoxiaoNeural";
const MAX_TEXT_LEN = 320;
const MAX_CACHE_ENTRIES = 128;

const mp3Cache = new Map<string, Buffer>();

function computeSecMsGec(): string {
  // Windows filetime ticks (100ns intervals since 1601-01-01) rounded down to 5 minutes
  let ticks = Math.floor(Date.now() / 1000) + WIN_EPOCH_OFFSET_SEC;
  ticks -= ticks % 300;
  const ticks100ns = BigInt(ticks) * 10_000_000n;
  return createHash("sha256")
    .update(`${ticks100ns.toString()}${TRUSTED_CLIENT_TOKEN}`, "ascii")
    .digest("hex")
    .toUpperCase();
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getCached(key: string): Buffer | null {
  const hit = mp3Cache.get(key);
  if (!hit) return null;
  mp3Cache.delete(key);
  mp3Cache.set(key, hit);
  return hit;
}

function setCached(key: string, buf: Buffer): void {
  if (mp3Cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = mp3Cache.keys().next().value;
    if (oldest !== undefined) mp3Cache.delete(oldest);
  }
  mp3Cache.set(key, buf);
}

/**
 * Synthesize natural human-grade Mandarin/Cantonese MP3 via Microsoft Edge Neural TTS.
 * Pure Node.js + ws, zero external binaries, with LRU caching and hard timeout.
 */
export async function synthesizeNeuralTts(
  rawText: string,
  requestedVoice?: string,
  ratePercent = 0,
): Promise<Buffer> {
  const text = rawText.replace(/[\r\n\t]+/g, " ").trim().slice(0, MAX_TEXT_LEN);
  if (!text) throw new Error("empty text");

  const voice = requestedVoice && ALLOWED_NEURAL_VOICES.has(requestedVoice)
    ? requestedVoice
    : DEFAULT_VOICE;
  const clampedRate = Math.max(-25, Math.min(35, Math.round(ratePercent)));
  const rateStr = `${clampedRate >= 0 ? "+" : ""}${clampedRate}%`;

  const cacheKey = `${voice}|${rateStr}|${text}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const connId = randomUUID().replace(/-/g, "");
  const secMsGec = computeSecMsGec();
  const wsUrl =
    `${EDGE_WS_BASE}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connId}`;

  const mp3 = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore close error
      }
      if (err) {
        reject(err);
      } else if (chunks.length === 0) {
        reject(new Error("empty neural audio stream"));
      } else {
        resolve(Buffer.concat(chunks));
      }
    };

    const ws = new WebSocket(wsUrl, {
      headers: {
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "Accept-Encoding": "gzip, deflate, br",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "User-Agent":
          `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ` +
          `(KHTML, like Gecko) Chrome/${CHROMIUM_FULL_VERSION} Safari/537.36 Edg/${CHROMIUM_FULL_VERSION}`,
      },
      handshakeTimeout: 3500,
    });

    const timer = setTimeout(() => finish(new Error("neural tts timeout")), 4500);

    ws.on("open", () => {
      const now = new Date().toUTCString();
      const configMsg =
        `X-Timestamp:${now}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
                outputFormat: "audio-24khz-48kbitrate-mono-mp3",
              },
            },
          },
        });
      ws.send(configMsg);

      const reqId = randomUUID().replace(/-/g, "");
      const lang = voice.startsWith("zh-HK") ? "zh-HK" : "zh-CN";
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'>` +
        `<prosody pitch='+0Hz' rate='${rateStr}' volume='+0%'>${escapeXml(text)}</prosody>` +
        `</voice></speak>`;
      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${now}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMsg);
    });

    ws.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.length < 2) return;
        const headerLen = buf.readUInt16BE(0);
        const audioStart = 2 + headerLen;
        if (audioStart < buf.length) {
          const headerText = buf.subarray(2, audioStart).toString("utf8");
          if (headerText.includes("Path:audio")) {
            chunks.push(buf.subarray(audioStart));
          }
        }
      } else {
        const msg = data.toString("utf8");
        if (msg.includes("Path:turn.end")) {
          finish();
        }
      }
    });

    ws.on("error", (err) => finish(err instanceof Error ? err : new Error(String(err))));
    ws.on("close", () => {
      if (!settled) {
        if (chunks.length > 0) finish();
        else finish(new Error("neural tts socket closed early"));
      }
    });
  });

  setCached(cacheKey, mp3);
  return mp3;
}
