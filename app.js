"use strict";

const storageKey = "mow-progress-v1";
const backupFormat = "mow-progress";
const backupVersion = 1;
const appVersion = document.currentScript?.src ? new URL(document.currentScript.src).searchParams.get("v") ?? "local" : "local";
const number = new Intl.NumberFormat("vi-VN");
const xpPattern = "[0-9]+([.,][0-9]{1,2})?";
const xpInputPattern = new RegExp("^" + xpPattern + "$");
const ranks = [
  ["Cửu phẩm", "#b7f794", "#ecffd9"],
  ["Bát phẩm", "#7df1d6", "#d8fff5"],
  ["Thất phẩm", "#86d5ff", "#e4f6ff"],
  ["Lục phẩm", "#9caeff", "#ecefff"],
  ["Ngũ phẩm", "#cf9dff", "#f8e5ff"],
  ["Tứ phẩm", "#ff98d4", "#ffe5f6"],
  ["Tam phẩm", "#ffb579", "#fff0d5"],
  ["Nhị phẩm", "#ffdc7b", "#fff8cf"],
  ["Nhất phẩm", "#ffd672", "#fff7ff"]
].map(([name, color, highlight], index) => ({
  name, color, highlight, tier: index + 1,
  threshold: 2000n * (2n ** BigInt(index + 1) - 1n)
}));
const longDate = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });
const monthDate = new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric" });
const backupDate = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const tones = [["#eae5ff", "#4a36ad"], ["#dff5ed", "#086850"], ["#ffedda", "#874409"], ["#e2efff", "#245b95"]];
const get = (id) => document.getElementById(id);
const dialog = get("dialog");
const form = get("form");
const fields = get("fields");
let today = dateKey(new Date());
let selectedDate = today;
let calendarView = "week";
let allSkills = false;
let storageSnapshot;
let state = load();
let selectedSkill = state.active;
let pageView = "dashboard";
let historySkill = "";
let submitDialog;
let toastTimer;

function dateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return String(date.getFullYear()).padStart(4, "0") + "-" + month + "-" + day;
}

function calendarDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

function offsetDate(key, days) {
  const date = calendarDate(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function weekStart(key) {
  return offsetDate(key, -((calendarDate(key).getDay() + 6) % 7));
}

function moveMonth(key, months) {
  const date = calendarDate(key);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return dateKey(date);
}

function load() {
  let saved;
  try {
    storageSnapshot = localStorage.getItem(storageKey);
    saved = JSON.parse(storageSnapshot);
  } catch {
    // The dashboard can still open if browser storage is unavailable.
  }
  const data = saved && Array.isArray(saved.skills) ? saved
    : { active: "english", skills: [{ id: "english", name: "Tiếng Anh", tone: 0, tasks: [] }] };
  if (!validDate(data.streakStart)) {
    initializeStreak(data);
    try {
      const snapshot = JSON.stringify(data);
      localStorage.setItem(storageKey, snapshot);
      storageSnapshot = snapshot;
    } catch {
      // The in-memory dashboard can still show the streak.
    }
  }
  return data;
}

function initializeStreak(data) {
  data.streakStart = dateKey(new Date());
  for (const skill of data.skills) {
    for (const task of skill.tasks) {
      const savedDays = Object.keys(task.results).filter((day) => day >= data.streakStart);
      if (savedDays.length) task.legacyXpDays = savedDays;
    }
  }
}

function commit(change) {
  try {
    if (localStorage.getItem(storageKey) !== storageSnapshot) {
      if (dialog.open) dialog.close();
      refreshStoredData("Dữ liệu đã đổi ở tab khác. Hãy mở lại thao tác trên dữ liệu mới.");
      return false;
    }
    const next = structuredClone(state);
    change(next);
    const snapshot = JSON.stringify(next);
    localStorage.setItem(storageKey, snapshot);
    storageSnapshot = snapshot;
    state = next;
  } catch {
    notify("Không thể lưu. Hãy kiểm tra quyền lưu trữ của trình duyệt.");
    return false;
  }
  return true;
}

function refreshStoredData(message) {
  state = load();
  if (!skillIn(state)) selectedSkill = state.active;
  render();
  if (message) notify(message);
}

function id() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-");
}

function skillIn(data) {
  return data.skills.find((skill) => skill.id === selectedSkill);
}

function taskIn(data, skillId, taskId) {
  return data.skills.find((skill) => skill.id === skillId).tasks.find((task) => task.id === taskId);
}

function tasksOn(skill, day) {
  return skill.tasks.filter((task) => scheduledOn(task, day) || Object.hasOwn(task.results, day));
}

function scheduledOn(task, day) {
  return task.daily ? task.start <= day : task.start === day;
}

function streaks(through = dateKey(new Date())) {
  return buildStreaks(state.skills, state.streakStart, through);
}

function totalXp(skill, ledger = streaks().ledgers.get(skill.id)) {
  return xpHundredths(skill.initialXp ?? 0) + ledger.xp;
}

function rankProgress(total) {
  const nextIndex = ranks.findIndex((rank) => total < rank.threshold);
  const next = nextIndex < 0 ? null : ranks[nextIndex];
  const current = (nextIndex < 0 ? ranks.at(-1) : ranks[nextIndex - 1]) ?? null;
  const start = current?.threshold ?? 0n;
  return { name: current?.name ?? "Chưa nhập phẩm", current, next, earned: total - start,
    target: next ? next.threshold - start : null };
}

function xpHundredths(value) {
  const [whole, fraction = ""] = String(value).split(/[.,]/);
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function formatXp(hundredths) {
  const whole = number.format(hundredths / 100n);
  const fraction = String(hundredths % 100n).padStart(2, "0").replace(/0+$/, "");
  return fraction ? whole + "," + fraction : whole;
}

function validXp(value) {
  return typeof value === "number" && value >= 0 && value <= Number.MAX_SAFE_INTEGER
    && /^[0-9]+(\.[0-9]{1,2})?$/.test(String(value));
}

function node(tag, className, label) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (label !== undefined) element.textContent = label;
  return element;
}

function button(className, label, action, accessibleName) {
  const element = node("button", className, label);
  element.type = "button";
  if (accessibleName) element.setAttribute("aria-label", accessibleName);
  element.addEventListener("click", action);
  return element;
}

function notify(message) {
  clearTimeout(toastTimer);
  get("toast").textContent = message;
  toastTimer = setTimeout(() => { get("toast").textContent = ""; }, 4000);
}

function exportBackup() {
  const exported = new Date();
  const snapshot = { format: backupFormat, version: backupVersion, appVersion, exportedAt: exported.toISOString(), data: state };
  const file = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = node("a");
  link.href = url;
  link.download = "mow-progress-" + dateKey(exported) + "-" + appVersion + ".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validDate(key) {
  return typeof key === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(key) && dateKey(calendarDate(key)) === key;
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validName(value, limit) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit;
}

function validId(value) {
  return typeof value === "string" && /^[a-z0-9-]{1,80}$/.test(value);
}

function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function validTask(task) {
  if (!record(task) || !validId(task.id) || !validName(task.name, 100)
    || !validDate(task.start) || typeof task.daily !== "boolean" || !record(task.results)) return false;
  return (!Object.hasOwn(task, "note") || typeof task.note === "string")
    && Object.entries(task.results).every(([day, xp]) => validDate(day) && validXp(xp))
    && (!Object.hasOwn(task, "legacyXpDays") || (Array.isArray(task.legacyXpDays)
      && task.legacyXpDays.every((day) => validDate(day) && Object.hasOwn(task.results, day))))
    && (!Object.hasOwn(task, "exhaustedOn") || (Array.isArray(task.exhaustedOn)
      && task.exhaustedOn.every((day) => validDate(day) && Object.hasOwn(task.results, day))))
    && (!Object.hasOwn(task, "completedAt") || (record(task.completedAt)
      && Object.entries(task.completedAt).every(([day, timestamp]) =>
        Object.hasOwn(task.results, day) && validTimestamp(timestamp))));
}

function validSkill(skill) {
  return record(skill) && validId(skill.id) && validName(skill.name, 60)
    && (!Object.hasOwn(skill, "initialXp") || validXp(skill.initialXp))
    && Number.isInteger(skill.tone) && skill.tone >= 0 && skill.tone < tones.length
    && Array.isArray(skill.tasks) && skill.tasks.every(validTask)
    && new Set(skill.tasks.map((task) => task.id)).size === skill.tasks.length;
}

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== backupFormat || backup.version !== backupVersion) throw new Error("Định dạng không hỗ trợ");
  if ((Object.hasOwn(backup, "appVersion") && !validName(backup.appVersion, 80))
    || (Object.hasOwn(backup, "exportedAt") && !validTimestamp(backup.exportedAt))) {
    throw new Error("Thông tin bản sao lưu không hợp lệ");
  }
  const { data } = backup;
  if (!record(data) || !Array.isArray(data.skills) || !data.skills.every(validSkill)
    || (Object.hasOwn(data, "streakStart") && !validDate(data.streakStart))) {
    throw new Error("Dữ liệu không hợp lệ");
  }
  const ids = new Set(data.skills.map((skill) => skill.id));
  const hasValidActive = ids.size ? ids.has(data.active) : data.active === null;
  if (ids.size !== data.skills.length || !hasValidActive) throw new Error("Kỹ năng không hợp lệ");
  return backup;
}

async function importBackup(event) {
  const picker = event.currentTarget;
  const [file] = picker.files;
  picker.value = "";
  if (!file) return;

  let backup;
  try {
    backup = readBackup(await file.text());
  } catch {
    notify("Tệp không phải bản sao lưu Mow Progress hợp lệ.");
    return;
  }

  const { data } = backup;
  const description = node("p", "", "Bản sao lưu có " + number.format(data.skills.length)
    + " kỹ năng. Nhập tệp sẽ thay thế toàn bộ dữ liệu hiện tại.");
  const source = node("p", "sub", backup.appVersion ? "Phiên bản ứng dụng: " + backup.appVersion
    : "Tệp cũ chưa ghi phiên bản ứng dụng");
  if (backup.exportedAt) source.append(node("br"), node("span", "", "Xuất lúc " + backupDate.format(new Date(backup.exportedAt))));
  const exportFirst = button("secondary", "Xuất dữ liệu hiện tại", exportBackup);
  openDialog("Khôi phục bản sao lưu", "Thay thế dữ liệu", [source, description, exportFirst], () => {
    const saved = commit((next) => {
      next.skills = data.skills;
      next.active = data.active;
      if (data.streakStart) next.streakStart = data.streakStart;
      else initializeStreak(next);
    });
    if (saved) {
      selectedSkill = state.active;
      selectedDate = dateKey(new Date());
      notify("Đã khôi phục bản sao lưu.");
    }
    return saved;
  });
}

function render() {
  const skills = get("skills");
  const content = get("content");
  skills.replaceChildren();
  content.replaceChildren();
  const activity = streaks();
  get("show-dashboard").setAttribute("aria-pressed", String(pageView === "dashboard"));
  get("show-history").setAttribute("aria-pressed", String(pageView === "history"));
  for (const skill of state.skills) {
    const item = button("skill", undefined, () => {
      if (commit((next) => { next.active = skill.id; })) {
        selectedSkill = skill.id;
        pageView = "dashboard";
        render();
        skills.querySelector('[aria-current="true"]')?.focus();
      }
    });
    const [tint, ink] = tones[skill.tone];
    item.style.setProperty("--tint", tint);
    item.style.setProperty("--ink", ink);
    item.setAttribute("aria-current", String(pageView === "dashboard" && skill.id === selectedSkill));
    const letter = node("span", "skill-letter", Array.from(skill.name)[0].toLocaleUpperCase("vi"));
    letter.setAttribute("aria-hidden", "true");
    item.append(letter, node("span", "", skill.name));
    skills.append(item);
  }
  if (pageView === "history") {
    content.append(renderHistory(activity.ledgers));
    return;
  }
  const skill = skillIn(state);
  if (!skill) {
    const empty = node("section", "empty", "Tạo kỹ năng để bắt đầu lên lịch học.");
    empty.append(node("br"), button("primary", "Thêm kỹ năng", () => openSkill()));
    content.append(empty);
    return;
  }
  const hero = node("section", "hero");
  const ledger = activity.ledgers.get(skill.id);
  const introduction = node("div", "hero-intro");
  const title = node("div", "skill-title");
  const actions = node("div", "edit-actions");
  actions.append(
    button("action-button edit-action rename-skill", "Sửa", () => openSkill(skill), "Sửa kỹ năng"),
    button("action-button delete-action", "Xóa", () => deleteSkill(skill), "Xóa kỹ năng")
  );
  title.append(node("h1", "", skill.name), actions);
  introduction.append(node("small", "", "Tiến độ kỹ năng"), title);
  const xp = node("div", "xp-card");
  const { name: rankName, current, next, earned, target } = rankProgress(totalXp(skill, ledger));
  const rankTitle = node("strong", "xp-rank", rankName);
  if (current) {
    rankTitle.dataset.tier = current.tier;
    rankTitle.style.setProperty("--rank-color", current.color);
    rankTitle.style.setProperty("--rank-highlight", current.highlight);
  }
  const xpLine = node("div", "xp-line");
  const points = formatXp(earned) + (next ? " / " + formatXp(target) : "") + " XP";
  xpLine.append(rankTitle, node("span", "xp-value", points));
  const bar = node("progress", "xp-progress");
  bar.max = next ? Number(target) : 1;
  bar.value = next ? Number(earned) : 1;
  bar.setAttribute("aria-label", "Tiến độ kinh nghiệm trong phẩm hiện tại");
  bar.setAttribute("aria-valuetext", next ? points : "Đã đạt phẩm cao nhất");
  const status = next ? "Còn " + formatXp(target - earned) + " XP để đột phá lên " + next.name
    : "Đã đạt phẩm cao nhất";
  xp.append(xpLine, bar, node("p", "xp-status", status));
  hero.append(introduction, xp);
  const calendarSkills = calendarView === "month" && allSkills ? state.skills : [skill];
  content.append(hero, renderStreak(ledger, activity), renderCalendar(calendarSkills, activity.ledgers), renderTasks(calendarSkills, activity.ledgers));
}

function panel(title, subtitle) {
  const section = node("section", "panel");
  const head = node("div", "panel-head");
  const heading = node("div");
  heading.append(node("h2", "", title), node("p", "sub", subtitle));
  head.append(heading);
  section.append(head);
  return { section, head };
}

function renderStreak(ledger, activity) {
  const day = dateKey(new Date());
  const maxDays = streakMilestones.at(-1).days;
  const { section, head } = panel("Chuỗi học", "Tính riêng cho kỹ năng này");
  const summary = node("div", "streak-summary");
  summary.append(node("strong", "streak-count", number.format(ledger.streak) + " ngày"),
    node("span", "streak-shields", "Khiên " + ledger.shields + "/2"));
  head.append(summary);
  const progress = node("progress", "streak-progress");
  progress.max = maxDays;
  progress.value = Math.min(ledger.streak, progress.max);
  progress.setAttribute("aria-label", "Tiến độ đến mốc chuỗi học");
  progress.setAttribute("aria-valuetext", ledger.streak + " ngày chuỗi");
  const checkpoints = node("div", "streak-checkpoints");
  for (const milestone of streakMilestones) {
    const marker = node("span", ledger.streak >= milestone.days ? "reached" : "", milestone.days + " ngày");
    marker.style.setProperty("--checkpoint", milestone.days / maxDays * 100 + "%");
    checkpoints.append(marker);
  }
  const entry = ledger.days.get(day);
  let daily = formatXp(entry?.earned ?? 0n) + " / 0,5 XP giữ chuỗi · "
    + formatXp(activity.stamina.get(day) ?? 0n) + " / 3 XP stamina chung";
  if (entry?.status === "qualified") daily = "Đã giữ chuỗi hôm nay · "
    + formatXp(activity.stamina.get(day) ?? 0n) + " / 3 XP stamina chung";
  if (entry?.status === "recovery") daily = "Exhausted · Hôm nay bắt buộc nghỉ, chuỗi được giữ";
  if (entry?.status === "vacation") daily = "Nghỉ phép · Hôm nay nghỉ, chuỗi được giữ";
  if (entry?.boost) daily += " · Rest XP ×2";
  const note = node("p", "streak-day", daily);
  section.append(progress, checkpoints, note);
  if (activity.exhaustedDay === offsetDate(day, 1)) {
    section.append(node("p", "streak-note", "Exhausted · Ngày mai bắt buộc nghỉ"));
  }
  if (ledger.vacationStart && ledger.vacationThrough >= day) {
    section.append(node("p", "streak-note", "Nghỉ phép " + shortDate.format(calendarDate(ledger.vacationStart))
      + " – " + shortDate.format(calendarDate(ledger.vacationThrough)) + " · ×2 XP trong hai ngày đầu quay lại học"));
  }
  if (entry?.bonus) section.append(node("p", "streak-note", "Thưởng mốc chuỗi hôm nay +" + formatXp(entry.bonus) + " XP"));
  const rules = node("details", "streak-rules");
  const rewards = node("ul");
  rewards.append(
    node("li", "", "Mỗi 7 ngày đạt chuẩn · Từ 5 XP · +1,5 XP và 1 khiên"),
    node("li", "", "14 ngày · Từ 11 XP · +3,5 XP"),
    node("li", "", "30 ngày · Từ 24 XP · +8 XP và 3 ngày nghỉ đầu tháng sau")
  );
  rules.append(node("summary", "", "Mốc thưởng và luật chuỗi"), rewards,
    node("p", "", "Khi còn khiên, ngày thiếu 0,5 XP tự dùng một khiên. Số XP đã kiếm và số ngày chuỗi được giữ nguyên. XP thưởng không tính vào trần ngày."));
  section.append(rules);
  return section;
}

function completionHistory(skills, skillId, ledgers) {
  const entries = [];
  for (const skill of skills) {
    if (skillId && skill.id !== skillId) continue;
    for (const task of skill.tasks) {
      for (const scheduledDay of Object.keys(task.results)) {
        const timestamp = task.completedAt?.[scheduledDay];
        const day = timestamp ? dateKey(new Date(timestamp)) : scheduledDay;
        entries.push({ skill, task, day, timestamp, xp: creditedXp(ledgers.get(skill.id), task, scheduledDay) });
      }
    }
  }
  return entries.sort((a, b) => b.day.localeCompare(a.day)
    || (b.timestamp ?? "").localeCompare(a.timestamp ?? ""));
}

function renderHistory(ledgers) {
  if (!state.skills.some((skill) => skill.id === historySkill)) historySkill = "";
  const entries = completionHistory(state.skills, historySkill, ledgers);
  const { section, head } = panel("Lịch sử hoàn thành", number.format(entries.length) + " lượt hoàn thành");
  const filter = node("select", "calendar-scope history-filter");
  filter.append(new Option("Tất cả kỹ năng", ""));
  for (const skill of state.skills) filter.append(new Option(skill.name, skill.id));
  filter.value = historySkill;
  filter.addEventListener("change", () => {
    historySkill = filter.value;
    render();
    document.querySelector(".history-filter")?.focus();
  });
  head.append(field("Lọc theo kỹ năng", filter));
  if (!entries.length) {
    section.append(node("p", "empty", "Chưa có nhiệm vụ hoàn thành."));
    return section;
  }
  const list = node("ul", "history-list");
  for (const { skill, task, day, xp } of entries) {
    const item = node("li", "history-entry");
    const date = node("time", "history-date", shortDate.format(calendarDate(day)));
    date.dateTime = day;
    const skillLabel = node("span", "history-skill", skill.name);
    const [tint, ink] = tones[skill.tone];
    skillLabel.style.setProperty("--tint", tint);
    skillLabel.style.setProperty("--ink", ink);
    item.append(node("strong", "history-name", task.name), skillLabel, date,
      node("strong", "history-xp", "+" + formatXp(xp) + " XP"));
    list.append(item);
  }
  section.append(list);
  return section;
}

function selectDate(date, focusSelector) {
  selectedDate = date;
  render();
  document.querySelector(focusSelector)?.focus();
}

function daySummary(skills, day, ledgers) {
  let count = 0;
  let completed = 0;
  let xp = 0n;
  for (const skill of skills) {
    const ledger = ledgers.get(skill.id);
    xp += ledger.days.get(day)?.bonus ?? 0n;
    for (const task of tasksOn(skill, day)) {
      count++;
      if (Object.hasOwn(task.results, day)) {
        completed++;
        xp += creditedXp(ledger, task, day);
      }
    }
  }
  return { count, completed, xp };
}

function renderCalendar(skills, ledgers) {
  const monthly = calendarView === "month";
  const start = monthly ? selectedDate.slice(0, 8) + "01" : weekStart(selectedDate);
  const range = monthly ? monthDate.format(calendarDate(start))
    : shortDate.format(calendarDate(start)) + " – " + shortDate.format(calendarDate(offsetDate(start, 6)));
  const { section, head } = panel("Thời khóa biểu", range);
  const toolbar = node("div", "calendar-toolbar");
  const views = node("div", "calendar-views");
  for (const [view, label] of [["week", "Tuần"], ["month", "Tháng"]]) {
    const toggle = button("view-button", label, () => {
      calendarView = view;
      render();
      document.querySelector('.calendar-views .view-button[aria-pressed="true"]')?.focus();
    });
    toggle.setAttribute("aria-pressed", String(calendarView === view));
    views.append(toggle);
  }
  toolbar.append(views);
  if (monthly) {
    const scope = node("select", "calendar-scope");
    scope.setAttribute("aria-label", "Phạm vi lịch tháng");
    scope.append(new Option("Kỹ năng đang chọn", "skill"), new Option("Tất cả kỹ năng", "all"));
    scope.value = allSkills ? "all" : "skill";
    scope.addEventListener("change", () => {
      allSkills = scope.value === "all";
      render();
      document.querySelector(".calendar-scope")?.focus();
    });
    toolbar.append(scope);
  }
  const controls = node("div", "week-controls");
  const period = monthly ? "Tháng" : "Tuần";
  const adjacent = (direction) => {
    const candidate = monthly ? moveMonth(selectedDate, direction) : offsetDate(selectedDate, direction * 7);
    return validDate(candidate) ? candidate : direction < 0 ? "1000-01-01" : "9999-12-31";
  };
  const previous = button("icon-button previous", "‹", () => selectDate(adjacent(-1), ".previous"), period + " trước");
  const current = button("secondary current", "Hôm nay", () => selectDate(dateKey(new Date()), ".current"));
  const next = button("icon-button next", "›", () => selectDate(adjacent(1), ".next"), period + " sau");
  const periodStart = (day) => monthly ? day.slice(0, 7) : weekStart(day);
  previous.disabled = periodStart(adjacent(-1)) === periodStart(selectedDate);
  next.disabled = periodStart(adjacent(1)) === periodStart(selectedDate);
  controls.append(previous, current, next);
  toolbar.append(controls);
  head.append(toolbar);
  const days = node("div", monthly ? "days month-days" : "days week-days");
  if (monthly) {
    for (const weekday of weekdays) days.append(node("span", "weekday", weekday));
    const leadingDays = (calendarDate(start).getDay() + 6) % 7;
    for (let index = 0; index < leadingDays; index++) {
      const blank = node("span", "day-blank");
      blank.setAttribute("aria-hidden", "true");
      days.append(blank);
    }
  }
  const month = start.slice(0, 7);
  const currentDay = dateKey(new Date());
  for (let index = 0; index < (monthly ? 31 : 7); index++) {
    const day = offsetDate(start, index);
    if (monthly && !day.startsWith(month + "-")) break;
    if (!validDate(day)) {
      days.append(node("span", "day-blank"));
      continue;
    }
    const { completed, count, xp } = daySummary(skills, day, ledgers);
    const points = formatXp(xp) + " XP";
    const name = longDate.format(calendarDate(day)) + ", " + completed + "/" + count + " nhiệm vụ hoàn thành, " + points;
    const tile = button("day", undefined, () => selectDate(day, '.day[aria-pressed="true"]'), name);
    tile.setAttribute("aria-pressed", String(day === selectedDate));
    if (day === currentDay) tile.setAttribute("aria-current", "date");
    if (!monthly) tile.append(node("span", "", weekdays[index]));
    tile.append(node("strong", "", calendarDate(day).getDate()));
    if (!monthly || count) tile.append(node("span", "day-count", count ? completed + "/" + count : ""));
    tile.append(node("span", xp > 0n ? "day-xp earned" : "day-xp", points));
    days.append(tile);
  }
  section.append(days);
  return section;
}

function renderTasks(skills, ledgers) {
  const day = selectedDate;
  const overall = calendarView === "month" && allSkills;
  const { section, head } = panel(overall ? "Nhiệm vụ của tất cả kỹ năng" : "Nhiệm vụ", longDate.format(calendarDate(day)));
  if (!overall) head.append(button("primary add-task", "+ Thêm nhiệm vụ", () => openTask(selectedSkill)));
  const list = node("div", "tasks");
  const tasks = skills.flatMap((skill) => tasksOn(skill, day).map((task) => ({ skill, task })));
  for (const { skill, task } of tasks) {
    const done = Object.hasOwn(task.results, day);
    const row = node("div", done ? "task done" : "task");
    const check = button("check", done ? "✓" : "○", () => openResult(skill.id, task, day),
      (done ? "Sửa kết quả: " : "Hoàn thành: ") + task.name);
    check.dataset.taskId = skill.id + "/" + task.id;
    const name = node("div", "task-name", task.name);
    if (overall) name.append(node("small", "", skill.name));
    if (task.daily && scheduledOn(task, day)) name.append(node("small", "", "Hằng ngày"));
    if (task.note) name.append(node("p", "task-note", task.note));
    const status = done ? "Đã xong · +" + formatXp(creditedXp(ledgers.get(skill.id), task, day)) + " XP" : "Chưa xong";
    const edit = button("action-button edit-action", "Sửa", () => openTask(skill.id, task), "Sửa nhiệm vụ: " + task.name);
    edit.dataset.editTaskId = check.dataset.taskId;
    const buttons = node("div", "edit-actions");
    buttons.append(edit, button("action-button delete-action", "Xóa", () => deleteTask(skill.id, task), "Xóa nhiệm vụ: " + task.name));
    const actions = node("div", "task-actions");
    actions.append(node("span", "task-status", status), buttons);
    row.append(check, name, actions);
    list.append(row);
  }
  if (!list.children.length) list.append(node("p", "empty", "Chưa có nhiệm vụ cho ngày này."));
  section.append(list);
  return section;
}

function field(label, control) {
  const wrapper = node("label", "", label);
  wrapper.append(control);
  return wrapper;
}

function input(type, name, value = "") {
  const control = node("input");
  control.type = type;
  control.name = name;
  control.value = value;
  control.required = true;
  return control;
}

function openDialog(title, saveLabel, elements, submit, destructive = false) {
  const saveButton = get("save-button");
  get("dialog-title").textContent = title;
  saveButton.textContent = saveLabel;
  saveButton.classList.toggle("danger", destructive);
  fields.replaceChildren(...elements);
  submitDialog = submit;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  if (!dialog.open) dialog.showModal();
  if (destructive) get("cancel-dialog").focus();
  else fields.querySelector("input, select")?.focus();
}

function confirmDelete(label, description, remove) {
  openDialog(label, label, [node("p", "", description)], remove, true);
}

function deleteSkill(skill) {
  const description = "Xóa “" + skill.name + "” cùng toàn bộ nhiệm vụ và " + formatXp(totalXp(skill)) + " XP của kỹ năng này.";
  confirmDelete("Xóa kỹ năng", description, () => {
    const saved = commit((next) => {
      const index = next.skills.findIndex((item) => item.id === skill.id);
      next.skills.splice(index, 1);
      next.active = next.skills[index]?.id ?? next.skills[index - 1]?.id ?? null;
    });
    if (saved) {
      selectedSkill = state.active;
      notify("Đã xóa kỹ năng.");
    }
    return saved;
  });
}

function deleteTask(skillId, task) {
  const credit = [...(streaks().ledgers.get(skillId).credits.get(task.id)?.values() ?? [])].reduce((sum, xp) => sum + xp, 0n);
  const description = "Xóa “" + task.name + "” và mọi lần xuất hiện trên lịch. "
    + formatXp(credit) + " XP của nhiệm vụ sẽ bị xóa. Chuỗi và thưởng được tính lại.";
  confirmDelete("Xóa nhiệm vụ", description, () => {
    const saved = commit((next) => {
      const skill = next.skills.find((item) => item.id === skillId);
      skill.tasks = skill.tasks.filter((item) => item.id !== task.id);
    });
    if (saved) notify("Đã xóa nhiệm vụ.");
    return saved;
  });
}

function openSkill(skill) {
  const name = input("text", "name", skill?.name);
  name.maxLength = 60;
  const initialXp = xpInput(skill?.initialXp ?? 0);
  initialXp.setAttribute("aria-describedby", "initial-xp-help");
  const help = node("p", "sub", "XP ban đầu được cộng riêng với XP đã nhận từ nhiệm vụ.");
  help.id = "initial-xp-help";
  const elements = [field("Tên kỹ năng", name), field("XP ban đầu", initialXp), help];
  openDialog(skill ? "Sửa kỹ năng" : "Thêm kỹ năng", skill ? "Lưu kỹ năng" : "Tạo kỹ năng", elements, () => {
    const value = readXpInput(initialXp);
    if (value === null) return false;
    const details = { name: name.value.trim(), initialXp: value };
    if (skill) return commit((next) => { Object.assign(skillIn(next), details); });
    const skillId = id();
    const saved = commit((next) => {
      next.skills.push({ id: skillId, ...details, tone: next.skills.length % tones.length, tasks: [] });
      next.active = skillId;
    });
    if (saved) selectedSkill = skillId;
    if (saved) pageView = "dashboard";
    return saved;
  });
}

function openTask(skillId, task) {
  const name = input("text", "name", task?.name);
  name.maxLength = 100;
  const date = input("date", "date", task?.start ?? selectedDate);
  date.min = "1000-01-01";
  date.max = "9999-12-31";
  const frequency = node("select");
  frequency.append(new Option("Một ngày", "once"), new Option("Hằng ngày", "daily"));
  frequency.value = task?.daily ? "daily" : "once";
  const note = node("textarea");
  note.name = "note";
  note.rows = 3;
  note.value = task?.note ?? "";
  const elements = [
    field("Tên nhiệm vụ", name), field("Ngày bắt đầu", date), field("Lặp lại", frequency),
    field("Ghi chú (tùy chọn)", note)
  ];
  if (task && Object.keys(task.results).length) {
    elements.push(node("p", "sub", "Kết quả và XP đã ghi vẫn nằm ở ngày cũ khi bạn đổi lịch."));
  }
  openDialog(task ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ", "Lưu nhiệm vụ", elements, () => {
    const schedule = { name: name.value.trim(), start: date.value, daily: frequency.value === "daily", note: note.value.trim() };
    const saved = commit((next) => {
      if (task) Object.assign(taskIn(next, skillId, task.id), schedule);
      else skillIn(next).tasks.push({ id: id(), ...schedule, results: {} });
    });
    if (saved && (!task || (!scheduledOn(schedule, selectedDate) && !Object.hasOwn(task.results, selectedDate)))) {
      selectedDate = schedule.start;
    }
    return saved;
  });
}

function xpInput(previous) {
  const xp = input("text", "xp", previous === undefined ? "" : String(previous).replace(".", ","));
  xp.inputMode = "decimal";
  xp.pattern = xpPattern;
  xp.placeholder = "Ví dụ 1,25";
  xp.title = "Nhập số không âm với tối đa hai chữ số thập phân.";
  xp.addEventListener("input", () => xp.setCustomValidity(""));
  return xp;
}

function readXpInput(input) {
  const value = Number(input.value.replace(",", "."));
  if (xpInputPattern.test(input.value) && validXp(value) && xpHundredths(value) === xpHundredths(input.value)) return value;
  input.setCustomValidity("Nhập số XP không âm, tối đa hai chữ số thập phân và trong giới hạn có thể lưu.");
  input.reportValidity();
  return null;
}

function openResult(skillId, task, day) {
  const previous = task.results[day];
  const xp = xpInput(previous);
  const elements = [field("Điểm kinh nghiệm (XP)", xp)];
  const tracked = day >= state.streakStart && !task.legacyXpDays?.includes(day);
  const exhausted = input("checkbox", "exhausted");
  exhausted.required = false;
  exhausted.checked = Boolean(task.exhaustedOn?.includes(day));
  if (tracked) {
    const report = field("Báo kiệt sức · nghỉ bắt buộc ngày kế tiếp", exhausted);
    report.className = "checkbox";
    report.prepend(exhausted);
    const hint = node("p", "sub", "Trần 3 XP mỗi ngày dùng chung cho các kỹ năng. Chỉ báo kiệt sức khi tổng XP đã nhập trong ngày từ 3 trở lên.");
    elements.push(report, hint);
    xp.addEventListener("input", () => exhausted.setCustomValidity(""));
    exhausted.addEventListener("change", () => exhausted.setCustomValidity(""));
  }
  const reopen = input("checkbox", "reopen");
  reopen.required = false;
  if (previous !== undefined) {
    const label = field("Đánh dấu chưa xong", reopen);
    label.className = "checkbox";
    label.prepend(reopen);
    elements.push(label);
    reopen.addEventListener("change", () => {
      xp.disabled = reopen.checked;
      exhausted.disabled = reopen.checked;
    });
  }
  openDialog(previous === undefined ? "Hoàn thành nhiệm vụ" : "Sửa kết quả", "Lưu kết quả", elements, () => {
    const value = reopen.checked ? null : readXpInput(xp);
    if (!reopen.checked && value === null) return false;
    if (!reopen.checked) {
      const currentDay = dateKey(new Date());
      const activity = streaks(currentDay);
      const entry = activity.ledgers.get(skillId).days.get(day);
      if ((day > currentDay && previous === undefined) || (!tracked && previous === undefined)) {
        xp.setCustomValidity(day > currentDay ? "Chỉ ghi kết quả đến ngày hôm nay."
          : "Ngày này trước thời điểm bắt đầu tính chuỗi.");
        xp.reportValidity();
        return false;
      }
      if (tracked && (entry?.status === "vacation" || entry?.status === "recovery")) {
        xp.setCustomValidity("Ngày nghỉ bắt buộc. Bạn có thể xem hoặc mở lại kết quả cũ.");
        xp.reportValidity();
        return false;
      }
      const effort = !exhausted.checked ? 0n : state.skills.reduce((sum, skill) => {
        const status = activity.ledgers.get(skill.id).days.get(day)?.status;
        if (status === "vacation" || status === "recovery") return sum;
        return skill.tasks.reduce((subtotal, item) => subtotal
          + (item.legacyXpDays?.includes(day) ? 0n : xpHundredths(skill.id === skillId && item.id === task.id ? value : item.results[day] ?? 0)), sum);
      }, 0n);
      if (exhausted.checked && effort < staminaCap) {
        exhausted.setCustomValidity("Cần nhập tổng cộng ít nhất 3 XP ngày này để báo kiệt sức.");
        exhausted.reportValidity();
        return false;
      }
    }
    const saved = commit((next) => {
      const edited = taskIn(next, skillId, task.id);
      if (edited.exhaustedOn) edited.exhaustedOn = edited.exhaustedOn.filter((date) => date !== day);
      if (reopen.checked) {
        delete edited.results[day];
        if (edited.completedAt) delete edited.completedAt[day];
        if (edited.legacyXpDays) edited.legacyXpDays = edited.legacyXpDays.filter((date) => date !== day);
      } else {
        if (!Object.hasOwn(edited.results, day)) {
          edited.completedAt ??= {};
          edited.completedAt[day] = new Date().toISOString();
        }
        edited.results[day] = value;
        if (exhausted.checked) (edited.exhaustedOn ??= []).push(day);
      }
    });
    if (saved) {
      const credit = creditedXp(streaks().ledgers.get(skillId), task, day);
      notify(reopen.checked ? "Đã mở lại nhiệm vụ" : "Đã ghi nhận " + formatXp(credit) + " XP");
    }
    return saved;
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = form.elements.namedItem("name");
  if (name && !name.value.trim()) {
    name.value = "";
    name.reportValidity();
    return;
  }
  if (submitDialog()) {
    dialog.close();
    const opener = document.activeElement;
    const { taskId, editTaskId } = opener.dataset;
    render();
    let target = opener.isConnected ? opener : document.querySelector(".add-task");
    if (taskId) target = document.querySelector('[data-task-id="' + CSS.escape(taskId) + '"]');
    if (editTaskId) target = document.querySelector('[data-edit-task-id="' + CSS.escape(editTaskId) + '"]');
    if (opener.classList.contains("rename-skill")) target = document.querySelector(".rename-skill");
    (target ?? document.querySelector('.day[aria-pressed="true"]') ?? get("new-skill")).focus();
  }
});
get("new-skill").addEventListener("click", () => openSkill());
get("show-dashboard").addEventListener("click", () => { pageView = "dashboard"; render(); });
get("show-history").addEventListener("click", () => { pageView = "history"; render(); });
get("export-backup").addEventListener("click", exportBackup);
get("import-backup").addEventListener("click", () => get("backup-file").click());
get("backup-file").addEventListener("change", importBackup);
get("backup-version").textContent = "Phiên bản " + appVersion;
get("close-dialog").addEventListener("click", () => dialog.close());
get("cancel-dialog").addEventListener("click", () => dialog.close());
window.addEventListener("storage", (event) => {
  if ((event.key === storageKey || event.key === null) && !dialog.open) refreshStoredData();
});
window.addEventListener("focus", () => {
  const currentDay = dateKey(new Date());
  if (today === currentDay) return;
  if (selectedDate === today && !dialog.open) selectedDate = currentDay;
  today = currentDay;
  get("today-label").textContent = longDate.format(calendarDate(today));
  if (!dialog.open) render();
});
get("today-label").textContent = longDate.format(calendarDate(today));
render();
