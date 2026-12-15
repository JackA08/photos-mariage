"use strict";

const assert = require("node:assert/strict");
const { guestLevels, photosPerGuest } = require("./upload-load-fixtures.cjs");
const { round } = require("./upload-load-client.cjs");

const prolongedVolumes = Object.freeze([4000, 10000, 20000]);
const tickMinutes = 5;

function plan(guestCount) {
  assert.ok(guestLevels.includes(guestCount), "Palier inconnu.");
  return { guests: guestCount, perGuest: photosPerGuest, photos: guestCount * photosPerGuest,
    simultaneousPerGuest: 1, durationLimitSeconds: 600, maxOriginalBytesPerPhoto: 10_000_000 };
}

function prolonged(photos, workerPerMinute = 10, backupPerMinute = 120) {
  assert.ok(prolongedVolumes.includes(photos), "Volume prolongé inconnu.");
  assert.ok([workerPerMinute, backupPerMinute].every((rate) => Number.isFinite(rate) && rate >= 1 && rate <= 500));
  // Distribute 50% of originals in a 90-minute event burst and the rest over a total of 34 hours.
  const ticks = 34 * 60 / tickMinutes;
  const burstTicks = 90 / tickMinutes;
  const initialPeak = Math.floor(photos / 2);
  const cumulative = (tick) => tick <= burstTicks ? Math.floor(initialPeak * tick / burstTicks)
    : initialPeak + Math.floor((photos - initialPeak) * (tick - burstTicks) / (ticks - burstTicks));
  function queue(rate) {
    const capacity = Math.floor(rate * tickMinutes);
    let waiting = 0;
    let peak = 0;
    let arrivalPeak = 0;
    for (let tick = 1; tick <= ticks; tick++) {
      const arrivals = cumulative(tick) - cumulative(tick - 1);
      arrivalPeak = Math.max(arrivalPeak, arrivals);
      waiting += arrivals;
      peak = Math.max(peak, waiting);
      waiting = Math.max(0, waiting - capacity);
    }
    const burst = Math.ceil(initialPeak / burstTicks);
    const postBurst = Math.ceil((photos - initialPeak) / (ticks - burstTicks));
    const burstBacklog = Math.max(0, initialPeak - burstTicks * capacity);
    return { capacityPerTick: capacity, peakPending: peak, peakArrivalsPerTick: arrivalPeak,
      maxModeledWaitMinutes: Math.ceil(peak / capacity) * tickMinutes,
      estimatedMinutesToClearBurstWithContinuedArrivals: burstBacklog === 0 || burst <= capacity ? 0
        : capacity <= postBurst ? null : Math.ceil(burstBacklog / (capacity - postBurst)) * tickMinutes,
      remainingAt34h: waiting, catchupAfter34hMinutes: Math.ceil(waiting / capacity) * tickMinutes };
  }

  return { photos, launchEveryMinutes: tickMinutes, uploadWindowHours: 34, burstMinutes: 90,
    assumedWorkerPerMinute: workerPerMinute, assumedBackupPerMinute: backupPerMinute,
    // These are accumulated photo volumes, independent from the number of people simultaneously sending.
    worker: queue(workerPerMinute), backup: queue(backupPerMinute),
    gigabytes: { originals: round(photos * 4 / 1000), derivatives: round(photos * .67 / 1000),
      secondary: round(photos * 4 / 1000), peakIncludingWholeStage: round(photos * 12.67 / 1000) } };
}

module.exports = { plan, prolonged, prolongedVolumes };
