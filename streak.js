"use strict";

const streakFloor = 50n;
const staminaCap = 300n;
const streakMilestones = [
  { days: 7, minimum: 500n, bonus: 150n },
  { days: 14, minimum: 1100n, bonus: 350n },
  { days: 30, minimum: 2400n, bonus: 800n }
];

function streakLedger() {
  return { xp: 0n, credits: new Map(), days: new Map(), streak: 0, shields: 0,
    recentXp: [], vacationStart: null, vacationThrough: null, restBoosts: 0 };
}

function settleStreakDay(ledger, entry, day, through) {
  if (entry.status !== "open") return;
  if (entry.boost && entry.earned > 0n) ledger.restBoosts--;
  if (entry.earned < streakFloor) {
    if (day === through || !ledger.streak) return;
    if (ledger.shields > 0) {
      ledger.shields--;
      entry.status = "freeze";
    } else {
      ledger.streak = 0;
      ledger.recentXp = [];
      entry.status = "reset";
    }
    return;
  }

  entry.status = "qualified";
  ledger.streak++;
  ledger.recentXp.push(entry.earned);
  if (ledger.recentXp.length > 30) ledger.recentXp.shift();
  for (const milestone of streakMilestones) {
    const reached = milestone.days === 7 ? ledger.streak % 7 === 0 : ledger.streak === milestone.days;
    if (!reached || ledger.recentXp.slice(-milestone.days).reduce((sum, xp) => sum + xp, 0n) < milestone.minimum) continue;
    entry.bonus += milestone.bonus;
    if (milestone.days === 7) ledger.shields = Math.min(2, ledger.shields + 1);
    if (milestone.days === 30) {
      ledger.vacationStart = moveMonth(day.slice(0, 8) + "01", 1);
      ledger.vacationThrough = offsetDate(ledger.vacationStart, 2);
      ledger.restBoosts = 2;
    }
  }
}

function buildStreaks(skills, start, through) {
  const ledgers = new Map(skills.map((skill) => [skill.id, streakLedger()]));
  const byDay = new Map();
  const legacyByDay = new Map();
  const stamina = new Map();
  let exhaustedDay = null;

  for (const skill of skills) {
    const ledger = ledgers.get(skill.id);
    for (const task of skill.tasks) {
      const credits = new Map();
      ledger.credits.set(task.id, credits);
      for (const [day, points] of Object.entries(task.results)) {
        const amount = xpHundredths(points);
        const legacy = task.legacyXpDays?.includes(day);
        if (day < start || legacy) {
          ledger.xp += amount;
          credits.set(day, amount);
          if (legacy && day >= start && day <= through) {
            legacyByDay.set(day, (legacyByDay.get(day) ?? 0n) + amount);
          }
        } else if (day <= through) {
          if (!byDay.has(day)) byDay.set(day, []);
          byDay.get(day).push({ skillId: skill.id, taskId: task.id, amount,
            time: task.completedAt?.[day] ?? "", exhausted: task.exhaustedOn?.includes(day) });
        }
      }
    }
  }

  const datedRecords = [...new Set([...byDay.keys(), ...legacyByDay.keys()])].sort();
  let recordIndex = 0;
  for (let day = start; day <= through; day = offsetDate(day, 1)) {
    while (recordIndex < datedRecords.length && datedRecords[recordIndex] < day) recordIndex++;
    if (day < through && day !== exhaustedDay && ![...ledgers.values()].some((ledger) =>
      ledger.streak || (ledger.vacationThrough && ledger.vacationThrough >= day))) {
      day = datedRecords[recordIndex] ?? through;
    }
    const recovery = day === exhaustedDay;
    const entries = new Map();
    for (const [id, ledger] of ledgers) {
      const vacation = ledger.vacationStart && day >= ledger.vacationStart && day <= ledger.vacationThrough;
      entries.set(id, { earned: 0n, bonus: 0n, credits: new Map(),
        status: vacation ? "vacation" : recovery ? "recovery" : "open",
        boost: !vacation && !recovery && ledger.restBoosts > 0 && day > ledger.vacationThrough });
    }

    const legacy = legacyByDay.get(day) ?? 0n;
    let spent = legacy < staminaCap ? legacy : staminaCap;
    let effort = 0n;
    let reported = false;
    const attempts = byDay.get(day) ?? [];
    attempts.sort((a, b) => a.time.localeCompare(b.time));
    for (const attempt of attempts) {
      const entry = entries.get(attempt.skillId);
      if (entry.status !== "open") continue;
      effort += attempt.amount;
      reported ||= Boolean(attempt.exhausted);
      const remaining = staminaCap - spent;
      if (attempt.amount > remaining) continue;
      const boosted = entry.boost ? attempt.amount * 2n : attempt.amount;
      const credit = boosted < remaining ? boosted : remaining;
      entry.credits.set(attempt.taskId, credit);
      entry.earned += credit;
      spent += credit;
    }
    if (reported && effort >= staminaCap) exhaustedDay = offsetDate(day, 1);
    stamina.set(day, spent);

    for (const [id, ledger] of ledgers) {
      const entry = entries.get(id);
      settleStreakDay(ledger, entry, day, through);
      for (const [taskId, xp] of entry.credits) ledger.credits.get(taskId).set(day, xp);
      ledger.xp += entry.earned + entry.bonus;
      ledger.days.set(day, entry);
    }
  }

  return { ledgers, stamina, exhaustedDay };
}

function creditedXp(ledger, task, day) {
  return ledger.credits.get(task.id)?.get(day) ?? 0n;
}
