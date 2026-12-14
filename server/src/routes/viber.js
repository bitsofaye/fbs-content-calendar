// Viber bot webhook. Viber calls this when someone opens the bot (from the "Connect Viber" link on
// their Account page) or messages it. The link carries a signed code naming the person, so we can
// save their Viber id and send them notifications.
// Set it up once after deploying:  POST https://chatapi.viber.com/pa/set_webhook
//   { "url": "https://<your server>/api/viber/webhook", "event_types": ["conversation_started", "message"] }
//   with the header X-Viber-Auth-Token: <VIBER_BOT_TOKEN>   (or run: npm run viber:webhook -w server)
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { sendViber, userFromViberCode, viberConfigured, viberSignatureOk } from '../lib/channels.js';

const router = Router();

router.post('/webhook', async (req, res) => {
  if (!viberConfigured()) return res.status(404).end();
  if (!viberSignatureOk(req.rawBody, req.get('X-Viber-Content-Signature'))) return res.status(401).end();
  const e = req.body || {};
  const viberId = e.user?.id || e.sender?.id;
  // "conversation_started" carries the code from the link; a typed message can carry it too
  const code = e.context || (e.event === 'message' ? e.message?.text : null);
  const userId = userFromViberCode(code?.trim());
  if (viberId && userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, active: true } });
    if (user?.active) {
      await prisma.user.update({ where: { id: user.id }, data: { viberId, viberNotify: true } });
      // conversation_started may only answer through the response itself
      const welcome = `Hi ${user.name.split(' ')[0]}! Your Viber is now connected to the FBS Content Calendar. You'll get approvals, mentions and updates here.`;
      if (e.event === 'conversation_started') return res.json({ sender: { name: 'FBS Calendar' }, type: 'text', text: welcome });
      sendViber(viberId, welcome).catch(() => {});
    }
  }
  res.json({ ok: true });
});

export default router;
