// Concede ou revoga a permissão de operar o painel.
// Uso:  npm run operador -- bruna@cinedrivein.com
//       npm run operador -- bruna@cinedrivein.com --remover
//       npm run operador -- --listar
//
// A marcação é o que separa um operador de qualquer conta criada no Firebase:
// a chave web é pública, então sem ela um auto-cadastro entraria no painel.
import { getAuth } from '../src/config/firebase.js';

async function listar(): Promise<void> {
  const { users } = await getAuth().listUsers(1000);
  console.log(`${users.length} conta(s) no Firebase Auth:\n`);
  for (const u of users) {
    const eOperador = u.customClaims?.['operador'] === true;
    console.log(`  ${eOperador ? '✓ operador' : '  sem acesso'}  ${u.email ?? '(sem e-mail)'}`);
  }
}

async function marcar(email: string, remover: boolean): Promise<void> {
  const user = await getAuth().getUserByEmail(email);
  const claims = { ...(user.customClaims ?? {}) };

  if (remover) {
    delete claims['operador'];
  } else {
    claims['operador'] = true;
  }
  await getAuth().setCustomUserClaims(user.uid, claims);

  console.log(remover ? `Acesso revogado: ${email}` : `Agora é operador: ${email}`);
  // O token em uso continua válido até expirar (~1h). Para corte imediato,
  // revogue as sessões pelo console do Firebase.
  console.log('A mudança vale no próximo login (o token atual expira em até 1 hora).');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.includes('--listar')) {
    await listar();
    return;
  }

  const email = args.find((a) => !a.startsWith('--'));
  if (!email) {
    console.error('Informe o e-mail. Ex.: npm run operador -- bruna@cinedrivein.com');
    process.exit(1);
  }
  await marcar(email, args.includes('--remover'));
}

main()
  .then(() => process.exit(0))
  .catch((err: Error) => {
    console.error('Falhou:', err.message);
    process.exit(1);
  });
