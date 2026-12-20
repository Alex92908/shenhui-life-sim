import { AnimationClip } from "three";

/**
 * Match the actual repeated stride in the stock Mixamo walk. The source
 * includes extra frames past the matching phase. The run ends just before
 * that phase, so give its last pose time to interpolate back to the first.
 */
export function closeMixamoCycle(clip: AnimationClip, state: "walk" | "run"): AnimationClip {
  const isWalk = state === "walk";
  const start = isWalk ? 0.05 : 0;
  const end = isWalk ? 1.0666666667 : clip.duration;
  const duration = end - start + (isWalk ? 0 : 4 / 60);
  if (end > clip.duration || start >= end) return clip;

  return new AnimationClip(clip.name, duration, clip.tracks.map((track) => {
    const width = track.getValueSize();
    const sample = track.createInterpolant();
    const first = Array.from(sample.evaluate(start) as Float32Array);
    const times = [0];
    const values = [...first];
    for (let i = 0; i < track.times.length; i++) {
      const time = track.times[i]!;
      if (time <= start + 1e-6 || time > end + 1e-6 || (isWalk && time >= end - 1e-6)) continue;
      times.push(time - start);
      for (let j = 0; j < width; j++) values.push(track.values[i * width + j]!);
    }
    times.push(duration);
    values.push(...first);
    const closed = track.clone();
    closed.times = new Float32Array(times);
    closed.values = new Float32Array(values);
    return closed;
  }));
}
