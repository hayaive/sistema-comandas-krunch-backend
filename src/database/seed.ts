import ds from './data-source';
import { runSeed } from './run-seed';

/* npm run seed: aplica seed.sql y crea el admin inicial (ADMIN_USERNAME/ADMIN_PASSWORD). */
async function main(): Promise<void> {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password)
    throw new Error('Faltan ADMIN_USERNAME y/o ADMIN_PASSWORD');
  await ds.initialize();
  try {
    const hecho = await runSeed(ds, { username, password });
    console.log(
      hecho.length
        ? hecho.join('\n')
        : 'Nada que sembrar: la base ya tiene datos',
    );
  } finally {
    await ds.destroy();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
