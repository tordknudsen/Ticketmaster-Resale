import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

puppeteer.use(StealthPlugin());
const app = express();
const PORT = Number(process.env.PORT || 8080);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const DATA_DIR = process.env.DATA_DIR || "/data";
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
fs.mkdirSync(DATA_DIR, { recursive: true });
app.use(express.json({ limit: "100kb" }));



const defaults = {
  urls: [],
  checkIntervalSeconds: 60,
  pageWaitMs: 5000,
  
  smtpHost: "smtp.gmail.com",
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: "",
  smtpAppPassword: "",
  emailFrom: "",
  emailTo: "",
  enabled: true,
  authEnabled: true
};
function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    const initial = { ...defaults };
    saveConfig(initial);
    return initial;
  }
  try { return { ...defaults, ...JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) }; }
  catch (e) { console.error("Invalid config file:", e.message); return { ...defaults }; }
}
function saveConfig(config) {
  const tmp = CONFIG_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CONFIG_FILE);
}
let config = loadConfig();
app.use((req, res, next) => {
  if (!config.authEnabled) return next();
  if (!ADMIN_PASSWORD) return res.status(500).send("Login protection is enabled but ADMIN_PASSWORD is not configured.");
  const header = req.headers.authorization || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const [user, pass] = Buffer.from(encoded, "base64").toString().split(":");
    if (user === "admin" && pass === ADMIN_PASSWORD) return next();
  }
  res.set("WWW-Authenticate", 'Basic realm="Ticketmaster Resale"');
  return res.status(401).send("Authentication required");
});
app.use(express.static("public"));
const status = { running: false, lastCheck: null, lastError: "", events: [] };
let browser = null;
let stop = false;
const alertedUrls = new Set();

async function pageHasResale(page) {
  return page.$$eval('[data-testid="ticketTypeInfo"]', cards =>
    cards.some(card => {
      const text = card.innerText || "";
      const resaleIcon = card.querySelector('svg[class*="IsmResaleIcon"]');
      return Boolean(
        resaleIcon &&
        /Resale-billetter/i.test(text) &&
        /\d+\s+tilgjengelig/i.test(text)
      );
    })
  );
}

function log(message) {
  const entry = { time: new Date().toISOString(), message };
  status.events.unshift(entry);
  status.events = status.events.slice(0, 80);
  console.log(entry.time, message);
}
function transporterFor(c = config) {
  if (!c.smtpHost || !c.smtpUser || !c.smtpAppPassword || !c.emailFrom || !c.emailTo)
    throw new Error("Fill in SMTP host, Gmail address, app password, sender and recipient first.");
  return nodemailer.createTransport({
    host: c.smtpHost,
    port: Number(c.smtpPort || 587),
    secure: Boolean(c.smtpSecure),
    auth: { user: c.smtpUser, pass: c.smtpAppPassword },
  });
}
async function sendMail(subject, text) {
  const c = config;
  const transport = transporterFor(c);
  await transport.sendMail({
    from: c.emailFrom,
    to: c.emailTo,
    subject,
    text,
  });
  await transport.close();
}
app.get("/api/config", (req, res) => {
  const safe = { ...config, smtpAppPassword: config.smtpAppPassword ? "********" : "" };
  res.json(safe);
});
app.put("/api/config", (req, res) => {
  const incoming = req.body || {};
  const urls = Array.isArray(incoming.urls) ? incoming.urls : [];
  const cleanUrls = urls.map(x => String(x).trim()).filter(Boolean);
  for (const url of cleanUrls) {
    try { if (!["http:", "https:"].includes(new URL(url).protocol)) throw new Error(); }
    catch { return res.status(400).json({ error: "Every event URL must be a valid http/https URL." }); }
  }
  const appPass = incoming.smtpAppPassword === "********" ? config.smtpAppPassword : String(incoming.smtpAppPassword || "");
  config = {
    ...config,
    urls: [...new Set(cleanUrls)],
    checkIntervalSeconds: Math.max(30, Number(incoming.checkIntervalSeconds) || 60),
    pageWaitMs: Math.max(0, Math.min(60000, Number(incoming.pageWaitMs) || 0)),
    smtpHost: String(incoming.smtpHost || "smtp.gmail.com").trim(),
    smtpPort: Math.max(1, Number(incoming.smtpPort) || 587),
    smtpSecure: Boolean(incoming.smtpSecure),
    smtpUser: String(incoming.smtpUser || "").trim(),
    smtpAppPassword: appPass,
    emailFrom: String(incoming.emailFrom || "").trim(),
    emailTo: String(incoming.emailTo || "").trim(),
    enabled: Boolean(incoming.enabled),
    authEnabled: incoming.authEnabled === undefined ? config.authEnabled : Boolean(incoming.authEnabled)
  };
  saveConfig(config);
  log("Configuration saved.");
  res.json({ ok: true });
});
app.post("/api/test-email", async (req, res) => {
  try {
    const t = transporterFor();
    await t.verify();
    await t.sendMail({
      from: config.emailFrom,
      to: config.emailTo,
      subject: "Ticketmaster Resale — email test",
      text: "Email configuration test successful. Your Ticketmaster Resale monitor can send alerts.",
    });
    await t.close();
    log("Test email sent to " + config.emailTo);
    res.json({ ok: true, message: "Test email sent successfully." });
  } catch (e) {
    log("Email test failed: " + e.message);
    res.status(400).json({ error: e.message });
  }
});
app.get("/api/status", (req, res) => res.json({ ...status, enabled: config.enabled, urlCount: config.urls.length }));
app.post("/api/check-now", (req, res) => {
  log("Manual check requested.");
  checkRequested = true;
  res.json({ ok: true, message: "Manual check queued." });
});

let checkRequested = false;
async function monitor() {
  status.running = true;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page = await browser.newPage();
    page.setDefaultNavigationTimeout(90000);
    while (!stop) {
      if (config.enabled && config.urls.length) {
        for (const url of [...config.urls]) {
          if (stop) break;
          try {
            log("Checking " + url);
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
            await page.waitForNetworkIdle({ idleTime: 1000, timeout: 30000 }).catch(() => {});
            if (config.pageWaitMs) await new Promise(r => setTimeout(r, config.pageWaitMs));
            const html = await page.content();
            status.lastCheck = new Date().toISOString();
            if (html.includes("Your browser hit a snag") || /identity verified|browsing activity has been paused/i.test(html)) {
              log("Ticketmaster browser snag/challenge on " + url);
              continue;
            }
            if (await pageHasResale(page)) {
              log("Actual Resale ticket card found for " + url + " — sending alert");
              const eventTitle = await page.title().catch(() => "");
              const cleanTitle = eventTitle.replace(/\\s*[-|–]\\s*Ticketmaster.*$/i, "").trim();
              const subjectTitle = cleanTitle || new URL(url).pathname.split("/").filter(Boolean).slice(-2, -1)[0] || "Ticketmaster event";
              await sendMail("Resale available — " + subjectTitle, "Resale indicator found on Ticketmaster event page. Please verify availability.\n\n" + url);
            } else {
              log("No available Resale ticket card found on " + url);
            }
          } catch (e) {
            status.lastError = e.message;
            log("Check error for " + url + ": " + e.message);
          }
        }
      }
      const waitMs = checkRequested ? 0 : Math.max(30, Number(config.checkIntervalSeconds) || 60) * 1000;
      checkRequested = false;
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    await page.close().catch(() => {});
  } catch (e) {
    status.lastError = e.message;
    log("Monitor startup error: " + e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    status.running = false;
  }
}
app.listen(PORT, "0.0.0.0", () => log("Web UI listening on port " + PORT));
monitor();
process.on("SIGTERM", () => { stop = true; if (browser) browser.close().catch(() => {}); });
process.on("SIGINT", () => { stop = true; if (browser) browser.close().catch(() => {}); });
