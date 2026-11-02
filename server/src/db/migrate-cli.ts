import { createPool } from './pool';
import { migrate } from './migrator';

async function main() {
  const pool = createPool();
  try {
    if (process.argv.includes('--reset')) {
      if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database');
      await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      console.log('Schema dropped.');
    }
    const applied = await migrate(pool);
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to apply.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
