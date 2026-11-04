# AI Office — CLAUDE.md(專案憲法)

> 你(Claude)正在幫 Owen 蓋一間「AI 公司」。這份文件是防止你瞎做的憲法。
> **動手前必讀 `docs/ARCHITECTURE_V2.md`(單一真相)**,本文件只是導覽+鐵則,架構細節以那份為準。

## 這個專案是什麼

一間**常設編制的 AI 公司**:9 個固定員工(有人格、有記憶)、多個流動專案、Owen 是老闆。
老闆早上交代、晚上驗收;白天公司自主跑,只有「方向性決策」才打擾他。
用途:蓋小型 SaaS/ERP 級產品、維運既有專案、研究調研等非程式作業。

**Owen 是誰**:非工程背景的 vibe coder(行銷 PM 轉 AI Product),看得懂產品好壞、看不懂爛 code 的細節。所以:交付物必須「真的能用」而不是「看起來寫完了」;解釋要講人話。

## 目前進度(做完一個 Phase 就更新這裡)

- [x] 架構定稿:`docs/ARCHITECTURE_V2.md` v2.1(2026-07-03,經兩輪訪談)
- [x] **Phase 0 完成(2026-07-03)**:Engine daemon+SQLite schema(12 表)+事件流+狀態機+調度迴圈+崩潰恢復;12 單元測試全過;驗收通過(任務跑一半 SIGKILL、重啟後自己走完);launchd plist 已備妥未載入(`launchctl bootstrap gui/$(id -u) engine/launchd/com.aioffice.engine.plist` 由 Owen 決定何時開)
- [x] **Phase 1 完成(2026-07-03)**:Agent SDK 真 runner(`runtime/agentRunner.ts`)——一任務一乾淨 session、每 role 工具白名單(`permissionMode: 'dontAsk'`,白名單外一律拒)、模型路由(agents 表+payload 覆寫)、三重上限(maxTurns/wallclock/abort)、session resume(中斷 run 的 session_id 續跑)、ledger 真實成本落庫;18 單元測試+雙驗收過(fake 崩潰恢復+live 真 agent $0.058)。**注意**:live 的 kill-resume 只驗過機制(unit test+fake),沒燒真 token 驗過;worktree 隔離延到 Phase 2(單 coder 前不需要)
- [x] **Phase 2 完成(2026-07-03)**:三權分立上線——QA 閘(`reviewRunner.ts`,阿嚴乾淨 session 只看驗收標準+產出,structured output 裁決,QA session 壞掉=reject 絕不放行)、退件→帶回饋重做、三連拒→`rejected→review` 仲裁路徑(老石:accept/revise/kill)、messages 匯流排+`POST /dm`(DM=真任務,回覆落 messages)、`ask_teammate` MCP 工具(同事真的用自己人格/模型一次性回答,每 run 限 3 次防燒)、schema v2 migration。23 測試+回歸+live2 驗收全過(真 QA 裁決+真 DM 回覆)。**Deferred**:worktree 隔離→Phase 3(多 coder 同 repo 才需要)
- [x] **Phase 3 完成(2026-07-03)**:公司化——PM 規劃管線(`plannerRunner.ts`:goal→structured PRD+里程碑DAG+任務,P4 自動 skipQa)、專案流程引擎(`projectFlow.ts`:輪詢式冪等,里程碑依賴激活/任務序列化/完工判定)、COO 調度(`claim.ts` 純函數:專案優先序+30min 餓死保護+每專案單一 work run 序列化 workdir)、信任檔位(L0:計畫+每里程碑 decisions 收件匣簽核;L1/L2 自動)、API(projects/decisions/requeue)、schema v3。30 測試+回歸+live3 驗收全過(真 PM 規劃→執行→完工)。**Deferred**:git worktree(先用每專案序列化頂著)、L2 與 L1 差異(對外動作審批屬 Phase 4 治理)、P4 來源檢核(Phase 5)
- [x] **Phase 4 完成(2026-07-03)**:Boss Dashboard 上線——`components/Dashboard/`(五區:總覽列/專案看板+交辦 modal+細節/員工牆+DM 抽屜/公司動態(事件流中文化 `eventText.ts`)/決策收件匣一鍵批駁);Engine 加 `GET /overview` 聚合+`POST /projects/:id/control`(暫停/恢復/取消/改優先級);Next.js rewrite `/engine/*`→8890 免 CORS;`app/page.tsx` 換新 dashboard,v1 舊 UI 保留在 `/v1` 路由;root tsconfig exclude engine/。桌面+手機截圖驗證過、核准流程實測過。啟動:engine `npm run dev`(或 launchd)+ 專案根 `npm run dev` → http://localhost:4123
- [x] **Phase 5 完成(2026-07-03)**:記憶與成長——`memory/store.ts`(CJK bigram 關鍵字檢索、去重、修剪)、`memory/extract.ts`(QA 過後小記 haiku 抽最多 2 條教訓,fake/DM 不抽)、檢索注入(agentRunner 只注入相關記憶+memory_injected 事件)、`observability/dailyReport.ts`(確定性日報零 token,21:00 台北)、`observability/telegram.ts`(獨立 bot,env `AI_OFFICE_TG_TOKEN`/`AI_OFFICE_TG_CHAT` 未設就靜默跳過;通知:里程碑待驗收/專案完工/dead_letter/決策提醒/日報)、`scheduler/housekeeping.ts`(每小時 tick,meta 冪等防重複發)、專案卡顯示累計成本。36 測試+live4(記憶注入真 session 實證+抽取成功)。
- [x] **檔案拖拉上傳(2026-07-03,Owen 補充需求)**:`api/upload.ts`(raw body,25MB 上限,檔名消毒)+前端 `DropZone.tsx`;拖到**專案卡**→`<workdir>/_inbox/`+artifacts+事件;拖到**員工卡/DM 抽屜**→`~/.ai-office/inbox/<role>/`+自動生成「讀檔回覆重點」任務。e2e 實測:阿碼真的讀了檔案並人格化回覆。
- [x] **Phase 6 完成(2026-07-03)**:辦公室視圖(`OfficeView.tsx`,header 切換「🏢 辦公室視圖」——9 桌、在忙=綠光+坐人+彈跳、氣泡=30 秒內真實事件、點桌=DM;截圖驗證 `office-view.png`)。**launchd 已載入**:`com.aioffice.engine`(RunAtLoad+KeepAlive,log 在 ~/.ai-office/logs/);改 engine 程式碼後要 `npm run build` + `launchctl kickstart -k gui/$(id -u)/com.aioffice.engine` 重載。
- **全部 Phase 完成。** 後續方向(未排程):真 git worktree 多 coder 並行、P4 來源檢核、Telegram 雙向操作、L2 對外動作審批細分、記憶向量檢索(FTS 不夠時)

## 服務與埠(2026-07-07 更新)
- **Dashboard 網址:http://localhost:4123**(原 3000 撞到另一個專案,已改;`package.json` dev/start 帶 `-p 4123`)。
- **兩個都是 launchd 常駐**(RunAtLoad+KeepAlive,獨立於任何 Claude session):
  - `com.aioffice.engine` — 引擎(port 8890),plist 在 `engine/launchd/`,log 在 `~/.ai-office/logs/`。改 engine 程式碼→`npm run build`+`launchctl kickstart -k gui/$(id -u)/com.aioffice.engine`。
  - `com.aioffice.dashboard` — 老闆室 UI(port 4123),plist 在 `~/Library/LaunchAgents/com.aioffice.dashboard.plist`(直接 `node node_modules/next/dist/bin/next dev -p 4123`),log 在 `~/.ai-office-workspace/dashboard.{log,err.log}`。改前端不用重載(next dev 熱更新);要重啟:`launchctl kickstart -k gui/$(id -u)/com.aioffice.dashboard`。停用:`launchctl bootout gui/$(id -u)/com.aioffice.dashboard`。
- **不要再用 Claude session 內的 `npm run dev` 開 server**——會隨 session 結束被回收;dashboard 已交給 launchd。

每個 Phase 的驗收標準在 ARCHITECTURE_V2.md §10,**驗收過了才能進下一個 Phase**。

## 倉庫地圖

```
engine/          ← v2 核心:常駐 daemon(TypeScript + node:sqlite)。新程式碼寫這裡。
  src/db/        schema.sql、migrate、connection(node:sqlite,WAL)
  src/core/      types、stateMachine(任務狀態機,唯一合法的狀態變更入口)
  src/bus/       事件流(append-only,萬物皆事件)
  src/scheduler/ 調度迴圈、開機孤兒恢復
  src/runtime/   runner 介面(Phase 0 是 fakeRunner;Phase 1 換 Agent SDK)
  src/api/       HTTP API(port 8890)
  launchd/       com.aioffice.engine.plist
app/ components/ ← v1 Next.js(port 3000)。V1 IS DEPRECATED:`/api/run` 那條 SSE+spawn CLI
                   路徑不要再修不要再擴,Phase 4 會把 UI 重接到 Engine。
docs/ARCHITECTURE_V2.md ← 單一真相
workspace/、tasks/、.claude/agents/ ← v1 遺產,別動,Phase 4 清理
```

資料庫:`~/.ai-office/office.db`(env `AI_OFFICE_DB` 可覆寫)。Engine port:**8890**(Owen 機器上 3000/8003/8642/8769/8806/8808/8809/8811 都被佔了,別用)。

## 常用指令

```bash
cd engine
npm run dev        # tsx 直跑(開發)
npm run build      # tsc 編譯到 dist/
npm start          # node dist/index.js
npm test           # node --test(單元:狀態機/事件流/調度)
npm run accept     # Phase 0 驗收腳本:排任務→殺 Engine→重啟→驗證任務活著走完
curl -s localhost:8890/health          # Engine 活著嗎
curl -s localhost:8890/tasks | jq      # 看任務
```

## 鐵則(違反 = 瞎做)

### 架構鐵則
1. **狀態只能經過狀態機改**:任何地方都不准直接 `UPDATE tasks SET status=...`,一律走 `core/stateMachine.ts` 的 `transition()`——它負責驗證合法轉移+寫事件。非法轉移要 throw,不准靜默吞掉。
2. **萬物皆事件**:每個有意義的變化(狀態轉移、run 開始結束、錯誤、決策請求)都 append 進 `events` 表。UI、audit、trace、斷點續跑全部從事件流衍生。**事件表 append-only,永不 UPDATE/DELETE。**
3. **Engine 是唯一大腦**:業務邏輯只准住在 engine/,Next.js 是純 UI。任何「在 API route 裡跑邏輯」的衝動都是走回 v1 的老路。
4. **崩潰是常態**:每段邏輯都要問「Engine 在這裡被 kill,重啟後會怎樣?」答案必須是「從資料庫恢復,繼續跑」。這就是為什麼狀態全在 SQLite、不在記憶體。
5. **三權分立**(Phase 1 起):做/驗/裁 = 三個獨立 context。QA 只看驗收標準+產出,不看施工過程。同一 agent 絕不自審。
6. **一任務一乾淨 session**:員工連續性靠記憶表,不靠累積的對話 context。
7. **對外不可逆動作**(部署 prod/開 public repo/對外發佈/花錢)任何信任檔位都要 Owen 按鈕,**絕不 fail-open**。

### Token 效率鐵則(Owen 最痛的點)
8. 模型分層:分類/摘要/日報 → Haiku;施工 → Sonnet;仲裁/架構 → Opus。**確定性能做的事(排程、查狀態、算優先序)不准用 LLM。**
9. 每 run 三重上限(max-turns/max-tokens/max-wallclock),超限強制收斂,不准放著燒。
10. Context 注入用檢索(相關記憶+相關檔案),不准整份文件全塞。

### 工程紀律(繼承 Owen 全域規則,重點重申)
11. TypeScript strict;檔案 <400 行,大了就拆;不可變資料模式;錯誤顯式處理不准吞。
12. **驗證紀律**:改 Engine → 跑 `npm test` + `npm run accept`;改 UI → headless Chrome 截圖親眼確認(mac 沒 `timeout` 指令,用 background+sleep+kill)。**沒驗證過不准說做好了。**
13. 測試資料用完自己清(別留垃圾任務在 Owen 的 db 裡);別在測試裡真的打昂貴 API。
14. 日期/時區:一律 Asia/Taipei,存 ISO 字串;吃日期的介面必須容忍自然語言或明確報錯,不准默默 fallback 成今天(Owen 被炸過兩次)。
15. node:sqlite 是同步 API——**絕不在 async handler 裡跑長查詢迴圈阻塞 event loop**(Owen 的 dashboard 被 async-def-裡同步 urlopen 凍死過,同款錯誤別再犯)。長工作丟 worker 或切小批。

### 行為紀律
16. 動 schema 前先讀 `src/db/schema.sql` 全文;加欄位用 migration,不准改舊 migration。
17. 不確定 Agent SDK/Claude API 細節就查官方文件(claude-api skill / claude-code-guide agent),**不准憑印象寫**。
18. 大改動先講計畫再動手;小修直接做。做完更新本文件的進度區。
19. 跟 Jarvis/Hermes **完全隔離**:不共用 port、不共用 db、不 import 那邊的程式碼。

## 已知坑(踩過的別再踩)

- v1 的 `/api/run` 把一切綁在 HTTP 請求生命週期上 → 分頁一關全死。這是整個重寫的起因,別再寫這種程式。
- **驗收腳本殺程序要殺本體**:`npx tsx` 包一層,SIGKILL 只殺外皮、引擎變孤兒繼續跑,port 被孤兒佔走後新引擎默默死、測試全在跟殭屍對話(2026-07-03 踩過)。spawn 一律 `process.execPath --import tsx`,測試前先檢查 port 是空的,server error 要大聲 exit。
- **測試裡的 Scheduler 一定 try/finally stop**:waitFor 逾時丟例外沒 stop 的話,interval 把整個 node:test process 吊死(2026-07-03 踩過)。另:Fake 元件的「腳本索引」要用單調遞增的計數(如事件數),別用會被業務邏輯歸零的欄位(qa_rejections 被仲裁 revise 歸零→無限迴圈)。
- `--dangerously-skip-permissions` 在 v1 到處都是,Phase 1 起一律換成工具白名單。
- Owen 的 Mac 上 launchd 服務很多(com.hermes.*),我們的叫 `com.aioffice.engine`,別撞名。
- Node 24 的 `node:sqlite` 可用但注意:`DatabaseSync` 是同步的,見鐵則 15。
