---
title: '群暉 NAS 用 Docker 跑 Tailscale 當跳板：從外面連回家裡的 Mac，順便解決休眠'
description: '在群暉 Container Manager 用 tailscale/tailscale 架 subnet router，不開 port 就能從外面 SSH、螢幕共享連回內網 Mac，再用網路喚醒和 UpSnap 解決 Mac 休眠連不到的問題。'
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

家裡有一台 Mac 在跑 Claude Code 這類長時間的工作，我想在外面也能 SSH 或螢幕共享連回去。家裡沒有公網 IP，也不想在路由器開 port，更不想在那台 Mac 上裝一堆東西。

最後的做法是讓 24 小時開著的群暉 NAS 當跳板：在 NAS 上用 Docker 跑 [Tailscale](https://tailscale.com/)，設成 **subnet router**，替整個家用網段 `192.168.50.0/24` 代為轉發。外面的筆電、手機只要開著 Tailscale，就能直接連 Mac 的區網 IP，那台 Mac 甚至不用裝 Tailscale。

這篇分兩部分：前半是 NAS 上的實際設定，這台容器我已經跑了好幾天；後半處理接著遇到的問題：Mac 睡著了就連不到。

> 適用範圍：群暉 DSM 7，使用 Container Manager。文中的 `192.168.50.0/24` 是範例網段，請換成你家實際的網段。

如果你要的是把某個服務公開到網際網路，而不是自己連回家，[Cloudflare Tunnel]({{< ref "/post/cloudflare-tunnel-2026" >}}) 比較適合。

不想把裝置交給 Tailscale 官方的控制伺服器管理的話，也可以自架 Headscale，再讓群暉改連過去，做法見 [Headscale 自架 Tailscale 控制伺服器]({{< ref "/post/headscale-self-hosted-tailscale" >}})。

## 為什麼用 Docker，不用群暉的 Tailscale 套件

群暉套件中心有官方的 Tailscale 套件，但[官方的 Synology 文件](https://tailscale.com/kb/1131/synology)列了幾個限制：

- 套件沒有權限建立 TUN 裝置，要在「任務排程表」加一個開機時以 root 執行的腳本，而且**每次升級套件都要重跑**。
- DSM 7 預設只允許「從外面連進 NAS」，NAS 上其他程式要透過 Tailscale 往外連，得另外設定。
- 套件在群暉上用的是 hybrid networking mode。

用 Docker 跑的話，Tailscale 版本跟著映像檔走，設定全部寫在容器裡，升級就是換映像檔重建。全程都能在 Container Manager 的介面完成，不用寫 YAML，也不用 SSH 進 NAS。

## 準備：資料夾和 auth key

### 建立資料夾

在 File Station 建立兩個資料夾：

- `/volume1/docker/tailscale/state`：存放 Tailscale 的節點狀態，**一定要有**。
- `/volume1/docker/tailscale/config`：我預留來放 Tailscale Serve 的設定檔，只當跳板的話可以不建。

### 產生 auth key

容器沒有瀏覽器可以登入，要先準備一把 auth key，讓它啟動時自動加入 tailnet。

到 Tailscale 後台的 **Settings → Keys → Generate auth key**。幾個選項的意思（參考[官方 auth key 文件](https://tailscale.com/kb/1085/auth-keys)）：

- **Reusable**：可以重複使用。只註冊一台 NAS 的話不用勾，一次性的 key 用完會自動失效，比較安全。
- **Expiration**：1 到 90 天。這只是 key 本身的期限，節點註冊完之後，key 過期不會讓節點斷線。
- **Ephemeral**：不要勾。勾了的話節點離線就會被自動移除，NAS 重開機就得重新註冊。

> key 只在產生的那一刻看得到，關掉視窗就看不到了，先複製下來。

## 建立容器

Container Manager → 登錄檔 → 搜尋並下載 `tailscale/tailscale`，再到「映像檔」選它按「執行」。我的設定如下。

### 一般設定

| 項目 | 設定 | 說明 |
|---|---|---|
| 映像檔 | `tailscale/tailscale` | 官方映像檔 |
| 以高權限執行容器 | 勾選 | 核心模式需要 `/dev/net/tun` 和網路管理權限 |
| 啟用自動重新啟動 | **建議勾選** | NAS 重開機後容器才會自己起來 |
| 連接埠設定 | 留空 | 跳板不需要開任何 port |
| 執行指令 | `/usr/local/bin/containerboot` | 映像檔預設值，不用改 |

> 我自己的設定裡「啟用自動重啟」是「否」，這是疏忽。跳板停掉，外面就整個連不回來了，一定要開。

### 儲存空間

| NAS 路徑 | 容器路徑 |
|---|---|
| `/volume1/docker/tailscale/state` | `/var/lib/tailscale` |
| `/volume1/docker/tailscale/config` | `/config` |

### 網路

選 **host**。這是關鍵：容器直接使用 NAS 的網路介面，才「看得到」同一個區網裡的 Mac。用預設的 bridge 網路的話，容器只活在 Docker 自己的虛擬網段裡。

### 環境變數

| 變數 | 值 | 作用 |
|---|---|---|
| `TS_AUTHKEY` | `tskey-auth-xxxxxxxx` | 剛剛產生的 auth key |
| `TS_STATE_DIR` | `/var/lib/tailscale` | 節點狀態存放位置，對應上面掛載的 state 資料夾 |
| `TS_USERSPACE` | `false` | 改用核心網路模式，預設是 userspace |
| `TS_ROUTES` | `192.168.50.0/24` | 要對外廣播的網段，等同 `tailscale set --advertise-routes` |

這幾個變數的意思都寫在 [Docker 參數文件](https://tailscale.com/docs/features/containers/docker/docker-params)。幾個重點：

**`TS_ROUTES` 填 Mac 所在的網段。** 先查 Mac 的區網 IP，如果是 `192.168.50.20`，網段就是 `192.168.50.0/24`。

**`TS_STATE_DIR` 一定要掛載出來。** 官方文件寫得很清楚：這個目錄如果沒有在容器重啟之間保留下來，容器每次啟動都會被當成一台新節點。後台會冒出一堆重複的機器，subnet route 也要重新核准。

**`TS_USERSPACE=false` 才是真的走核心路由。** userspace 模式不需要特殊權限，但跳板要轉發整個網段的封包，核心模式比較直接。代價是需要 `/dev/net/tun` 和額外的權限，這就是要勾「以高權限執行容器」的原因。

## 後台的兩個設定

容器起來之後，到 Tailscale 後台的 **Machines** 會看到 NAS，旁邊有一個 Subnets 標籤。還有兩件事要做。

### 1. 核准 subnet route

光是廣播網段還不夠。點這台機器右邊的 `...` → **Edit route settings**，勾選 `192.168.50.0/24` 再按 **Save**。沒核准的話，其他裝置不會拿到這條路由。

> 如果你在 ACL 設定了 `autoApprovers`，路由可以自動核准，這一步就能省掉。細節見[官方 subnet router 文件](https://tailscale.com/kb/1019/subnets)。

### 2. 關掉 key expiry

同一個選單裡選 **Disable key expiry**。

節點金鑰（node key）預設 180 天過期。過期之後，其他裝置上那條 subnet route 還在，但會連不到。你人在外面的時候遇到這種事最麻煩，因為你已經沒辦法連回家重新登入了。NAS 這種長期開著的跳板，建議直接關掉。

## 從外面連回內網的 Mac

先在家裡那台 Mac 的 **系統設定 → 一般 → 共享** 打開要用的服務，然後在外面的裝置開著 Tailscale，直接用 Mac 的區網 IP 連：

```bash
# 終端機（需開啟「遠端登入」）
ssh 帳號@192.168.50.20

# 螢幕共享（需開啟「螢幕共享」）：在 Finder 按 Cmd+K 輸入
vnc://192.168.50.20

# 檔案（需開啟「檔案共享」）：在 Finder 按 Cmd+K 輸入
smb://192.168.50.20
```

不用指定任何 port，也不用改路由器設定。各平台的差別：

- **macOS、Windows、iOS、Android**：預設會接受 subnet route，不用另外設定。
- **Linux**：預設只認得 Tailscale 的 IP，要自己執行 `sudo tailscale set --accept-routes`。

> 小提醒：如果你外面所在的 Wi-Fi 剛好也是 `192.168.50.x`，兩邊網段重疊，路由會打架。家裡的網段最好設成少見一點的，例如 `192.168.50.0/24` 或 `10.10.1.0/24`，別用 `192.168.1.0/24`。

## Mac 睡著了怎麼辦

跳板通了，接著遇到的問題是：Mac 進入休眠，網路跟著斷，從外面就連不到了。

### 為什麼 CLI 在跑，Mac 還是會睡

macOS 判斷「使用者閒置」看的是鍵盤、滑鼠、觸控板有沒有輸入。背景跑著指令，在系統眼裡一樣是閒置，時間到就照常休眠。程式要主動向電源管理宣告「現在不能睡」，macOS 才會配合，一般的 CLI 工具不會做這件事。

要讓某個指令跑完之前都不休眠，可以用 macOS 內建的 `caffeinate`：

```bash
# 指令執行期間防止閒置休眠，跑完自動恢復
caffeinate -i 你的指令

# 讓整台 Mac 保持清醒，直到按 Ctrl+C
caffeinate -dims
```

### Claude Code 會自己防休眠，但不夠

Claude Code 在 macOS 上其實會自己處理這件事。根據 [GitHub issue #21432](https://github.com/anthropics/claude-code/issues/21432) 的回報，它在 session 進行中會反覆啟動 `caffeinate -i -t 300`，每次擋 5 分鐘，到期再重新啟動。

問題是它只在**有任務在跑的時候**才會這樣做。任務結束、停下來等你輸入之後，5 分鐘一到 Mac 就照常休眠。到時你想從外面連回去派新任務，一樣連不到。所以不能靠它。

### 方法一：讓 Mac 不要睡

在 **系統設定 → 能源**（MacBook 是 **電池 → 選項**）調兩個選項：

- **針對網路連線喚醒**：設成「永遠」或「僅限使用電源轉接器時」。
- **當顯示器關閉時防止自動進入睡眠**：打開。螢幕可以關掉省電，系統和網路保持待命。

MacBook 闔上蓋子幾乎一定會休眠。需要闔蓋使用的話，可以裝免費的 [Amphetamine](https://apps.apple.com/app/amphetamine/id937984704)，把「Allow system sleep when display is closed」**取消勾選**，再選擇 Indefinitely 讓它一直保持清醒。闔蓋長時間運作記得插電，並放在通風的地方。

### 方法二：需要時再叫醒（Wake-on-LAN）

如果想讓 Mac 平常照常休眠省電，要用時再叫醒，可以讓 NAS 當「喚醒發射器」。NAS 本來就在同一個區網，很適合做這件事。

我用的是 [UpSnap](https://github.com/seriousm4x/UpSnap)，一個網頁版的 Wake-on-LAN 工具，同樣在 Container Manager 部署：

```yaml
services:
  upsnap:
    image: ghcr.io/seriousm4x/upsnap:5
    container_name: upsnap
    network_mode: host        # 喚醒封包要在區網廣播，必須用 host
    cap_drop:
      - ALL
    cap_add:
      - NET_RAW               # ping 和掃描裝置需要
    restart: unless-stopped
    volumes:
      - /volume1/docker/upsnap/data:/app/pb_data
```

啟動後打開 `http://NAS的區網IP:8090`，新增 Mac 的 IP 和 MAC 位址。MAC 位址在 Mac 的 **系統設定 → 網路 → 目前的連線 → 詳細資訊 → 硬體**。

之後的流程是：在外面開 Tailscale，打開 UpSnap 網頁按喚醒，等 5 到 10 秒，再 SSH 或螢幕共享連進去。

喚醒有兩個限制：

- **MacBook 闔蓋時叫不醒。** 要遠端喚醒的話，筆電要開著蓋子（螢幕亮度可以調到最低），不然就改用方法一讓它不睡。
- **有線網路比 Wi-Fi 可靠。** 只連 Wi-Fi 時，Mac 睡久了，喚醒封包有可能送不到。

## 踩雷清單

**截圖分享前先檢查 auth key。** 我第一次截容器設定時，`TS_AUTHKEY` 那一行就在畫面上。要分享截圖的話，記得把那一行遮掉。如果已經外流，到後台的 Keys 頁面撤銷那把 key。

**建議加 `TS_AUTH_ONCE=true`。** 這個變數預設是 `false`，容器每次啟動都會重新登入。設成 `true` 之後，只有還沒登入時才會用 auth key，已經有 state 就直接沿用。這樣 auth key 過期或被撤銷，都不會影響 NAS 重開機。

**我沒有設定載入 TUN 模組的開機任務。** 網路上不少教學要你在群暉「任務排程表」加一個開機腳本，用 `insmod` 載入 TUN 模組，再建立 `/dev/net/tun`。我勾了「以高權限執行容器」之後，沒做這一步也能正常運作。如果你的容器啟動就閃退，log 裡出現找不到 TUN 裝置之類的錯誤，再考慮加這個開機任務。

**IP forwarding 我也沒有另外設定。** 官方文件說，Linux 當 subnet router 需要開啟 `net.ipv4.ip_forward`。我的 NAS 沒有特別設定就能轉發，我的推測是 Docker daemon 啟動時預設會把它打開。如果連不到 Mac，可以在 NAS 上用 SSH 執行 `sysctl net.ipv4.ip_forward`，確認值是 1。

**`/config` 要搭配 `TS_SERVE_CONFIG` 才有作用。** 光掛載資料夾，Tailscale 不會去讀。要用 Tailscale Serve 的話，再加 `TS_SERVE_CONFIG=/config/serve.json`。官方特別提醒，這個檔案要用「掛載資料夾」的方式，不能只掛載單一檔案。

**主機名稱。** 用 host 網路時，Tailscale 後台顯示的會是 NAS 的主機名稱。想改的話，加 `TS_HOSTNAME=你想要的名字`。

## 用 docker-compose 的寫法

如果你偏好在 Container Manager 用「專案」建立，以下是同樣設定的 compose 檔，也加上了上面建議的 `TS_AUTH_ONCE` 和自動重啟：

```yaml
services:
  tailscale:
    image: tailscale/tailscale:latest
    container_name: tailscale
    network_mode: host
    privileged: true          # 等同「以高權限執行容器」
    restart: unless-stopped   # NAS 重開機後自動啟動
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

不想給完整的 privileged 權限的話，可以照官方文件的方向，只給核心模式需要的部分：把 `privileged: true` 換成下面這段。我自己用的是 privileged，這個寫法沒有在群暉上測過。

```yaml
    cap_add:
      - NET_ADMIN
      - NET_RAW
    devices:
      - /dev/net/tun:/dev/net/tun
```

## 參考資源

- [Tailscale Docker 參數說明](https://tailscale.com/docs/features/containers/docker/docker-params)
- [Tailscale Subnet routers](https://tailscale.com/kb/1019/subnets)
- [Tailscale Auth keys](https://tailscale.com/kb/1085/auth-keys)
- [Tailscale on Synology](https://tailscale.com/kb/1131/synology)
- [tailscale/tailscale Docker Hub](https://hub.docker.com/r/tailscale/tailscale)
- [UpSnap GitHub repo](https://github.com/seriousm4x/UpSnap)
- [Claude Code issue #21432：caffeinate 防休眠行為](https://github.com/anthropics/claude-code/issues/21432)
