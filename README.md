# ForgeLayer Team CRM

Clients, follow-ups, projects and tasks for our team, in one place.

## Start

1. Double-click **Start CRM.bat**. Keep the black window open while the team is working.
2. The first time, create your admin account in the browser page that opens (http://localhost:4100).
3. Open **Team > Add member** to create an account for each teammate and choose their role. They must set their own password at the first login.
4. Teammates on the same Wi-Fi open the "Same Wi-Fi" address shown in the black window.

If Windows Firewall asks, allow **Private networks** only. Use the CRM on your own office or home Wi-Fi, not on public Wi-Fi: the connection is not encrypted.

## Daily use

| When | Do this |
|---|---|
| You met a company | **New client**: contact, need, next action and date |
| You have a client list in Excel | **Clients > Import**: choose the file, match the columns, check, import |
| Every morning | Open **Today** and clear what is due |
| After a call or meeting | **Log update**: what happened, stage, next action |
| Client says yes | Move the deal to **Won**. A project is created automatically |
| Work starts | Open the project, add tasks with an owner and a due date |
| Billing a client | **Invoices > New invoice**, then **Mark as sent**, then print or save as PDF |
| Money received | **Invoices > Record payment**. The project's received total updates itself |

An open deal must always have an owner, a next action and a date.

Stages: New, Met, Qualified, Demo, Proposal, Negotiation, Won, Lost.

## Roles

| Role | Can do |
|---|---|
| Admin | Everything, including members, roles and backups |
| Cluster manager | Clients, projects, tasks and billing in their own clusters |
| Sales | Their own clients and deals, and the projects that come from them |
| Developer | Projects they work on and their tasks. No client contacts, no amounts |
| Accounts | Invoices and payments for every project |
| Viewer | Sees everything except billing, changes nothing |
| Team member | Works on all clients, projects, tasks and billing. Cannot delete clients or projects |

Change these or add your own in **Team > Roles**. The server checks the role on every request.

## Clusters

A cluster is a sector, such as Manufacturing or School. Clients and projects belong to one. Each cluster has a lead, words that identify it (used to sort imported clients) and starter tasks that can be added to new projects. **Clusters > Sort into clusters** suggests a cluster for clients that have none.

## Other tools

- **Settings > Activity log** shows who changed what. **Settings > Recycle bin** brings back deleted clients, deals, projects and tasks.
- **Settings > My account** changes your password and logs out your other devices.
- **Settings > Business details** is printed on invoices. Ask your accountant what your invoices must show.
- Write `@name` in a comment to notify someone.

**Reports** shows how far deals get at each stage, value created and won over time, lost reasons, team performance, client sources and payments to collect. Pick 30 days, 90 days, 12 months or all time. Each period is compared with the one before it. Click any stage to see its list.

**Preview with sample data** (shown on Today and Reports until you have a deal) fills the screens with made-up clients in your browser only. Nothing is saved.

Press **Ctrl K** anywhere to search or jump. The sun icon switches light and dark mode.

## Import from Excel

Works with `.xlsx` and `.csv`, up to 5,000 rows. Any column names are fine: common ones are matched automatically and you can change them. Clients that are already in the CRM (same name or phone) are skipped, and rows with a problem are listed with the reason. Dates are read as day/month/year. Amounts such as `1.5 lakh` or `50k` work. There is a ready template on the first import screen.

## Data and backups

- Live database: `%LOCALAPPDATA%\ForgeLayerTeamCRM\crm.db` on the PC that runs the CRM. It is kept out of OneDrive on purpose, because syncing an open database can damage it.
- Backups: the `backups` folder here, one file per day, refreshed every hour while the CRM runs. The last 30 are kept. They contain client details, so do not share them or put them in Git.
- Run the CRM on **one PC only**. Two PCs would create two separate databases.

**Restore a backup:** close the black window. In `%LOCALAPPDATA%\ForgeLayerTeamCRM`, move `crm.db`, `crm.db-wal` and `crm.db-shm` (if present) to another folder. Copy the backup there, rename it to `crm.db`, and start the CRM.

**Forgotten password:** an admin sets a new one in **Team > Edit**. Keep two admins, so one can help the other.

## For developers

Needs Node.js 24 or newer. There are no packages to install.

- `server.mjs`: web server and API
- `access.mjs`: who can see and change what
- `records.mjs`: business rules; `auth.mjs`: login; `db.mjs`: tables and upgrades
- `public/`: frontend
- `remote.mjs`: saves to the free online database when `TURSO_URL` is set
- `npm test`: tests, on temporary databases

To put it online, follow [DEPLOY.md](DEPLOY.md).
