---
title: 'Headscale 自架 Tailscale 控制伺服器：塞進現有的 Caddy + Docker 主機，不改原本的設定'
description: '用 Docker 在已經跑著 Caddy 反向代理的主機上安裝 Headscale v0.29，透過 docker-compose.override.yml 加站點、不動原專案檔案；再把群暉 subnet router 和 iPhone 接上來，從外面連回家裡的 Mac。附上所有用到的指令。'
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

[Tailscale](https://tailscale.com/) 好用，但裝置的登入、金鑰、網路設定都由 Tailscale 的雲端控制伺服器管理。[Headscale](https://github.com/juanfont/headscale) 是這個控制伺服器的開源實作：客戶端照樣用官方的 Tailscale App，只是改連你自己架的伺服器。

我手上剛好有一台 Oracle Cloud 的免費 VM，上面已經用 Docker 跑著 Vaultwarden，前面有 Caddy 負責 HTTPS。這篇記錄我怎麼把 Headscale 塞進這台機器：**不新開任何 port，也不改原本專案的任何一個檔案**。最後再把群暉和 iPhone 接上來，讓 iPhone 在外面經過群暉連回家裡的 Mac。

> 環境：Ubuntu 24.04、x86_64、1 GB RAM。Headscale v0.29.8。文中的 `headscale.example.com` 請換成你自己的網域。

如果你是要在家裡 NAS 架 Tailscale 當跳板，可以參考[群暉 NAS 用 Docker 跑 Tailscale 當跳板]({{< ref "/post/synology-tailscale-docker-subnet-router" >}})。

## 先決定架構

主機上的狀況：

- 80、443 已經被 Caddy 容器佔用，Caddy 負責替 Vaultwarden 自動申請 Let's Encrypt 憑證。
- iptables 的 INPUT 只放行 22，80 和 443 是 Docker 自己的規則放行的。
- 整套服務是一個現成的開源 compose 專案（git clone 下來的），之後還要跟著上游更新。

所以我的做法是：

1. **Headscale 用 Docker 跑**，加入 Caddy 所在的 Docker 網路，不對外發布任何 port。
2. **Caddy 多一個站點**，用子網域反向代理到 Headscale 容器。
3. **中繼用 Tailscale 公開的 DERP**，不啟用 Headscale 內建的 DERP，這樣就不用另外開 3478/udp。

官方首推的安裝方式其實是 .deb 套件。但 Caddy 跑在容器裡，Headscale 裝在主機上的話，Caddy 要連回主機的 127.0.0.1 反而麻煩，所以這裡選 Docker。

> 注意：Headscale 的 [Container 安裝文件](https://headscale.net/stable/setup/install/container/)標明是社群維護、未經開發者驗證的。

## 不能放在 Cloudflare 代理後面

我的網域 DNS 放在 Cloudflare，Vaultwarden 那個子網域也開了代理（橘色雲朵）。直覺會想讓 Headscale 也躲在 Cloudflare 後面，但[官方文件](https://headscale.net/stable/ref/integration/reverse-proxy/#cloudflare)明確說不支援：

> Running Headscale behind a Cloudflare Proxy or Cloudflare Tunnel is not supported and will not work as Cloudflare does not support WebSocket POSTs as required by the Tailscale protocol.

Tailscale 客戶端連控制伺服器時，是用一個 **POST 請求發起協定升級**（`Upgrade: tailscale-control-protocol`）。Cloudflare 只會轉送一般 WebSocket 那種 GET 升級，這種請求會被擋掉，客戶端就註冊不了。

所以 Headscale 的 DNS 記錄一定要設成 **DNS only（灰色雲朵）**：

| Type | Name | Content | Proxy status |
|---|---|---|---|
| A | `headscale` | 主機的公網 IP | DNS only |

Cloudflare 會在這筆記錄旁邊顯示警告，提醒你它會暴露 origin IP。這點要接受。

## 安裝 Headscale

### 準備設定檔

建一個獨立的目錄，不跟原本的專案混在一起：

```bash
mkdir -p ~/headscale/config ~/headscale/lib
```

設定檔從**對應版本**的範例開始改：

```bash
curl -fsSL -o ~/headscale/config/config.yaml \
  https://raw.githubusercontent.com/juanfont/headscale/v0.29.8/config-example.yaml
```

> 踩雷：我一開始看的是 GitHub repo 裡 main 分支的文件，上面寫可以用 `headscale generate config` 產生範例設定。但那是還沒發布的新功能，v0.29.8 只有 `generate private-key`。要照著做的話，請看 [headscale.net/stable](https://headscale.net/stable/) 上對應正式版的文件。

要改的只有四個地方：

```yaml
# 客戶端連線用的網址
server_url: https://headscale.example.com

# 讓同一個 Docker 網路上的 Caddy 連得到（預設只聽 127.0.0.1）
listen_addr: 0.0.0.0:8080

# 信任 Caddy 傳過來的真實 IP header，填 Docker 網路的網段
trusted_proxies:
  - 172.18.0.0/16

dns:
  # MagicDNS 的網域，不能跟 server_url 同一個
  base_domain: tailnet.internal
```

Docker 網路的網段可以這樣查：

```bash
docker network inspect <caddy 所在的網路> --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

`base_domain` 我用 `.internal`，這是 ICANN 保留給私有網路用的頂級網域，不會跟真實網域衝突。開了 MagicDNS 之後，tailnet 裡的裝置可以用 `裝置名.tailnet.internal` 互相連線。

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
      - ./lib:/var/lib/headscale   # SQLite 資料庫和金鑰都在這
    command: serve
    healthcheck:
      test: ["CMD", "headscale", "health"]
    networks:
      - caddy_net

networks:
  caddy_net:
    name: bitwarden_gcloud_default   # Caddy 所在的既有網路
    external: true
```

幾個重點：

- **版本號寫死**，不要用 `latest`。Headscale 還在 0.x，版本之間常有不相容的變更。
- **沒有 `ports:`**，Headscale 不直接對外，只透過 Caddy。
- 映像檔是 distroless，裡面沒有 shell，所以健康檢查直接呼叫 `headscale health`，它會檢查資料庫連線。

> 踩雷：GitHub main 分支文件的 compose 範例用的是 `headscale debug health`。v0.29.8 沒有這個子指令，執行時只會印出說明文字，結束碼卻是 0，結果健康檢查永遠會過。我一開始照抄，容器顯示 healthy，其實什麼都沒檢查到。

啟動並確認：

```bash
cd ~/headscale && docker compose up -d
docker logs headscale
```

log 裡會看到這行警告，這是正常的，因為 TLS 由前面的 Caddy 處理：

```text
WRN listening without TLS but ServerURL does not start with http://
```

從 Caddy 的網路裡打健康檢查確認通了：

```bash
docker run --rm --network bitwarden_gcloud_default curlimages/curl:8.11.1 \
  -s http://headscale:8080/health
# {"status":"pass"}
```

## 不改原專案，讓 Caddy 多一個站點

最直覺的做法是直接在原本的 Caddyfile 加一段。但那個 Caddyfile 是上游 git repo 追蹤的檔案，改了之後 `git pull` 就可能衝突。

我利用了 Docker Compose 的一個特性：**同一個目錄下的 `docker-compose.override.yml` 會自動合併進來**。只要專案平常都是直接執行 `docker compose`、沒有用 `-f` 指定檔案，override 就會生效。

### Caddyfile.local：先 import 原本的，再加新站點

在原專案的 `caddy/` 目錄新增 `Caddyfile.local`：

```text
# 原封不動載入上游的 Caddyfile
import /etc/caddy/Caddyfile

# Tailscale 客戶端用 /generate_204 偵測 captive portal，其餘轉 HTTPS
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

這段改寫自[官方的 Caddy 範例](https://headscale.net/stable/ref/integration/reverse-proxy/#caddy)，差別是 upstream 改成容器名稱 `headscale:8080`。

### docker-compose.override.yml：讓 Caddy 改讀新的設定檔

```yaml
services:
  proxy:
    command: ["caddy", "run", "--config", "/etc/caddy/Caddyfile.local", "--adapter", "caddyfile"]
    volumes:
      - ${PWD}/caddy/Caddyfile.local:/etc/caddy/Caddyfile.local:ro
```

原本的 `command` 用 `docker inspect proxy --format '{{json .Config.Cmd}}'` 就查得到，我只是把 `--config` 換掉。原本的 Caddyfile 一樣掛載在 `/etc/caddy/Caddyfile`，給 `import` 使用。

最後把這兩個檔案加進 `.git/info/exclude`。這是只在本機生效的忽略清單，不會動到上游追蹤的 `.gitignore`：

```bash
printf "docker-compose.override.yml\ncaddy/Caddyfile.local\n" >> .git/info/exclude
git status   # 應該是乾淨的
```

### 套用前先驗證

Caddy 設定檔寫錯的話，Caddy 會起不來，原本的服務也會跟著斷。所以套用前先用 `compose run` 開一個臨時容器驗證。這會讀到跟正式環境一樣的 override 和環境變數，但不會碰到正在運作的容器：

```bash
docker compose run --rm --no-deps -T proxy \
  caddy validate --config /etc/caddy/Caddyfile.local --adapter caddyfile
# ... Valid configuration
```

確認 DNS 已經生效，再重建 proxy 容器：

```bash
docker compose up -d proxy
docker logs proxy 2>&1 | grep headscale
```

我這邊大約 10 秒就拿到憑證了，log 裡會看到 `certificate obtained successfully`。原本的服務只會斷線幾秒鐘。

> 踩雷：這個專案的 compose 掛載路徑寫的是 `${PWD}/caddy/...`。如果你是用 `sudo docker compose` 執行，sudo 預設會清掉 `PWD` 環境變數，路徑會變成 `/caddy/...`。我的做法是寫成 `sudo PWD="$PWD" docker compose ...`，或者把使用者加進 docker 群組。

先從外面確認通了：

```bash
curl https://headscale.example.com/health
# {"status":"pass"}
```

## 備註：主機上沒有 Caddy 怎麼辦

我的主機剛好已經有 Caddy，所以只要多加一個站點。如果你的是一台乾淨的主機，有兩條路可以選。

> 這兩種做法我沒有在這台主機上實測，設定內容依據 v0.29.8 的 `config-example.yaml` 和[官方 TLS 文件](https://headscale.net/stable/ref/tls/)。不管選哪一種，雲端防火牆都要放行 80/tcp 和 443/tcp（Oracle Cloud 是 VCN 的 Security List）。

### 做法一：Caddy 和 Headscale 放在同一個 compose（推薦）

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
      - caddy_data:/data   # 憑證存這裡，不要丟掉，否則每次重建都會重新申請

volumes:
  caddy_data:
```

`Caddyfile` 只要幾行，Caddy 會自動申請和續約 Let's Encrypt 憑證：

```text
headscale.example.com {
	reverse_proxy headscale:8080
}
```

`config.yaml` 一樣是改 `server_url`、`listen_addr: 0.0.0.0:8080`、`dns.base_domain` 這幾項。`trusted_proxies` 要換成這個 compose 自己建立的網路網段：

```bash
docker network inspect headscale_default --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

之後主機上如果還要跑其他網站，在同一個 Caddyfile 多加站點就好，這也是我推薦這個做法的原因。

### 做法二：讓 Headscale 自己申請憑證

Headscale 內建 Let's Encrypt，可以不用反向代理，直接對外：

```yaml
server_url: https://headscale.example.com
listen_addr: 0.0.0.0:443

acme_email: "you@example.com"
tls_letsencrypt_hostname: headscale.example.com
tls_letsencrypt_challenge_type: HTTP-01
tls_letsencrypt_listen: ":http"          # HTTP-01 驗證要聽 80 port
tls_letsencrypt_cache_dir: /var/lib/headscale/cache
```

compose 改成直接發布 port，`trusted_proxies` 也不用設：

```yaml
    ports:
      - "80:80"
      - "443:443"
```

缺點是 80 和 443 從此被 Headscale 佔走，主機上就不能再跑其他網站了。

> 如果主機上已經有 Nginx，也可以沿用。要注意 Nginx 必須轉送 `Upgrade` 和 `Connection` header，設定可以參考[官方的 Nginx 範例](https://headscale.net/stable/ref/integration/reverse-proxy/#nginx)。

## 建立使用者和 pre-auth key

Headscale 本身沒有網頁介面，所有管理都在伺服器上用 CLI 做。想要圖形介面的話，社群有 [Headplane](https://github.com/tale/headplane)、[headscale-ui](https://github.com/gurucomputing/headscale-ui) 等專案可以選，[官方文件](https://headscale.net/stable/ref/integration/web-ui/)有整理清單，但都不是官方維護的。因為跑在容器裡，指令前面都要加 `docker exec headscale`：

```bash
docker exec headscale headscale users create alice
docker exec headscale headscale users list
```

接著產生一把 pre-auth key 給裝置登入用。v0.29 的 `--user` 吃的是使用者的**數字 ID**，不是名稱：

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 1h
```

預設是一次性、一小時後過期。加 `--reusable` 可以重複使用，加 `--ephemeral` 則代表用這把 key 登入的節點離線一段時間後會被自動刪除，適合 CI 或臨時容器。

> pre-auth key 等於這個 tailnet 的入場券，不要貼在聊天室或截圖裡。用完一次性的 key 會自動失效，比 reusable 的安全。

## 連上第一台裝置：Mac

Mac 上的 Tailscale 不管是 App Store 版、官網下載的獨立版，還是 Homebrew 裝的開源版，都可以改連 Headscale。用命令列最直接：

```bash
tailscale login \
  --login-server https://headscale.example.com \
  --auth-key <剛剛產生的 key> \
  --hostname my-mac
```

不帶 `--auth-key` 的話，會跳出一個網址讓你在伺服器上核准。用 GUI 的話，按住 Option 點選單列的 Tailscale 圖示，在 **Debug → Custom Login Server** 裡選 **Add Account...**，輸入 Headscale 網址即可。iOS、Android、Windows 的設定方式在[官方文件](https://headscale.net/stable/usage/connect/apple/)裡都有。

登入後在 Mac 上看：

```bash
tailscale status
# 100.64.0.1  my-mac  alice  macOS  -
```

伺服器上也看得到這個節點：

```bash
docker exec headscale headscale nodes list
```

Headscale 預設從 `100.64.0.0/10` 分配 IPv4、從 `fd7a:115c:a1e0::/48` 分配 IPv6，跟 Tailscale 官方的網段一樣。

### 加第二個節點測試連線

只有一台裝置看不出什麼。我在伺服器上用 ephemeral key 臨時開了一個 Tailscale 容器當第二個節點：

```bash
docker run -d --rm --name ts-test \
  -e TS_AUTHKEY=<ephemeral key> \
  -e TS_HOSTNAME=test-node \
  -e TS_EXTRA_ARGS=--login-server=https://headscale.example.com \
  -e TS_STATE_DIR=/tmp \
  tailscale/tailscale:stable
```

從 Mac ping 它：

```text
$ tailscale ping -c 5 test-node
pong from test-node (100.64.0.2) via DERP(tok) in 94ms
pong from test-node (100.64.0.2) via DERP(tok) in 107ms
pong from test-node (100.64.0.2) via 203.0.113.10:38004 in 74ms
```

前兩次走的是 Tailscale 東京的 DERP 中繼，第三次 NAT 打洞成功，就變成直連了。這代表 Headscale 只負責發號碼牌和交換金鑰，實際流量不經過它，也不會吃掉主機的頻寬。

MagicDNS 也正常，可以直接查到另一個節點：

```bash
dig +short test-node.tailnet.internal @100.100.100.100
# 100.64.0.2
```

測完把容器停掉。ephemeral 節點預設離線 30 分鐘後自動消失（`node.ephemeral.inactivity_timeout`），想馬上清掉可以手動刪除：

```bash
docker stop ts-test
docker exec headscale headscale nodes delete --identifier 2 --force
```

## 實戰：iPhone 經過群暉連回家裡的 Mac

架好 Headscale 之後，我把原本接在官方 Tailscale 上的[群暉 subnet router]({{< ref "/post/synology-tailscale-docker-subnet-router" >}}) 搬過來，讓 iPhone 在外面也能連到家裡的 Mac：

```text
iPhone（行動網路）→ Headscale 協調 → 群暉（subnet router）→ 192.168.50.0/24 → Mac
```

> 一台裝置同一時間只能登入一個 tailnet。群暉改連 Headscale 之後，就會離開官方 Tailscale，還留在官方 tailnet 的裝置會連不到它。iPhone App 可以存多個帳號隨時切換，比較沒差。

### 群暉：改連 Headscale

先在伺服器上產一把給群暉用的 key。群暉可能要花點時間設定，所以給 24 小時：

```bash
docker exec headscale headscale preauthkeys create --user 1 --expiration 24h
```

然後在 Container Manager 改 Tailscale 容器的環境變數：

| 變數 | 值 |
|---|---|
| `TS_AUTHKEY` | 剛剛產生的 `hskey-auth-...` |
| `TS_EXTRA_ARGS` | `--login-server=https://headscale.example.com` |
| `TS_ROUTES` | `192.168.50.0/24`（家裡的網段，維持不變） |
| `TS_STATE_DIR` | 換成新的資料夾，例如 `/var/lib/tailscale-headscale` |
| `TS_HOSTNAME` | `synology`（建議設，理由見下面） |

**`TS_STATE_DIR` 一定要換。** 舊資料夾裡存著官方 Tailscale 的登入狀態，如果又設了 `TS_AUTH_ONCE=true`，容器會直接沿用舊的登入，根本不會去連 Headscale。換新資料夾等於重新登入，舊的留著，想退回官方 Tailscale 時把路徑改回去就好。新路徑記得也掛一個 volume，不然容器重建後狀態會不見。

重啟容器後，回伺服器看節點和它廣播的路由：

```bash
docker exec headscale headscale nodes list
docker exec headscale headscale nodes list-routes
```

```text
ID | Hostname    | Approved | Available       | Serving (Primary)
4  | headscale-1 |          | 192.168.50.0/24 |
```

路由已經在 Available，但還沒核准。核准它：

```bash
docker exec headscale headscale nodes approve-routes --identifier 4 --routes 192.168.50.0/24
```

```text
ID | Hostname | Approved        | Available       | Serving (Primary)
4  | synology | 192.168.50.0/24 | 192.168.50.0/24 | 192.168.50.0/24
```

這一步就是官方後台的「Edit route settings → 勾選 subnet」。另外 Headscale 的 `node.expiry` 預設是 0，用 pre-auth key 註冊的節點不會過期，所以不用再去找「Disable key expiry」。

> 我的群暉一開始顯示成 `headscale-1`：它回報的主機名稱是 `headscale`，Headscale 又在後面加了 `-1`，很容易跟伺服器本身搞混。可以在伺服器上直接改名：
>
> ```bash
> docker exec headscale headscale nodes rename --identifier 4 synology
> ```
>
> 但改名只存在 Headscale 的資料庫裡。要一勞永逸，還是在群暉設好 `TS_HOSTNAME`。

### iPhone：用伺服器核准的方式登入

iOS 的 Tailscale App 沒有可以貼 pre-auth key 的地方，要改用互動式登入：

1. 打開 Tailscale App，點右上角帳號圖示，選 **Log in…**
2. 點右上角的選項選單，選 **Use custom coordination server**
3. 輸入 `https://headscale.example.com`
4. App 會打開一個頁面，上面顯示一行指令：

```text
headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user USERNAME
```

把 `USERNAME` 換成實際的使用者名稱，在伺服器上執行：

```bash
docker exec headscale headscale auth register --auth-id hskey-authreq-xxxxxxxxxxxx --user alice
```

iPhone 會回報主機名稱 `localhost`（iOS 不讓 App 讀裝置名稱），改個好認的名字：

```bash
docker exec headscale headscale nodes rename --identifier 3 iphone
```

> 我第一次核准之後 iPhone 一直顯示離線。在 App 裡重新走一次登入流程、核准新的 `auth-id` 就好了。Headscale 認得是同一台機器，會沿用原本的節點和 IP，不會多一個。

### 測試

在 Mac 上看整個 tailnet：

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

最後把 iPhone 的 Wi-Fi 關掉，改用行動網路，用 SSH 或 VNC App 連 Mac 的區網 IP（例如 `192.168.50.20`）。連得上，就代表整條路是通的。

> Mac 上會出現 `Some peers are advertising routes but --accept-routes is false` 的提示，不用理它。Mac 本來就在 `192.168.50.0/24` 裡，如果讓它接受這條路由，它自己的區網流量反而可能被繞去群暉。只有不在家裡網段的 Linux 機器才需要 `tailscale set --accept-routes`；iOS、macOS 的 App 版預設就會接受。

## 踩雷清單

**DNS 記錄加了卻一直查不到。** 我在 Cloudflare 加好記錄之後，本機用 `dig @ns.cloudflare.com` 查了好幾分鐘都是 `NXDOMAIN`，但伺服器上一查就有。原因是我的 Mac 開著另一個 VPN，它會攔截所有 port 53 的 DNS 查詢，就算指定 `@ns.cloudflare.com` 也一樣，而它把我在加記錄之前查到的「不存在」結果快取起來了。負面快取的時間由 zone 的 SOA 最後一個欄位決定，Cloudflare 是 1800 秒。要確認記錄到底有沒有生效，改用 DNS over HTTPS 查最準：

```bash
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=headscale.example.com&type=A'
```

**最低客戶端版本。** v0.29.8 啟動時會印出 `minimum_version=v1.80`，比這個舊的 Tailscale 客戶端會被拒絕連線。

**watchtower 會不會亂更新。** 如果主機上有 watchtower 這類自動更新容器的工具，它也會管到 Headscale。因為 tag 寫死成 `0.29.8`，它只會在同一個 tag 被重新發布時更新，不會跳版本。

## 參考資源

- [Headscale GitHub repo](https://github.com/juanfont/headscale)
- [Headscale：Running headscale in a container](https://headscale.net/stable/setup/install/container/)
- [Headscale：Running headscale behind a reverse proxy](https://headscale.net/stable/ref/integration/reverse-proxy/)
- [Headscale v0.29.8 config-example.yaml](https://github.com/juanfont/headscale/blob/v0.29.8/config-example.yaml)
- [Docker Compose：Merge and override](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)
- [Caddy：import directive](https://caddyserver.com/docs/caddyfile/directives/import)
