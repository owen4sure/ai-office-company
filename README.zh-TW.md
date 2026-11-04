# AI Office

**一間有 9 名常設 AI 員工的自主公司——你是老闆。**

[English](./README.md) | 繁體中文

AI Office 是一個跑在你自己機器上的常駐引擎:早上交代一個目標(「幫我做一個習慣追蹤 SaaS」),公司自己規劃、施工、驗收,只有「方向性決策」才會打擾你;晚上打開老闆室 Dashboard,看得懂全天發生的一切。

建立在 [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview) 之上。畫面上的一切都是真的:每一行動態對應一筆資料庫事件、每一盞「工作中」的燈對應一個真實 agent session、帳本裡每一塊錢對應真實的 token 花費。

> **狀態:beta。** 核心迴圈(規劃 → 施工 → QA → 仲裁 → 交付)端到端可用,任務跑一半被 SIGKILL 也能斷點續跑——但目前只在作者一台機器上跑過,粗糙處在所難免。

![老闆室總覽](docs/screenshots/overview.png)

## 9 名員工

| 員工 | 職責 | 預設模型 |
|---|---|---|
| COO 維維 | 調度、優先序、日報 | Haiku |
| PM 沛沛 | 需求訪談、PRD、里程碑規劃 | Sonnet |
| 架構師 老石 | 技術方案、**仲裁** | Opus |
| 工程師 阿碼 | 施工 | Sonnet |
| QA 阿嚴 | 驗收實測——只效忠驗收標準 | Sonnet |
| 設計師 花花 | UI/UX | Sonnet |
| 研究員 阿探 | 調研、來源交叉驗證 | Sonnet |
| 文書 小記 | 文件、報告、記憶管理 | Haiku |
| DevOps 阿部 | 部署、CI、環境 | Sonnet |

人格只影響「怎麼說話」,不影響「怎麼判斷」——你在動態流一眼認得出誰在講話,但全員遵守同一套狀態機。

## 核心設計

1. **三權分立。** 做的人、驗的人、裁的人是三個獨立 context 的 agent。QA 看不到施工過程的對話,只看驗收標準與產出物——自審自過在結構上就不可能。
2. **一任務一乾淨 session。** 員工不累積 context,連續性靠記憶庫(每任務檢索注入),不靠越滾越長的對話。這同時是品質機制也是省錢機制。
3. **萬物皆事件。** append-only 的 `events` 表是唯一真相,dashboard、audit、崩潰恢復全部從事件流衍生。畫面上沒有演的。
4. **崩潰是常態。** 狀態全在 SQLite(WAL)。任務跑一半 kill 掉引擎,重啟後孤兒 run 自動恢復續跑——這是測過的,不是願景。
5. **每專案獨立信任檔位。** L0 陪跑:每個里程碑停下等你簽核;L1 半自主(預設):只有方向性決策問你;L2 全自主:只收報告。**對外不可逆動作**(部署、花錢、對外發佈)任何檔位都要你親自按——絕不 fail-open。
6. **管理層是確定性程式碼。** 調度、優先序、重試、狀態機全是普通程式——零 token。LLM 只用在真正需要判斷的地方,並做模型分層(摘要 Haiku、施工 Sonnet、仲裁 Opus)。

## 截圖

| 專案下鑽 | 任務看板 |
|---|---|
| ![專案細節](docs/screenshots/project-detail.png) | ![任務看板](docs/screenshots/task-board.png) |

| 辦公室視圖 | 指令面板 |
|---|---|
| ![辦公室視圖](docs/screenshots/office-view.png) | ![⌘K](docs/screenshots/command-palette.png) |

## 架構

```
┌────────────────────────────────────────────────────────────┐
│ 介面    Boss Dashboard(Next.js :4123)  │ Telegram bot      │
├────────────────────────────────────────────────────────────┤
│ 治理    信任檔位 │ 決策收件匣 │ 每 run 三重上限               │
├────────────────────────────────────────────────────────────┤
│ 調度    確定性 COO:多專案佇列、里程碑 DAG、餓死保護、退避重試  │
├────────────────────────────────────────────────────────────┤
│ 執行    Claude Agent SDK sessions(一任務一 session)         │
│         每角色工具白名單 │ QA 閘 │ session resume            │
├────────────────────────────────────────────────────────────┤
│ 記憶    SQLite WAL:個體 / 專案 / 公司三層                    │
│         QA 過後抽取入庫、檢索注入                             │
├────────────────────────────────────────────────────────────┤
│ 觀測    append-only 事件流 │ token 帳本                      │
└────────────────────────────────────────────────────────────┘

engine/   常駐 daemon(TypeScript + node:sqlite,port 8890)——唯一的大腦
app/      Next.js 老闆室(純 UI,/engine/* 代理到 daemon)
docs/     ARCHITECTURE_V2.md 是單一真相
```

任務狀態機:`draft → planned → queued → running → review → done`,外加 `rejected`(QA 退件,三連拒 → 老石仲裁)、`blocked`、`dead_letter`(Telegram 通知)、`cancelled`。

## 快速開始

需求:

- **Node.js 24+**(引擎用內建的 `node:sqlite`)
- **[Claude Code](https://claude.com/claude-code) 已安裝並登入**——Agent SDK 直接用它的憑證,不需要另外放 API key

```bash
git clone https://github.com/owen4sure/ai-office.git
cd ai-office

# 1. 引擎(公司本體)
cd engine
npm install
npm run dev          # daemon 在 http://localhost:8890

# 2. Dashboard(另一個終端機)
cd ..
npm install
npm run dev          # 老闆室在 http://localhost:4123
```

### 用示範資料試玩(不燒任何 token)

```bash
cd engine
npm run seed:demo    # 資料庫非空會拒絕執行,不會弄髒真資料
npm run dev
```

會種出 4 個擬真專案(一個進行中 60%、一個里程碑等你驗收、一個計畫等你簽核、一個已完工)、一位正在工作的工程師、DM 對話、成本帳本、公司記憶。所有種子任務都帶 `{"runner":"fake"}`,調度器撿起來只會跑離線模擬器——**零真實 API 呼叫**。到決策收件匣核准那個待簽的計畫,看整條管線自己跑起來。

要交辦真實工作:在 dashboard 按「交辦專案」,給目標和信任檔位,PM 會把目標訪談成 PRD + 里程碑 DAG。真 session 花真 token,建議從小東西開始。

### 常駐執行(macOS launchd)

```bash
cd engine
npm run build
cp launchd/com.aioffice.engine.plist.example launchd/com.aioffice.engine.plist
# 編輯副本:填入你的 node 路徑、repo 路徑、home 目錄
launchctl bootstrap gui/$(id -u) launchd/com.aioffice.engine.plist
```

引擎從此開機自啟、崩潰自拉(`KeepAlive`)。改完程式碼後:`npm run build && launchctl kickstart -k gui/$(id -u)/com.aioffice.engine`。Log 在 `~/.ai-office/logs/`。

### Telegram 通知(可選)

跟 [@BotFather](https://t.me/BotFather) 開一隻 bot,啟動引擎前 export:

```bash
export AI_OFFICE_TG_TOKEN="123456:ABC..."
export AI_OFFICE_TG_CHAT="你的 chat id"
```

你會收到:里程碑待驗收、專案完工、dead_letter 警報、決策提醒、每晚 21:00(台北時間)日報。沒設就靜默停用。

### 環境變數

| 變數 | 預設 | 意義 |
|---|---|---|
| `AI_OFFICE_PORT` | `8890` | 引擎 HTTP port |
| `AI_OFFICE_DB` | `~/.ai-office/office.db` | SQLite 路徑 |
| `AI_OFFICE_HOME` | `~/.ai-office` | 資料目錄 |
| `AI_OFFICE_MAX_CONCURRENT` | `3` | 全域並發 session 上限 |
| `AI_OFFICE_ENGINE_ORIGIN` | `http://127.0.0.1:8890` | Dashboard 代理目標 |

## FAQ

**成本怎麼控制?**
省錢機制是內建的不是事後補的:每 run 三重上限(max-turns / wallclock / abort);模型分層讓便宜的活走 Haiku、只有仲裁用 Opus;不需要判斷的事(排程、查狀態、算優先序)全是確定性程式碼零 token;context 用檢索注入不整份塞;QA 閘在爛產出流到下游變成昂貴重工之前就擋下。Dashboard 看得到每任務、每天、每專案的成本。

**用什麼模型?**
每員工各自路由(見編制表),存在 `agents` 表、可被單一任務覆寫。認證走你的 Claude Code 登入,用你既有的方案額度。

**Linux/Windows 能跑嗎?**
引擎和 dashboard 是純 Node + Next.js,理論上 Node 24 能跑的地方都能跑;launchd 範本僅限 macOS(歡迎 PR systemd unit)。目前只在 macOS 上測過。

**v1 的 UI 還在嗎?**
在,`/v1` 路由——最初那個像素辦公室原型(每次請求 spawn Claude CLI)。已棄用,留作紀念;引擎路徑才是本體。

## Roadmap

- git worktree 隔離,多 coder 同 repo 並行
- Telegram 雙向操作(在聊天裡批駁決策)
- 調研管線(P4)的來源檢核閘
- L2 對外動作審批細分
- FTS 不夠用時上向量記憶檢索

## 貢獻

歡迎 issue 和 PR。動手前先讀 `docs/ARCHITECTURE_V2.md`(單一真相),並注意 `CLAUDE.md` 裡的鐵則:狀態只能經過狀態機改、事件表 append-only、引擎是唯一大腦。

## 授權

[MIT](./LICENSE)
