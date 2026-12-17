# Ticketmaster Resale

A Docker-based Ticketmaster Resale monitor based on [Alertix](https://github.com/cozma/alertix). It checks an event page for Ticketmaster's `edp-quantity-filter-button` element and sends an email when that indicator appears.

> **Important:** This is a page-HTML heuristic inherited from Alertix, not a verified Resale inventory API. It detects the presence of a selector; it does not confirm ticket count or price. Verify availability on Ticketmaster.

## Run with Docker Compose

1. Clone the repository and enter its directory:
   ```bash
   git clone https://github.com/tordknudsen/Ticketmaster-Resale.git
   cd Ticketmaster-Resale
   ```
2. Create configuration:
   ```bash
   cp .env.example .env
   ```
3. Edit `.env` with the event URL and SMTP details.
4. Build and start:
   ```bash
   sudo docker compose up -d --build
   ```
5. Follow logs:
   ```bash
   sudo docker compose logs -f
   ```
6. Stop:
   ```bash
   sudo docker compose down
   ```

## Configuration

| Variable | Description | Default |
|---|---|---|
| `EVENT_URL` | Full Ticketmaster event URL | Required |
| `CHECK_INTERVAL_SECONDS` | Seconds between checks (minimum 15) | `60` |
| `PAGE_WAIT_MS` | Extra wait after page load | `5000` |
| `SMTP_HOST` | SMTP server hostname | Required |
| `SMTP_PORT` | SMTP port | `587` |
| `SMTP_SECURE` | Implicit TLS; usually true for port 465 | `false` |
| `SMTP_USER` | SMTP username | Required |
| `SMTP_PASS` | SMTP password/app password | Required |
| `EMAIL_FROM` | Sender address | Required |
| `EMAIL_TO` | Recipient(s), comma-separated | Required |

Keep `.env` private. It is excluded from Git.

## Behaviour

- Runs Chromium headlessly inside Docker.
- Reopens the configured event page repeatedly.
- Sends one email when the Resale indicator appears, then stops checking.
- Logs check results and errors to Docker logs.
- Handles Docker stop signals gracefully.

Ticketmaster may change its markup or challenge automated browsers. In that case the selector may stop working or the page may fail to load.
