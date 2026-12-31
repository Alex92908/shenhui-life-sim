// Distances are cumulative 3D curve lengths, the same metric as CurvePath.getPoint.
export function createRailSchedule(lengths: readonly number[], stops: readonly number[], movingSeconds: number) {
  const total = lengths.at(-1) ?? 0;
  const fractions = [0];
  for (const i of stops) {
    const fraction = (lengths[i-1] ?? 0)/total;
    if (fraction > fractions.at(-1)! && fraction < 1) fractions.push(fraction);
  }
  fractions.push(1);
  const dwell = 14;
  const legs = fractions.slice(1).map((end,i) => {
    const start = fractions[i]!;
    return {start,end,departure:start*movingSeconds+i*dwell,arrival:end*movingSeconds+i*dwell};
  });
  return {
    duration: movingSeconds + (legs.length-1)*dwell,
    sample(seconds: number) {
      for (let i=0; i<legs.length; i++) {
        const {departure,arrival,start,end} = legs[i]!;
        if (seconds < arrival) {
          const t = Math.max(0,(seconds-departure)/(arrival-departure));
          const ramp = .18;
          const run = t < ramp ? t*t/(2*ramp) : t > 1-ramp ?
            1-ramp-(1-t)*(1-t)/(2*ramp) : t-ramp/2;
          return {at:start+(end-start)*run/(1-ramp),stopTime:i ? dwell : undefined,stopping:false};
        }
        if (i+1 < legs.length && seconds < arrival+dwell) {
          return {at:end,stopTime:seconds-arrival,stopping:true};
        }
      }
      return {at:1,stopTime:undefined,stopping:false};
    },
  };
}
/** Match the exact 3D curve parameter used by the train. A smoothed height
 * can cross a threshold well before or after a surveyed portal node. */
export function railInTunnel(lengths: readonly number[], cover: string | undefined, at: number, y: number) {
  if (!cover || cover.length!==lengths.length) return y < -2;
  const station=at*lengths[lengths.length-1]!;
  let lo=0,hi=lengths.length-1;
  while (lo<hi) {
    const mid=(lo+hi)>>1;
    if (lengths[mid]!<=station) lo=mid+1;
    else hi=mid;
  }
  return cover[lo]==="?" ? y < -2 : cover[lo]==="U";
}

