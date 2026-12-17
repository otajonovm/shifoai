import { BadRequestException, PipeTransform } from "@nestjs/common";

interface ZodLikeSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodLikeSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException("Validation failed");
    }
    return result.data;
  }
}
