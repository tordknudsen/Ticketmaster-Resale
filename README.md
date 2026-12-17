# Ticketmaster Resale

Self-hosted Docker app for monitoring Ticketmaster event pages for available Resale ticket listings and sending email alerts. Includes a web UI for managing event URLs, monitor settings, and Gmail SMTP email configuration. Based on [Alertix](https://github.com/cozma/alertix).

## Installation

### Requirements

- Linux server (or another system that supports Docker)
- Docker Engine
- Docker Compose v2 (`docker compose`)
- Git

### 1. Clone the repository

```bash
git clone https://github.com/tordknudsen/Ticketmaster-Resale.git
cd Ticketmaster-Resale
```

### 2. Configure environment

Copy the example environment file and edit it:

```bash
cp .env.example .env
nano .env
```

Set a strong web UI password and optionally change the port:

```env
ADMIN_PASSWORD=replace-with-a-long-random-password
WEB_PORT=8080
```

Do not commit or share your `.env` file.

### 3. Build and start

```bash
sudo docker compose up -d --build
```

Docker builds the image, installs dependencies and Chromium, and starts the container in the background.

### 4. Open the web UI

Open `http://YOUR-SERVER-IP:8080` in your browser. If you changed `WEB_PORT`, use that port instead. Sign in with username `admin` and the `ADMIN_PASSWORD` value from `.env`.

### 5. Configure monitoring and email

In the web UI:

1. Add one or more Ticketmaster event URLs.
2. Set the check interval and optional extra page wait.
3. Enter SMTP details, sender address, and alert recipient.
4. Save the configuration and click **Send test email** to verify SMTP.
5. Ensure monitoring is enabled.

For Gmail, enable 2-Step Verification and create a Google App Password. Use `smtp.gmail.com`, port `587`, STARTTLS (secure toggle off), your Gmail address as SMTP username, and the App Password—not your normal Google password.

## Updating

From the repository directory, pull the latest code and rebuild:

```bash
git pull
sudo docker compose down
sudo docker compose up -d --build
```

The `./data` directory is mounted persistently and keeps your saved configuration when the container is recreated.

## Useful Docker commands

View logs:

```bash
sudo docker compose logs -f
```

Restart:

```bash
sudo docker compose restart
```

Stop:

```bash
sudo docker compose down
```

## Web UI features

- Add, remove, and save multiple Ticketmaster event URLs
- Configure Gmail SMTP host/port/account/app password, sender, and recipients
- Send a test email to verify SMTP settings
- Include the event title in Resale alert email subjects
- Toggle web UI login protection in the Security tab (disabled login means anyone with network access can change settings)
- Configure polling interval, extra page wait, and enable/pause monitoring
- Detect actual Resale ticket cards using the Resale icon, label, and available-ticket count, rather than generic Resale text
- View recent monitor activity and last check time

## Monitoring logic

The monitor uses Puppeteer Extra with the Stealth plugin to load Ticketmaster event pages. It looks for ticket-card elements with the `data-testid="ticketTypeInfo"` attribute that contain the Resale icon, the Resale label, and an availability count (for example, `2 tilgjengelig`). This aims to avoid false positives from generic Resale information or empty-state text. Ticketmaster may change its page structure or block automated browsing, so detection may occasionally need updating.

## Security and persistence

- The web UI uses HTTP Basic Auth by default. Set a strong `ADMIN_PASSWORD`. Login protection can be disabled in the Security tab; only do this on a trusted private network, since anyone who can reach the app can change settings.
- The app stores configuration, including SMTP credentials, in `./data/config.json`. Keep this directory private and back it up securely.
- Do not commit `.env` or `data/config.json`.
- For remote access, use HTTPS through a reverse proxy or access the app over a VPN. Basic Auth over plain HTTP does not encrypt traffic.
