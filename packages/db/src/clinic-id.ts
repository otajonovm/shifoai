const CLINIC_ID = /^[a-zA-Z0-9-]{8,64}$/;

export function assertClinicId(clinicId: string): string {
  if (!CLINIC_ID.test(clinicId)) {
    throw new Error("Invalid clinic id");
  }
  return clinicId;
}
