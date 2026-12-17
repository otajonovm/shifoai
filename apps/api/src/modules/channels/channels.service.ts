import { Injectable } from "@nestjs/common";
import { defaultTelegramCapabilities, type ChannelCapabilities } from "@shifoai/channels";

@Injectable()
export class ChannelsService {
  capabilities(): ChannelCapabilities {
    return defaultTelegramCapabilities;
  }
}
