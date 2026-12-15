"use strict";

const { round } = require("./upload-load-client.cjs");
const { guestLevels } = require("./upload-load-fixtures.cjs");
const { prolongedVolumes, plan } = require("./upload-load-capacity.cjs");

const prices = {
  sqlCpuHour: .13572, sqlGbHour: .000272, cpuSecond: .00001, ramGbSecond: .000002,
  assumedObjectGbMonth: .02, assumedEgressGb: .02, tax: 1.20
};

function cost({ photos, originalMb, hours, averageSqlCpu, jobStarts, egressGb, retainedBackupDays, ancillary }) {
  const price = (cpu, ram, seconds) => (cpu * prices.cpuSecond + ram * prices.ramGbSecond) * seconds;
  const originals = photos * originalMb / 1000;
  const derivatives = photos * .67 / 1000;
  const peakObjects = originals * 3 + derivatives;
  const sqlCpu = hours * averageSqlCpu * prices.sqlCpuHour;
  const sqlStorage = hours * (.50 + photos * .00008) * prices.sqlGbHour;
  const emptyJobs = price(1.12, 2, jobStarts * 2) + price(.56, 1, jobStarts * 2);
  const derivation = price(1.12, 2, photos * 1.7);
  const backup = price(.56, 1, photos * .40);
  const api = price(.5, 1, 1800 + photos * 2);
  const s3Days = peakObjects * prices.assumedObjectGbMonth * hours / 730 +
    originals * prices.assumedObjectGbMonth * Math.max(0, retainedBackupDays * 24 - hours) / 730;
  const transfer = egressGb * prices.assumedEgressGb;
  const items = { sqlCpu, sqlStorage, emptyJobs, derivation, backup, api, s3Days, transfer, ancillary };
  const total = Object.values(items).reduce((sum, amount) => sum + amount, 0);
  return { photos, hours, averageSqlCpu, jobStartsPerJob: jobStarts, peakObjectsGb: round(peakObjects), egressGb,
    ht: round(total), ttc: round(total * prices.tax),
    linesHT: Object.fromEntries(Object.entries(items).map(([name, value]) => [name, Number(value.toFixed(5))])) };
}

function budget() {
  const reportedSpent = 1.43;
  const reservedRehearsal = 2;
  const event = prolongedVolumes.flatMap((photos) => [.25, .50, 1].map((averageSqlCpu) => {
    const estimate = cost({ photos, originalMb: 4, hours: 108, averageSqlCpu, jobStarts: 1296,
      egressGb: 8 + photos * .004, retainedBackupDays: 30, ancillary: .60 });
    return { ...estimate, includingReportedAndReservedTTC: round(estimate.ttc + reportedSpent + reservedRehearsal) };
  }));
  const rehearsal = guestLevels.map((guests) => {
    const { photos } = plan(guests);
    const hours = guests <= 25 ? 1 : guests <= 100 ? 2 : 3;
    return { guests, ...cost({ photos, originalMb: 4.75, hours, averageSqlCpu: .50, jobStarts: 2,
      egressGb: 1, retainedBackupDays: 0, ancillary: .03 }) };
  });
  return { prices, reportedSpentTTC: reportedSpent, reservedRehearsalTTC: reservedRehearsal, event, rehearsal };
}

if (require.main === module) console.log(JSON.stringify(budget(), null, 2));
module.exports = { budget };
