export interface TelegramLinkIssue {
  token: string;
  expiresAt: Date;
}

export interface TelegramLinkTokenIssuer {
  issue(input: { userId: string; clinicId: string }): Promise<TelegramLinkIssue>;
  consume(input: { token: string; telegramUserId: string }): Promise<void>;
}
