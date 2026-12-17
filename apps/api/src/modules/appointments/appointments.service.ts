import { Injectable } from "@nestjs/common";
import { assertClinicId } from "@shifoai/db";

// Domain module. Do not import channels, ai, or notifications.

@Injectable()
export class AppointmentsService {
  scope(clinicId: string): string {
    return assertClinicId(clinicId);
  }
}
