export interface NotificationMessage {
  clinicId: string;
  recipientUserId: string;
  title: string;
  body: string;
}

export interface NotificationChannel {
  readonly kind: string;
  send(message: NotificationMessage): Promise<void>;
}

export class NoopNotificationChannel implements NotificationChannel {
  readonly kind = "noop";

  async send(_message: NotificationMessage): Promise<void> {
    await Promise.resolve();
  }
}
