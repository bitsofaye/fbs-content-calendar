import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { badRequest, dateFromISO, notFound } from '../lib/http.js';
import { occasionCopy, occasionCreate, occasionUpdate } from '../lib/schemas.js';
import { requireAdmin, resolveClientId } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const day = (d) => (d ? d.toISOString().slice(0, 10) : null);
const serialize = (o) => ({ ...o, start: day(o.start), end: day(o.end) });
const yearRange = (y) => ({ gte: dateFromISO(`${y}-01-01`), lte: dateFromISO(`${y}-12-31`) });
const toDb = (b) => ({
  ...b,
  ...(b.start !== undefined ? { start: dateFromISO(b.start) } : {}),
  ...(b.end !== undefined ? { end: dateFromISO(b.end) } : {}),
});
// the same month and day in another year (Feb 29 becomes Feb 28)
function shiftYear(d, years) {
  if (!d) return null;
  const n = new Date(d);
  n.setUTCFullYear(n.getUTCFullYear() + years);
  if (n.getUTCDate() !== d.getUTCDate()) n.setUTCDate(0);
  return n;
}

// one calendar's occasions for one year, in date order
router.get('/', async (req, res) => {
  const clientId = resolveClientId(req.user, req.query.clientId);
  if (!clientId) throw badRequest('clientId is required');
  const year = Number(req.query.year);
  if (!Number.isInteger(year)) throw badRequest('year is required');
  const occasions = await prisma.occasion.findMany({
    where: { clientId, start: yearRange(year) },
    orderBy: [{ start: 'asc' }, { end: 'asc' }, { createdAt: 'asc' }],
  });
  res.json({ occasions: occasions.map(serialize) });
});

// which years each calendar already has occasions for (to copy from)
router.get('/years', requireAdmin, async (_req, res) => {
  const rows = await prisma.$queryRaw`SELECT "clientId", EXTRACT(YEAR FROM "start")::int AS year, COUNT(*)::int AS count FROM "Occasion" GROUP BY 1, 2 ORDER BY 2`;
  res.json({ years: rows });
});

router.post('/', requireAdmin, validate(occasionCreate), async (req, res) => {
  const occasion = await prisma.occasion.create({ data: toDb(req.valid.body) });
  res.status(201).json({ occasion: serialize(occasion) });
});

// copy a whole year (from this or another calendar) into the chosen year; dates keep their month and day
router.post('/copy', requireAdmin, validate(occasionCopy), async (req, res) => {
  const { clientId, year, fromClientId, fromYear } = req.valid.body;
  const source = await prisma.occasion.findMany({ where: { clientId: fromClientId, start: yearRange(fromYear) }, orderBy: { start: 'asc' } });
  if (!source.length) throw badRequest('There is nothing to copy from that year.');
  const shift = year - fromYear;
  const { count } = await prisma.occasion.createMany({
    data: source.map(({ id: _id, createdAt: _c, clientId: _cl, start, end, ...rest }) => ({
      ...rest,
      clientId,
      start: shiftYear(start, shift),
      end: shiftYear(end, shift),
      // copied dates are only a starting point: mark the moved ones to be checked
      ...(shift ? { confirmation: rest.confirmation && /provisional/i.test(rest.confirmation) ? rest.confirmation : `${rest.confirmation ? `${rest.confirmation}; ` : ''}check ${year} date` } : {}),
    })),
  });
  res.status(201).json({ ok: true, count });
});

router.patch('/:id', requireAdmin, validate(occasionUpdate), async (req, res) => {
  const found = await prisma.occasion.findUnique({ where: { id: req.params.id } });
  if (!found) throw notFound('Occasion not found');
  const occasion = await prisma.occasion.update({ where: { id: req.params.id }, data: toDb(req.valid.body) });
  res.json({ occasion: serialize(occasion) });
});

router.delete('/:id', requireAdmin, async (req, res) => {
  await prisma.occasion.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
});

export default router;
