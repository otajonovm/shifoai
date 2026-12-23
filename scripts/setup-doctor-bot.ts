import {
  doctorBotTokenFromEnv,
  setupDoctorBotWebhook,
  webAppUrlFromEnv,
} from "../packages/ai/src/doctor-telegram.ts";

function required(name: string, value: string | null): string {
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

const token = required("DOCTOR_BOT_TOKEN", doctorBotTokenFromEnv());
const apiPublic = required(
  "API_PUBLIC_URL",
  process.env["API_PUBLIC_URL"]?.trim() || process.env["NEXT_PUBLIC_API_URL"]?.trim() || null,
);
const webhookUrl = `${apiPublic.replace(/\/$/, "")}/webhooks/doctor-telegram`;
const secret = process.env["DOCTOR_BOT_WEBHOOK_SECRET"]?.trim() || null;
const webAppUrl = webAppUrlFromEnv();

const result = await setupDoctorBotWebhook({
  token,
  webhookUrl,
  secretToken: secret,
  webAppUrl,
});

if (!result.webhook) {
  throw new Error("setWebhook failed");
}

console.log(
  JSON.stringify({
    webhookUrl,
    webhook: result.webhook,
    menuButton: result.menuButton,
    webAppUrl,
  }),
);
