# Google 日曆翻譯鏡像（單向 A → B）

把來源日曆 **A** 的 event 翻譯成英文後，自動同步到目標日曆 **B**。A 新增／修改／刪除時，B 會跟著更新。兩邊 event 在 metadata 互相綁定，方便對照。

> **兩種版本，共用同一套核心邏輯：**
> - **純指令碼版（本資料夾）** — 獨立 Apps Script，設定放指令碼屬性、在編輯器執行。適合工程操作。
> - **試算表控制台版（[`sheets/`](sheets/)）** — 綁定在 Google 試算表上，用自訂選單一鍵操作、設定與「對照」清單都在試算表上。**適合行政人員。**

- **方向**：單向 A → B（中 → 英）
- **執行環境**：Google Apps Script（跑在 Google 雲端，免自架伺服器）
- **翻譯引擎**：可切換 `google`（內建 `LanguageApp`，免費免 key）或 `openai`（GPT，品質/語氣較好）
- **變動偵測**：Calendar API 增量同步（sync token），只處理有變動的事件
- **綁定**：記在鏡像 B 的 `extendedProperties.private`
  - B 的 event：`sourceId` / `sourceCalId` → 指回來源 A
  - 不寫入來源 A（來源常是唯讀的共用／群組日曆）；靠 B 的 `sourceId` 對照即可

## 檔案

| 檔案 | 作用 |
|------|------|
| `appsscript.json` | 專案 manifest（啟用 Calendar 進階服務、OAuth 權限、時區） |
| `Code.gs` | 同步引擎（增量同步、建立/更新/刪除鏡像、metadata 綁定） |
| `Translate.gs` | 翻譯引擎（Google 內建 / OpenAI 二選一） |
| `DryRun.gs` | 乾跑預覽：只讀取、只印報告，不寫入任何日曆 |

## 安裝步驟

### 1. 建立 Apps Script 專案
到 <https://script.google.com> → 新增專案。把這三個檔案貼進去：
- 左側齒輪「專案設定」→ 勾選 **「在編輯器中顯示 appsscript.json」**，再把 `appsscript.json` 內容貼上。
- 新增兩個指令碼檔，分別貼上 `Code.gs`、`Translate.gs`。

> 用 [clasp](https://github.com/google/clasp) 的話，直接 `clasp push` 這個資料夾即可。

### 2. 找出兩個日曆的 ID
Google Calendar → 該日曆「設定」→「整合日曆」→ **日曆 ID**
（自己的主日曆通常就是你的 Gmail；其他日曆長得像 `xxxx@group.calendar.google.com`）。

### 3. 填 Script Properties
專案設定 → **指令碼屬性** → 逐一新增：

| 屬性 | 必填 | 說明 |
|------|:---:|------|
| `SOURCE_CALENDAR_ID` | 是 | 來源日曆 A 的 ID |
| `TARGET_CALENDAR_ID` | 是 | 目標日曆 B 的 ID（**建議另開一個新日曆**，避免和你平常的混在一起） |
| `TRANSLATOR` | | `google`（預設，免費）或 `openai` |
| `TARGET_LANG` | | 目標語言。Google 用 `en`；OpenAI 用 `English`。預設已對應 |
| `SOURCE_LANG` | | 來源語言，預設 `zh-TW`；填 `auto` 可自動偵測 |
| `OPENAI_API_KEY` | 選填 | 只有 `TRANSLATOR=openai` 時需要 |
| `OPENAI_MODEL` | | 預設 `gpt-6-luna` |
| `PAST_DAYS` | | 第一次/重置後往回抓幾天，預設 `1` |

### 4. 先乾跑驗證（建議）
在編輯器選 `dryRun` → 執行。第一次會跳授權（Calendar + 對外請求），同意即可。
看「執行紀錄」會印出最近幾個事件的翻譯結果、各自會被 CREATE/UPDATE/SKIP/DELETE、
以及 A↔B 綁定狀況，但**不會對任何日曆做變更**。想多看幾筆就跑 `dryRunN(20)`。
確認沒問題再進下一步。

### 5. 正式執行
在編輯器選 `syncCalendars` → 執行。跑完去 B 日曆看有沒有出現翻譯後的 event。

### 6. 開啟自動同步
選函式 `installTrigger` → 執行一次，就會建立 **每 10 分鐘** 自動跑 `syncCalendars` 的觸發器。
（要改頻率就改 `installTrigger` 裡的 `everyMinutes(10)`。）

## 常用函式

| 函式 | 用途 |
|------|------|
| `dryRun` / `dryRunN(n)` | 乾跑預覽，不寫入日曆（預設看 5 筆 / 自訂 n 筆） |
| `syncCalendars` | 手動跑一次同步 |
| `installTrigger` | 建立 10 分鐘自動同步觸發器 |
| `removeTriggers` | 移除所有觸發器 |
| `resetSync` | 清掉 sync token，下次做一次全量同步（改完設定後用） |

## 運作與注意事項

- **只翻有變動的事件**：靠 sync token，沒變的不會重打翻譯。文字沒變、只動時間/地點時，會沿用舊譯文不重翻。
- **重複事件**：用 `singleEvents: true` 展開成單一 instance 鏡像，一個 instance 對一個鏡像。
- **刪除**：A 的 event 被刪或取消，對應的 B 鏡像會一起刪掉。
- **單向保護**：只讀 A、寫 B；B 被手動改動**不會**回寫 A（之後 A 再變動時 B 會被覆寫回翻譯結果）。
- **換引擎/語言後**：建議執行一次 `resetSync` 再 `syncCalendars`，讓既有事件重新依新設定翻譯。
- **成本**：`google` 完全免費；`openai` 依 token 計費（預設 `gpt-6-luna`，定位為高頻率聚焦任務），而且只在文字真的有變時才呼叫。
- **權限**：`appsscript.json` 已要求 `calendar`（讀寫日曆）、`script.external_request`（呼叫 OpenAI）、`script.scriptapp`（建立觸發器）。
