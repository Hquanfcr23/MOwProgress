"use strict";

const storageKey = "mow-progress-v1";
const backupFormat = "mow-progress";
const number = new Intl.NumberFormat("vi-VN");
const longDate = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });
const tones = [["#eae5ff", "#4a36ad"], ["#dff5ed", "#086850"], ["#ffedda", "#874409"], ["#e2efff", "#245b95"]];
const get = (id) => document.getElementById(id);
const dialog = get("dialog");
const form = get("form");
const fields = get("fields");
const today = dateKey(new Date());
let selectedDate = today;
let state = load();
let selectedSkill = state.active;
let submitDialog;
let toastTimer;

function dateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

function calendarDate(key) {
  return new Date(key + "T12:00:00");
}

function offsetDate(key, days) {
  const date = calendarDate(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function weekStart(key) {
  return offsetDate(key, -((calendarDate(key).getDay() + 6) % 7));
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Array.isArray(saved.skills)) return saved;
  } catch {
    // The dashboard can still open if browser storage is unavailable.
  }
  return { active: "english", skills: [{ id: "english", name: "Tiếng Anh", tone: 0, tasks: [] }] };
}

function commit(change) {
  const next = structuredClone(state);
  change(next);
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    notify("Không thể lưu. Hãy kiểm tra quyền lưu trữ của trình duyệt.");
    return false;
  }
  state = next;
  return true;
}

function id() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-");
}

function skillIn(data) {
  return data.skills.find((skill) => skill.id === selectedSkill);
}

function taskIn(data, taskId) {
  return skillIn(data).tasks.find((task) => task.id === taskId);
}

function tasksOn(skill, day) {
  return skill.tasks.filter((task) => task.daily ? task.start <= day : task.start === day);
}

function totalXp(skill) {
  return skill.tasks.reduce((sum, task) => {
    return Object.values(task.results).reduce((subtotal, xp) => subtotal + BigInt(xp), sum);
  }, 0n);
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
  const snapshot = { format: backupFormat, version: 1, data: state };
  const file = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = node("a");
  link.href = url;
  link.download = "mow-progress-" + dateKey(new Date()) + ".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validDate(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(calendarDate(key)) === key;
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

function validTask(task) {
  if (!record(task) || !validId(task.id) || !validName(task.name, 100)
    || !validDate(task.start) || typeof task.daily !== "boolean" || !record(task.results)) return false;
  return Object.entries(task.results).every(([day, xp]) =>
    validDate(day) && (task.daily ? day >= task.start : day === task.start)
    && Number.isSafeInteger(xp) && xp >= 0);
}

function validSkill(skill) {
  return record(skill) && validId(skill.id) && validName(skill.name, 60)
    && Number.isInteger(skill.tone) && skill.tone >= 0 && skill.tone < tones.length
    && Array.isArray(skill.tasks) && skill.tasks.every(validTask)
    && new Set(skill.tasks.map((task) => task.id)).size === skill.tasks.length;
}

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== backupFormat || backup.version !== 1) throw new Error("Định dạng không hỗ trợ");
  const { data } = backup;
  if (!record(data) || !Array.isArray(data.skills) || !data.skills.every(validSkill)) {
    throw new Error("Dữ liệu không hợp lệ");
  }
  const ids = new Set(data.skills.map((skill) => skill.id));
  if (ids.size !== data.skills.length || !ids.has(data.active)) throw new Error("Kỹ năng không hợp lệ");
  return data;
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

  const description = node("p", "", "Bản sao lưu có " + number.format(backup.skills.length)
    + " kỹ năng. Nhập tệp sẽ thay thế toàn bộ dữ liệu hiện tại.");
  const exportFirst = button("secondary", "Xuất dữ liệu hiện tại", exportBackup);
  openDialog("Khôi phục bản sao lưu", "Thay thế dữ liệu", [description, exportFirst], () => {
    const saved = commit((next) => {
      next.skills = backup.skills;
      next.active = backup.active;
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
  for (const skill of state.skills) {
    const item = button("skill", undefined, () => {
      if (commit((next) => { next.active = skill.id; })) {
        selectedSkill = skill.id;
        render();
        skills.querySelector('[aria-current="true"]')?.focus();
      }
    });
    const [tint, ink] = tones[skill.tone];
    item.style.setProperty("--tint", tint);
    item.style.setProperty("--ink", ink);
    item.setAttribute("aria-current", String(skill.id === selectedSkill));
    const letter = node("span", "skill-letter", Array.from(skill.name)[0].toLocaleUpperCase("vi"));
    letter.setAttribute("aria-hidden", "true");
    item.append(letter, node("span", "", skill.name));
    skills.append(item);
  }
  const skill = skillIn(state);
  if (!skill) {
    const empty = node("section", "empty", "Tạo kỹ năng để bắt đầu lên lịch học.");
    empty.append(node("br"), button("primary", "Thêm kỹ năng", openSkill));
    content.append(empty);
    return;
  }
  const hero = node("section", "hero");
  const introduction = node("div");
  introduction.append(node("small", "", "Tiến độ kỹ năng"), node("h1", "", skill.name));
  const xp = node("div", "xp-card");
  xp.append(node("span", "", "Kinh nghiệm tích lũy"), node("strong", "", number.format(totalXp(skill)) + " XP"));
  hero.append(introduction, xp);
  content.append(hero, renderWeek(skill), renderTasks(skill));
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

function selectDate(date, focusSelector) {
  selectedDate = date;
  render();
  document.querySelector(focusSelector)?.focus();
}

function renderWeek(skill) {
  const start = weekStart(selectedDate);
  const range = shortDate.format(calendarDate(start)) + " – " + shortDate.format(calendarDate(offsetDate(start, 6)));
  const { section, head } = panel("Thời khóa biểu", range);
  const controls = node("div", "week-controls");
  const previous = button("icon-button previous", "‹", () => selectDate(offsetDate(selectedDate, -7), ".previous"), "Tuần trước");
  const current = button("secondary current", "Hôm nay", () => selectDate(today, ".current"));
  const next = button("icon-button next", "›", () => selectDate(offsetDate(selectedDate, 7), ".next"), "Tuần sau");
  controls.append(previous, current, next);
  head.append(controls);
  const days = node("div", "days");
  for (let index = 0; index < 7; index++) {
    const day = offsetDate(start, index);
    const tasks = tasksOn(skill, day);
    const completed = tasks.filter((task) => Object.hasOwn(task.results, day)).length;
    const name = longDate.format(calendarDate(day)) + ", " + completed + "/" + tasks.length + " nhiệm vụ hoàn thành";
    const tile = button("day", undefined, () => selectDate(day, '.day[aria-pressed="true"]'), name);
    tile.setAttribute("aria-pressed", String(day === selectedDate));
    if (day === today) tile.setAttribute("aria-current", "date");
    tile.append(node("span", "", ["T2", "T3", "T4", "T5", "T6", "T7", "CN"][index]),
      node("strong", "", calendarDate(day).getDate()), node("span", "day-count", tasks.length ? completed + "/" + tasks.length : ""));
    days.append(tile);
  }
  section.append(days);
  return section;
}

function renderTasks(skill) {
  const day = selectedDate;
  const { section, head } = panel("Nhiệm vụ", longDate.format(calendarDate(day)));
  head.append(button("primary add-task", "+ Thêm nhiệm vụ", openTask));
  const list = node("div", "tasks");
  for (const task of tasksOn(skill, day)) {
    const done = Object.hasOwn(task.results, day);
    const row = node("div", done ? "task done" : "task");
    const check = button("check", done ? "✓" : "○", () => openResult(task, day),
      (done ? "Sửa kết quả: " : "Hoàn thành: ") + task.name);
    check.dataset.taskId = task.id;
    const name = node("div", "task-name", task.name);
    if (task.daily) name.append(node("small", "", "Hằng ngày"));
    const status = done ? "Đã xong · +" + number.format(task.results[day]) + " XP" : "Chưa xong";
    row.append(check, name, node("span", "task-status", status));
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

function openDialog(title, saveLabel, elements, submit) {
  get("dialog-title").textContent = title;
  get("save-button").textContent = saveLabel;
  fields.replaceChildren(...elements);
  submitDialog = submit;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  dialog.showModal();
  fields.querySelector("input, select")?.focus();
}

function openSkill() {
  const name = input("text", "name");
  name.maxLength = 60;
  openDialog("Thêm kỹ năng", "Tạo kỹ năng", [field("Tên kỹ năng", name)], () => {
    const skillId = id();
    const saved = commit((next) => {
      next.skills.push({ id: skillId, name: name.value.trim(), tone: next.skills.length % tones.length, tasks: [] });
      next.active = skillId;
    });
    if (saved) selectedSkill = skillId;
    return saved;
  });
}

function openTask() {
  const name = input("text", "name");
  name.maxLength = 100;
  const date = input("date", "date", selectedDate);
  date.min = "1000-01-01";
  date.max = "9999-12-31";
  const frequency = node("select");
  frequency.append(new Option("Một ngày", "once"), new Option("Hằng ngày", "daily"));
  openDialog("Thêm nhiệm vụ", "Lưu nhiệm vụ", [
    field("Tên nhiệm vụ", name), field("Ngày bắt đầu", date), field("Lặp lại", frequency)
  ], () => {
    const saved = commit((next) => {
      skillIn(next).tasks.push({ id: id(), name: name.value.trim(), start: date.value, daily: frequency.value === "daily", results: {} });
    });
    if (saved) selectedDate = date.value;
    return saved;
  });
}

function openResult(task, day) {
  const previous = task.results[day];
  const xp = input("number", "xp", previous ?? "");
  xp.min = "0";
  xp.max = String(Number.MAX_SAFE_INTEGER);
  xp.step = "1";
  const elements = [field("Điểm kinh nghiệm (XP)", xp)];
  const reopen = input("checkbox", "reopen");
  reopen.required = false;
  if (previous !== undefined) {
    const label = field("Đánh dấu chưa xong", reopen);
    label.className = "checkbox";
    label.prepend(reopen);
    elements.push(label);
    reopen.addEventListener("change", () => {
      xp.disabled = reopen.checked;
    });
  }
  openDialog(previous === undefined ? "Hoàn thành nhiệm vụ" : "Sửa kết quả", "Lưu kết quả", elements, () => {
    const saved = commit((next) => {
      const { results } = taskIn(next, task.id);
      if (reopen.checked) delete results[day];
      else results[day] = xp.valueAsNumber;
    });
    if (saved) notify(reopen.checked ? "Đã mở lại nhiệm vụ" : "Đã lưu " + number.format(xp.valueAsNumber) + " XP");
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
  const focused = document.activeElement;
  if (submitDialog()) {
    dialog.close();
    const taskId = document.activeElement?.dataset.taskId;
    render();
    if (taskId) document.querySelector('[data-task-id="' + CSS.escape(taskId) + '"]')?.focus();
    else if (focused && !document.activeElement.closest("aside")) document.querySelector(".add-task")?.focus();
  }
});
get("new-skill").addEventListener("click", openSkill);
get("export-backup").addEventListener("click", exportBackup);
get("import-backup").addEventListener("click", () => get("backup-file").click());
get("backup-file").addEventListener("change", importBackup);
get("close-dialog").addEventListener("click", () => dialog.close());
get("cancel-dialog").addEventListener("click", () => dialog.close());
get("today-label").textContent = longDate.format(calendarDate(today));
render();
