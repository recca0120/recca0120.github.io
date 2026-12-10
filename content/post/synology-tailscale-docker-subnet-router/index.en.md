---
title: 'Tailscale in Docker on a Synology NAS: Reach Your Home Mac Remotely, Even When It Sleeps'
description: 'Run tailscale/tailscale in Synology Container Manager as a subnet router to SSH or screen-share into a home Mac with no open ports, then handle Mac sleep with wake settings and UpSnap.'
slug: synology-tailscale-docker-subnet-router
date: '2026-12-10T20:10:00+08:00'
image: featured.jpg
categories:
- DevOps
tags:
- Tailscale
- Synology
- Docker
- macOS
draft: false
---

I have a Mac at home running long jobs like Claude Code, and I wanted to SSH or screen-share into it from outside. There's no public IP at home, I didn't want to open ports on the router, and I didn't want to install a pile of things on that Mac.

What I ended up with is using the always-on Synology NAS as a jump host: [Tailscale](https://tailscale.com/) runs in Docker on the NAS as a **subnet router**, forwarding traffic for the whole home subnet `192.168.50.0/24`. Any laptop or phone running Tailscale can then connect to the Mac's LAN IP directly. The Mac doesn't even need Tailscale installed.

This post has two parts. The first is the actual NAS setup, which has been running for days. The second deals with the next problem I hit: when the Mac falls asleep, it's unreachable.

> Scope: Synology DSM 7 with Container Manager. `192.168.50.0/24` is an example subnet; replace it with your actual home subnet.

If you want to expose a service to the public internet rather than connect back home yourself, [Cloudflare Tunnel]({{< ref "/post/cloudflare-tunnel-2026" >}}) is a better fit.

If you'd rather not have Tailscale's control server manage your devices, you can self-host Headscale and point the Synology at it instead; see [Self-Hosting Headscale]({{< ref "/post/headscale-self-hosted-tailscale" >}}).

## Why Docker instead of Synology's Tailscale package

Synology's Package Center has an official Tailscale package, but [Tailscale's Synology docs](https://tailscale.com/kb/1131/synology) list a few limitations:

- The package lacks permission to create a TUN device. You need a boot-up task in Task Scheduler that runs a script as root, and it **must run again after every package upgrade**.
- On DSM 7, only inbound connections to the NAS work by default. Outbound Tailscale access from other apps on the NAS needs extra setup.
- The package uses hybrid networking mode on Synology.

With Docker, the Tailscale version follows the image, all configuration lives in the container, and upgrading means pulling a new image and recreating it. Everything can be done in the Container Manager UI: no YAML, no SSH into the NAS.

## Preparation: folders and an auth key

### Create folders

In File Station, create two folders:

- `/volume1/docker/tailscale/state`: stores Tailscale's node state. **Required.**
- `/volume1/docker/tailscale/config`: I reserved this for a Tailscale Serve config file. Skip it if you only need the jump host.

### Generate an auth key

The container has no browser to log in with, so you need an auth key that lets it join the tailnet automatically on startup.

In the Tailscale admin console, go to **Settings → Keys → Generate auth key**. What the options mean (see the [auth keys docs](https://tailscale.com/kb/1085/auth-keys)):

- **Reusable**: can be used multiple times. For a single NAS, leave it unchecked. A one-off key is revoked automatically after use, which is safer.
- **Expiration**: 1 to 90 days. This is only the key's own lifetime; once the node is registered, the key expiring doesn't disconnect it.
- **Ephemeral**: leave it unchecked. Otherwise the node is removed automatically when it goes offline, and every NAS reboot would mean re-registering.

> The key is only visible at the moment it's generated. Once you close the dialog you can't see it again, so copy it first.

## Create the container

Container Manager → Registry → search for and download `tailscale/tailscale`, then select it under Image and click Run. Here are my settings.

### General settings

| Item | Setting | Notes |
|---|---|---|
| Image | `tailscale/tailscale` | Official image |
| Execute container using high privilege | Checked | Kernel mode needs `/dev/net/tun` and network admin capabilities |
| Enable auto-restart | **Check it** | So the container comes back after the NAS reboots |
| Port settings | Leave empty | A jump host doesn't need any open ports |
| Command | `/usr/local/bin/containerboot` | The image default; leave it |

> In my own settings, auto-restart was set to "No". That was an oversight. If the jump host stops, you lose all remote access, so turn it on.

### Storage

| NAS path | Container path |
|---|---|
| `/volume1/docker/tailscale/state` | `/var/lib/tailscale` |
| `/volume1/docker/tailscale/config` | `/config` |

### Network

Choose **host**. This is the key part: the container uses the NAS's network interfaces directly, so it can "see" the Mac on the same LAN. With the default bridge network, the container lives only in Docker's own virtual subnet.

### Environment variables

| Variable | Value | Purpose |
|---|---|---|
| `TS_AUTHKEY` | `tskey-auth-xxxxxxxx` | The auth key you just generated |
| `TS_STATE_DIR` | `/var/lib/tailscale` | Where node state is stored; matches the state folder mounted above |
| `TS_USERSPACE` | `false` | Use kernel networking instead of the default userspace mode |
| `TS_ROUTES` | `192.168.50.0/24` | Subnet to advertise, equivalent to `tailscale set --advertise-routes` |

All of these are documented in the [Docker parameters reference](https://tailscale.com/docs/features/containers/docker/docker-params). The important bits:

**Set `TS_ROUTES` to the Mac's subnet.** Look up the Mac's LAN IP first. If it's `192.168.50.20`, the subnet is `192.168.50.0/24`.

**Always mount `TS_STATE_DIR`.** The docs are clear: if this directory doesn't persist across container restarts, the container shows up as a new node every time. You'll get a pile of duplicate machines in the admin console and have to re-approve the subnet route.

**`TS_USERSPACE=false` gives you real kernel routing.** Userspace mode needs no special privileges, but a jump host forwards packets for an entire subnet, and kernel mode handles that more directly. The trade-off is that it needs `/dev/net/tun` and extra capabilities, which is why "high privilege" is checked.

## Two settings in the admin console

Once the container is up, the NAS appears under **Machines** in the Tailscale admin console with a Subnets badge. Two more things to do.

### 1. Approve the subnet route

Advertising the subnet isn't enough. Click `...` next to the machine → **Edit route settings**, check `192.168.50.0/24` and click **Save**. Until it's approved, other devices won't receive the route.

> If you've set up `autoApprovers` in your ACL, routes are approved automatically and you can skip this. See the [subnet routers docs](https://tailscale.com/kb/1019/subnets).

### 2. Disable key expiry

From the same menu, choose **Disable key expiry**.

Node keys expire every 180 days by default. After that, the subnet route still shows up on other devices but becomes unreachable. That's the worst thing to hit while you're away, because you can no longer get home to log in again. For an always-on jump host like a NAS, just disable it.

## Connecting to the home Mac from outside

On the Mac at home, enable the services you need under **System Settings → General → Sharing**. Then, from a device outside with Tailscale on, connect straight to the Mac's LAN IP:

```bash
# Terminal (requires "Remote Login")
ssh user@192.168.50.20

# Screen sharing (requires "Screen Sharing"): press Cmd+K in Finder and enter
vnc://192.168.50.20

# Files (requires "File Sharing"): press Cmd+K in Finder and enter
smb://192.168.50.20
```

No ports to specify, no router changes. Platform differences:

- **macOS, Windows, iOS, Android**: accept subnet routes by default, nothing to configure.
- **Linux**: only discovers Tailscale IPs by default; run `sudo tailscale set --accept-routes` yourself.

> Tip: if the Wi-Fi you're on outside also uses `192.168.50.x`, the two subnets overlap and routing gets confused. Give your home network a less common range, such as `192.168.50.0/24` or `10.10.1.0/24`, rather than `192.168.1.0/24`.

## What to do when the Mac falls asleep

With the jump host working, the next problem was that the Mac goes to sleep, its network drops, and it's unreachable from outside.

### Why the Mac sleeps even with a CLI job running

macOS decides you're idle based on keyboard, mouse and trackpad input. A command running in the background still counts as idle, so the Mac sleeps on schedule. A program has to tell power management explicitly "don't sleep now" for macOS to cooperate, and ordinary CLI tools don't do that.

To keep a command from being interrupted by sleep, use the built-in `caffeinate`:

```bash
# Prevent idle sleep while the command runs; normal sleep resumes afterwards
caffeinate -i your-command

# Keep the whole Mac awake until you press Ctrl+C
caffeinate -dims
```

### Claude Code prevents sleep on its own, but not enough

Claude Code actually handles this itself on macOS. According to [GitHub issue #21432](https://github.com/anthropics/claude-code/issues/21432), it repeatedly spawns `caffeinate -i -t 300` during an active session, blocking sleep for 5 minutes at a time and respawning when it expires.

The catch is that it only does this **while a task is running**. Once the task finishes and it's waiting for your input, the Mac sleeps normally after 5 minutes. When you then try to connect from outside to start a new task, it's unreachable. So you can't rely on it.

### Option 1: keep the Mac awake

Under **System Settings → Energy** (on a MacBook, **Battery → Options**), adjust two settings:

- **Wake for network access**: set to "Always" or "Only on Power Adapter".
- **Prevent automatic sleeping when the display is off**: turn it on. The display can turn off to save power while the system and network stay ready.

A MacBook almost always sleeps when you close the lid. If you need it to run closed, install the free [Amphetamine](https://apps.apple.com/app/amphetamine/id937984704), **uncheck** "Allow system sleep when display is closed", then choose Indefinitely to keep it awake. For long closed-lid runs, keep it plugged in and somewhere with good airflow.

### Option 2: wake it when needed (Wake-on-LAN)

If you'd rather let the Mac sleep normally to save power and wake it only when needed, use the NAS as the "wake-up transmitter". It's already on the same LAN, which makes it a natural fit.

I use [UpSnap](https://github.com/seriousm4x/UpSnap), a web-based Wake-on-LAN tool, also deployed in Container Manager:

```yaml
services:
  upsnap:
    image: ghcr.io/seriousm4x/upsnap:5
    container_name: upsnap
    network_mode: host        # magic packets are broadcast on the LAN, so host is required
    cap_drop:
      - ALL
    cap_add:
      - NET_RAW               # needed for ping and device scanning
    restart: unless-stopped
    volumes:
      - /volume1/docker/upsnap/data:/app/pb_data
```

Once it's running, open `http://NAS-LAN-IP:8090` and add the Mac's IP and MAC address. The MAC address is under **System Settings → Network → current connection → Details → Hardware** on the Mac.

From then on: turn on Tailscale outside, open the UpSnap page and click wake, wait 5 to 10 seconds, then SSH or screen-share in.

Two limitations on waking:

- **A MacBook with its lid closed can't be woken.** For remote wake, keep the lid open (you can turn the brightness all the way down), or use Option 1 to keep it awake.
- **Wired Ethernet is more reliable than Wi-Fi.** On Wi-Fi only, after the Mac has slept for a while, the magic packet may not get through.

## Pitfalls

**Check for the auth key before sharing screenshots.** The first time I screenshotted the container settings, the `TS_AUTHKEY` line was right there. Blur that line before sharing. If it has already leaked, revoke the key on the Keys page.

**Consider adding `TS_AUTH_ONCE=true`.** It defaults to `false`, which means the container logs in again on every start. With `true`, the auth key is only used when the node isn't logged in yet; existing state is reused. That way an expired or revoked auth key won't affect NAS reboots.

**I didn't set up a boot task to load the TUN module.** Plenty of guides tell you to add a boot-up script in Synology's Task Scheduler that loads the TUN module with `insmod` and creates `/dev/net/tun`. With "high privilege" checked, mine works without it. If your container crashes on startup with an error about a missing TUN device, that's when to add the boot task.

**I didn't configure IP forwarding either.** The docs say a Linux subnet router needs `net.ipv4.ip_forward` enabled. My NAS forwards traffic without any extra setup; my guess is that the Docker daemon enables it by default when it starts. If you can't reach the Mac, SSH into the NAS and run `sysctl net.ipv4.ip_forward` to confirm it's 1.

**`/config` does nothing without `TS_SERVE_CONFIG`.** Mounting the folder alone won't make Tailscale read it. To use Tailscale Serve, add `TS_SERVE_CONFIG=/config/serve.json`. The docs specifically say to bind mount the directory, not the single file.

**Hostname.** With host networking, the admin console shows the NAS's hostname. To change it, add `TS_HOSTNAME=your-name`.

## The docker-compose version

If you prefer creating a "Project" in Container Manager, here's the same setup as a compose file, with the `TS_AUTH_ONCE` and auto-restart suggestions from above:

```yaml
services:
  tailscale:
    image: tailscale/tailscale:latest
    container_name: tailscale
    network_mode: host
    privileged: true          # same as "Execute container using high privilege"
    restart: unless-stopped   # start again after the NAS reboots
    environment:
      - TS_AUTHKEY=tskey-auth-xxxxxxxx
      - TS_STATE_DIR=/var/lib/tailscale
      - TS_USERSPACE=false
      - TS_ROUTES=192.168.50.0/24
      - TS_AUTH_ONCE=true
    volumes:
      - /volume1/docker/tailscale/state:/var/lib/tailscale
      - /volume1/docker/tailscale/config:/config
```

If you'd rather not grant full privileged mode, you can follow the direction of the official docs and grant only what kernel mode needs: replace `privileged: true` with the block below. I use privileged myself and haven't tested this variant on Synology.

```yaml
    cap_add:
      - NET_ADMIN
      - NET_RAW
    devices:
      - /dev/net/tun:/dev/net/tun
```

## References

- [Tailscale Docker parameters](https://tailscale.com/docs/features/containers/docker/docker-params)
- [Tailscale Subnet routers](https://tailscale.com/kb/1019/subnets)
- [Tailscale Auth keys](https://tailscale.com/kb/1085/auth-keys)
- [Tailscale on Synology](https://tailscale.com/kb/1131/synology)
- [tailscale/tailscale on Docker Hub](https://hub.docker.com/r/tailscale/tailscale)
- [UpSnap GitHub repo](https://github.com/seriousm4x/UpSnap)
- [Claude Code issue #21432: caffeinate sleep prevention](https://github.com/anthropics/claude-code/issues/21432)
