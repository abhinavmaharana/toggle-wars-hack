// Shared between the /api/demo-phone route and the /live UI. No "server-only": the UI imports it.
// Contains only masked data and statuses, never a phone number.

export type DemoStepStatus = "off" | "placing" | "queued" | "ringing" | "in_progress" | "completed" | "sent" | "delivered" | "read" | "no_answer" | "failed";
export type DemoStep = { status: DemoStepStatus; label: string; detail?: string; history: { status: DemoStepStatus; at: number }[] };
export type DemoPhoneRun = { runId: string; startedAt: number; phoneMasked: string; call: DemoStep; whatsapp: DemoStep; message: string; script: string };
export type DemoPhoneState = { configured: { phone: boolean; call: boolean; whatsapp: boolean }; canCall: boolean; run: DemoPhoneRun | null };
export type DemoPhoneStartResponse = DemoPhoneState & { started: boolean; reason?: string };
