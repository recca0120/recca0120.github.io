---
title: 'Headscale 自架 Tailscale 控制伺服器：從安裝到 iPhone 經群暉連回家裡的 Mac'
description: '用 Docker 加 Caddy 安裝 Headscale v0.29，接著讓 iPhone 登入、把群暉設成 subnet router，最後從外面用 iPhone 連回家裡的 Mac。附上每一步用到的指令，以及不能放在 Cloudflare 代理後面的原因。'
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

[Tailscale](https://tailscale.com/) 很好用，但裝置的登入、金鑰、網路設定都由 Tailscale 的雲端控制伺服器管理。[Headscale](https://github.com/juanfont/headscale) 是這個控制伺服器的開源實作：客戶端照樣用官方的 Tailscale App，只是改連你自己架的伺服器。

這篇從零開始走一遍，最後要做到的是：

```text
iPhone（行動網路）→ Headscale 協調 → 群暉（subnet router）→ 家裡的網段 → Mac
```

順序是：

1. 在一台有公網 IP 的主機上安裝 Headscale
2. 先接最簡單的 iPhone
3. 再把群暉設成 subnet router
4. 最後用 iPhone 從外面連回家裡的 Mac

> 版本：Headscale v0.29.8。文中的 `headscale.example.com` 請換成你自己的網域，家裡網段用 `192.168.50.0/24`、Mac 用 `192.168.50.20` 當範例。

群暉跑 Tailscale 容器的基本設定，我在[群暉 NAS 用 Docker 跑 Tailscale 當跳板]({{< ref "/post/synology-tailscale-docker-subnet-router" >}})寫過，這篇只講改連 Headscale 要動的地方。

## 先準備好

- **一台有公網 IP 的主機**。我用的是 Oracle Cloud 的免費 VM（Ubuntu 24.04、1 GB RAM），Headscale 很省資源，這樣就夠了。主機上要先裝好 Docker。
- **一個網域**，新增一筆 A 記錄指向主機 IP，例如 `headscale.example.com`。
- **防火牆放行 80/tcp 和 443/tcp**。雲端主機除了主機本身的防火牆，通常還有一層雲端的（Oracle Cloud 是 VCN 的 Security List）。

### DNS 不能開 Cloudflare 代理

如果網域 DNS 放在 Cloudflare，這筆記錄一定要設成 **DNS only（灰色雲朵）**。[官方文件](https://headscale.net/stable/ref/integration/reverse-proxy/#cloudflare)明確說不支援 Cloudflare 代理和 Cloudflare Tunnel：

> Running Headscale behind a Cloudflare Proxy or Cloudflare Tunnel is not supported and will not work as Cloudflare does not support WebSocket POSTs as required by the Tailscale protocol.

Tailscale 客戶端連控制伺服器時，是用 **POST 請求發起協定升級**（`Upgrade: tailscale-control-protocol`）。Cloudflare 只轉送一般 WebSocket 那種 GET 升級，這種請求會被擋掉，客戶端就註冊不了。Cloudflare 會在這筆記錄旁邊顯示警告，提醒你它會暴露主機 IP，這點要接受。

## Headscale 沒有 UI，還需要 Nginx 嗎？

Headscale 確實沒有網頁介面，管理全靠伺服器上的 CLI。但反向代理的用途不是 UI，而是 **HTTPS**。[官方的需求說明](https://headscale.net/stable/setup/requirements/)寫明 Headscale 要用 HTTPS 開在 443 port，Tailscale 客戶端在某些情況下會假設是 443。

所以你需要「某個東西」負責 HTTPS 憑證，有三種選擇：

| 做法 | 優點 | 缺點 |
|---|---|---|
| **Caddy 反向代理**（本文用這個） | 自動申請、續約 Let's Encrypt；設定只要幾行；之後同一台主機要跑其他網站也能共用 443 | 多一個容器 |
| Headscale 內建 Let's Encrypt | 只有一個容器 | 80 和 443 被 Headscale 佔走，主機不能再跑別的網站 |
| Nginx + certbot | 已經有 Nginx 的話可以沿用 | 憑證要另外用 certbot 申請和續約，設定也比較長 |

本文用 Caddy，另外兩種做法（包含 Nginx 怎麼申請 Let's Encrypt 憑證）放在後面的「補充：其他做法」。

## 安裝 Headscale

### 1. 準備目錄和設定檔

```bash
mkdir -p ~/headscale/config ~/headscale/lib
cd ~/headscale
```

設定檔從**對應版本**的範例開始改：

```bash
curl -fsSL -o config/config.yaml \
  https://raw.githubusercontent.com/juanfont/headscale/v0.29.8/config-example.yaml
```

> 踩雷：GitHub repo main 分支的文件寫可以用 `headscale generate config` 產生範例設定，但那是還沒發布的新功能，v0.29.8 沒有。要照著做的話，請看 [headscale.net/stable](https://headscale.net/stable/) 上對應正式版的文件。

打開 `config/config.yaml`，改這四個地方：

```yaml
# 客戶端連線用的網址
server_url: https://headscale.example.com

# 讓同一個 Docker 網路上的 Caddy 連得到（預設只聽 127.0.0.1）
listen_addr: 0.0.0.0:8080

# 信任 Caddy 傳過來的真實 IP header，填下面 compose 裡固定的網段
trusted_proxies:
  - 172.30.0.0/24

dns:
  # MagicDNS 的網域，不能跟 server_url 同一個
  base_domain: tailnet.internal
```

`.internal` 是 ICANN 保留給私有網路用的頂級網域，不會跟真實網域衝突。開了 MagicDNS 之後，tailnet 裡的裝置可以用 `裝置名.tailnet.internal` 互相連線。

改完可以先檢查設定檔有沒有寫錯：

```bash
docker run --rm -v ./config:/etc/headscale:ro -v ./lib:/var/lib/headscale \
  docker.io/headscale/headscale:0.29.8 configtest
```

### 2. Caddyfile

在 `~/headscale` 建立 `Caddyfile`，內容改寫自[官方的 Caddy 範例](https://headscale.net/stable/ref/integration/reverse-proxy/#caddy)：

```text
# Tailscale 客戶端會用 /generate_204 偵測 captive portal，其餘轉 HTTPS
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
      - ./lib:/var/lib/headscale   # SQLite 資料庫和金鑰都在這，要備份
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
      - caddy_data:/data   # 憑證存這裡，刪掉的話每次重建都會重新申請
    depends_on:
      - headscale
    networks:
      - headscale-net

networks:
  headscale-net:
    ipam:
      config:
        - subnet: 172.30.0.0/24   # 固定網段，對應 config.yaml 的 trusted_proxies

volumes:
  caddy_data:
```

幾個重點：

- **版本號寫死**，不要用 `latest`。Headscale 還在 0.x，版本之間常有不相容的變更。
- **Headscale 沒有 `ports:`**，只透過 Caddy 對外。
- 映像檔是 distroless，裡面沒有 shell，所以健康檢查直接呼叫 `headscale health`，它會檢查資料庫連線。

> 踩雷：main 分支文件的 compose 範例用的是 `headscale debug health`。v0.29.8 沒有這個子指令，執行時只會印出說明文字，結束碼卻是 0，健康檢查永遠會過。我一開始照抄，容器顯示 healthy，其實什麼都沒檢查到。

### 4. 啟動並確認

```bash
docker compose up -d
docker compose ps
docker logs caddy 2>&1 | grep -i certificate
```

Caddy 拿到憑證時，log 裡會出現 `certificate obtained successfully`，我這邊大約 10 秒。Headscale 的 log 裡會有這行警告，這是正常的，因為 TLS 由前面的 Caddy 處理：

```text
WRN listening without TLS but ServerURL does not start with http://
```

從外面確認：

```bash
curl https://headscale.example.com/health
# {"status":"pass"}
```

### 5. 建立使用者

Headscale 的 CLI 都在容器裡，指令前面要加 `docker exec headscale`：

```bash
docker exec headscale headscale users create alice
docker exec headscale headscale users list
```

`users list` 會顯示使用者的數字 ID，後面產生 key 時要用。

## 第一台裝置：iPhone

iOS 的 Tailscale App 沒有可以貼 key 的地方，所以用「App 發出登入請求、伺服器核准」的方式加入：

1. 打開 Tailscale App，點右上角帳號圖示，選 **Log in…**
2. 點右上角的選項選單，選 **Use custom coordination server**
3. 輸入 `https://headscale.example.com`
4. App 會打開一個頁面，上面顯示一行指令：

```text
headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user USERNAME
```

把 `USERNAME` 換成剛剛建立的使用者，在伺服器上執行：

```bash
docker exec headscale headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user alice
```

iOS 不讓 App 讀取裝置名稱，所以節點名稱會是 `localhost`。先查它的 ID，再改個好認的名字：

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes rename --identifier 1 iphone
```

> 我第一次核准之後 iPhone 一直顯示離線。在 App 裡重新走一次登入流程、核准新的 `auth-id` 就好了。Headscale 認得是同一台機器，會沿用原本的節點和 IP，不會多一個。

iPhone App 可以存多個帳號隨時切換，所以原本的官方 Tailscale 帳號不用登出。

### 其他平台

- **macOS / Linux 命令列**：`tailscale login --login-server https://headscale.example.com`，會印出一個網址，一樣在伺服器上用 `auth register` 核准。也可以加上 `--auth-key` 用 pre-auth key 免核准，key 的產生方式在下面的群暉段落。
- **macOS GUI**：按住 Option 點選單列的 Tailscale 圖示，在 **Debug → Custom Login Server** 選 **Add Account...**。
- Android、Windows、Apple TV 的步驟在[官方文件](https://headscale.net/stable/usage/connect/apple/)。

## 群暉：改成連 Headscale 的 subnet router

群暉跑的是 `tailscale/tailscale` 容器，不方便互動式登入，所以改用 **pre-auth key**：伺服器先產一把 key，容器啟動時帶著它自動登入。

> 一台裝置同一時間只能登入一個 tailnet。群暉改連 Headscale 之後就會離開官方 Tailscale，還留在官方 tailnet 的裝置會連不到它。

### 1. 產生 pre-auth key

`--user` 吃的是使用者的**數字 ID**，不是名稱。群暉可能要花點時間設定，所以給 24 小時：

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 24h
```

預設是一次性的，用過就失效。加 `--reusable` 可以重複使用；加 `--ephemeral` 則是節點離線一段時間後會自動刪除，適合 CI 或臨時容器。

> pre-auth key 等於這個 tailnet 的入場券，不要貼在聊天室或截圖裡。

### 2. 修改容器環境變數

在 Container Manager 修改 Tailscale 容器：

| 變數 | 值 |
|---|---|
| `TS_AUTHKEY` | 剛剛產生的 `hskey-auth-...` |
| `TS_EXTRA_ARGS` | `--login-server=https://headscale.example.com` |
| `TS_ROUTES` | `192.168.50.0/24`（家裡的網段） |
| `TS_STATE_DIR` | 換成新的資料夾，例如 `/var/lib/tailscale-headscale` |
| `TS_HOSTNAME` | `synology` |

**如果群暉原本連的是官方 Tailscale，`TS_STATE_DIR` 一定要換。** 舊資料夾裡存著官方的登入狀態，再加上 `TS_AUTH_ONCE=true`，容器會直接沿用舊的登入，根本不會去連 Headscale。換新資料夾等於重新登入，舊的留著，想退回官方 Tailscale 時把路徑改回去就好。新路徑也要掛一個 volume，不然容器重建後狀態就會不見。

`TS_HOSTNAME` 也建議設。我的群暉一開始回報上來的名稱是 `headscale`，Headscale 又自動加成 `headscale-1`，很容易跟伺服器本身搞混。

### 3. 核准路由

重啟容器後，回伺服器看節點和它廣播的路由：

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes list-routes
```

```text
ID | Hostname | Approved | Available       | Serving (Primary)
2  | synology |          | 192.168.50.0/24 |
```

路由已經出現在 Available，但還沒核准。核准它：

```bash
docker exec headscale headscale nodes approve-routes --identifier 2 --routes 192.168.50.0/24
```

```text
ID | Hostname | Approved        | Available       | Serving (Primary)
2  | synology | 192.168.50.0/24 | 192.168.50.0/24 | 192.168.50.0/24
```

這一步就是官方後台的「Edit route settings → 勾選 subnet」。Headscale 的 `node.expiry` 預設是 0，用 pre-auth key 註冊的節點不會過期，所以不用再去找「Disable key expiry」。

名稱如果已經被註冊成別的，可以在伺服器上改：

```bash
docker exec headscale headscale nodes rename --identifier 2 synology
```

## 測試：iPhone 連回家裡的 Mac

先在伺服器上確認兩台都在線上：

```bash
docker exec headscale headscale nodes list
```

`Connected` 欄位要是 `online`。

接著把 iPhone 的 **Wi-Fi 關掉**，改用行動網路，確認 Tailscale App 的開關是開著的。然後用 SSH 或 VNC App 連 Mac 的區網 IP：

- SSH：`192.168.50.20`，port 22（Mac 要在「系統設定 → 一般 → 共享」開啟「遠端登入」）
- 螢幕共享：`vnc://192.168.50.20`（開啟「螢幕共享」）

連得上，就代表整條路是通的。Mac 本身不用裝 Tailscale，流量由群暉轉進家裡的網段。

> iOS、macOS 的 App 版預設會接受 subnet route。Linux 命令列的客戶端要另外執行 `tailscale set --accept-routes` 才會走群暉。反過來，如果那台機器本來就在 `192.168.50.0/24` 裡（例如家裡的 Mac 也裝了 Tailscale），就**不要**開 `--accept-routes`，不然它自己的區網流量可能被繞去群暉。這時看到 `Some peers are advertising routes but --accept-routes is false` 的提示，不用理它。

## 補充：其他做法

### Headscale 自己申請憑證（不用反向代理）

把 compose 裡的 Caddy 拿掉，Headscale 直接發布 port，`config.yaml` 改成：

```yaml
server_url: https://headscale.example.com
listen_addr: 0.0.0.0:443

acme_email: "you@example.com"
tls_letsencrypt_hostname: headscale.example.com
tls_letsencrypt_challenge_type: HTTP-01
tls_letsencrypt_listen: ":http"          # HTTP-01 驗證要聽 80 port
tls_letsencrypt_cache_dir: /var/lib/headscale/cache
```

```yaml
    ports:
      - "80:80"
      - "443:443"
```

`trusted_proxies` 不用設。這個做法我沒有實測，設定依據 v0.29.8 的範例設定檔和[官方 TLS 文件](https://headscale.net/stable/ref/tls/)。

### Nginx + Let's Encrypt（certbot）

如果主機上已經用 apt 裝了 Nginx，或你比較熟 Nginx，也可以用它。跟 Caddy 最大的差別是 **Nginx 不會自己申請憑證**，要另外用 certbot 處理。

> 這段的 Nginx 設定改寫自[官方範例](https://headscale.net/stable/ref/integration/reverse-proxy/#nginx)，我在 Nginx 1.24 上跑過 `nginx -t` 確認語法正確，但沒有實際用它接客戶端。

**1. Headscale 只對本機開放 8080。** compose 裡拿掉 `caddy` 服務，Headscale 改成只綁 `127.0.0.1`，外面連不到：

```yaml
  headscale:
    # ...其他設定同上
    ports:
      - "127.0.0.1:8080:8080"
```

`trusted_proxies` 維持 `172.30.0.0/24` 就好。Nginx 從主機連 `127.0.0.1:8080` 時，經過 Docker 轉發，Headscale 看到的來源會是這個網路的 gateway（`172.30.0.1`）。

**2. 安裝 Nginx 和 certbot：**

```bash
sudo apt install nginx certbot python3-certbot-nginx
```

**3. 申請憑證。** 先確定 DNS 已經指到這台主機、80 port 對外是通的，然後：

```bash
sudo certbot certonly --nginx -d headscale.example.com \
  --deploy-hook "systemctl reload nginx"
```

- `certonly`：只申請憑證，不讓 certbot 自動改 Nginx 設定，設定我們自己寫。
- `--nginx`：用 Nginx 回應 Let's Encrypt 的 HTTP-01 驗證，這時用 Nginx 預設的站點就可以。
- `--deploy-hook`：之後每次續約成功就 reload Nginx，讓新憑證生效。

成功的話，憑證會放在 `/etc/letsencrypt/live/headscale.example.com/`。apt 裝的 certbot 會自帶 systemd timer 自動續約，可以這樣確認：

```bash
systemctl list-timers | grep certbot
sudo certbot renew --dry-run
```

**4. 寫 Nginx 設定。** 新增 `/etc/nginx/conf.d/headscale.conf`：

```nginx
upstream headscale {
  zone upstreams 64K;
  server 127.0.0.1:8080 max_fails=1 fail_timeout=5s;
  keepalive 2;
}

# Tailscale 用 POST 發起協定升級，Upgrade/Connection header 一定要轉送
map $http_upgrade $connection_upgrade {
  default keep-alive;
  ''      close;
}

server {
  listen 80;
  listen [::]:80;
  server_name headscale.example.com;

  # Tailscale 客戶端的 captive portal 偵測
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

> 踩雷：官方範例寫的是 `http2 on;`，這個語法要 Nginx 1.25.1 以上才有。Ubuntu 24.04 內建的是 1.24，要寫成 `listen 443 ssl http2;`，不然 `nginx -t` 會報錯。

**5. 檢查並套用：**

```bash
sudo nginx -t
sudo systemctl reload nginx
curl https://headscale.example.com/health
```

`ssl_certificate` 指向的檔案要先存在 Nginx 才啟動得了，所以順序是**先申請憑證，再寫 443 的設定**。

### 想要網頁管理介面

Headscale 本身沒有，社群有 [Headplane](https://github.com/tale/headplane)、[headscale-ui](https://github.com/gurucomputing/headscale-ui) 等專案，[官方文件](https://headscale.net/stable/ref/integration/web-ui/)有整理清單，但都不是官方維護的。要裝的話記得加上帳號密碼或 IP 限制，它能管整個 tailnet。

## 補充：我的實際環境

我的主機不是空的：上面已經用 Docker 跑著 Vaultwarden（一個 git clone 下來的開源 compose 專案），裡面就有一個 Caddy 佔著 80 和 443。所以我沒有另外開 Caddy，而是讓 Headscale 搭現有 Caddy 的便車，而且**不改原專案的任何檔案**，之後還能照常跟著上游 `git pull`。

**Headscale 加入現有 Caddy 的 Docker 網路。** compose 拿掉 `caddy` 服務，網路改成外部網路：

```yaml
    networks:
      - caddy_net

networks:
  caddy_net:
    name: bitwarden_gcloud_default   # 現有 Caddy 所在的網路
    external: true
```

`trusted_proxies` 則填那個網路的網段：

```bash
docker network inspect bitwarden_gcloud_default --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

**用 `docker-compose.override.yml` 讓 Caddy 多讀一份設定。** 同一個目錄下的 `docker-compose.override.yml` 會被 Docker Compose 自動合併，只要專案平常沒用 `-f` 指定檔案就會生效。我在原專案的 `caddy/` 目錄新增 `Caddyfile.local`：

```text
# 原封不動載入上游的 Caddyfile
import /etc/caddy/Caddyfile

# 接著貼上跟前面一樣的兩個 headscale.example.com 站點
```

再用 override 把 Caddy 的啟動指令換成讀這個檔案：

```yaml
services:
  proxy:
    command: ["caddy", "run", "--config", "/etc/caddy/Caddyfile.local", "--adapter", "caddyfile"]
    volumes:
      - ${PWD}/caddy/Caddyfile.local:/etc/caddy/Caddyfile.local:ro
```

原本的 `command` 可以用 `docker inspect proxy --format '{{json .Config.Cmd}}'` 查到，我只換掉 `--config`。兩個新檔案加進 `.git/info/exclude`，這是只在本機生效的忽略清單，不會動到上游的 `.gitignore`：

```bash
printf "docker-compose.override.yml\ncaddy/Caddyfile.local\n" >> .git/info/exclude
```

**套用前先驗證。** Caddyfile 寫錯的話 Caddy 起不來，原本的服務也會跟著斷。`compose run` 會開一個臨時容器，讀到跟正式環境一樣的設定，但不碰正在跑的容器：

```bash
docker compose run --rm --no-deps -T proxy \
  caddy validate --config /etc/caddy/Caddyfile.local --adapter caddyfile
docker compose up -d proxy
```

原本的服務只斷線幾秒鐘。

> 踩雷：這個專案的掛載路徑寫的是 `${PWD}/caddy/...`，用 `sudo docker compose` 執行時，sudo 預設會清掉 `PWD`，路徑就變成 `/caddy/...`。我的做法是寫成 `sudo PWD="$PWD" docker compose ...`。

**驗證 DERP 和直連。** 我在伺服器上用 ephemeral key 臨時開了一個 Tailscale 容器，再從已經登入的 Mac ping 它：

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

前兩次走 Tailscale 東京的 DERP 中繼，第三次 NAT 打洞成功變成直連。Headscale 只負責協調身分和金鑰，實際流量不經過它，不會吃掉主機的頻寬；預設也是用 Tailscale 公開的 DERP，所以不用另外開 3478/udp。MagicDNS 也可以這樣確認：

```bash
dig +short test-node.tailnet.internal @100.100.100.100
# 100.64.0.2
```

ephemeral 節點預設離線 30 分鐘後自動刪除（`node.ephemeral.inactivity_timeout`），想馬上清掉就手動刪：

```bash
docker stop ts-test
docker exec headscale headscale nodes delete --identifier <ID> --force
```

## 踩雷清單

**DNS 記錄加了卻一直查不到。** 我在 Cloudflare 加好記錄後，本機用 `dig @ns.cloudflare.com` 查了好幾分鐘都是 `NXDOMAIN`，伺服器上卻一查就有。原因是我的 Mac 開著另一個 VPN，它會攔截所有 port 53 的 DNS 查詢，連指定 `@ns.cloudflare.com` 也一樣，而且把我加記錄之前查到的「不存在」快取起來了。負面快取的時間看 zone 的 SOA 最後一個欄位，Cloudflare 是 1800 秒。要確認記錄到底有沒有生效，用 DNS over HTTPS 查最準：

```bash
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=headscale.example.com&type=A'
```

**最低客戶端版本。** v0.29.8 啟動時會印出 `minimum_version=v1.80`，比這個舊的 Tailscale 客戶端會被拒絕。

**自動更新容器的工具。** 主機上如果有 watchtower 這類工具，它也會管到 Headscale。因為 tag 寫死成 `0.29.8`，它只會在同一個 tag 被重新發布時更新，不會跳版本。升級 Headscale 前，記得先看 release notes 並備份 `lib/` 目錄。

## 參考資源

- [Headscale GitHub repo](https://github.com/juanfont/headscale)
- [Headscale：Requirements](https://headscale.net/stable/setup/requirements/)
- [Headscale：Running headscale in a container](https://headscale.net/stable/setup/install/container/)
- [Headscale：Running headscale behind a reverse proxy](https://headscale.net/stable/ref/integration/reverse-proxy/)
- [Headscale：TLS](https://headscale.net/stable/ref/tls/)
- [Headscale：Connecting an Apple client](https://headscale.net/stable/usage/connect/apple/)
- [Headscale v0.29.8 config-example.yaml](https://github.com/juanfont/headscale/blob/v0.29.8/config-example.yaml)
- [Certbot：User Guide](https://eff-certbot.readthedocs.io/en/stable/using.html)
- [Docker Compose：Merge and override](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)
