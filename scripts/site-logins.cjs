const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

function getLoginOrigin(value) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url.origin;
  } catch { /* not a web origin */ }
  return null;
}

function validCredentials(value) {
  return typeof value?.username === "string" && value.username.trim().length > 0 &&
    typeof value.password === "string" && value.password.length > 0;
}

function createLoginStore(userData, safeStorage, platform = process.platform) {
  const filename = () => path.join(userData(), "site-logins.json");
  function read() {
    try {
      const entries = JSON.parse(fs.readFileSync(filename(), "utf8"));
      if (!Array.isArray(entries) || entries.some(entry => !Array.isArray(entry) || entry.length !== 2 ||
        !entry[0] || getLoginOrigin(entry[0]) !== entry[0] || typeof entry[1] !== "string" || !entry[1])) {
        throw new Error("Invalid login storage");
      }
      return new Map(entries);
    } catch (error) {
      if (error.code === "ENOENT") return new Map();
      throw error;
    }
  }
  function write(entries) {
    const target = filename();
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify([...entries]), { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
  async function requireEncryption() {
    // Windows is the supported desktop target. Do not use Linux's fallback provider.
    if (platform !== "win32" || !await safeStorage.isAsyncEncryptionAvailable()) {
      throw new Error("System encryption unavailable");
    }
  }
  async function accounts(origin, entries) {
    const encrypted = entries.get(origin);
    if (!encrypted) return [];
    await requireEncryption();
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(encrypted, "base64"));
    const payload = JSON.parse(result);
    const list = Array.isArray(payload.accounts) ? payload.accounts : [payload];
    if (payload.origin !== origin || !list.length || !list.every(validCredentials) ||
      new Set(list.map(account => account.username)).size !== list.length) throw new Error("Invalid saved login");
    return list.map(({ username, password }) => ({ username, password }));
  }
  async function saveAccounts(origin, entries, list) {
    if (list.length) {
      await requireEncryption();
      const encrypted = await safeStorage.encryptStringAsync(JSON.stringify({ origin, accounts: list }));
      entries.set(origin, encrypted.toString("base64"));
    } else {
      entries.delete(origin);
    }
    write(entries);
  }
  return {
    read,
    async put(origin, credentials) {
      if (!origin || getLoginOrigin(origin) !== origin || !validCredentials(credentials)) throw new Error("Invalid login");
      const entries = read();
      const list = await accounts(origin, entries);
      const account = { username: credentials.username, password: credentials.password };
      const index = list.findIndex(item => item.username === account.username);
      if (index < 0) list.push(account);
      else list[index] = account;
      await saveAccounts(origin, entries, list);
    },
    async usernames(origin) {
      return (await accounts(origin, read())).map(item => item.username);
    },
    async get(origin, username) {
      return (await accounts(origin, read())).find(item => item.username === username) || null;
    },
    async remove(origin, username) {
      const entries = read();
      const list = await accounts(origin, entries);
      const remaining = list.filter(item => item.username !== username);
      if (remaining.length !== list.length) await saveAccounts(origin, entries, remaining);
    }
  };
}

// Serialized into an isolated world, only when the user chooses a native menu action.
function workbenchLoginForm(expectedUrl, credentials, trigger) {
  if (window !== window.top || location.href !== expectedUrl) return null;
  const visible = input => !input.matches(":disabled") && !input.readOnly &&
    input.getClientRects().length > 0 && getComputedStyle(input).visibility === "visible";
  const inputs = Array.from(document.querySelectorAll("input")).filter(visible);
  const passwords = inputs.filter(input => input.type === "password");
  if (passwords.length !== 1) return null;
  const [password] = passwords;
  if (/\b(new-password|one-time-code)\b/i.test(password.autocomplete)) return null;
  const form = password.form;
  const sameOrigin = value => {
    try { return new URL(value, document.baseURI).origin === location.origin; } catch { return false; }
  };
  if (form && (!sameOrigin(form.action) || Array.from(form.elements).some(element =>
    element.hasAttribute("formaction") && !sameOrigin(element.getAttribute("formaction"))))) return null;
  // JS login forms often omit method and field names. An unnamed password is
  // not serialized by a native GET form; keep blocking named GET passwords.
  if (form && password.name && (form.method === "get" || Array.from(form.elements).some(element =>
    element.getAttribute("formmethod")?.toLowerCase() === "get"))) return null;
  const description = input => [input.name, input.id, input.placeholder, input.getAttribute("aria-label"),
    ...Array.from(input.labels || [], label => label.textContent)].join(" ");
  const names = inputs.filter(input => input.form === form && ["text", "email", "tel", "number", "search"].includes(input.type) &&
    !/\bone-time-code\b/i.test(input.autocomplete) &&
    !/captcha|otp|verify|verification|验证码/i.test(description(input)));
  const preferred = names.filter(input => /\busername\b/i.test(input.autocomplete));
  const probable = names.filter(input => /user|email|account|login|phone|mobile|用户名|账号|工号|邮箱|手机/i.test(description(input)));
  const candidates = preferred.length ? preferred : probable.length ? probable : names;
  if (candidates.length !== 1) return null;
  const [username] = candidates;
  if (trigger) return username === trigger;
  if (!credentials) return username.value.trim() && password.value ? { username: username.value, password: password.value } : null;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setValue.call(username, credentials.username);
  setValue.call(password, credentials.password);
  for (const input of [username, password]) {
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return true;
}

module.exports = { createLoginStore, getLoginOrigin, workbenchLoginForm };