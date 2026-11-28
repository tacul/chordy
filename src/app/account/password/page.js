import { requireUserId } from '@/lib/session';
import { getDb } from '@/lib/db';
import { PasswordForm } from '@/components/password-form';

export const metadata = { title: 'Password' };
export const dynamic = 'force-dynamic';

export default async function PasswordPage() {
  const userId = await requireUserId();
  const hasPassword = Boolean(
    getDb().prepare("SELECT 1 FROM account WHERE userId = ? AND providerId = 'credential' AND password IS NOT NULL").get(userId),
  );
  return <PasswordForm hasPassword={hasPassword} />;
}
