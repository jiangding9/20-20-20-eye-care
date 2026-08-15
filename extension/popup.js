const enabledInput = document.querySelector("#enabled");
const workMinutesInput = document.querySelector("#workMinutes");
const strongReminderInput = document.querySelector("#strongReminder");
const progressRing = document.querySelector("#progressRing");
const eyebrow = document.querySelector("#eyebrow");
const timeValue = document.querySelector("#timeValue");
const statusText = document.querySelector("#statusText");
const primaryAction = document.querySelector("#primaryAction");
const resetCycle = document.querySelector("#resetCycle");

let currentStatus = null;
let refreshTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
  await refresh();
  refreshTimer = window.setInterval(refresh, 1000);
});

window.addEventListener("unload", () => {
  if (refreshTimer) window.clearInterval(refreshTimer);
});

enabledInput.addEventListener("change", async () => {
  await send({ type: "SET_ENABLED", enabled: enabledInput.checked });
  await refresh();
});

workMinutesInput.addEventListener("change", saveSettings);
strongReminderInput.addEventListener("change", saveSettings);

primaryAction.addEventListener("click", async () => {
  if (!currentStatus?.settings.enabled) return;

  if (currentStatus.state.mode === "snoozed") {
    await send({ type: "START_BREAK" });
  } else if (currentStatus.state.mode === "rest") {
    await chrome.windows.create({
      url: chrome.runtime.getURL("reminder.html"),
      type: "popup",
      width: 460,
      height: 590,
      focused: true
    });
  } else {
    await send({ type: "START_BREAK" });
  }
  window.close();
});

resetCycle.addEventListener("click", async () => {
  await send({ type: "RESET_CYCLE" });
  await refresh();
});

async function saveSettings() {
  await send({
    type: "UPDATE_SETTINGS",
    settings: {
      workMinutes: Number(workMinutesInput.value),
      strongReminder: strongReminderInput.checked
    }
  });
  await refresh();
}

async function refresh() {
  const response = await send({ type: "GET_STATUS" });
  if (!response?.ok) return;
  currentStatus = response;
  render(response);
}

function render({ settings, state }) {
  enabledInput.checked = settings.enabled;
  workMinutesInput.value = settings.workMinutes;
  strongReminderInput.checked = settings.strongReminder;

  document.body.classList.toggle("paused", !settings.enabled);
  document.body.classList.toggle("due", state.mode === "due");
  document.body.classList.toggle("resting", state.mode === "rest");
  progressRing.style.setProperty("--progress", `${Math.round(state.progress * 360)}deg`);

  primaryAction.disabled = !settings.enabled;
  resetCycle.disabled = !settings.enabled;

  if (!settings.enabled) {
    eyebrow.textContent = "护眼提醒";
    timeValue.textContent = "已暂停";
    statusText.textContent = "打开开关后继续计时";
    primaryAction.textContent = "助手已暂停";
    return;
  }

  if (state.mode === "due") {
    eyebrow.textContent = "现在该休息了";
    timeValue.textContent = "20秒";
    statusText.textContent = "请看向 6 米外";
    primaryAction.textContent = "开始休息";
    return;
  }

  if (state.mode === "rest") {
    eyebrow.textContent = "正在休息";
    timeValue.textContent = formatDuration(state.remainingMs, true);
    statusText.textContent = "保持眺望远处";
    primaryAction.textContent = "打开休息页";
    const restProgress = 1 - state.remainingMs / (settings.restSeconds * 1000);
    progressRing.style.setProperty("--progress", `${Math.max(0, Math.min(360, restProgress * 360))}deg`);
    return;
  }

  if (state.mode === "snoozed") {
    eyebrow.textContent = "已推迟提醒";
    timeValue.textContent = formatDuration(state.remainingMs);
    statusText.textContent = "倒计时后再次提醒";
    primaryAction.textContent = "现在开始休息";
    return;
  }

  eyebrow.textContent = "距离下次休息";
  timeValue.textContent = formatDuration(state.remainingMs);
  statusText.textContent = "正在累计用眼时间";
  primaryAction.textContent = "现在休息 20 秒";
}

function formatDuration(milliseconds, showSecondsOnly = false) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  if (showSecondsOnly && totalSeconds < 60) {
    return `${totalSeconds}秒`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

async function send(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return null;
  }
}
