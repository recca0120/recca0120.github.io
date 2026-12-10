---
title: 'Self-Hosting Headscale: From Install to an iPhone Reaching Your Home Mac Through a Synology'
description: 'Install Headscale v0.29 with Docker and Caddy, log in an iPhone, set up a Synology as a subnet router, then reach your home Mac from an iPhone on the go. Every command is included, plus why it cannot sit behind the Cloudflare proxy.'
slug: headscale-self-hosted-tailscale
date: '2026-12-10T21:30:00+08:00'
image: featured.jpg
categories:
- DevOps
tags:
- Headscale
- Tailscale
- Docker
- Synology
draft: false
---

[Tailscale](https://tailscale.com/) is great, but device logins, keys and network settings are all managed by Tailscale's cloud control server. [Headscale](https://github.com/juanfont/headscale) is an open-source implementation of that control server: clients keep using the official Tailscale apps, they just point at a server you run yourself.

This post walks through it from scratch. The end goal:

```text
iPhone (cellular) → Headscale coordination → Synology (subnet router) → home network → Mac
```

In order:

1. Install Headscale on a host with a public IP
2. Connect the simplest client first: an iPhone
3. Set up the Synology as a subnet router
4. Reach the home Mac from the iPhone while away

> Version: Headscale v0.29.8. Replace `headscale.example.com` with your own domain. The home subnet `192.168.50.0/24` and the Mac at `192.168.50.20` are examples.

I covered the basic Tailscale container setup on a Synology in [Tailscale in Docker on a Synology NAS]({{< ref "/post/synology-tailscale-docker-subnet-router" >}}); this post only covers what changes when switching it to Headscale.

## Prerequisites

- **A host with a public IP.** I use a free Oracle Cloud VM (Ubuntu 24.04, 1 GB RAM); Headscale is light enough for that. Install Docker on it first.
- **A domain**, with an A record pointing at the host, e.g. `headscale.example.com`.
- **Firewall open for 80/tcp and 443/tcp.** Cloud hosts usually have a cloud-level firewall on top of the host's own (on Oracle Cloud, the VCN Security List).

### No Cloudflare proxy on the DNS record

If your DNS is on Cloudflare, this record must be **DNS only (grey cloud)**. The [official docs](https://headscale.net/stable/ref/integration/reverse-proxy/#cloudflare) say plainly that the Cloudflare proxy and Cloudflare Tunnel are unsupported:

> Running Headscale behind a Cloudflare Proxy or Cloudflare Tunnel is not supported and will not work as Cloudflare does not support WebSocket POSTs as required by the Tailscale protocol.

When a Tailscale client talks to the control server, it starts a **protocol upgrade with a POST request** (`Upgrade: tailscale-control-protocol`). Cloudflare only forwards the GET-style upgrade used by regular WebSockets, so the request gets dropped and the client can't register. Cloudflare will warn that the record exposes your host's IP; you have to accept that.

## Headscale has no UI. Do you still need Nginx?

Headscale indeed has no web interface; everything is managed with the CLI on the server. But the reverse proxy isn't there for a UI, it's there for **HTTPS**. The [official requirements](https://headscale.net/stable/setup/requirements/) say Headscale is served via HTTPS on port 443, and Tailscale clients assume 443 in certain situations.

So something has to handle the HTTPS certificate. Three options:

| Option | Pros | Cons |
|---|---|---|
| **Caddy reverse proxy** (used here) | Gets and renews Let's Encrypt certificates automatically; a few lines of config; other sites on the same host can share 443 later | One more container |
| Headscale's built-in Let's Encrypt | Single container | Headscale takes over 80 and 443, so the host can't serve other sites |
| Nginx + certbot | Reuse Nginx if you already run it | Certificates must be obtained and renewed with certbot; longer config |

This post uses Caddy. The other two, including how to get a Let's Encrypt certificate for Nginx, are under "More options" at the end.

## Installing Headscale

### 1. Directories and config

```bash
mkdir -p ~/headscale/config ~/headscale/lib
cd ~/headscale
```

Start from the example config **for the exact version** you run:

```bash
curl -fsSL -o config/config.yaml \
  https://raw.githubusercontent.com/juanfont/headscale/v0.29.8/config-example.yaml
```

> Gotcha: the docs on the GitHub main branch say you can generate the example config with `headscale generate config`, but that's an unreleased feature; v0.29.8 doesn't have it. Follow the docs at [headscale.net/stable](https://headscale.net/stable/), which match the released version.

Open `config/config.yaml` and change four things:

```yaml
# URL clients connect to
server_url: https://headscale.example.com

# Let Caddy on the same Docker network reach it (default is 127.0.0.1 only)
listen_addr: 0.0.0.0:8080

# Trust real-IP headers from Caddy; this is the fixed subnet from the compose file below
trusted_proxies:
  - 172.30.0.0/24

dns:
  # MagicDNS domain; must differ from the server_url domain
  base_domain: tailnet.internal
```

`.internal` is a top-level domain ICANN reserves for private use, so it can't collide with a real domain. With MagicDNS on, devices in the tailnet can reach each other as `device-name.tailnet.internal`.

Check the config before going further:

```bash
docker run --rm -v ./config:/etc/headscale:ro -v ./lib:/var/lib/headscale \
  docker.io/headscale/headscale:0.29.8 configtest
```

### 2. Caddyfile

Create `Caddyfile` in `~/headscale`, adapted from the [official Caddy example](https://headscale.net/stable/ref/integration/reverse-proxy/#caddy):

```text
# Tailscale clients probe /generate_204 for captive portals; redirect the rest to HTTPS
http://headscale.example.com {
	handle /generate_204 {
		respond 204
	}
	handle {
		redir https://{host}{uri}
	}
}

headscale.example.com {
	reverse_proxy headscale:8080 {
		header_up True-Client-IP {remote_host}
		header_up X-Real-IP {remote_host}
	}
}
```

### 3. docker-compose.yml

```yaml
services:
  headscale:
    image: docker.io/headscale/headscale:0.29.8
    container_name: headscale
    restart: unless-stopped
    read_only: true
    tmpfs:
      - /var/run/headscale
    volumes:
      - ./config:/etc/headscale:ro
      - ./lib:/var/lib/headscale   # SQLite database and keys; back this up
    command: serve
    healthcheck:
      test: ["CMD", "headscale", "health"]
    networks:
      - headscale-net

  caddy:
    image: caddy:2
    container_name: caddy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data   # certificates live here; delete it and every rebuild requests new ones
    depends_on:
      - headscale
    networks:
      - headscale-net

networks:
  headscale-net:
    ipam:
      config:
        - subnet: 172.30.0.0/24   # fixed subnet, matches trusted_proxies in config.yaml

volumes:
  caddy_data:
```

Key points:

- **Pin the version**; don't use `latest`. Headscale is still 0.x and versions often include breaking changes.
- **Headscale has no `ports:`**; it's only reachable through Caddy.
- The image is distroless with no shell, so the health check calls `headscale health` directly, which checks database connectivity.

> Gotcha: the compose example in the main-branch docs uses `headscale debug health`. v0.29.8 has no such subcommand; it just prints the help text and exits with 0, so the health check always passes. I copied it at first, and the container showed healthy while checking nothing at all.

### 4. Start and verify

```bash
docker compose up -d
docker compose ps
docker logs caddy 2>&1 | grep -i certificate
```

When Caddy gets the certificate, the log shows `certificate obtained successfully`; it took about 10 seconds for me. Headscale logs this warning, which is expected because Caddy in front handles TLS:

```text
WRN listening without TLS but ServerURL does not start with http://
```

Check from outside:

```bash
curl https://headscale.example.com/health
# {"status":"pass"}
```

### 5. Create a user

The Headscale CLI lives in the container, so prefix commands with `docker exec headscale`:

```bash
docker exec headscale headscale users create alice
docker exec headscale headscale users list
```

`users list` shows the user's numeric ID, which you'll need when creating keys.

## First device: the iPhone

The iOS Tailscale app has nowhere to paste a key, so it joins by "the app sends a login request, the server approves it":

1. Open the Tailscale app, tap the account icon in the top right, and choose **Log in…**
2. Tap the options menu in the top right and choose **Use custom coordination server**
3. Enter `https://headscale.example.com`
4. The app opens a page showing a command:

```text
headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user USERNAME
```

Replace `USERNAME` with the user you created and run it on the server:

```bash
docker exec headscale headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user alice
```

iOS doesn't let apps read the device name, so the node shows up as `localhost`. Look up its ID and give it a recognizable name:

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes rename --identifier 1 iphone
```

> After my first approval the iPhone stayed offline. Going through the login flow again in the app and approving the new `auth-id` fixed it. Headscale recognizes the same machine and reuses the existing node and IP instead of adding another one.

The iPhone app can store several accounts and switch between them, so you don't need to log out of official Tailscale.

### Other platforms

- **macOS / Linux CLI**: `tailscale login --login-server https://headscale.example.com` prints a URL; approve it on the server with `auth register` the same way. You can also add `--auth-key` with a pre-auth key to skip approval; creating one is covered in the Synology section below.
- **macOS GUI**: Option-click the Tailscale menu bar icon, go to **Debug → Custom Login Server**, and choose **Add Account...**.
- Steps for Android, Windows and Apple TV are in the [official docs](https://headscale.net/stable/usage/connect/apple/).

## Synology: a subnet router on Headscale

The Synology runs the `tailscale/tailscale` container, which isn't suited to interactive login, so use a **pre-auth key**: the server creates a key and the container logs in with it on startup.

> A device can only be logged in to one tailnet at a time. Once the Synology moves to Headscale, it leaves official Tailscale, and devices still on the official tailnet can't reach it.

### 1. Create a pre-auth key

`--user` takes the user's **numeric ID**, not the name. Setting things up on the NAS may take a while, so give it 24 hours:

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 24h
```

By default it's single-use. `--reusable` makes it reusable; `--ephemeral` means nodes are deleted automatically after being offline for a while, which suits CI or temporary containers.

> A pre-auth key is a ticket into your tailnet. Don't paste it into chats or screenshots.

### 2. Change the container's environment variables

In Container Manager, edit the Tailscale container:

| Variable | Value |
|---|---|
| `TS_AUTHKEY` | the `hskey-auth-...` you just created |
| `TS_EXTRA_ARGS` | `--login-server=https://headscale.example.com` |
| `TS_ROUTES` | `192.168.50.0/24` (your home subnet) |
| `TS_STATE_DIR` | a new directory, e.g. `/var/lib/tailscale-headscale` |
| `TS_HOSTNAME` | `synology` |

**If the Synology was on official Tailscale before, you must change `TS_STATE_DIR`.** The old directory holds the official login, and with `TS_AUTH_ONCE=true` the container just reuses it and never contacts Headscale. A new directory forces a fresh login, and keeping the old one means you can switch back by changing the path back. Mount a volume for the new path too, or the state is lost when the container is recreated.

Set `TS_HOSTNAME` as well. My Synology first reported its name as `headscale`, Headscale turned it into `headscale-1`, and it was easy to confuse with the server itself.

### 3. Approve the route

After restarting the container, check the node and its advertised routes on the server:

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes list-routes
```

```text
ID | Hostname | Approved | Available       | Serving (Primary)
2  | synology |          | 192.168.50.0/24 |
```

The route is available but not yet approved. Approve it:

```bash
docker exec headscale headscale nodes approve-routes --identifier 2 --routes 192.168.50.0/24
```

```text
ID | Hostname | Approved        | Available       | Serving (Primary)
2  | synology | 192.168.50.0/24 | 192.168.50.0/24 | 192.168.50.0/24
```

This is the equivalent of "Edit route settings → check the subnet" in the official admin console. Headscale's `node.expiry` defaults to 0, so nodes registered with a pre-auth key never expire and there's no "Disable key expiry" step.

If the node already registered under another name, rename it on the server:

```bash
docker exec headscale headscale nodes rename --identifier 2 synology
```

## Testing: iPhone to the home Mac

First confirm both devices are online on the server:

```bash
docker exec headscale headscale nodes list
```

The `Connected` column should say `online`.

Then **turn off Wi-Fi** on the iPhone, switch to cellular, and make sure the Tailscale app is switched on. Connect to the Mac's LAN IP with an SSH or VNC app:

- SSH: `192.168.50.20`, port 22 (enable "Remote Login" under System Settings → General → Sharing on the Mac)
- Screen sharing: `vnc://192.168.50.20` (enable "Screen Sharing")

If it connects, the whole path works. The Mac doesn't need Tailscale installed; the Synology forwards traffic into the home subnet.

> The iOS and macOS apps accept subnet routes by default. Linux CLI clients need `tailscale set --accept-routes` to route through the Synology. Conversely, a machine that's already on `192.168.50.0/24` (say the home Mac also runs Tailscale) should **not** enable `--accept-routes`, or its own LAN traffic may be sent through the Synology. In that case, ignore the `Some peers are advertising routes but --accept-routes is false` message.

## More options

### Let Headscale get its own certificate (no reverse proxy)

Remove Caddy from the compose file, publish the ports on Headscale, and change `config.yaml` to:

```yaml
server_url: https://headscale.example.com
listen_addr: 0.0.0.0:443

acme_email: "you@example.com"
tls_letsencrypt_hostname: headscale.example.com
tls_letsencrypt_challenge_type: HTTP-01
tls_letsencrypt_listen: ":http"          # HTTP-01 validation listens on port 80
tls_letsencrypt_cache_dir: /var/lib/headscale/cache
```

```yaml
    ports:
      - "80:80"
      - "443:443"
```

`trusted_proxies` isn't needed. I didn't test this setup; it follows the v0.29.8 example config and the [official TLS docs](https://headscale.net/stable/ref/tls/).

### Nginx + Let's Encrypt (certbot)

If Nginx is already installed via apt, or you know it better, you can use it. The big difference from Caddy is that **Nginx doesn't obtain certificates itself**; certbot handles that.

> The Nginx config here is adapted from the [official example](https://headscale.net/stable/ref/integration/reverse-proxy/#nginx). I ran `nginx -t` on Nginx 1.24 to confirm the syntax, but didn't connect clients through it.

**1. Expose Headscale's 8080 to localhost only.** Remove the `caddy` service from the compose file and bind Headscale to `127.0.0.1` so it's unreachable from outside:

```yaml
  headscale:
    # ...rest as above
    ports:
      - "127.0.0.1:8080:8080"
```

Keep `trusted_proxies` at `172.30.0.0/24`. When Nginx on the host connects to `127.0.0.1:8080`, Docker forwards it and Headscale sees the network's gateway (`172.30.0.1`) as the source.

**2. Install Nginx and certbot:**

```bash
sudo apt install nginx certbot python3-certbot-nginx
```

**3. Get the certificate.** Make sure DNS points at this host and port 80 is reachable, then:

```bash
sudo certbot certonly --nginx -d headscale.example.com \
  --deploy-hook "systemctl reload nginx"
```

- `certonly`: only obtain the certificate; don't let certbot edit the Nginx config. We write it ourselves.
- `--nginx`: answer Let's Encrypt's HTTP-01 challenge through Nginx; the default site is enough at this point.
- `--deploy-hook`: reload Nginx after every successful renewal so the new certificate takes effect.

On success, the certificate lands in `/etc/letsencrypt/live/headscale.example.com/`. The apt certbot package ships a systemd timer for automatic renewal; check it with:

```bash
systemctl list-timers | grep certbot
sudo certbot renew --dry-run
```

**4. Write the Nginx config.** Create `/etc/nginx/conf.d/headscale.conf`:

```nginx
upstream headscale {
  zone upstreams 64K;
  server 127.0.0.1:8080 max_fails=1 fail_timeout=5s;
  keepalive 2;
}

# Tailscale upgrades the protocol with a POST; Upgrade/Connection headers must be forwarded
map $http_upgrade $connection_upgrade {
  default keep-alive;
  ''      close;
}

server {
  listen 80;
  listen [::]:80;
  server_name headscale.example.com;

  # Tailscale captive portal detection
  location = /generate_204 {
    return 204;
  }

  location / {
    return 301 https://$server_name$request_uri;
  }
}

server {
  listen 443 ssl http2;
  listen [::]:443 ssl http2;
  server_name headscale.example.com;

  ssl_certificate     /etc/letsencrypt/live/headscale.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/headscale.example.com/privkey.pem;

  location / {
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header True-Client-IP $remote_addr;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_pass http://headscale;
  }
}
```

> Gotcha: the official example uses `http2 on;`, which needs Nginx 1.25.1 or later. Ubuntu 24.04 ships 1.24, so write `listen 443 ssl http2;` instead, or `nginx -t` fails.

**5. Test and apply:**

```bash
sudo nginx -t
sudo systemctl reload nginx
curl https://headscale.example.com/health
```

Nginx won't start unless the files referenced by `ssl_certificate` exist, so the order is **certificate first, then the 443 config**.

### Want a web admin UI?

Headscale has none built in. Community projects such as [Headplane](https://github.com/tale/headplane) and [headscale-ui](https://github.com/gurucomputing/headscale-ui) exist, and the [official docs](https://headscale.net/stable/ref/integration/web-ui/) keep a list, but none are maintained by the Headscale authors. If you install one, put it behind a password or IP restriction; it controls your whole tailnet.

## My actual setup

My host wasn't empty: it already ran Vaultwarden in Docker (an open-source compose project cloned from git), which includes a Caddy holding 80 and 443. So instead of a second Caddy, Headscale piggybacks on the existing one **without editing any of the project's files**, so I can keep running `git pull` from upstream.

**Headscale joins the existing Caddy's Docker network.** Drop the `caddy` service from the compose file and use an external network:

```yaml
    networks:
      - caddy_net

networks:
  caddy_net:
    name: bitwarden_gcloud_default   # the existing Caddy's network
    external: true
```

Set `trusted_proxies` to that network's subnet:

```bash
docker network inspect bitwarden_gcloud_default --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

**Use `docker-compose.override.yml` to make Caddy read one more file.** Docker Compose automatically merges a `docker-compose.override.yml` in the same directory, as long as the project is never run with `-f`. I added `Caddyfile.local` in the project's `caddy/` directory:

```text
# Load the upstream Caddyfile unchanged
import /etc/caddy/Caddyfile

# Then paste the same two headscale.example.com site blocks from above
```

Then the override switches Caddy's command to this file:

```yaml
services:
  proxy:
    command: ["caddy", "run", "--config", "/etc/caddy/Caddyfile.local", "--adapter", "caddyfile"]
    volumes:
      - ${PWD}/caddy/Caddyfile.local:/etc/caddy/Caddyfile.local:ro
```

You can get the original `command` with `docker inspect proxy --format '{{json .Config.Cmd}}'`; I only swapped `--config`. Both new files go into `.git/info/exclude`, a local-only ignore list that leaves upstream's `.gitignore` alone:

```bash
printf "docker-compose.override.yml\ncaddy/Caddyfile.local\n" >> .git/info/exclude
```

**Validate before applying.** A broken Caddyfile means Caddy won't start, and the existing service goes down with it. `compose run` starts a throwaway container with the same configuration as production without touching the running one:

```bash
docker compose run --rm --no-deps -T proxy \
  caddy validate --config /etc/caddy/Caddyfile.local --adapter caddyfile
docker compose up -d proxy
```

The existing service was down for only a few seconds.

> Gotcha: this project's mounts use `${PWD}/caddy/...`. With `sudo docker compose`, sudo clears `PWD` by default and the path becomes `/caddy/...`. I run `sudo PWD="$PWD" docker compose ...`.

**Checking DERP and direct connections.** I started a temporary Tailscale container on the server with an ephemeral key and pinged it from a Mac that was already logged in:

```bash
docker exec headscale headscale preauthkeys create --user 1 --ephemeral --expiration 10m
docker run -d --rm --name ts-test \
  -e TS_AUTHKEY=<ephemeral key> \
  -e TS_HOSTNAME=test-node \
  -e TS_EXTRA_ARGS=--login-server=https://headscale.example.com \
  -e TS_STATE_DIR=/tmp \
  tailscale/tailscale:stable
```

```text
$ tailscale ping -c 5 test-node
pong from test-node (100.64.0.2) via DERP(tok) in 94ms
pong from test-node (100.64.0.2) via DERP(tok) in 107ms
pong from test-node (100.64.0.2) via 203.0.113.10:38004 in 74ms
```

The first two went through Tailscale's Tokyo DERP relay; on the third, NAT traversal succeeded and the connection went direct. Headscale only coordinates identities and keys; actual traffic doesn't pass through it and doesn't eat the host's bandwidth. It uses Tailscale's public DERP servers by default, so there's no need to open 3478/udp. MagicDNS can be checked the same way:

```bash
dig +short test-node.tailnet.internal @100.100.100.100
# 100.64.0.2
```

Ephemeral nodes are deleted after 30 minutes offline by default (`node.ephemeral.inactivity_timeout`); to remove one right away:

```bash
docker stop ts-test
docker exec headscale headscale nodes delete --identifier <ID> --force
```

## Gotchas

**The DNS record was added but wouldn't resolve.** After adding the record in Cloudflare, `dig @ns.cloudflare.com` on my machine returned `NXDOMAIN` for minutes, while the server resolved it immediately. My Mac was running another VPN that intercepts all port 53 queries, even ones addressed to `@ns.cloudflare.com`, and it had cached the "does not exist" answer from before I added the record. Negative caching is governed by the last field of the zone's SOA, which is 1800 seconds on Cloudflare. To check whether a record is really live, DNS over HTTPS is the most reliable:

```bash
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=headscale.example.com&type=A'
```

**Minimum client version.** v0.29.8 logs `minimum_version=v1.80` at startup; older Tailscale clients are rejected.

**Container auto-updaters.** If the host runs watchtower or similar, it will manage Headscale too. With the tag pinned to `0.29.8`, it only updates when that same tag is republished and never jumps versions. Before upgrading Headscale, read the release notes and back up the `lib/` directory.

## References

- [Headscale GitHub repo](https://github.com/juanfont/headscale)
- [Headscale: Requirements](https://headscale.net/stable/setup/requirements/)
- [Headscale: Running headscale in a container](https://headscale.net/stable/setup/install/container/)
- [Headscale: Running headscale behind a reverse proxy](https://headscale.net/stable/ref/integration/reverse-proxy/)
- [Headscale: TLS](https://headscale.net/stable/ref/tls/)
- [Headscale: Connecting an Apple client](https://headscale.net/stable/usage/connect/apple/)
- [Headscale v0.29.8 config-example.yaml](https://github.com/juanfont/headscale/blob/v0.29.8/config-example.yaml)
- [Certbot: User Guide](https://eff-certbot.readthedocs.io/en/stable/using.html)
- [Docker Compose: Merge and override](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)
