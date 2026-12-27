# Run FamilyDream for your family

The app and its database stay on a computer at home. Cloudflare Tunnel makes it reachable from anywhere, and Cloudflare Access lets only your family through. The computer has to stay on and awake.

You need a Cloudflare account and a domain on it. The examples use `money.example.com`.

## 1. Set up the server

```bash
pnpm install
pnpm home:setup https://money.example.com
pnpm home:build
pnpm home:start
```

- `home:setup` writes `apps/api/.env.home` (settings and a random secret; keep it private) and creates an empty database, `apps/api/data/home.db`. It is separate from the development database.
- `home:start` serves the app at http://localhost:4300. It listens on this computer only.
- It refuses to start with the demo family's database, because that password is public.

## 2. Put a lock in front (Cloudflare Access)

Do this before step 3. Otherwise the app is open to everyone until you do.

1. In Cloudflare Zero Trust, open **Access controls → Applications → Create new application → Self-hosted and private → Add public hostname**.
2. Choose your domain and the subdomain `money`.
3. Add a policy with action **Allow** and an Include rule for **Emails**. List each family member's address. Kids without email can use a parent's address: the code only has to be typed on their device once per session.
4. Enable **One-time PIN** as the sign-in method.
5. Set the session duration to **one month**, the longest there is, so nobody has to do this often.

## 3. Open the tunnel

1. In the Cloudflare dashboard, open **Networking → Tunnels → Create a tunnel** and name it.
2. Choose macOS and run the install command it shows. It includes a secret token, so don't share it.
3. On the tunnel's **Routes** tab, add a **Published application**: subdomain `money`, your domain, service URL `http://localhost:4300`.

Open `https://money.example.com`. You should see Cloudflare's sign-in page first, then FamilyDream.

## 4. Create your family

Choose **Create a family account**. After the first family exists, sign-up closes by itself. Add the kids, then sign in on their devices with the family code from the **Family** tab. Each device needs that code once.

On each phone, open the site and choose **Add to Home Screen**. On iPhone and iPad this is also required for notifications, which you turn on under **Account**.

If the home-screen icon is missing, make `/manifest.json`, `/icon-180.png`, `/icon-192.png` and `/icon-512.png` public in the Access application (**Destinations → Public path overrides**). They contain nothing private.

## Backups

The server copies the database to `apps/api/backups` once a day and keeps the last 30.

```bash
pnpm home:backup                 # make one now
pnpm home:restore                # list them
pnpm home:restore <file>         # put one back (stop the server first)
```

A restore keeps the database it replaces, so you can undo it.

**These copies are on the same disk.** To survive a broken computer, set `BACKUP_DIR` in `.env.home` to a folder that syncs elsewhere, such as an external drive or a cloud folder. The files hold your family's finances and are not encrypted.

## Forgotten password

Without email, the person at the computer runs this and passes on the link:

```bash
pnpm home:reset-link parent@example.com
```

To send reset emails instead, set `SMTP_URL` and `MAIL_FROM` in `.env.home`.

## Updating

```bash
pnpm home:backup
git pull && pnpm install
pnpm home:migrate
pnpm home:build
```

Then restart `pnpm home:start`.

## Start by itself on a Mac

Save this as `~/Library/LaunchAgents/family.dream.plist`. Replace both paths; `which pnpm` shows the second one's folder.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>family.dream</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string><string>exec pnpm home:start</string></array>
  <key>WorkingDirectory</key><string>/Users/you/apps/family</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/path/to/pnpm/folder:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>/tmp/familydream.log</string>
  <key>StandardOutPath</key><string>/tmp/familydream.log</string>
</dict></plist>
```

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/family.dream.plist
```

It starts when you log in. In **System Settings → Energy**, stop the Mac from sleeping.

## All settings

See [`apps/api/.env.example`](../apps/api/.env.example).
