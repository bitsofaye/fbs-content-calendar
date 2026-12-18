// ONE-OFF: deletes every post and idea (Idea bank) in every calendar, FBS and all clients.
// Their comments and activity history go with them. Clients, users, pillars, monthly themes
// and drive links are kept.
//
//   npm run wipe-posts -w server            (dry run: only shows how much would be deleted)
//   npm run wipe-posts -w server -- --yes   (really deletes; cannot be undone)
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const really = process.argv.includes('--yes');

try {
  const clients = await prisma.client.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const rows = await prisma.post.groupBy({ by: ['clientId', 'status'], _count: { _all: true } });
  const per = {};
  for (const r of rows) {
    const e = (per[r.clientId] ||= { posts: 0, ideas: 0 });
    if (r.status === 'IDEA') e.ideas += r._count._all;
    else e.posts += r._count._all;
  }
  let posts = 0;
  let ideas = 0;
  console.log('\nCalendar                                   posts   ideas');
  for (const c of clients) {
    const e = per[c.id] || { posts: 0, ideas: 0 };
    posts += e.posts;
    ideas += e.ideas;
    console.log(`${c.name.slice(0, 40).padEnd(42)} ${String(e.posts).padStart(6)}  ${String(e.ideas).padStart(6)}`);
  }
  const comments = await prisma.comment.count();
  const activity = await prisma.activityLog.count();
  console.log(`\nTotal: ${posts} posts, ${ideas} ideas, ${comments} comments, ${activity} activity entries.`);

  if (!really) {
    console.log('\nDry run: nothing was deleted. To delete all of the above, run again with  -- --yes\n');
  } else {
    // safety copy first, so the data can still be looked up (or restored) later
    const backup = {
      takenAt: new Date().toISOString(),
      posts: await prisma.post.findMany(),
      comments: await prisma.comment.findMany(),
      activity: await prisma.activityLog.findMany(),
    };
    const fs = await import('node:fs/promises');
    const file = new URL(`../backup-posts-${backup.takenAt.replace(/[:.]/g, '-')}.json`, import.meta.url);
    await fs.writeFile(file, JSON.stringify(backup, null, 1));
    console.log(`\nBackup saved: ${decodeURIComponent(file.pathname).replace(/^\/([A-Za-z]:)/, '$1')}`);
    const [, , deleted] = await prisma.$transaction([
      prisma.comment.deleteMany({}),
      prisma.activityLog.deleteMany({}),
      prisma.post.deleteMany({}),
    ]);
    console.log(`\nDeleted ${deleted.count} posts and ideas, with their comments and activity.\n`);
  }
} finally {
  await prisma.$disconnect();
}
