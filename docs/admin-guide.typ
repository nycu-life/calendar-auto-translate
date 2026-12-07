// NYCU LIFE 日曆翻譯控制台 — 行政人員使用手冊
// 用 Typst 編譯：typst compile docs/admin-guide.typ docs/admin-guide.pdf

#let COPY_LINK = "https://docs.google.com/spreadsheets/d/1aXHS1shWcvl7jQ1hymBuR2zonAA-3sjPgMBrdqAs3pc/copy"

#set document(title: "日曆翻譯控制台 — 行政人員使用手冊")
#set page(
  paper: "a4",
  margin: (x: 2.2cm, y: 2.4cm),
  numbering: "1",
  footer: context [
    #set text(size: 8pt, fill: luma(130))
    NYCU LIFE 日曆翻譯控制台 · 行政人員使用手冊
    #h(1fr) 第 #counter(page).display() 頁
  ],
)
#set text(font: ("Helvetica Neue", "Heiti TC"), size: 10.5pt, lang: "zh", region: "tw")
#set par(justify: true, leading: 0.8em)
#show heading: set block(above: 1.1em, below: 0.6em)
#set heading(numbering: "1.")
#show heading.where(level: 1): it => [
  #set text(size: 15pt, fill: rgb("#1a3a6b"))
  #block(it)
]
#show heading.where(level: 2): set text(size: 12pt, fill: rgb("#1a73e8"))
#show link: set text(fill: rgb("#1558b0"))

// 提示方塊
#let note(body) = block(
  fill: rgb("#f1f5fb"), stroke: (left: 3pt + rgb("#1a73e8")),
  inset: 10pt, radius: 3pt, width: 100%,
)[#body]
#let warn(body) = block(
  fill: rgb("#fff7e6"), stroke: (left: 3pt + rgb("#f9a825")),
  inset: 10pt, radius: 3pt, width: 100%,
)[#body]

// ===== 封面標題 =====
#align(center)[
  #v(0.5cm)
  #text(size: 24pt, weight: "bold", fill: rgb("#1a3a6b"))[日曆翻譯控制台]
  #v(0.2cm)
  #text(size: 14pt, fill: luma(90))[行政人員使用手冊]
  #v(0.3cm)
  #text(size: 10pt, fill: luma(120))[把一個 Google 日曆的活動，自動翻譯成英文同步到另一個日曆]
]
#v(0.4cm)

這份手冊教你如何從範本複製一份自己的「日曆翻譯控制台」，設定好來源與目標日曆，
讓系統自動把活動翻成英文、並在來源有變動時自動更新。全程在 Google 試算表上用選單操作，
不需要寫程式。

// ===== 一、它能做什麼 =====
= 它能做什麼

- 把*來源日曆 A* 的活動（標題、說明）翻成*英文*，同步建立到*目標日曆 B*。
- A 新增、修改、刪除活動時，B 會自動跟著更新。
- 在「對照」分頁一眼看出兩邊活動的對應關係，並附上雙方活動連結。
- 覺得某個翻譯不好？可以直接在表上*手動覆寫*，系統不會再蓋掉你的版本。
- 翻譯引擎可選*免費的 Google 翻譯*，或*OpenAI GPT*（品質較好，需自備金鑰）。

#note[
  *同步是單向的*：系統只讀取 A、寫入 B。你在 B 手動改的內容，下次同步會被覆蓋，
  所以要修改翻譯請用第 6 節的「覆寫」功能，不要直接改 B 的活動。
]

// ===== 二、開始前的準備 =====
= 開始前的準備

1. 一個可以登入的 *Google 帳號*。
2. *來源日曆 A 的日曆 ID*（要被翻譯的那個日曆）。
3. *目標日曆 B*：建議*另外開一個新的空白日曆*來放翻譯結果，不要和你平常的日曆混在一起。

#note[
  *怎麼找日曆 ID？* 在 Google 日曆左側把滑鼠移到該日曆 → 點「⋮」→「設定和共用」→
  往下找「整合日曆」→「日曆 ID」。個人主日曆通常就是你的 Gmail；
  其他日曆長得像 `xxxxxxxx@group.calendar.google.com`。
]

// ===== 三、複製範本 =====
= 步驟一：複製範本

點下面的連結，會跳出「建立副本」，按下去你就會得到*一份屬於自己的*控制台
（包含試算表和背後的程式）：

#v(0.2cm)
#align(center)[
  #block(fill: rgb("#e8f0fe"), inset: 12pt, radius: 5pt, width: 100%)[
    #text(weight: "bold")[複製範本連結：] \
    #link(COPY_LINK)[#text(size: 9pt)[#COPY_LINK]]
  ]
]
#v(0.2cm)

複製後，這份副本就是你的，之後的設定和資料都只在你自己的副本裡，不會影響別人。

// ===== 四、第一次開啟與授權 =====
= 步驟二：第一次開啟與授權

1. 開啟你剛複製的試算表。上方選單列會多出一個「*日曆翻譯*」選單
   （若沒看到，重新整理一次頁面）。
2. 點「日曆翻譯」→「*初始化分頁*」。
3. 第一次執行會跳出 Google 授權視窗，請用你的帳號*允許*
   （它需要存取你的日曆、連外網路、以及這份試算表）。

授權完成後，試算表會出現三個分頁：*設定*、*對照*、*紀錄*。

// ===== 五、填設定 =====
= 步驟三：填入設定

到「*設定*」分頁，把下列欄位的「值」填好：

#table(
  columns: (auto, 1fr),
  inset: 7pt, align: left + horizon,
  stroke: 0.5pt + luma(200),
  table.header(
    [*設定項*], [*說明*],
  ),
  [`SOURCE_CALENDAR_ID`], [來源日曆 A 的 ID（必填）],
  [`TARGET_CALENDAR_ID`], [目標日曆 B 的 ID（必填，建議用新開的空白日曆）],
  [`TRANSLATOR`], [翻譯引擎：`google`（免費，預設）或 `openai`（GPT）],
  [`TARGET_LANG`], [目標語言。Google 用 `en`；OpenAI 用 `English`],
  [`SOURCE_LANG`], [來源語言，預設 `zh-TW`；填 `auto` 可自動偵測],
  [`OPENAI_MODEL`], [OpenAI 模型，預設 `gpt-6-luna`（只有用 openai 時有作用）],
  [`PAST_DAYS`], [第一次同步往回抓幾天的活動，預設 `1`],
)

#note[
  只想免費用的話，`TRANSLATOR` 保持 `google` 即可，不需要任何金鑰。
  要用 GPT 請見第 7 節。
]

// ===== 六、開始同步 =====
= 步驟四：預覽與開始同步

1. 「日曆翻譯」→「*乾跑預覽*」：*不會*寫入任何日曆，只在「對照」分頁列出
   每個活動會被怎麼處理、翻譯成什麼。先確認翻譯和對應都正確。
2. 確認無誤後，「日曆翻譯」→「*立即同步*」：正式把翻譯寫入目標日曆 B。
3. 「日曆翻譯」→「*開啟自動同步*」：之後每 10 分鐘自動同步一次，
   A 有變動 B 就會跟著更新。

#table(
  columns: (auto, 1fr),
  inset: 7pt, align: left + horizon,
  stroke: 0.5pt + luma(200),
  table.header([*選單項目*], [*作用*]),
  [立即同步], [馬上執行一次 A → B],
  [乾跑預覽], [只預覽、不寫入日曆],
  [開啟自動同步], [每 10 分鐘自動同步],
  [停止自動同步], [關閉自動同步],
  [自動同步狀態], [查看目前是否開啟],
  [重置同步], [改過設定後用；下次會重新掃描所有活動],
  [初始化分頁], [建立或補齊三個分頁],
)

// ===== 七、修改翻譯（覆寫） =====
= 手動修改翻譯（覆寫）

覺得某個活動的英文翻得不好，想自己改：

1. 到「*對照*」分頁，找到那個活動的那一列。
2. 在*淡黃色*的「*覆寫標題*」或「*覆寫內文*」欄填入你想要的英文。
3. 執行一次「立即同步」。系統就會改用你填的版本，而且之後*不會*再被機器翻譯蓋掉。

想恢復成自動翻譯，把覆寫欄*清空*再同步一次即可。

#warn[
  請*只在「對照」分頁的覆寫欄*修改，不要直接去改目標日曆 B 的活動；
  直接改 B 的內容會在下次同步時被覆蓋。
]

// ===== 八、使用 GPT =====
= （選用）改用 OpenAI GPT 翻譯

1. 在「設定」分頁把 `TRANSLATOR` 改成 `openai`。
2. 打開程式編輯器：試算表上方「擴充功能」→「Apps Script」。
3. 左側「專案設定」（齒輪）→ 下方「指令碼屬性」→「新增指令碼屬性」：
   屬性名稱填 `OPENAI_API_KEY`，值填你的 OpenAI 金鑰 → 儲存。
4. 回試算表執行「乾跑預覽」測試。

#warn[
  金鑰*不要*填在試算表的儲存格裡，請務必放在上面說的「指令碼屬性」，
  這樣就算把試算表分享給別人也不會外洩金鑰。
]

// ===== 九、常見問題 =====
= 常見問題

/ 來源日曆是別人共用的、我不能編輯，可以嗎？: 可以。系統只讀取來源、綁定資訊記在
  目標 B 上，不會去寫來源日曆。
/ 改了設定，為什麼舊活動沒有依新設定更新？: 執行「重置同步」再「立即同步」，
  會重新掃描所有活動並依新設定重翻。
/ 會花錢嗎？: Google 翻譯免費。OpenAI 依用量計費，而且只有在活動文字真的有變動時才會呼叫，
  一般情況花費很少。
/ 同步頻率可以改嗎？: 可以，但需要在程式裡調整；預設每 10 分鐘。需要的話請找系統管理者。
/ 重複性活動（每週會議等）會怎樣？: 會展開成一個一個的活動分別翻譯同步。

#v(0.5cm)
#line(length: 100%, stroke: 0.5pt + luma(210))
#align(center)[#text(size: 8.5pt, fill: luma(130))[
  如遇到無法解決的問題，請聯絡系統管理者協助。
]]
