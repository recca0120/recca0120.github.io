# 部落格改版樣稿

靜態樣稿，用來決定主題的視覺與動態方向，不影響 Hugo 建置。正式的 theme 在 `themes/`，切換方式見根目錄的 `config/<設計>/`。

```bash
design/mockup/prepare.sh
```

開啟 http://127.0.0.1:1320/<樣稿>/index.html （系統開了「減少動態效果」時加 `?motion=on`）。

| 樣稿 | 風格 | 動態 | 正式 theme |
|---|---|---|---|
| `a-aurora/` | A 極光玻璃 | WebGL shader | `themes/aurora` |
| `b-terminal/` | B 賽博終端機 | Three.js 3D | `themes/terminal` |
| `c-editorial/` | C 編輯雜誌風 | GSAP + ScrollTrigger + Lenis | `themes/editorial`（正式站） |
| `d-blueprint/` | D 工程藍圖 | SVG stroke 繪製 | `themes/blueprint` |
| `e-neon/` | E 台灣霓虹招牌 | Canvas 雨滴與倒影 | `themes/neon` |
| `f-physics/` | F 物理積木場 | Matter.js | `themes/physics` |

- `<樣稿>/build.py`：從 `shared/` 重新產生 `index.html`、`post.html`
- `shared/`：文章清單、GitHub 專案、示範文章 HTML、程式碼配色
