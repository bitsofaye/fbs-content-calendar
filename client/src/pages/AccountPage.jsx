import { useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, CheckCircle2, Mail, MessageCircle, MessageSquare, Send, Smartphone } from 'lucide-react';
import { useNotificationSettings, useSetNotifications, useTestNotification } from '../api/hooks';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../lib/api';

export default function AccountPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return toast.error('New passwords do not match');
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast.success('Password changed');
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="mx-auto max-w-lg p-4 sm:p-6">
      <h1 className="page-title mb-5">My account</h1>
      <div className="card mb-6 p-5 text-sm">
        <div className="grid grid-cols-[80px_minmax(0,1fr)] gap-y-2 sm:grid-cols-[100px_minmax(0,1fr)]">
          <span className="text-slate-500">Name</span>
          <span className="break-words">{user.name}</span>
          <span className="text-slate-500">Email</span>
          <span className="break-all">{user.email}</span>
          <span className="text-slate-500">Role</span>
          <span>{user.role === 'ADMIN' ? 'Admin' : `Client · ${user.client?.name ?? ''}`}</span>
        </div>
      </div>
      <NotificationSettings />
      <form onSubmit={onSubmit} className="card space-y-3 p-5">
        <h2 className="font-medium text-brand-700">Change password</h2>
        <div>
          <label className="label">Current password</label>
          <input type="password" className="input" value={form.currentPassword} onChange={set('currentPassword')} required autoComplete="current-password" />
        </div>
        <div>
          <label className="label">New password (min. 8 characters)</label>
          <input type="password" className="input" value={form.newPassword} onChange={set('newPassword')} required minLength={8} autoComplete="new-password" />
        </div>
        <div>
          <label className="label">Confirm new password</label>
          <input type="password" className="input" value={form.confirm} onChange={set('confirm')} required minLength={8} autoComplete="new-password" />
        </div>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </div>
  );
}

// Where my notifications go besides the bell: email, Discord, SMS, Viber
function NotificationSettings() {
  const { user } = useAuth();
  const { data, isLoading } = useNotificationSettings();
  const save = useSetNotifications();
  const test = useTestNotification();
  const [discord, setDiscord] = useState('');
  const [phone, setPhone] = useState(null);
  const busy = isLoading || save.isPending;
  const isAdmin = user.role === 'ADMIN';
  const notConfigured = isAdmin ? 'Not set up on the server yet (see the setup notes).' : 'FBS is still setting this up.';
  const testBtn = (channel, label) => (
    <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={test.isPending} onClick={() => test.mutate(channel)}>
      <Send className="h-3.5 w-3.5" /> {test.isPending && test.variables === channel ? 'Sending…' : label}
    </button>
  );
  if (!data) return <section className="card mb-6 p-5 text-sm text-slate-500">Loading notification settings…</section>;
  const phoneValue = phone ?? (data.sms.phone ? `0${data.sms.phone.slice(2)}` : '');

  return (
    <section className="card mb-6 space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-medium text-brand-700"><BellRing className="h-4 w-4" /> Notifications</h2>
        <p className="mt-1 text-xs text-slate-500">
          {isAdmin
            ? 'Get a message when a post is approved, needs edits or is rejected, when you are assigned or made the approver, and when someone @mentions you.'
            : 'Get a message when FBS sends a post for your approval, when a post you are working on is approved or needs edits, and when someone @mentions you.'}{' '}
          The bell in the app always shows them too. Pick as many as you like.
        </p>
      </div>

      {/* email */}
      <Channel icon={Mail} title="Email" status={data.email.configured ? null : notConfigured}>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#921259]" checked={data.email.on} disabled={busy} onChange={(e) => save.mutate({ emailNotify: e.target.checked })} />
          Email me at <b className="break-all">{data.email.address}</b>
        </label>
        {data.email.on && data.email.configured && testBtn('email', 'Send a test email')}
      </Channel>

      {/* Discord */}
      <Channel icon={MessageSquare} title="Discord">
        {data.discord.connected ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Connected to a Discord channel ({data.discord.hint})</span>
            {testBtn('discord', 'Send a test')}
            <button type="button" className="btn-ghost px-2 py-1 text-xs text-red-600" disabled={busy} onClick={() => save.mutate({ discordWebhook: null })}>Disconnect</button>
          </div>
        ) : (
          <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); save.mutate({ discordWebhook: discord.trim() }, { onSuccess: () => setDiscord('') }); }}>
            <div className="flex gap-2">
              <input className="input" placeholder="https://discord.com/api/webhooks/…" value={discord} onChange={(e) => setDiscord(e.target.value)} aria-label="Discord webhook link" />
              <button className="btn-primary shrink-0" disabled={busy || !discord.trim()}>Connect</button>
            </div>
            <p className="text-xs text-slate-500">In Discord: channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL, then paste it here.</p>
          </form>
        )}
      </Channel>

      {/* SMS */}
      <Channel icon={Smartphone} title="SMS (text message)" status={data.sms.configured ? null : notConfigured}>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ phone: phoneValue.trim() || null }, { onSuccess: () => setPhone(null) }); }}>
          <input className="input w-48" inputMode="tel" placeholder="0917 123 4567" value={phoneValue} onChange={(e) => setPhone(e.target.value)} aria-label="Mobile number" />
          {phone !== null && <button className="btn-secondary" disabled={busy}>Save number</button>}
        </form>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#921259]" checked={data.sms.on} disabled={busy || !data.sms.phone} onChange={(e) => save.mutate({ smsNotify: e.target.checked })} />
          Text me {data.sms.phone ? '' : <span className="text-xs text-slate-500">(save your number first)</span>}
        </label>
        {data.sms.on && data.sms.configured && testBtn('sms', 'Send a test SMS')}
      </Channel>

      {/* Viber */}
      <Channel icon={MessageCircle} title="Viber" status={data.viber.configured ? null : notConfigured}>
        {data.viber.connected ? (
          <>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[#921259]" checked={data.viber.on} disabled={busy} onChange={(e) => save.mutate({ viberNotify: e.target.checked })} />
              Send me Viber messages
            </label>
            <div className="flex flex-wrap gap-2">
              {data.viber.on && testBtn('viber', 'Send a test')}
              <button type="button" className="btn-ghost px-2 py-1 text-xs text-red-600" disabled={busy} onClick={() => save.mutate({ viberDisconnect: true })}>Disconnect Viber</button>
            </div>
          </>
        ) : data.viber.connectLink ? (
          <div className="space-y-1.5">
            <a className="btn-secondary" href={data.viber.connectLink}>
              <MessageCircle className="h-4 w-4" /> Connect Viber
            </a>
            <p className="text-xs text-slate-500">Opens the FBS Calendar bot in Viber (on this phone, or on a computer with Viber Desktop). The bot replies when you are connected; then refresh this page.</p>
          </div>
        ) : null}
      </Channel>
    </section>
  );
}

function Channel({ icon: Icon, title, status, children }) {
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Icon className="h-4 w-4 text-slate-500" />
        <span className="text-sm font-medium text-slate-800">{title}</span>
        {status && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">{status}</span>}
      </div>
      {children}
    </div>
  );
}
