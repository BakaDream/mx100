(() => {
  const POLL_MS = 30000;
  const COMMAND = new Uint8Array(65);
  COMMAND[0] = 0;
  COMMAND[1] = 0x55;
  COMMAND[2] = 0x30;
  COMMAND[3] = 0xa5;
  COMMAND[4] = 0x0b;
  COMMAND[5] = 0x2e;
  COMMAND[6] = 0x01;
  COMMAND[7] = 0x01;
  COMMAND[8] = 0x01;

  let latest = null;
  let attachedDevice = null;
  let pollTimer = null;
  let sending = false;
  let lastRequestAt = 0;
  let renderScheduled = false;

  function findPrefix(bytes) {
    const limit = Math.min(2, bytes.length - 1);
    for (let i = 0; i <= limit; i += 1) {
      if (bytes[i] === 0xaa && bytes[i + 1] === 0x30) return i;
    }
    return -1;
  }

  function onReport(event) {
    if (!attachedDevice || event.target !== attachedDevice) return;
    const bytes = new Uint8Array(
      event.data.buffer,
      event.data.byteOffset,
      event.data.byteLength,
    );
    const offset = findPrefix(bytes);
    if (offset < 0) return;

    const percent = bytes[offset + 8];
    const charge = bytes[offset + 9];
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) return;

    latest = {
      percent,
      charging: charge !== 0,
      at: new Date(),
      raw: Array.from(bytes),
    };
    render();
  }

  function findRow(icon) {
    let node = icon.parentElement;
    for (let depth = 0; node && depth < 6; depth += 1) {
      const hasLabel = Array.from(node.children).some(
        (child) => !child.contains(icon) && child.textContent.trim(),
      );
      if (hasLabel) return node;
      node = node.parentElement;
    }
    return icon.parentElement;
  }

  function findBatteryParts() {
    const icon = document.querySelector('img[alt="battery status"]');
    if (!icon) return null;
    const row = findRow(icon);
    if (!row) return null;

    const direct = Array.from(row.children).find(
      (child) => !child.contains(icon) && child.textContent.trim(),
    );
    const label =
      direct ||
      Array.from(row.querySelectorAll("div,span"))
        .filter(
          (child) =>
            !child.contains(icon) &&
            child.children.length === 0 &&
            child.textContent.trim(),
        )
        .pop();
    if (!label) return null;

    const root = row.parentElement;
    const mode = root && root.nextElementSibling
      ? root.nextElementSibling.textContent
      : "";
    return { icon, label, mode };
  }

  function iconName(percent, charging, wired) {
    if (charging || wired) return "battery_charge.svg";
    if (percent <= 5) return "battery_5.svg";
    if (percent <= 25) return "battery_25.svg";
    if (percent <= 50) return "battery_50.svg";
    if (percent <= 75) return "battery_75.svg";
    return "battery_100.svg";
  }

  function updateIcon(parts, result) {
    const wired = /有线|wired/i.test(parts.mode || "");
    const name = iconName(result.percent, result.charging, wired);
    const source = parts.icon.getAttribute("src");
    if (!source) return;

    let url;
    try {
      url = new URL(source, window.location.href);
    } catch {
      return;
    }

    if (url.pathname === "/_next/image") {
      const original = url.searchParams.get("url");
      if (!original) return;
      const next = original.replace(/[^/]+$/, name);
      if (next === original) return;
      url.searchParams.set("url", next);
      parts.icon.removeAttribute("srcset");
      parts.icon.removeAttribute("sizes");
      parts.icon.src = url.href;
      return;
    }

    const nextPath = url.pathname.replace(/[^/]+$/, name);
    if (nextPath === url.pathname) return;
    parts.icon.removeAttribute("srcset");
    parts.icon.removeAttribute("sizes");
    parts.icon.src = `${nextPath}${url.search}`;
  }

  function render() {
    if (!latest) return;
    const parts = findBatteryParts();
    if (!parts) return;

    const english = (document.documentElement.lang || "")
      .toLowerCase()
      .startsWith("en");
    const text = `${latest.percent}%`;

    if (parts.label.textContent !== text) parts.label.textContent = text;
    parts.label.dataset.mx100Battery = String(latest.percent);
    parts.label.style.fontVariantNumeric = "tabular-nums";
    parts.label.title = english
      ? `Battery ${latest.percent}%, ${
          latest.charging ? "charging" : "on battery"
        }, updated ${latest.at.toLocaleTimeString("en-US", { hour12: false })}`
      : `电量 ${latest.percent}%，${
          latest.charging ? "充电中" : "电池供电"
        }，更新于 ${latest.at.toLocaleTimeString("zh-CN", { hour12: false })}`;

    updateIcon(parts, latest);
    window.__mx100Battery = {
      percent: latest.percent,
      charging: latest.charging,
      at: latest.at.toISOString(),
      raw: latest.raw,
    };
  }

  function attachDevice() {
    const api = window.API;
    const hid =
      api && api.api && typeof api.api.getHID === "function"
        ? api.api.getHID()
        : null;
    const device = hid && hid._hidDevice && hid._hidDevice._device;
    if (!device || !device.opened) return false;
    if (device === attachedDevice) return true;

    if (attachedDevice) {
      attachedDevice.removeEventListener("inputreport", onReport);
    }
    attachedDevice = device;
    device.addEventListener("inputreport", onReport);
    return true;
  }

  function sendBatteryCommand() {
    if (sending || !attachDevice()) return;
    const api = window.API;
    const transport = api && api.api;
    if (!transport) return;

    sending = true;
    lastRequestAt = Date.now();
    let request;
    try {
      if (typeof transport.sendDeviceData === "function") {
        request = transport.sendDeviceData(COMMAND);
      } else if (typeof transport.webhid_send_command === "function") {
        request = transport.webhid_send_command(COMMAND);
      } else {
        sending = false;
        return;
      }
    } catch {
      sending = false;
      return;
    }

    Promise.resolve(request)
      .catch(() => {})
      .finally(() => {
        sending = false;
      });
  }

  function requestIfStale() {
    if (!findBatteryParts()) return;
    const now = Date.now();
    const stale = !latest || now - latest.at.getTime() > 5000;
    if (stale && now - lastRequestAt > 1500) sendBatteryCommand();
  }

  function poll() {
    if (document.hidden) return;
    if (!findBatteryParts()) return;
    sendBatteryCommand();
  }

  function startPolling() {
    if (pollTimer) return;
    sendBatteryCommand();
    pollTimer = window.setInterval(poll, POLL_MS);
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    window.setTimeout(() => {
      renderScheduled = false;
      render();
      requestIfStale();
    }, 0);
  }

  new MutationObserver(scheduleRender).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  const wait = window.setInterval(() => {
    if (attachDevice()) {
      window.clearInterval(wait);
      startPolling();
    }
  }, 1000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      poll();
      render();
    }
  });
})();
