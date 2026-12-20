# KANDALA TECH® ULTIMATE BOT

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new?repo=kandala20/BLACK-SHADOW-)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/kandala20/BLACK-SHADOW-)
[![Deploy to Koyeb](https://www.koyeb.com/static/images/deploy/button.svg)](https://app.koyeb.com/deploy?type=git&repository=github.com/kandala20/BLACK-SHADOW-&branch=main&name=kandala-tech-bot)
[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://www.heroku.com/deploy?template=https://github.com/kandala20/BLACK-SHADOW-)

Node.js and Baileys WhatsApp bot maintained by KANDALA TECH. Commands are organized as modules in `commands/`, loaded and validated automatically at startup, and grouped by category in the image menu. The project keeps real implemented commands and reports when optional API-backed commands are not configured; it does not pad the catalog with placeholder commands.

## Run locally

Requires Node.js 22 or later.

```sh
npm ci
npm test
npm start
```

`.env.example` documents supported variables; the application does not load `.env` files automatically. Set variables in your shell or hosting dashboard. Set `OWNER_NUMBERS` to comma-separated digits-only international numbers. The default owner is `254743760083`. Set `MODE=private` to limit regular commands to configured owners. Prefix, timezone, API providers, and session path are environment-configurable.

## Add trusted command modules

Create a JavaScript module in `commands/` and export a default object with a category and commands:

```js
export default {
  category: 'EXAMPLE',
  commands: {
    hello: {
      description: 'Reply with a greeting',
      usage: 'hello',
      run: async ({ reply }) => reply('Hello!'),
    },
  },
};
```

The loader imports `.js` modules from this directory, checks command and alias names for collisions, and registers them at startup. Owner command `.reloadplugins` reloads these trusted files. As with any server-side JavaScript, files placed in `commands/` are trusted code and must be reviewed before deployment.

### Response-only plugins from WhatsApp

`.install`, `.addplugin`, and `.updateplugin` accept a replied-to JSON manifest with a name, description, and commands containing a name, description, and static response. Example:

```json
{
  "name": "greetings",
  "description": "Simple greetings",
  "commands": [
    { "name": "hello", "description": "Say hello", "response": "Hello, {user}!" }
  ]
}
```

These manifests can only register text responses; they cannot run JavaScript, access files, call APIs, or execute commands. Executable `.js` files received in chats are deliberately rejected: static scans do not safely sandbox arbitrary code. Use `.plugins`, `.plugininfo`, `.delplugin`, `.cmds`, `.addcmd name | response`, and `.delcmd` to manage installed manifests and text-only commands.

## Menu and group moderation

The `.menu` command shows the category menu with a generated image. Owners can reply to a photo with `.setmenuimage` (`.setmenupic` alias) to save a PNG, JPEG, or WebP menu image under `SESSION_DIR`; `.delmenuimage` restores the generated image. `.settheme` supports `black-gold`, `black-silver`, `purple-neon`, `cyber`, and `eagle`. `.setmenutext` sets a short caption line and `.resetmenu` clears menu customizations.

The command catalog also provides aliases for common names such as `.botinfo`, `.botstatus`, `.all`, `.grouplink`, `.staff`, `.play2`, `.video2`, `.tt`, `.img`, and `.ssweb`. `.inviteinfo` reads metadata from a supplied group invite link; `.wame` creates a WhatsApp chat link. Owners can use `.getsettings`, `.settimezone <IANA timezone>`, `.setownername <name>`, and `.setprofile` (reply to an image); group admins can use `.getgroupdesc`, `.getgroupprofile`, and `.setgroupprofile` (reply to an image). API-backed image, screenshot, news, and download aliases use the existing `API_BASE`/`API_KEY` provider configuration.

New advanced categories include persistent economy (`.balance`, `.daily`, `.work`, `.shop`), local games (`.guessnumber`, `.mathgame`, `.wordguess`, `.hangman`), education (`.studytimer`, `.timetable`, `.quiz`, `.acronyms`), public sports feeds (`.sportz`, `.sportschedule`, `.sportsleagues`, `.sportsnews`), public religion resources (`.quran`, `.bible`, `.dua`), search links (`.search`, `.duckduckgo`), security education and heuristics (`.accountsecurity`, `.recoveryguide`, `.privacycheck`, `.safelink`, `.suspiciouslink`), developer utilities (`.jsonformat`, `.regexcheck`, `.base64encode`, `.base64decode`, `.urlencode`, `.urldecode`), and timestamped configuration backups (`.backup`, `.exportsafe`).

Group admins can enable `.antilink on` and `.antispam on`. Link removal and spam deletion require the bot to have permission to delete group messages. Group configuration and warning counts are stored persistently. Welcome and goodbye messages can be toggled and edited with `.welcome`, `.goodbye`, `.setwelcome`, and `.setgoodbye`.

Owner announcements are sent only to chats that explicitly opt in with `.broadcastoptin`; chats can leave with `.broadcastoptout`.

## Pairing and persistent storage

The root service serves the pairing portal and health endpoint. Deploy one persistent service replica and mount a Railway Volume at `/app/session` (or set `SESSION_DIR` to the mount path). Pairing sessions, bot settings, custom commands, plugin manifests, and menu images are stored on that volume. Pairing sessions created by the web portal are kept under the volume's `pair/` directory and the newest registered session is restored on restart. The browser portal and Telegram pairing bot do not require a redeploy for each pairing request.

**Deploy once, then share the portal URL.** After the first deployment is healthy, open the service's public root URL and share it with people who need to link. Each person requests a pairing code on that page; linking additional numbers does not require another deployment. Keep one running replica: pairing requests are coordinated in that process, and the most recently linked session becomes the bot's active WhatsApp account. Pairing a number links its WhatsApp account to this bot, so only share the portal with people who understand and authorize that access.

Set `TELEGRAM_BOT_TOKEN` to enable Telegram pairing. Do not copy or publish files from the session volume: they contain credentials for the linked WhatsApp account.

Baileys may close a socket with status `515` immediately after issuing a phone-number pairing code. This is a normal restart-required signal, not a reason to wait two minutes or delete the session. The bot reconnects promptly while preserving the displayed code. If WhatsApp reports `401` before pairing completes, the terminal flow clears only stale auth files and requests a fresh code (up to three retries); the web portal marks that request failed so the user can request another code.

On transient disconnects after startup, the bot retries with bounded exponential backoff; failed reconnect startup attempts are retried too. A WhatsApp `401` on an already-registered session means WhatsApp invalidated the login and requires a new link. For genuinely continuous operation the hosting service must also stay running, avoid sleeping/free-tier suspension, and retain its persistent session directory—no bot can guarantee 24/7 service through a suspended host or revoked WhatsApp session.

Railway health checks use `/healthz`. For Railway, deploy the repository root, generate a public domain, and attach a persistent volume mounted at `/app/session`. Render configuration declares a persistent disk at the same path. The bot and portal are one process, so run one replica.

The deploy buttons above create the initial service only. Set `MODE=private`, check `OWNER_NUMBERS`, expose the service's assigned `PORT`, and configure persistent storage before relying on session recovery. Railway and Render support persistent disks/volumes as described below. Heroku dyno filesystems are ephemeral: its button can deploy the app, but WhatsApp sessions and settings may be lost on dyno replacement unless you provide persistent storage; do not treat Heroku as a persistent-session host by default.

### Pterodactyl Panel

The exportable Node.js 22 egg is `pterodactyl/egg-kandala-tech-ultimate-bot.json`.

1. In the Panel, import the egg under **Admin → Nests**, then create a server using its Node.js 22 image.
2. Allocate a port to the server and allow that allocation through the host firewall. The portal listens on Pterodactyl's `SERVER_PORT` automatically; do not override `PORT` unless you set it to the same allocated port.
3. Upload the project files (including `package.json` and `package-lock.json`) into the server root using the Panel's SFTP credentials. Do not upload `.env`, `node_modules`, or WhatsApp session credentials.
4. Configure `OWNER_NUMBERS` and `MODE=private` in the server's environment. Keep `SESSION_DIR=/home/container/session` so the session and bot settings remain in the server's persistent directory.
5. Start the server. The egg installs locked production dependencies with `npm ci --omit=dev` when needed, then starts the bot and portal. Open `http://<server-address>:<allocated-port>/` to use the pairing portal; `/healthz` is the health endpoint.

The server directory is preserved across restarts, but include `session/` in Pterodactyl backups to protect linked credentials and settings. Restrict panel/SFTP access: the session directory grants access to the linked WhatsApp account.

## API-backed commands

Download, AI, image, document, and related provider-backed commands require a compatible service configured through `API_BASE`/`API_KEY` or `AI_BASE`/`AI_KEY`. No provider is bundled or implied. Commands report that the provider is unconfigured when required.

The public Jikan API is used directly for anime search, ranking, character lookup, scheduling, and recommendations. Public ESPN endpoints are used directly for EPL scores, fixtures, and headlines. Public Quran and Bible endpoints are used by `.quran` and `.bible`. These public integrations do not require API keys, but they depend on third-party availability.

`QR`, WHOIS, RDAP, dictionary, currency, weather, IP lookup, and short-link commands use public endpoints; no credentials are bundled. Providers backed by `API_BASE` should expose compatible routes such as `/download/play`, `/download/ytmp3`, `/download/instagram`, `/anime/waifu`, `/news`, `/tools/image`, `/tools/ocr`, `/tools/tts`, and `/tools/screenshot`. The exact provider contract must match the upstream endpoint you configure.
