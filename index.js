import "dotenv/config";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import nodemailer from "nodemailer";

puppeteer.use(StealthPlugin());

const {
  EVENT_URL,
  CHECK_INTERVAL_SECONDS = "60",
  PAGE_WAIT_MS = "5000",
  SMTP_HOST,
  SMTP_PORT = "587",
  SMTP_SECURE = "false",
  SMTP_USER,
  SMTP_PASS,
  EMAIL_FROM,
  EMAIL_TO,
} = process.env;

if (!EVENT_URL) throw new Error("EVENT_URL is required.");
for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "EMAIL_FROM", "EMAIL_TO"]) {
  if (!process.env[key]) throw new Error(key + " is required.");
}

const intervalMs = Math.max(15, Number(CHECK_INTERVAL_SECONDS)) * 1000;
const pageWaitMs = Math.max(0, Number(PAGE_WAIT_MS));
const recipients = EMAIL_TO.split(",").map(v => v.trim()).filter(Boolean);

const mailer = nodemailer.createTransport({
  host: SMTP_HOST,
  port: Number(SMTP_PORT),
  secure: SMTP_SECURE.toLowerCase() === "true",
  auth: { user: SMTP_USER, pass: SMTP_PASS },
});

const eventName = (() => {
  try { return new URL(EVENT_URL).pathname.split("/").filter(Boolean).at(-1) || "Ticketmaster event"; }
  catch { return "Ticketmaster event"; }
})();

let browser;
let notified = false;
let stopping = false;

async function sendAlert() {
  await mailer.sendMail({
    from: EMAIL_FROM,
    to: recipients,
    subject: "Ticketmaster Resale tickets available",
    text: [
      "Ticketmaster Resale may now be available.",
      "",
      "Event: " + eventName,
      "URL: " + EVENT_URL,
      "",
      "The event page contains a Resale ticket card with an availability count.",
      "Please open the event and verify the available tickets.",
    ].join("\n"),
    html: `<h2>Ticketmaster Resale may be available</h2><p>Event: ${eventName}</p><p><a href="${EVENT_URL}">Open Ticketmaster event</a></p><p>Please verify the available tickets on Ticketmaster.</p>`,
  });
  console.log("Email alert sent.");
}

async function pageHasResale(page) {
  return page.$eval('[data-testid="ticketTypeInfo"]', cards =>
    cards.some(card => {
      const text = card.innerText || "";
      const resaleIcon = card.querySelector('svg[class*="IsmResaleIcon"]');
      return Boolean(
        resaleIcon &&
        /Resale-billetter/i.test(text) &&
        /\\d+\\s+tilgjengelig/i.test(text)
      );
    })
  );
}

async function run() {
  await mailer.verify();
  console.log("SMTP connection verified.");
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(90000);

  while (!stopping && !notified) {
    try {
      console.log("Checking Ticketmaster:", new Date().toISOString());
      await page.goto(EVENT_URL, { waitUntil: "domcontentloaded", timeout: 90000 });
      await page.waitForNetworkIdle({ idleTime: 1000, timeout: 30000 }).catch(() => {});
      if (pageWaitMs) await new Promise(resolve => setTimeout(resolve, pageWaitMs));

      let html = await page.content();
      if (html.includes("Your browser hit a snag")) {
        console.warn("Ticketmaster returned a browser snag page.");
      } else if (await pageHasResale(page)) {
        console.log("Available Resale ticket card found.");
        await sendAlert();
        notified = true;
        break;
      } else {
        console.log("No available Resale ticket card found.");
      }
    } catch (error) {
      console.error("Check failed:", error.message);
    }

    if (!notified && !stopping) {
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
  }
}

async function shutdown() {
  stopping = true;
  if (browser) await browser.close().catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

run().catch(async error => {
  console.error(error);
  if (browser) await browser.close().catch(() => {});
  process.exit(1);
});
