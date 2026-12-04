import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { DATABASE } from '../db/database.module';
import { seedPhase1 } from './seed';

async function main() {
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error('Refusing to load demo data into a production database. Pass --force if you mean it.');
  }
  // The seed assigns hundreds of work items: it never sends or queues email, whatever MAIL_HOST says (docs/RUN.md).
  delete process.env.MAIL_HOST;
  const app = configureApp(await NestFactory.create(AppModule, { logger: false }));
  await app.listen(0, '127.0.0.1');
  try {
    const summary = await seedPhase1(app.get(DATABASE), await app.getUrl(), (m) => console.log(`  ${m}`));
    console.log(`Seeded ${summary.users} people, ${summary.spaces.join(' and ')}, ${summary.items} work items.`);
    console.log(`Sprints: ${summary.sprints.join('; ')}.`);
    console.log('No email was sent or queued by the seed. To see assignment emails, run npm run mail:up and set MAIL_HOST (docs/RUN.md).');
    console.log(`Sign in as ${summary.admin} (site admin) or priya.nair (PTB admin), ravi.menon, tomas.berg, grace.liu (viewer), ines.costa (FIN only). Password for all: ${summary.password}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
