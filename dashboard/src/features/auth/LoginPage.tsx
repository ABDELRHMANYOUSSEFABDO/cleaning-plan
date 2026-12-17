import { CloudOff, DoorOpen, QrCode, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/core';
import { useAuth } from './AuthProvider';

const FEATURES = [
  { icon: QrCode, text: 'A unique QR per room — cleanings count only after a scan' },
  { icon: CloudOff, text: 'Works offline; scans sync without duplicates' },
  { icon: DoorOpen, text: 'Rooms, schedules and staff in one place' },
  { icon: ShieldCheck, text: 'Hash-chained proof trail — export PDF or CSV' },
];

export function LoginPage() {
  const { signIn, resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address');
    if (!password) return setError('Enter your password');
    setLoading(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function forgot() {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter your email first, then click “Forgot password?”');
    await resetPassword(email.trim().toLowerCase()).catch(() => undefined);
    toast.success('If an account exists, a reset link is on its way.');
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#0d1915] p-12 text-[#e6f1ec] lg:flex lg:flex-col">
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10" />
          <span className="font-display text-xl font-bold">Cleaning Plan</span>
        </div>
        {/* Signature visual: a door sticker being scanned — reticle, QR modules, the proof check. */}
        <svg viewBox="0 0 400 400" className="pointer-events-none absolute -right-20 top-1/2 size-[32rem] -translate-y-1/2" aria-hidden>
          <rect x="70" y="70" width="260" height="260" rx="28" fill="#13231d" />
          {Array.from({ length: 81 }, (_, i) => {
            const x = i % 9;
            const y = Math.floor(i / 9);
            const corner = (x < 3 && y < 3) || (x > 5 && y < 3) || (x < 3 && y > 5);
            const on = corner ? !(x % 2 === 1 && y % 2 === 1 && (x === 1 || x === 7) && (y === 1 || y === 7)) : (x * 7 + y * 13) % 3 === 0;
            return on ? <rect key={i} x={102 + x * 22} y={102 + y * 22} width="18" height="18" rx="4" fill={corner ? '#e6f1ec' : '#2c4a3f'} /> : null;
          })}
          <path d="M40 110V64a24 24 0 0 1 24-24h46M290 40h46a24 24 0 0 1 24 24v46M360 290v46a24 24 0 0 1-24 24h-46M110 360H64a24 24 0 0 1-24-24v-46" fill="none" stroke="#00c389" strokeWidth="10" strokeLinecap="round" />
          <circle cx="292" cy="292" r="58" fill="#00c389" />
          <path d="M266 293l18 18 34-36" fill="none" stroke="#03140e" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="relative mt-auto max-w-sm">
          <h2 className="text-4xl leading-[1.05] font-bold">
            Every room,
            <br />
            <span className="text-[#00c389]">proven clean.</span>
          </h2>
          <p className="mt-3 text-[#93a8a0]">The admin console for your cleaning plan.</p>
          <ul className="mt-8 space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[#c9d6d0]">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/8">
                  <Icon className="size-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5" noValidate>
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/favicon.svg" alt="" className="size-9" />
            <span className="font-semibold">Cleaning Plan</span>
          </div>
          <div>
            <h1 className="text-3xl font-bold">Sign in</h1>
            <p className="mt-1 text-muted">Admin accounts only — staff use the mobile app.</p>
          </div>
          {error ? (
            <div role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger">
              {error}
            </div>
          ) : null}
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" placeholder="admin@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-10" />
          </Field>
          <Field label="Password" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-10" />
          </Field>
          <div className="flex justify-end">
            <button type="button" onClick={forgot} className="text-[13px] font-medium text-accent-text hover:underline">
              Forgot password?
            </button>
          </div>
          <Button type="submit" loading={loading} className="h-11 w-full">
            Sign in
          </Button>
        </form>
      </main>
    </div>
  );
}
