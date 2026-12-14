import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, unauthorized } from '../lib/http.js';
import { publicUser } from '../lib/serialize.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { mailConfigured, sendMail } from '../lib/mailer.js';
import { appUrl, renderEmail } from '../lib/notify.js';
import {
  DISCORD_WEBHOOK, normalizePhone, sendDiscord, sendSms, sendViber, smsConfigured, viberConfigured, viberConnectLink,
} from '../lib/channels.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await prisma.user.findUnique({
    where: { email },
    include: { client: { select: { id: true, name: true, slug: true, brandColor: true, secondaryColor: true, logoUrl: true, industry: true, deletedAt: true } } },
  });
  // same message for unknown email and wrong password
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    throw unauthorized('Incorrect email or password');
  }
  if (user.client?.deletedAt) throw unauthorized('This company was removed from the content calendar');
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(200),
});

router.post('/change-password', requireAuth, validate(changePasswordSchema), async (req, res) => {
  const { currentPassword, newPassword } = req.valid.body;
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) throw badRequest('Current password is incorrect');
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } });
  res.json({ ok: true });
});

// Email notifications: on/off for your own account, and whether the server can send email at all
router.get('/email', requireAuth, (req, res) => {
  res.json({ emailNotify: req.user.emailNotify, configured: mailConfigured() });
});

router.patch('/email', requireAuth, validate(z.object({ emailNotify: z.boolean() })), async (req, res) => {
  const user = await prisma.user.update({ where: { id: req.user.id }, data: { emailNotify: req.valid.body.emailNotify } });
  res.json({ emailNotify: user.emailNotify, configured: mailConfigured() });
});

// The first-time tour was finished or skipped: don't start it by itself again (it can still be replayed)
router.post('/tour/done', requireAuth, async (req, res) => {
  await prisma.user.update({ where: { id: req.user.id }, data: { tourDoneAt: new Date() } });
  res.json({ ok: true });
});

// ---------- Where my notifications go: email, Discord, SMS, Viber ----------

function channelSettings(u) {
  return {
    email: { on: u.emailNotify, configured: mailConfigured(), address: u.email },
    discord: { connected: Boolean(u.discordWebhook), hint: u.discordWebhook ? `…${u.discordWebhook.slice(-6)}` : null },
    sms: { on: u.smsNotify, phone: u.phone, configured: smsConfigured() },
    viber: { on: u.viberNotify, connected: Boolean(u.viberId), configured: viberConfigured(), connectLink: viberConnectLink(u.id) },
  };
}

router.get('/notifications', requireAuth, (req, res) => res.json(channelSettings(req.user)));

const channelsSchema = z.object({
  emailNotify: z.boolean().optional(),
  discordWebhook: z.union([z.string().trim().regex(DISCORD_WEBHOOK, 'Paste the whole Discord webhook link (https://discord.com/api/webhooks/…)'), z.literal(''), z.null()]).optional(),
  phone: z.union([z.string().trim().max(30), z.null()]).optional(),
  smsNotify: z.boolean().optional(),
  viberNotify: z.boolean().optional(),
  viberDisconnect: z.literal(true).optional(),
});

router.patch('/notifications', requireAuth, validate(channelsSchema), async (req, res) => {
  const b = req.valid.body;
  const data = {};
  if (b.emailNotify !== undefined) data.emailNotify = b.emailNotify;
  if (b.discordWebhook !== undefined) data.discordWebhook = b.discordWebhook || null;
  if (b.phone !== undefined) {
    if (b.phone && !normalizePhone(b.phone)) throw badRequest('Enter a Philippine mobile number, e.g. 0917 123 4567');
    data.phone = b.phone ? normalizePhone(b.phone) : null;
    if (!data.phone) data.smsNotify = false;
  }
  if (b.smsNotify !== undefined) {
    if (b.smsNotify && !(data.phone ?? req.user.phone)) throw badRequest('Add your mobile number first');
    data.smsNotify = b.smsNotify;
  }
  if (b.viberNotify !== undefined) data.viberNotify = b.viberNotify;
  if (b.viberDisconnect) Object.assign(data, { viberId: null, viberNotify: false });
  const user = await prisma.user.update({ where: { id: req.user.id }, data });
  res.json(channelSettings(user));
});

// a sample on one channel, to check it arrives
router.post('/notifications/test', requireAuth, validate(z.object({ channel: z.enum(['email', 'discord', 'sms', 'viber']) })), async (req, res) => {
  const u = req.user;
  const first = u.name.split(' ')[0];
  const url = appUrl();
  try {
    switch (req.valid.body.channel) {
      case 'email': {
        if (!mailConfigured()) throw badRequest('Email is not set up on the server yet. FBS needs to add the email service key first.');
        const { html, text } = renderEmail({ heading: `Hi ${first}, email notifications work`, button: { label: 'Open the content calendar', url } });
        await sendMail({ to: { email: u.email, name: u.name }, subject: 'Test email from the FBS Content Calendar', html, text });
        break;
      }
      case 'discord':
        if (!u.discordWebhook) throw badRequest('Add your Discord webhook link first');
        await sendDiscord(u.discordWebhook, { title: `Hi ${first}, Discord notifications work`, text: `You'll get approvals, mentions and updates from the FBS Content Calendar here.\n[Open the content calendar](${url})`, url });
        break;
      case 'sms':
        if (!smsConfigured()) throw badRequest('SMS is not set up on the server yet. FBS needs to add the SMS service key first.');
        if (!u.phone) throw badRequest('Add your mobile number first');
        await sendSms(u.phone, `FBS Content Calendar: hi ${first}, SMS notifications work.`);
        break;
      default:
        if (!viberConfigured()) throw badRequest('Viber is not set up on the server yet. FBS needs to add the Viber bot first.');
        if (!u.viberId) throw badRequest('Connect Viber first');
        await sendViber(u.viberId, `Hi ${first}, Viber notifications from the FBS Content Calendar work.\n${url}`);
    }
  } catch (e) {
    if (e.status) throw e;
    console.error('[notify test]', e.message);
    throw badRequest(`It could not be sent: ${e.message}`);
  }
  res.json({ ok: true });
});

// Sends yourself a sample, to check that emails arrive (and don't land in spam)
router.post('/email/test', requireAuth, async (req, res) => {
  if (!mailConfigured()) throw badRequest('Email is not set up on the server yet. FBS needs to add the email service key first.');
  const { html, text } = renderEmail({
    heading: `Hi ${req.user.name.split(' ')[0]}, email notifications work`,
    button: { label: 'Open the content calendar', url: appUrl() },
  });
  try {
    await sendMail({ to: { email: req.user.email, name: req.user.name }, subject: 'Test email from the FBS Content Calendar', html, text });
  } catch (e) {
    console.error('[email]', e.message);
    throw badRequest('The email service refused the email. Check the key and that the sender address is verified.');
  }
  res.json({ ok: true, to: req.user.email });
});

export default router;
