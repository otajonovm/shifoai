import { Injectable } from "@nestjs/common";
import { UnconfiguredLlmAdapter, UnconfiguredSttAdapter } from "@shifoai/ai";

@Injectable()
export class AiService {
  readonly llm = new UnconfiguredLlmAdapter();
  readonly stt = new UnconfiguredSttAdapter();
}
