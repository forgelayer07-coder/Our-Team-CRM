# Put the CRM online for free

Two free services, neither asking for a card:

- **Turso** keeps the data (5 GB free).
- **Render Free** runs the app.

Render's free server erases its own disk whenever it restarts, so every save goes to Turso before the CRM says "saved".

## 1. Create the database (Turso)

1. Sign up at https://turso.tech on the Free plan.
2. Create a database named `team-crm`. Choose the region closest to India.
3. Copy the database **URL**. It starts with `libsql://`.
4. Create a **token** for this database with read and write access and no expiry, and copy it.

The token opens all your client data. Never put it in GitHub, WhatsApp or a screenshot.

## 2. Create the app (Render)

Use **New > Web Service**, choose `Our-Team-CRM`, and set:

| Field | Value |
|---|---|
| Region | Singapore |
| Build Command | `node --version` |
| Start Command | `node server.mjs` |
| Compute | **Free** |
| Advanced > Health check path | `/healthz` |

Do not add a disk. Under **Environment Variables**, add:

| Key | Value |
|---|---|
| `TURSO_URL` | the URL from step 1 |
| `TURSO_TOKEN` | the token from step 1 |
| `SETUP_CODE` | a long random code |
| `ONLINE` | `1` |
| `NODE_VERSION` | `24.14.0` |
| `TZ` | `Asia/Kolkata` |

`CRM_DATA_DIR` and `CRM_BACKUP_DIR` are not needed. The log should show `Database: online (Turso)`.

## 3. Create your admin account

Open the service address, enter the `SETUP_CODE`, and create your account. Then add teammates under **Team > Add member**. The setup code stops working after the first account.

## What to expect on the free plan

- The app sleeps after 15 minutes without use. The next person waits about a minute, then it is normal again.
- Free limits can change. If a monthly limit is reached, the app may stop until the next month, but the data stays in Turso.
- **Backup:** click **Team > Download backup** every week and keep the file safe. Free Turso can only go back 1 day.
- **Stop using Start CRM.bat** once the team is online. It uses a separate database on your PC.

## Updating to version 2

Download a backup first. The first start adds the new tables and columns and keeps all data. Do not go back to version 1 afterwards: it cannot open the upgraded database.

## Restore a downloaded backup

Keep the file. It is a complete copy, and opens on a PC by following "Restore a backup" in README.md.

Limits checked on 23 December 2026: [Turso pricing](https://turso.tech/pricing), [Render free services](https://render.com/docs/free).
