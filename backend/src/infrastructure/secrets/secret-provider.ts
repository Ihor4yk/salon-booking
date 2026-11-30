import { ManagedIdentityCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env'),
});

export async function getDatabasePassword(): Promise<string> {
  const keyVaultUrl = process.env['KEY_VAULT_URL'];

  if (!keyVaultUrl) {
    const password = process.env['POSTGRES_PASSWORD'];

    if (!password) {
      throw new Error(
        'POSTGRES_PASSWORD is required when KEY_VAULT_URL is not configured.',
      );
    }

    return password;
  }

  const credential = new ManagedIdentityCredential();
  const secretClient = new SecretClient(keyVaultUrl, credential);
  const secret = await secretClient.getSecret('DATABASE_PASSWORD');

  if (!secret.value) {
    throw new Error('Azure Key Vault secret DATABASE_PASSWORD is missing or empty.');
  }

  return secret.value;
}
