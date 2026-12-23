import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { InstagramChannelService } from "../channels/instagram.service.js";
import { ConversationsService } from "./conversations.service.js";
import {
  InstagramConversationPoller,
  instagramPollEnabled,
  instagramPollIntervalMs,
} from "./instagram-poll.js";
import { RedisInstagramPollStore } from "./instagram-poll.store.js";

@Injectable()
export class InstagramPollService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InstagramPollService.name);
  private readonly store = new RedisInstagramPollStore();
  private readonly poller: InstagramConversationPoller;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(InstagramChannelService) private readonly instagram: InstagramChannelService,
    @Inject(ConversationsService) private readonly conversations: ConversationsService,
  ) {
    this.poller = new InstagramConversationPoller({
      listTargets: () => this.instagram.listPollTargets(),
      readAccessToken: (clinicId) => this.instagram.readAccessToken(clinicId),
      ingest: (clinicId, event) => this.conversations.handleInstagramInboundMessage(clinicId, event),
      store: this.store,
      logger: {
        log: (message) => this.logger.log(message),
        warn: (message) => this.logger.warn(message),
      },
    });
  }

  onModuleInit(): void {
    if (process.env["NODE_ENV"] === "test") return;
    if (!instagramPollEnabled()) {
      this.logger.log(JSON.stringify({ event: "instagram_poll_disabled" }));
      return;
    }
    const intervalMs = instagramPollIntervalMs();
    this.logger.log(
      JSON.stringify({
        event: "instagram_poll_started",
        intervalMs,
      }),
    );
    void this.poller.pollOnce();
    this.timer = setInterval(() => {
      void this.poller.pollOnce();
    }, intervalMs);
    this.timer.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.store.close();
  }
}
