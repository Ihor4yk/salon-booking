# Azure Key Vault Database Password

> **Status:** Provider code is implemented, but has not been tested against a deployed Azure resource. Azure identity, access, networking, and secret values require separate setup.

```text
Backend (system-assigned identity) ──token──▶ Key Vault
       ▲                              SecretClient.getSecret("DATABASE_PASSWORD")
       └──────── password ──────────── PostgreSQL pg Pool
```

The backend reads `KEY_VAULT_URL`, constructs `ManagedIdentityCredential` and `SecretClient`, then fetches `DATABASE_PASSWORD`. `DATABASE_URL` supplies the PostgreSQL host, port, username, and database; the fetched password is passed separately to `pg` Pool. Managed Identity authenticates to Key Vault, not PostgreSQL. See [`secret-provider.ts`](backend/src/infrastructure/secrets/secret-provider.ts) and [`client.ts`](backend/src/db/client.ts).

## Azure Portal setup

1. On the backend's Azure compute host, open **Identity → System assigned**, switch **Status** to **On**, and save. This is the identity used by `ManagedIdentityCredential`.
2. In Key Vault **Access control (IAM)**, assign **Key Vault Secrets User** to that identity at vault scope. The operator must be allowed to create role assignments. With legacy access policies, grant secret **Get** instead.
3. In **Secrets**, create `DATABASE_PASSWORD` with the current password for the PostgreSQL user in `DATABASE_URL`.
4. Configure the backend with `KEY_VAULT_URL=https://<vault-name>.vault.azure.net/` and a `DATABASE_URL` containing host, port, username, and database only. Restart/redeploy after changing application settings.

The host must have network/DNS access to Key Vault and PostgreSQL; configure routing, firewall rules, private endpoints, and database access as needed. The application does not provision these. The current PostgreSQL pool does **not** enable TLS/SSL or read TLS settings from `DATABASE_URL`; services requiring TLS need additional application configuration.

## Rotation and local mode

Rotation is not automatic. Coordinate updating the PostgreSQL password and Key Vault secret. The provider fetches the secret when `createDatabaseClient()` runs; an existing pool does not refresh it. Restart/recreate the backend client after rotation to load the new password.

Locally, leave `KEY_VAULT_URL` unset and set `POSTGRES_PASSWORD` in untracked `backend/.env`; the provider uses it instead of Azure. `DATABASE_URL` is still required. Start from [`backend/.env.example`](backend/.env.example). `.env` files are Git-ignored: never commit real credentials. The frontend receives neither password nor Key Vault credentials; secret lookup and database access stay in the backend and are not returned by the API.
