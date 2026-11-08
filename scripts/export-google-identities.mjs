import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

if (!process.argv[2]) throw new Error('Informe o caminho privado do arquivo de destino.');
for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);
const app = initializeApp({
  credential: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) : applicationDefault(),
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
}, 'google-identity-migration');
try {
  const links = [];
  let pageToken;
  do {
    const page = await getAuth(app).listUsers(1000, pageToken);
    for (const user of page.users) {
      for (const provider of user.providerData) {
        if (provider.providerId === 'google.com') links.push({ uid: user.uid, google_subject: provider.uid, disabled: user.disabled, customClaims: user.customClaims ?? {} });
      }
    }
    pageToken = page.pageToken;
  } while (pageToken);
  await writeFile(resolve(process.argv[2]), JSON.stringify(links), { mode: 0o600, flag: 'wx' });
  console.log(JSON.stringify({ exportedGoogleIdentities: links.length }));
} catch {
  console.error('Não foi possível exportar os vínculos Google para o arquivo privado.');
  process.exitCode = 1;
}
