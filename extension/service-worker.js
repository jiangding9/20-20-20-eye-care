const TICK_ALARM = "eye-care-tick";
const NOTIFICATION_ID = "eye-care-break-reminder";

const DEFAULT_SETTINGS = {
  enabled: true,
  workMinutes: 20,
  restSeconds: 20,
  strongReminder: false
};

const DEFAULT_STATE = {
  mode: "work",
  accumulatedMs: 0,
  lastTickAt: Date.now(),
  snoozeUntil: null,
  restEndAt: null,
  reminderWindowId: null
};

chrome.runtime.onInstalled.addListener(async () => {
  await initialize();
});

chrome.runtime.onStartup.addListener(async () => {
  await initialize();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === TICK_ALARM) {
    await tick();
  }
});

chrome.idle.onStateChanged.addListener(async () => {
  const { state } = await readData();
  state.lastTickAt = Date.now();
  await saveState(state);
});

chrome.notifications.onClicked.addListener(async (notificationId) => {
  if (notificationId === NOTIFICATION_ID) {
    await startBreak();
  }
});

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (notificationId !== NOTIFICATION_ID) return;

  if (buttonIndex === 0) {
    await startBreak();
  } else if (buttonIndex === 1) {
    await snooze(5);
  }
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { state } = await readData();
  if (state.reminderWindowId === windowId) {
    state.reminderWindowId = null;
    await saveState(state);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function initialize() {
  const stored = await chrome.storage.local.get(["settings", "state"]);
  const settings = sanitizeSettings(stored.settings);
  const state = sanitizeState(stored.state);
  state.lastTickAt = Date.now();
  await chrome.storage.local.set({ settings, state });
  await ensureTickAlarm();
  await updateAction(settings, state);
}

async function ensureTickAlarm() {
  const existing = await chrome.alarms.get(TICK_ALARM);
  if (!existing) {
    await chrome.alarms.create(TICK_ALARM, {
      delayInMinutes: 0.5,
      periodInMinutes: 0.5
    });
  }
}

async function tick() {
  const now = Date.now();
  const { settings, state } = await readData();

  if (!settings.enabled) {
    state.lastTickAt = now;
    await saveAndRefresh(settings, state);
    return;
  }

  if (state.mode === "rest") {
    if (state.restEndAt && now >= state.restEndAt) {
      await completeBreak(false);
    } else {
      await updateAction(settings, state);
    }
    return;
  }

  if (state.mode === "snoozed") {
    if (state.snoozeUntil && now >= state.snoozeUntil) {
      await makeBreakDue(settings, state);
    } else {
      await updateAction(settings, state);
    }
    return;
  }

  if (state.mode === "due") {
    await updateAction(settings, state);
    return;
  }

  const idleState = await chrome.idle.queryState(60);
  const elapsed = Math.max(0, Math.min(now - state.lastTickAt, 60_000));
  state.lastTickAt = now;

  if (idleState === "active") {
    state.accumulatedMs += elapsed;
  }

  if (state.accumulatedMs >= settings.workMinutes * 60_000) {
    await makeBreakDue(settings, state);
  } else {
    await saveAndRefresh(settings, state);
  }
}

async function makeBreakDue(settings, state) {
  state.mode = "due";
  state.accumulatedMs = settings.workMinutes * 60_000;
  state.lastTickAt = Date.now();
  await saveState(state);
  await updateAction(settings, state);

  await chrome.notifications.create(NOTIFICATION_ID, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "该让眼睛休息一下了",
    message: "看向 6 米外的地方，放松 20 秒。",
    contextMessage: "20-20-20 护眼助手",
    priority: 2,
    requireInteraction: true,
    buttons: [
      { title: "开始 20 秒休息" },
      { title: "5 分钟后提醒" }
    ]
  });

  if (settings.strongReminder) {
    await startBreak();
  }
}

async function startBreak() {
  const { settings, state } = await readData();
  if (!settings.enabled) return { ok: false, error: "助手当前已暂停" };

  state.mode = "rest";
  state.restEndAt = Date.now() + settings.restSeconds * 1000;
  state.snoozeUntil = null;
  state.lastTickAt = Date.now();
  await chrome.notifications.clear(NOTIFICATION_ID);

  if (state.reminderWindowId !== null) {
    try {
      await chrome.windows.update(state.reminderWindowId, { focused: true });
      await saveAndRefresh(settings, state);
      return { ok: true };
    } catch {
      state.reminderWindowId = null;
    }
  }

  const reminderWindow = await chrome.windows.create({
    url: chrome.runtime.getURL("reminder.html"),
    type: "popup",
    width: 460,
    height: 590,
    focused: true
  });
  state.reminderWindowId = reminderWindow.id ?? null;
  await saveAndRefresh(settings, state);
  return { ok: true };
}

async function completeBreak(showNotification = true) {
  const { settings, state } = await readData();
  state.mode = "work";
  state.accumulatedMs = 0;
  state.restEndAt = null;
  state.snoozeUntil = null;
  state.lastTickAt = Date.now();
  await saveAndRefresh(settings, state);

  if (showNotification) {
    await chrome.notifications.create("eye-care-break-complete", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "休息完成",
      message: `下一次提醒将在累计用眼 ${settings.workMinutes} 分钟后出现。`,
      priority: 0
    });
  }

  return { ok: true };
}

async function snooze(minutes) {
  const { settings, state } = await readData();
  state.mode = "snoozed";
  state.snoozeUntil = Date.now() + minutes * 60_000;
  state.restEndAt = null;
  state.lastTickAt = Date.now();
  await chrome.notifications.clear(NOTIFICATION_ID);
  await saveAndRefresh(settings, state);
  return { ok: true };
}

async function handleMessage(message) {
  switch (message?.type) {
    case "GET_STATUS":
      return { ok: true, ...(await getStatus()) };

    case "SET_ENABLED": {
      const { settings, state } = await readData();
      settings.enabled = Boolean(message.enabled);
      state.lastTickAt = Date.now();
      if (!settings.enabled) {
        state.mode = "work";
        state.restEndAt = null;
        state.snoozeUntil = null;
        await chrome.notifications.clear(NOTIFICATION_ID);
      }
      await saveAndRefresh(settings, state);
      return { ok: true, ...(await getStatus()) };
    }

    case "UPDATE_SETTINGS": {
      const { settings, state } = await readData();
      const nextSettings = sanitizeSettings({ ...settings, ...message.settings });
      state.accumulatedMs = Math.min(
        state.accumulatedMs,
        nextSettings.workMinutes * 60_000
      );
      state.lastTickAt = Date.now();
      await chrome.storage.local.set({ settings: nextSettings, state });
      await updateAction(nextSettings, state);
      return { ok: true, ...(await getStatus()) };
    }

    case "START_BREAK":
      return startBreak();

    case "COMPLETE_BREAK":
      return completeBreak(true);

    case "SNOOZE":
      return snooze(5);

    case "RESET_CYCLE": {
      const { settings, state } = await readData();
      Object.assign(state, {
        mode: "work",
        accumulatedMs: 0,
        lastTickAt: Date.now(),
        snoozeUntil: null,
        restEndAt: null
      });
      await chrome.notifications.clear(NOTIFICATION_ID);
      await saveAndRefresh(settings, state);
      return { ok: true, ...(await getStatus()) };
    }

    default:
      return { ok: false, error: "未知操作" };
  }
}

async function getStatus() {
  const { settings, state } = await readData();
  const now = Date.now();
  const workTotalMs = settings.workMinutes * 60_000;
  let remainingMs = Math.max(0, workTotalMs - state.accumulatedMs);

  if (state.mode === "rest") {
    remainingMs = Math.max(0, (state.restEndAt ?? now) - now);
  } else if (state.mode === "snoozed") {
    remainingMs = Math.max(0, (state.snoozeUntil ?? now) - now);
  } else if (state.mode === "due") {
    remainingMs = 0;
  }

  return {
    settings,
    state: {
      mode: state.mode,
      accumulatedMs: state.accumulatedMs,
      remainingMs,
      progress: state.mode === "work"
        ? Math.min(1, state.accumulatedMs / workTotalMs)
        : state.mode === "due"
          ? 1
          : 0
    }
  };
}

async function readData() {
  const stored = await chrome.storage.local.get(["settings", "state"]);
  return {
    settings: sanitizeSettings(stored.settings),
    state: sanitizeState(stored.state)
  };
}

function sanitizeSettings(value = {}) {
  return {
    enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULT_SETTINGS.enabled,
    workMinutes: clampNumber(value.workMinutes, 1, 120, DEFAULT_SETTINGS.workMinutes),
    restSeconds: clampNumber(value.restSeconds, 10, 120, DEFAULT_SETTINGS.restSeconds),
    strongReminder: typeof value.strongReminder === "boolean"
      ? value.strongReminder
      : DEFAULT_SETTINGS.strongReminder
  };
}

function sanitizeState(value = {}) {
  const allowedModes = new Set(["work", "due", "rest", "snoozed"]);
  return {
    mode: allowedModes.has(value.mode) ? value.mode : DEFAULT_STATE.mode,
    accumulatedMs: Number.isFinite(value.accumulatedMs)
      ? Math.max(0, value.accumulatedMs)
      : DEFAULT_STATE.accumulatedMs,
    lastTickAt: Number.isFinite(value.lastTickAt) ? value.lastTickAt : Date.now(),
    snoozeUntil: Number.isFinite(value.snoozeUntil) ? value.snoozeUntil : null,
    restEndAt: Number.isFinite(value.restEndAt) ? value.restEndAt : null,
    reminderWindowId: Number.isInteger(value.reminderWindowId) ? value.reminderWindowId : null
  };
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.round(Math.min(max, Math.max(min, parsed)));
}

async function saveState(state) {
  await chrome.storage.local.set({ state });
}

async function saveAndRefresh(settings, state) {
  await chrome.storage.local.set({ settings, state });
  await updateAction(settings, state);
}

async function updateAction(settings, state) {
  if (!settings.enabled) {
    await chrome.action.setBadgeText({ text: "停" });
    await chrome.action.setBadgeBackgroundColor({ color: "#64748B" });
    await chrome.action.setTitle({ title: "护眼助手已暂停" });
    return;
  }

  if (state.mode === "due") {
    await chrome.action.setBadgeText({ text: "休" });
    await chrome.action.setBadgeBackgroundColor({ color: "#F97316" });
    await chrome.action.setTitle({ title: "该休息 20 秒了" });
    return;
  }

  if (state.mode === "rest") {
    await chrome.action.setBadgeText({ text: "✓" });
    await chrome.action.setBadgeBackgroundColor({ color: "#16A34A" });
    await chrome.action.setTitle({ title: "正在眺望远处" });
    return;
  }

  if (state.mode === "snoozed") {
    await chrome.action.setBadgeText({ text: "5" });
    await chrome.action.setBadgeBackgroundColor({ color: "#0EA5E9" });
    await chrome.action.setTitle({ title: "已推迟 5 分钟" });
    return;
  }

  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({ title: "20-20-20 护眼助手" });
}

initialize().catch(() => {});
