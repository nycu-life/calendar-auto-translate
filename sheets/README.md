# 試算表控制台版（給行政人員）

把日曆翻譯同步包成一個 **綁定在 Google 試算表上的 Apps Script**。行政同仁只要開試算表、用上方的「📅 日曆翻譯」選單操作，完全不必碰程式編輯器。底層與 [code 版](../README.md) 相同：單向 A → B、中 → 英、`extendedProperties` 綁定、sync token 增量同步。

## 三個分頁

| 分頁 | 作用 |
|------|------|
| **設定** | 填日曆 ID、翻譯引擎、語言、API key（key/值/說明三欄） |
| **對照** | 同步後自動列出每個事件：狀態、A 原文標題、B 翻譯標題、時間、最後同步、A/B 事件連結、sourceId/mirrorId |
| **紀錄** | 每次執行的紀錄（最新在上） |

## 選單

| 選單項目 | 作用 |
|----------|------|
| 🔄 立即同步 | 馬上跑一次 A → B |
| 👀 乾跑預覽 | 只更新「對照」分頁預覽，**不寫入任何日曆** |
| ⚙️ 開啟自動同步 | 建立每 10 分鐘的時間觸發器 |
| ⏹ 停止自動同步 | 移除觸發器 |
| 🔁 自動同步狀態 | 查看是否開啟中 |
| ♻️ 重置同步 | 清 sync token，下次做全量（改設定後用） |
| 🧱 初始化分頁 | 建立/補齊上面三個分頁 |

## 安裝

### 1. 建立試算表與綁定指令碼
1. 新建一個 Google 試算表。
2. 擴充功能 → Apps Script，開啟綁定的指令碼專案。
3. 專案設定 → 勾「在編輯器中顯示 appsscript.json」，貼上本資料夾的 `appsscript.json`。
4. 把 `Config.gs`、`Sync.gs`、`Sheet.gs`、`Translate.gs`、`Menu.gs` 一一貼進去。

> 用 [clasp](https://github.com/google/clasp)：`cd sheets && clasp clone <試算表綁定的 scriptId>`（或 `clasp create --type sheets`）後 `clasp push`。

### 2. 初始化
1. 回試算表，重新整理頁面 → 上方出現「📅 日曆翻譯」選單。
2. 選「🧱 初始化分頁」，第一次會跳授權，同意即可（Calendar／對外請求／試算表）。
3. 到「設定」分頁填：
   - `SOURCE_CALENDAR_ID`、`TARGET_CALENDAR_ID`（B 建議另開新日曆）
   - 要用 GPT 的話把 `TRANSLATOR` 改成 `openai` 並填 `OPENAI_API_KEY`

### 3. 驗證並開啟
1. 選「👀 乾跑預覽」→ 看「對照」分頁確認翻譯和對照無誤。
2. 選「🔄 立即同步」正式寫入 B 日曆。
3. 選「⚙️ 開啟自動同步」讓它每 10 分鐘自動跑。

## 注意

- **單向**：只讀 A、寫 B；B 被手動改不會回寫 A。
- **API key 安全性**：`OPENAI_API_KEY` 填在試算表儲存格，看得到該試算表的人就看得到 key。若在意，改用免費的 `google` 引擎，或把 key 改放 Script Properties（需自行改 `getConfig_`）。分享此試算表時請留意權限。
- **改引擎/語言後**：先「♻️ 重置同步」再「🔄 立即同步」，讓既有事件依新設定重翻。
- **成本**：`google` 免費；`openai` 只在文字真的有變時才呼叫。
