---
title: 'Self-Hosting Headscale: Add a Tailscale Control Server to an Existing Caddy + Docker Host Without Touching Its Config'
description: 'Install Headscale v0.29 with Docker on a host that already runs a Caddy reverse proxy, add the site through docker-compose.override.yml without editing upstream files, then connect a Synology subnet router and an iPhone to reach a home Mac from outside. Every command used is included.'
slug: headscale-self-hosted-tailscale
date: '2026-12-10T21:30:00+08:00'
image: featured.jpg
categories:
- DevOps
tags:
- Headscale
- Tailscale
- Docker
- Caddy
draft: false
---

[Tailscale](https://tailscale.com/) is great, but device logins, keys and network settings are all managed by Tailscale's cloud control server. [Headscale](https://github.com/juanfont/headscale) is an open-source implementation of that control server: clients keep using the official Tailscale apps, they just point at a server you run yourself.

I already had a free Oracle Cloud VM running Vaultwarden in Docker, with Caddy in front handling HTTPS. This post covers how I fit Headscale onto that machine **without opening any new ports and without editing a single file of the existing project**. At the end I connect a Synology and an iPhone so the iPhone can reach the home Mac through the Synology from anywhere.

> Environment: Ubuntu 24.04, x86_64, 1 GB RAM, Headscale v0.29.8. Replace `headscale.example.com` with your own domain.

If you want Tailscale on a home NAS as a jump host instead, see [Tailscale in Docker on a Synology NAS]({{< ref "/post/synology-tailscale-docker-subnet-router" >}}).

## Deciding the architecture

What the host looked like:

- Ports 80 and 443 are taken by a Caddy container, which gets Let's Encrypt certificates for Vaultwarden automatically.
- iptables INPUT only allows 22; 80 and 443 are opened by Docker's own rules.
- The whole stack is an existing open-source compose project (a git clone) that I want to keep updating from upstream.

So the plan:

1. **Run Headscale in Docker**, attached to Caddy's Docker network, with no published ports.
2. **Add one site to Caddy** that reverse-proxies a subdomain to the Headscale container.
3. **Use Tailscale's public DERP relays** instead of Headscale's embedded DERP, so there's no need to open 3478/udp.

The officially recommended install is actually the .deb package. But with Caddy in a container, reaching a Headscale on the host's 127.0.0.1 is more awkward, so Docker it is.

> Note: Headscale's [container install docs](https://headscale.net/stable/setup/install/container/) state that this method is community-maintained and not verified by the developers.

## It can't sit behind the Cloudflare proxy

My DNS is on Cloudflare, and the Vaultwarden subdomain is proxied (orange cloud). The obvious instinct is to put Headscale behind Cloudflare too, but the [official docs](https://headscale.net/stable/ref/integration/reverse-proxy/#cloudflare) say plainly that it's unsupported:

> Running Headscale behind a Cloudflare Proxy or Cloudflare Tunnel is not supported and will not work as Cloudflare does not support WebSocket POSTs as required by the Tailscale protocol.

When a Tailscale client talks to the control server, it starts a **protocol upgrade with a POST request** (`Upgrade: tailscale-control-protocol`). Cloudflare only forwards the GET-style upgrade used by regular WebSockets, so this request gets dropped and the client can't register.

So the Headscale DNS record has to be **DNS only (grey cloud)**:

| Type | Name | Content | Proxy status |
|---|---|---|---|
| A | `headscale` | host's public IP | DNS only |

Cloudflare shows a warning next to this record saying it exposes your origin IP. You have to accept that.

## Installing Headscale

### Preparing the config

Use a separate directory so it doesn't mix with the existing project:

```bash
mkdir -p ~/headscale/config ~/headscale/lib
```

Start from the example config **for the exact version** you run:

```bash
curl -fsSL -o ~/headscale/config/config.yaml \
  https://raw.githubusercontent.com/juanfont/headscale/v0.29.8/config-example.yaml
```

> Gotcha: I first read the docs on the GitHub main branch, which say you can generate the example config with `headscale generate config`. That's an unreleased feature; v0.29.8 only has `generate private-key`. Follow the docs at [headscale.net/stable](https://headscale.net/stable/), which match the released version.

Only four things need to change:

```yaml
# URL clients connect to
server_url: https://headscale.example.com

# Let Caddy on the same Docker network reach it (default is 127.0.0.1 only)
listen_addr: 0.0.0.0:8080

# Trust real-IP headers from Caddy; use the Docker network's subnet
trusted_proxies:
  - 172.18.0.0/16

dns:
  # MagicDNS domain; must differ from the server_url domain
  base_domain: tailnet.internal
```

Find the Docker network's subnet with:

```bash
docker network inspect <caddy's network> --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

I used `.internal` for `base_domain`, a top-level domain ICANN reserves for private use, so it can't collide with a real domain. With MagicDNS on, devices in the tailnet can reach each other as `device-name.tailnet.internal`.

### docker-compose.yml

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
      - ./lib:/var/lib/headscale   # SQLite database and keys live here
    command: serve
    healthcheck:
      test: ["CMD", "headscale", "health"]
    networks:
      - caddy_net

networks:
  caddy_net:
    name: bitwarden_gcloud_default   # Caddy's existing network
    external: true
```

Key points:

- **Pin the version**; don't use `latest`. Headscale is still 0.x and versions often include breaking changes.
- **No `ports:`**. Headscale is only reachable through Caddy.
- The image is distroless with no shell, so the health check calls `headscale health` directly, which checks database connectivity.

> Gotcha: the compose example in the main-branch docs uses `headscale debug health`. v0.29.8 has no such subcommand; it just prints the help text and exits with 0, so the health check always passes. I copied it at first, and the container showed healthy while checking nothing at all.

Start it and check:

```bash
cd ~/headscale && docker compose up -d
docker logs headscale
```

You'll see this warning in the log. It's expected, because Caddy in front handles TLS:

```text
WRN listening without TLS but ServerURL does not start with http://
```

Hit the health endpoint from inside Caddy's network:

```bash
docker run --rm --network bitwarden_gcloud_default curlimages/curl:8.11.1 \
  -s http://headscale:8080/health
# {"status":"pass"}
```

## Adding a Caddy site without editing the project

The obvious approach is to append a block to the existing Caddyfile. But that Caddyfile is tracked by the upstream git repo, so editing it invites conflicts on `git pull`.

Instead I used a Docker Compose feature: **a `docker-compose.override.yml` in the same directory is merged in automatically**. As long as the project is always run with plain `docker compose` and never with `-f`, the override takes effect.

### Caddyfile.local: import the original, then add a site

Create `Caddyfile.local` in the project's `caddy/` directory:

```text
# Load the upstream Caddyfile unchanged
import /etc/caddy/Caddyfile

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
	tls {$EMAIL}
	reverse_proxy headscale:8080 {
		header_up True-Client-IP {remote_host}
		header_up X-Real-IP {remote_host}
	}
}
```

This is adapted from the [official Caddy example](https://headscale.net/stable/ref/integration/reverse-proxy/#caddy); the only change is that the upstream is the container name `headscale:8080`.

### docker-compose.override.yml: point Caddy at the new file

```yaml
services:
  proxy:
    command: ["caddy", "run", "--config", "/etc/caddy/Caddyfile.local", "--adapter", "caddyfile"]
    volumes:
      - ${PWD}/caddy/Caddyfile.local:/etc/caddy/Caddyfile.local:ro
```

You can get the original `command` with `docker inspect proxy --format '{{json .Config.Cmd}}'`; I only swapped `--config`. The original Caddyfile is still mounted at `/etc/caddy/Caddyfile` for the `import`.

Finally, add both files to `.git/info/exclude`, a local-only ignore list that leaves the upstream-tracked `.gitignore` alone:

```bash
printf "docker-compose.override.yml\ncaddy/Caddyfile.local\n" >> .git/info/exclude
git status   # should be clean
```

### Validate before applying

A broken Caddyfile means Caddy won't start, and the existing service goes down with it. So validate first in a throwaway container via `compose run`. It sees the same override and environment variables as production but doesn't touch the running container:

```bash
docker compose run --rm --no-deps -T proxy \
  caddy validate --config /etc/caddy/Caddyfile.local --adapter caddyfile
# ... Valid configuration
```

Once DNS resolves, recreate the proxy container:

```bash
docker compose up -d proxy
docker logs proxy 2>&1 | grep headscale
```

The certificate came through in about 10 seconds for me, with `certificate obtained successfully` in the log. The existing service was down for only a few seconds.

> Gotcha: this project's compose mounts use `${PWD}/caddy/...`. If you run `sudo docker compose`, sudo clears the `PWD` variable by default and the path becomes `/caddy/...`. I run `sudo PWD="$PWD" docker compose ...`; adding your user to the docker group also works.

Check from outside:

```bash
curl https://headscale.example.com/health
# {"status":"pass"}
```

## Note: what if the host has no Caddy?

My host already had Caddy, so I only had to add a site. On a clean host, there are two options.

> I didn't test these two setups on this host; the configuration follows the v0.29.8 `config-example.yaml` and the [official TLS docs](https://headscale.net/stable/ref/tls/). Either way, your cloud firewall must allow 80/tcp and 443/tcp (on Oracle Cloud, the VCN Security List).

### Option 1: Caddy and Headscale in the same compose file (recommended)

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
      - ./lib:/var/lib/headscale
    command: serve
    healthcheck:
      test: ["CMD", "headscale", "health"]

  caddy:
    image: caddy:2
    container_name: caddy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data   # certificates live here; keep it or every rebuild requests new ones

volumes:
  caddy_data:
```

The `Caddyfile` is a few lines, and Caddy obtains and renews the Let's Encrypt certificate automatically:

```text
headscale.example.com {
	reverse_proxy headscale:8080
}
```

In `config.yaml`, change `server_url`, `listen_addr: 0.0.0.0:8080` and `dns.base_domain` as before. Set `trusted_proxies` to the subnet of the network this compose project creates:

```bash
docker network inspect headscale_default --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

If you later want to host other sites on the machine, just add them to the same Caddyfile, which is why I recommend this option.

### Option 2: let Headscale get its own certificate

Headscale has built-in Let's Encrypt support, so it can face the internet directly without a reverse proxy:

```yaml
server_url: https://headscale.example.com
listen_addr: 0.0.0.0:443

acme_email: "you@example.com"
tls_letsencrypt_hostname: headscale.example.com
tls_letsencrypt_challenge_type: HTTP-01
tls_letsencrypt_listen: ":http"          # HTTP-01 validation listens on port 80
tls_letsencrypt_cache_dir: /var/lib/headscale/cache
```

Publish the ports directly in compose; `trusted_proxies` isn't needed:

```yaml
    ports:
      - "80:80"
      - "443:443"
```

The downside is that Headscale takes over 80 and 443, so the machine can't host other websites.

> If the host already runs Nginx, you can use that instead. Nginx must forward the `Upgrade` and `Connection` headers; see the [official Nginx example](https://headscale.net/stable/ref/integration/reverse-proxy/#nginx).

## Creating a user and a pre-auth key

Headscale has no built-in web UI; everything is done with the CLI on the server. If you want a GUI, community projects such as [Headplane](https://github.com/tale/headplane) and [headscale-ui](https://github.com/gurucomputing/headscale-ui) exist, and the [official docs](https://headscale.net/stable/ref/integration/web-ui/) keep a list, but none are maintained by the Headscale authors. Since it runs in a container, prefix commands with `docker exec headscale`:

```bash
docker exec headscale headscale users create alice
docker exec headscale headscale users list
```

Then create a pre-auth key for a device to log in with. In v0.29, `--user` takes the user's **numeric ID**, not the name:

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 1h
```

By default it's single-use and expires in an hour. `--reusable` makes it reusable; `--ephemeral` means nodes that log in with it are deleted automatically after being offline for a while, which suits CI or temporary containers.

> A pre-auth key is a ticket into your tailnet. Don't paste it into chats or screenshots. Single-use keys expire after one use, which is safer than reusable ones.

## Connecting the first device: a Mac

Whether you use the App Store version, the standalone download, or the open-source Homebrew build, Tailscale on macOS can point at Headscale. The command line is the most direct:

```bash
tailscale login \
  --login-server https://headscale.example.com \
  --auth-key <the key you just created> \
  --hostname my-mac
```

Without `--auth-key`, it prints a URL and you approve the device on the server. In the GUI, Option-click the Tailscale menu bar icon, go to **Debug → Custom Login Server**, choose **Add Account...**, and enter the Headscale URL. Steps for iOS, Android and Windows are in the [official docs](https://headscale.net/stable/usage/connect/apple/).

After logging in, on the Mac:

```bash
tailscale status
# 100.64.0.1  my-mac  alice  macOS  -
```

And the node shows up on the server:

```bash
docker exec headscale headscale nodes list
```

By default Headscale hands out IPv4 from `100.64.0.0/10` and IPv6 from `fd7a:115c:a1e0::/48`, the same ranges Tailscale uses.

### Adding a second node to test connectivity

One device doesn't prove much. I started a temporary Tailscale container on the server with an ephemeral key as a second node:

```bash
docker run -d --rm --name ts-test \
  -e TS_AUTHKEY=<ephemeral key> \
  -e TS_HOSTNAME=test-node \
  -e TS_EXTRA_ARGS=--login-server=https://headscale.example.com \
  -e TS_STATE_DIR=/tmp \
  tailscale/tailscale:stable
```

Ping it from the Mac:

```text
$ tailscale ping -c 5 test-node
pong from test-node (100.64.0.2) via DERP(tok) in 94ms
pong from test-node (100.64.0.2) via DERP(tok) in 107ms
pong from test-node (100.64.0.2) via 203.0.113.10:38004 in 74ms
```

The first two went through Tailscale's Tokyo DERP relay; on the third, NAT traversal succeeded and the connection went direct. Headscale only coordinates identities and keys; actual traffic doesn't pass through it and doesn't eat the host's bandwidth.

MagicDNS works too:

```bash
dig +short test-node.tailnet.internal @100.100.100.100
# 100.64.0.2
```

Stop the container when done. Ephemeral nodes disappear after 30 minutes offline by default (`node.ephemeral.inactivity_timeout`); to remove one right away, delete it manually:

```bash
docker stop ts-test
docker exec headscale headscale nodes delete --identifier 2 --force
```

## In practice: iPhone to the home Mac through the Synology

With Headscale running, I moved my [Synology subnet router]({{< ref "/post/synology-tailscale-docker-subnet-router" >}}) over from official Tailscale so my iPhone can reach the home Mac from anywhere:

```text
iPhone (cellular) → Headscale coordination → Synology (subnet router) → 192.168.50.0/24 → Mac
```

> A device can only be logged in to one tailnet at a time. Once the Synology moves to Headscale, it leaves official Tailscale, and devices still on the official tailnet can't reach it. The iPhone app can store several accounts and switch between them, so that's less of an issue.

### Synology: switch to Headscale

First create a key for the Synology on the server. Setting things up on the NAS may take a while, so give it 24 hours:

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 24h
```

Then change the Tailscale container's environment variables in Container Manager:

| Variable | Value |
|---|---|
| `TS_AUTHKEY` | the `hskey-auth-...` you just created |
| `TS_EXTRA_ARGS` | `--login-server=https://headscale.example.com` |
| `TS_ROUTES` | `192.168.50.0/24` (your home subnet, unchanged) |
| `TS_STATE_DIR` | a new directory, e.g. `/var/lib/tailscale-headscale` |
| `TS_HOSTNAME` | `synology` (recommended, see below) |

**You must change `TS_STATE_DIR`.** The old directory holds the official Tailscale login, and with `TS_AUTH_ONCE=true` the container just reuses it and never contacts Headscale. A new directory forces a fresh login, and keeping the old one means you can switch back to official Tailscale by changing the path back. Mount a volume for the new path too, or the state is lost when the container is recreated.

After restarting the container, check the node and its advertised routes on the server:

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes list-routes
```

```text
ID | Hostname    | Approved | Available       | Serving (Primary)
4  | headscale-1 |          | 192.168.50.0/24 |
```

The route is available but not yet approved. Approve it:

```bash
docker exec headscale headscale nodes approve-routes --identifier 4 --routes 192.168.50.0/24
```

```text
ID | Hostname | Approved        | Available       | Serving (Primary)
4  | synology | 192.168.50.0/24 | 192.168.50.0/24 | 192.168.50.0/24
```

This is the equivalent of "Edit route settings → check the subnet" in the official admin console. Headscale's `node.expiry` defaults to 0, so nodes registered with a pre-auth key never expire and there's no "Disable key expiry" step.

> My Synology first showed up as `headscale-1`: its reported hostname was `headscale`, Headscale appended `-1`, and it was easy to confuse with the server itself. You can rename it on the server:
>
> ```bash
> docker exec headscale headscale nodes rename --identifier 4 synology
> ```
>
> But the rename only lives in Headscale's database. Setting `TS_HOSTNAME` on the Synology is the lasting fix.

### iPhone: log in with server-side approval

The iOS Tailscale app has nowhere to paste a pre-auth key, so use interactive login:

1. Open the Tailscale app, tap the account icon in the top right, and choose **Log in…**
2. Tap the options menu in the top right and choose **Use custom coordination server**
3. Enter `https://headscale.example.com`
4. The app opens a page showing a command:

```text
headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user USERNAME
```

Replace `USERNAME` with your actual user and run it on the server:

```bash
docker exec headscale headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user alice
```

The iPhone reports its hostname as `localhost` (iOS doesn't let apps read the device name), so give it a recognizable name:

```bash
docker exec headscale headscale nodes rename --identifier 3 iphone
```

> After my first approval the iPhone stayed offline. Going through the login flow again in the app and approving the new `auth-id` fixed it. Headscale recognizes the same machine and reuses the existing node and IP instead of adding another one.

### Testing

On the Mac, look at the whole tailnet:

```bash
tailscale status
```

```text
100.64.0.1  my-mac    alice  macOS  -
100.64.0.2  iphone    alice  iOS    -
100.64.0.3  synology  alice  linux  -
```

```bash
tailscale ping -c 3 iphone
tailscale ping -c 3 synology
```

Finally, turn off Wi-Fi on the iPhone, switch to cellular, and connect to the Mac's LAN IP (e.g. `192.168.50.20`) with an SSH or VNC app. If it connects, the whole path works.

> The Mac shows `Some peers are advertising routes but --accept-routes is false`. Ignore it. The Mac is already on `192.168.50.0/24`; accepting the route could send its own LAN traffic through the Synology. Only Linux machines outside the home subnet need `tailscale set --accept-routes`; the iOS and macOS apps accept routes by default.

## Gotchas

**The DNS record was added but wouldn't resolve.** After adding the record in Cloudflare, `dig @ns.cloudflare.com` on my machine returned `NXDOMAIN` for minutes, while the server resolved it immediately. My Mac was running another VPN that intercepts all port 53 queries, even ones addressed to `@ns.cloudflare.com`, and it had cached the "does not exist" answer from before I added the record. Negative caching is governed by the last field of the zone's SOA, which is 1800 seconds on Cloudflare. To check whether a record is really live, DNS over HTTPS is the most reliable:

```bash
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=headscale.example.com&type=A'
```

**Minimum client version.** v0.29.8 logs `minimum_version=v1.80` at startup; older Tailscale clients are rejected.

**Will watchtower update it unexpectedly?** If the host runs watchtower or a similar auto-updater, it will manage Headscale too. With the tag pinned to `0.29.8`, it only updates when that same tag is republished and never jumps versions.

## References

- [Headscale GitHub repo](https://github.com/juanfont/headscale)
- [Headscale: Running headscale in a container](https://headscale.net/stable/setup/install/container/)
- [Headscale: Running headscale behind a reverse proxy](https://headscale.net/stable/ref/integration/reverse-proxy/)
- [Headscale v0.29.8 config-example.yaml](https://github.com/juanfont/headscale/blob/v0.29.8/config-example.yaml)
- [Docker Compose: Merge and override](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)
- [Caddy: import directive](https://caddyserver.com/docs/caddyfile/directives/import)
