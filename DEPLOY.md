# Put the CRM online

This gives the team one secure address that works anywhere, and no PC has to stay on.
We use **Render**: about **$7.25 a month** ($7 for the smallest paid server, $0.25 for 1 GB of storage), before any tax.

Do not use Render's free plan. It cannot keep a disk, so the database would be lost.

## 1. Code on GitHub

The code is at https://github.com/forgelayer07-coder/Our-Team-CRM. Keep the repository private: **Settings > General > Danger Zone > Change visibility**.

The `backups` folder and database files are left out automatically, so client data never goes to GitHub.

## 2. Create the server on Render

1. Sign up at https://render.com and add a payment method.
2. Click **New > Blueprint**, connect GitHub and choose `Our-Team-CRM`.
3. Render reads `render.yaml` and shows one web service with a 1 GB disk in Singapore. Check the price, then apply.
4. Wait until the service shows **Live**.

## 3. Create your admin account

1. In Render, open the service, then **Environment**, and copy the value of `SETUP_CODE`.
2. Open the service address, which ends in `.onrender.com`.
3. Enter the setup code, your name, email and a strong password.
4. Add teammates under **Team > Add member**, and send each one the address.

The setup code stops working once the first account exists.

## 4. Use your own address (optional)

In the Render service, open **Settings > Custom Domains** and add, for example, `crm.yourdomain.in`. Render shows the DNS record to add at your domain provider, and sets up HTTPS.

## After it is online

- **Stop using Start CRM.bat.** It opens a separate database on your PC, so work entered there will not appear online.
- **Backups:** the CRM saves one backup a day on its disk, and Render keeps daily snapshots of the disk for 7 days. Also click **Team > Download backup** every week and store the file somewhere safe. It contains all client details.
- **Updates:** push changes to `main` and Render redeploys. The CRM is offline briefly while it restarts.

**Already entered clients on your PC?** The online CRM starts empty. Move the database across before the team starts using it.

## Free alternative: keep it on your PC

Cloudflare Tunnel can give the CRM on your PC a secure public address at no cost, but you need a domain managed by Cloudflare, and your PC must stay on. Set `ONLINE=1` for the CRM before exposing it. Guide: https://developers.cloudflare.com/tunnel/setup

Prices and limits checked on 23 December 2026: [Render pricing](https://render.com/pricing), [Render disks](https://render.com/docs/disks).
