const countdown = document.querySelector("#countdown");
const progressBar = document.querySelector("#progressBar");
const headline = document.querySelector("#headline");
const guidance = document.querySelector("#guidance");
const unit = document.querySelector("#unit");
const finishButton = document.querySelector("#finishButton");

let endAt = Date.now() + 20_000;
let totalMs = 20_000;
let timer = null;
let completed = false;

document.addEventListener("DOMContentLoaded", initialize);
finishButton.addEventListener("click", () => window.close());

async function initialize() {
  const response = await chrome.runtime.sendMessage({ type: "GET_STATUS" });
  if (response?.ok && response.state.mode === "rest") {
    totalMs = response.settings.restSeconds * 1000;
    endAt = Date.now() + response.state.remainingMs;
  } else {
    await chrome.runtime.sendMessage({ type: "START_BREAK" });
  }

  render();
  timer = window.setInterval(render, 100);
}

async function render() {
  const remainingMs = Math.max(0, endAt - Date.now());
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  countdown.textContent = String(seconds);
  progressBar.style.width = `${Math.min(100, Math.max(0, (1 - remainingMs / totalMs) * 100))}%`;

  if (remainingMs <= 0 && !completed) {
    completed = true;
    window.clearInterval(timer);
    await chrome.runtime.sendMessage({ type: "COMPLETE_BREAK" });
    showComplete();
  }
}

function showComplete() {
  document.body.classList.add("complete");
  headline.textContent = "做得好，休息完成";
  guidance.textContent = "现在可以自然地把视线移回屏幕。";
  countdown.textContent = "✓";
  unit.textContent = "下一轮 20 分钟计时已经开始";
  progressBar.style.width = "100%";
  finishButton.hidden = false;
  finishButton.focus();
}
