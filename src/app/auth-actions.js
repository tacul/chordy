'use server';

import { headers } from 'next/headers';
import { getAuth } from '@/lib/auth';
import { z } from 'zod';

const emailSchema = z.object({ email: z.string().trim().min(1, 'An email is required.').email('That does not look like an email.') });
const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code is six digits.') });

export async function sendSignInEmail(rawEmail) {
  const parsed = emailSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  try {
    // Sending the link also mints the code that travels in the same email, so this is the
    // only entry point; requesting a code directly would send nothing.
    await getAuth().api.signInMagicLink({
      // A dead link comes back to callbackURL with `?error=`; the home page opens the sign-in
      // dialog and says so.
      body: { email: parsed.data.email, callbackURL: '/' },
      headers: await headers(),
    });
    return { sent: true, email: parsed.data.email };
  } catch (error) {
    // The visitor is only told it failed; the log says why (an SMTP server that can't be reached,
    // refused credentials), without the address it was for.
    const cause = error?.cause?.message ? ` (${error.cause.message})` : '';
    console.error(`Sign-in email not sent: ${error?.code ? `${error.code} ` : ''}${error?.message ?? error}${cause}`);
    return { error: 'The email could not be sent. Try again in a moment.' };
  }
}

export async function verifySignInCode(email, rawCode) {
  const parsedEmail = emailSchema.safeParse({ email });
  const parsedCode = codeSchema.safeParse({ code: rawCode });
  if (!parsedEmail.success || !parsedCode.success) return { error: 'Check the code and try again.' };

  try {
    await getAuth().api.signInEmailOTP({
      body: { email: parsedEmail.data.email, otp: parsedCode.data.code },
      headers: await headers(),
    });
    return { ok: true };
  } catch {
    return { error: 'That code did not work. It may have expired.' };
  }
}

// Intentos de contrasena: las server actions no pasan por el limitador de better-auth, asi que
// este es el freno. Por direccion IP y por cuenta: 8 intentos cada 15 minutos.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function tooMany(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.first > WINDOW_MS) {
    attempts.set(key, { first: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

const passwordSchema = z.string().min(8, 'At least 8 characters.').max(128, 'At most 128 characters.');

export async function signInWithPassword(rawEmail, password) {
  const parsed = emailSchema.safeParse({ email: rawEmail });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!password) return { error: 'Enter your password.' };

  const requestHeaders = await headers();
  const ip = (requestHeaders.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  const email = parsed.data.email.toLowerCase();
  if (tooMany(`ip:${ip}`) | tooMany(`email:${email}`)) {
    return { error: 'Too many attempts. Wait 15 minutes, or sign in with a code.' };
  }

  try {
    await getAuth().api.signInEmail({ body: { email, password }, headers: requestHeaders });
    attempts.delete(`email:${email}`);
    return { ok: true };
  } catch {
    // Mismo mensaje para cuenta inexistente, sin contrasena o contrasena mala.
    return { error: 'Wrong email or password.' };
  }
}

export async function savePassword(currentPassword, newPassword) {
  const parsed = passwordSchema.safeParse(newPassword);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const requestHeaders = await headers();
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return { error: 'Sign in first.' };

  const { getDb } = await import('@/lib/db');
  const hasPassword = Boolean(
    getDb().prepare("SELECT 1 FROM account WHERE userId = ? AND providerId = 'credential' AND password IS NOT NULL").get(session.user.id),
  );

  try {
    if (hasPassword) {
      if (!currentPassword) return { error: 'Enter your current password.' };
      await auth.api.changePassword({
        body: { currentPassword, newPassword: parsed.data, revokeOtherSessions: false },
        headers: requestHeaders,
      });
    } else {
      await auth.api.setPassword({ body: { newPassword: parsed.data }, headers: requestHeaders });
    }
    return { ok: true };
  } catch (error) {
    return { error: hasPassword ? 'The current password is wrong.' : `The password could not be saved (${error?.message ?? 'error'}).` };
  }
}

export async function signOutEverywhere() {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {
    // Already signed out.
  }
}
