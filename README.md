# Ticketmaster Resale

Docker app with a simple web UI for managing Ticketmaster event URLs, monitor settings, Gmail SMTP app-password configuration, and test emails. Based on [Alertix](https://github.com/cozma/alertix).

## Deploy

```bash
git clone https://github.com/tordknudsen/Ticketmaster-Resale.git
cd Ticketmaster-Resale
cp .env.example .env
nano .env
sudo docker compose up -d --build
```

Open `http://YOUR-SERVER-IP:8080` and sign in with username `admin` and the `ADMIN_PASSWORD` from .env.

## Web UI

- Add, remove, and save multiple Ticketmaster event URLs
- Configure Gmail SMTP host/port/account/app password, sender, and recipients
- Send a test email button (verifies SMTP and sends a test)
- Configure polling interval, extra page wait, and enable/pause monitoring
- Detect actual Resale ticket cards using the Resale icon, label, and available-ticket count (rather than generic Resale text)
- See recent monitor activity and last check time

For Gmail, enable 2-Step Verification on the Google account and create an App Password. Use `smtp.gmail.com`, port `587`, STARTTLS (secure toggle off), Gmail account as SMTP username, and the app password. Do not use your normal Google password.

## Security

- Web UI uses HTTP Basic Auth; set a strong `ADMIN_PASSWORD` in `.env`.
- Config is stored in `./data/config.json` on the host and persists across container updates. It includes SMTP credentials, so protect this directory and do not commit it.
- For remote access, put the UI behind HTTPS/reverse proxy or VPN; Basic Auth over plain HTTP is not encrypted.

## Monitoring logic

The monitor checks each saved event URL for the configured string in rendered HTML (default `edp-quantity-filter-button`) and emails whenever it finds it. It does not deduplicate alerts; if the indicator remains present, it can send another alert each polling cycle. This heuristic may not correspond exactly to available Resale inventory; verify on Ticketmaster.
