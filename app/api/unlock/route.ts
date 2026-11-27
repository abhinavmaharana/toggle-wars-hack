import { cookies } from "next/headers";
import { UNLOCK_COOKIE, isUnlocked, passcodeConfigured, passcodeMatches, unlockToken } from "@/lib/auth";

// Gates the Roll out winner and Kill switch controls behind DEMO_PASSCODE.
// GET reports the state, POST unlocks, DELETE locks again.

export async function GET() {
  return Response.json({ unlocked: await isUnlocked(), configured: passcodeConfigured() });
}

export async function POST(request: Request) {
  if (!passcodeConfigured()) {
    return Response.json({ error: "Read-only demo: no passcode is set on this server." }, { status: 401 });
  }
  let passcode = "";
  try {
    const body = (await request.json()) as { passcode?: unknown };
    if (typeof body.passcode === "string") passcode = body.passcode.slice(0, 200);
  } catch {
    return Response.json({ error: "Send a JSON body with a passcode." }, { status: 400 });
  }
  if (!passcodeMatches(passcode)) {
    return Response.json({ error: "That passcode is not right." }, { status: 401 });
  }
  const jar = await cookies();
  jar.set(UNLOCK_COOKIE, unlockToken(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return Response.json({ unlocked: true });
}

export async function DELETE() {
  const jar = await cookies();
  jar.delete(UNLOCK_COOKIE);
  return Response.json({ unlocked: false });
}
