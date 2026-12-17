import { Injectable } from "@nestjs/common";
import {
  createAiProviderFromEnv,
  UnconfiguredSttAdapter,
  type AiProvider,
  type SttAdapter,
} from "@shifoai/ai";

@Injectable()
export class AiService {
  readonly llm: AiProvider = createAiProviderFromEnv();
  readonly stt: SttAdapter = new UnconfiguredSttAdapter();
}
