import { expect, it } from "vitest";
import { NoopNotificationChannel } from "./notification-channel.js";

it("sends a notification without logging the body", async () => {
  const channel = new NoopNotificationChannel();
  await expect(
    channel.send({
      clinicId: "clinic01",
      recipientUserId: "user_1",
      title: "Qabul",
      body: "Eslatma",
    }),
  ).resolves.toBeUndefined();
});
