# 詞間 PWA：GitHub Pages 完整上架教學

更新日期：2026-12-09。這是可直接部署的靜態網站，不需 npm、不需 Firebase，也本機模式不需資料庫，雲端版使用 Supabase；請搭配「雲端同步啟用教學.md」。

## 1. 搬移既有作品

先在原本的詞間頁面按「儲存作品」，再按「匯出 JSON 備份」。確認檔案存妥。
網址來源或瀏覽器改變時，本機儲存資料不會跟著搬移；請在新網址匯入 JSON。Safari 與主畫面 App 的儲存空間可能不同，請確認兩邊的作品數。

## 2. 建立儲存庫

1. 登入 [GitHub](https://github.com/)。
2. 右上角「＋」→「New repository」。
3. Repository name 建議填 `TzuChien`，保持簡短英文字。
4. 若使用 GitHub Free，選擇 Public；私人儲存庫的 Pages 可用性取決於你的方案。
5. 按「Create repository」。公開的只需放程式、圖示及說明，私人作品 JSON 不要上傳。

## 3. 上傳程式

1. 在電腦解壓縮下載的 ZIP。
2. 新儲存庫可點「uploading an existing file」；已有檔案則點「Add file → Upload files」。
3. 把解壓後的**內容**拖入，包括 `icons`、`splash` 資料夾。不要把 ZIP 檔本身當網站上傳。
4. 確認最上層能直接看到 `index.html`、`style.css`、`script.js`、`mobile.css`、`mobile.js`、`sw.js`、`manifest.webmanifest`。
5. `.nojekyll` 是空檔，可能在電腦上隱藏；如未上傳，可在 GitHub「Add file → Create new file」以 `.nojekyll` 為檔名建立。
6. 填寫提交訊息，例如 `Publish TzuChien PWA`，按「Commit changes」。

雲端版也必須上傳 cloud-config.js、cloud.js、sync-engine.js、cloud.css 及整個 vendor/，並更新 mobile.js。

所有圖示和啟動圖檔都要保留原來的資料夾路徑。程式採相對網址，支援 `帳號.github.io/TzuChien/` 這類子路徑。

## 4. 開啟 GitHub Pages

1. 進入儲存庫的 **Settings**。
2. 左邊選 **Pages**。
3. **Build and deployment → Source** 選 **Deploy from a branch**。
4. Branch 選 **main**；資料夾選 **/(root)**。
5. 按 **Save**。
6. 等待部署完成，可到 **Actions** 查看 Pages 工作流程狀態；再回 Pages 點網站連結。

網址通常是 `https://你的帳號.github.io/TzuChien/`。部署時間依 GitHub 狀態而異。請保留網址尾端的 `/`。

## 5. 第一次開啟與離線準備

1. 在連網狀態開啟 HTTPS 網址。
2. 手機左上「☰ 作品」→ 往下找到「詞間行動版」。
3. 等到「✓ 離線功能已就緒，可在斷網時重新開啟」。
4. 匯入原本的 JSON；確認作品數、韓文原文、中文翻譯與填詞內容。
5. 開飛航模式，重新開啟同一網址，試寫一筆並儲存。回到連線後再測試 JSON 匯出。

第一次開啟前不能離線；離線快取與作品資料都可能被瀏覽器清理，JSON 備份仍是必要的。

## 6. iPhone / iPad 加入主畫面

1. 用 **Safari** 開啟網站。
2. 按「分享」。
3. 選「加入主畫面」（Add to Home Screen）。
4. 若出現「作為網頁 App 開啟」（Open as Web App），請開啟。
5. 名稱填「詞間」，按「加入」。
6. 從主畫面開啟；確認作品是否存在，必要時在這個 App 環境再匯入備份。第一次也需等離線準備完成。

App 圖示為莫蘭迪綠書本與音符。iOS 啟動畫面選圖取決於裝置尺寸、方向及系統外觀；已提供多組圖片。系統可能暫存舊啟動畫面，必要時移除主畫面圖示後重新加入，移除前請備份。

## 7. Android 與電腦安裝

用支援 PWA 的瀏覽器開啟，按詞間側欄的「安裝／加入主畫面」，或使用瀏覽器選單的安裝選項。是否出現原生安裝視窗由瀏覽器決定。若提示尚未出現，保持連線重新開啟 HTTPS 網址後再試。

## 8. 手機備份與還原

- 「匯出 JSON 備份」：以瀏覽器下載檔案，存到「檔案」或下載資料夾。
- 「分享 JSON 備份」：支援檔案分享時開啟系統分享選單，可選「儲存到檔案」；不支援時改為下載。
- 確認成功後按「確認備份已存妥」記錄時間。系統無法替你驗證檔案是否已妥善保存。
- 「匯入備份」：選擇 `.json`，確認後合併；相同 ID 以匯入版本取代。
- JSON 包含已儲存作品；暫存草稿須先恢復並儲存。
- 手機不支援指定資料夾時，該按鈕會停用，可用下載或分享。自動備份的下載模式仍可能受瀏覽器限制，手動備份最容易確認。

## 9. 之後更新程式

1. 更新前先備份作品，保持原來的儲存庫及網址。
2. 上傳修改過的程式、圖示及其他檔案。
3. 打開 `sw.js`，每次發佈都把 `const VERSION = '…';` 改成新的不重複值，例如 `'2026-12-10-1'`。若新增必須離線的檔案，同時加入 `ASSETS`。
4. 最好將所有修改一起提交，等 GitHub Pages 部署成功。
5. 詞間連線開啟或回到前景會檢查更新。有更新時顯示提示，按「保留草稿並更新」。
6. 重新開啟後若有暫存，按「恢復草稿」，檢查內容再儲存。

更新不會清空作品。新版本先完整下載必要檔案才安裝；失敗時保留舊版。已開啟的其他分頁不會強制重新載入，請儲存後依提示更新。

## 10. 常見問題

| 現象 | 處理方式 |
| --- | --- |
| 404 | 檢查 Pages 的分支與 `/(root)`、根目錄的 `index.html`，並等待部署完成。 |
| 沒樣式或按鈕失效 | 確認 CSS/JS 都已上傳，檔名與大小寫相符，沒有多包一層資料夾。 |
| 找不到舊作品 | 回原環境匯出 JSON，再到新網址匯入；相同儲存鍵不代表不同網址共用資料。 |
| 沒有安裝提示 | 確認 HTTPS；iPhone 使用 Safari 分享選單；瀏覽器也可能只提供選單安裝。 |
| 離線開不了 | 第一次必須連線完成快取；主畫面 App 也請先連線開啟。 |
| 已上傳卻仍是舊畫面 | 確認 `sw.js` 的 VERSION 已變更與部署完成，再回前景等待提示。 |
| JSON 匯入失敗 | 選擇詞間匯出的 JSON，並確認瀏覽器儲存空間；格式不正確的檔案不會覆蓋作品。 |
| 主畫面 App 與 Safari 作品不同 | 各自匯出、匯入 JSON 搬移；雲端版請登入相同 Supabase 帳號並確認同步完成；未登入資料可用 JSON 搬移。 |
| 鍵盤工具列位置異常 | 不同 iOS、第三方鍵盤與縮放模式行為不同；關閉再開啟鍵盤或先離開專注模式，並用實機確認。 |

## 官方參考

- [GitHub：設定 Pages 發佈來源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [Apple：Safari 網站加入主畫面](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)
- [MDN：Service Worker 與離線快取](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)
- [MDN：VisualViewport 與可見視窗](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport)


英文名稱統一為 **TzuChien**。新專案可用此名稱；若網站與 Supabase 專案已建立，保留原網址及原專案即可，不需要改儲存庫名稱或重新搬移作品。本文網址均為範例，Site URL 應使用你實際的既有網址。既有本機儲存鍵、IndexedDB 名稱、登入儲存鍵及 SQL 觸發器識別碼沿用原值，避免作品或登入狀態中斷。
