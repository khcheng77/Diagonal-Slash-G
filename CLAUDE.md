# Diagonal Slash — 專案約定

中世紀風格的網頁 3D 動作遊戲：玩家在地圖上移動，用滑鼠拖曳／手指滑動做出「一刀兩段」的斬擊。
擊殺獲得經驗值，等級越高斬擊越強（更長、更粗、更高傷害），後期可以把建築物切成兩半。
**桌機與手機瀏覽器都要能玩。**

## 技術約定（所有階段都要遵守）

- **Vite + Three.js（npm 安裝）**，純 JavaScript（ES modules）。不用 TypeScript，不用大型遊戲框架。
- **物理**：Rapier（`@dimforge/rapier3d-compat`），**階段 3 之後才引入**。
- **依功能拆檔**，不要寫成單一大檔：
  - `src/main.js`：進入點，只負責啟動
  - `src/config.js`：**所有可調數值**集中在這裡
  - `src/game/`：遊戲主體、迴圈、場景／世界
  - `src/entities/`：玩家、怪物、建築等實體
  - `src/systems/`：鏡頭、戰鬥、成長、特效等系統
  - `src/input/`：鍵盤、搖桿、斬擊輸入
  - `src/ui/`：HUD、FPS、提示、刀光疊層
  - `src/utils/`：與遊戲無關的小工具（螢幕空間幾何、角度插值等）
- **數值集中**：移動速度、斬擊半徑、經驗曲線、怪物血量等一律放在 `src/config.js`，程式碼中不要寫魔術數字。
- **美術**：CC0 低多邊形素材（Quaternius）。建築用 Medieval Village MegaKit、怪物用 Ultimate Monsters、主角與同伴用 RPG Characters。外部模型載入失敗時一律退回內建的基本幾何體版本。
- **手機效能優先**：
  - 限制 draw call（共用材質與幾何體、能合併就合併）
  - 陰影只開在必要處（只有主要角色投影、地面接收），陰影貼圖解析度保守
  - `renderer.setPixelRatio(Math.min(devicePixelRatio, config.render.maxPixelRatio))`，上限 2
- **遊戲迴圈**：固定時間步長（fixed timestep）更新邏輯，渲染時插值；邏輯不要依賴幀率。
- **輸入**：一律使用 Pointer Events，以 `pointerId` 區分多點觸控。
  手機上只有按在左下角搖桿上的手指負責移動（`VirtualJoystick.inJoystick`），畫面其他地方都是斬擊／開槍，兩者不可互相干擾。
- **git**：每完成一個階段就 commit 一次，訊息清楚描述內容。
- **發布**：使用者已授權直接發布，不需開 PR。在開發分支 commit 後，同時推送到開發分支與 `main`（`git push origin HEAD:main`）；推送到 `main` 時，GitHub Actions 會自動 build 並部署到 GitHub Pages：https://khcheng77.github.io/Diagonal-Slash-G/

## 分階段計畫（一次只做一階段，完成後停下等確認）

1. **基礎**：專案初始化、平地＋光源＋天空、第三人稱方塊人＋鏡頭跟隨、WASD／虛擬搖桿、固定步長迴圈、FPS 顯示
2. **怪物與斬擊**：怪物生成與追擊、碰撞扣血；拖曳／滑動畫出發光刀光（約 0.3 秒淡出）；螢幕空間線段與怪物投影包圍盒相交判定；clipping plane 切成兩半並飛開淡出；hit-stop 與畫面震動；搖桿與斬擊多點觸控分流
3. **成長系統**：經驗值、等級、血條、經驗條 HUD；等級影響斬擊長度、粗細、傷害、可連砍目標數；升級特效
4. **村莊與建築**：模組化方塊建築；引入 Rapier；高等級斬擊平面把建築方塊分成兩群，上半部滑開倒下＋煙塵粒子
5. **地圖與打磨**（拆成三個子階段）
   - 5a 地圖：大地圖分塊載入、地形起伏、樹木石頭與碰撞
   - 5b 戰鬥內容：合成音效、敵人種類、Boss
   - 5c 存檔與打磨：localStorage 存檔、暫停選單、音量設定
6. **城市**（拆成五個子階段）
   - 6a 城市化：三個村莊連成一座大城（晨星城），外圍一圈城牆、沿街蓋滿街屋、市政府
   - 6b 市民、警察與通緝：攻擊市民會被通緝，警察追捕
   - 6c 非法商店與槍械：各店價格不同；點擊目標射擊（槍、火箭筒）
   - 6d 魔物寶寶：在非法商店購買，會跟著戰鬥、長大的寵物
   - 6e 市政府懸賞任務
7. **車子與訓練場**（拆成兩個子階段）
   - 7a 車子：城裡的街道鋪成柏油路、路人車（可以搶，不算犯罪）、警車；開車時受傷只扣 1、撞到怪物和人直接撞倒
   - 7b 訓練場：無限湧出的哥布林機器人（打你不痛、不給經驗金幣），自己決定什麼時候結束

## 每階段完成標準

- `npm run dev` 可直接執行，無 console 錯誤
- 桌機與手機（瀏覽器開發者工具模擬觸控）都能操作
- 簡短說明如何測試該階段，以及做了哪些取捨

## 常用指令

```bash
npm install
npm run dev      # 開發伺服器（--host 已開啟，可用手機連同網段測試）
npm run build    # 產出 dist/
```

開發模式下 console 可用 `__game`（遊戲實例）與 `__config`（即時調整數值，例如 `__config.slash.minSpeed = 200`）。

## 實作備忘

- 斬擊速度用 pointer 事件自身的 `timeStamp` 計算，不要用處理當下的 `performance.now()`（事件會對齊幀派送，低幀率時速度會被低估）。
- 斬擊判定在 `renderer.render` 之後執行，使用這一幀的矩陣；擊殺產生的切片下一幀才出現。
- 切片材質共用一個 shader program（`customProgramCacheKey`），並在啟動時 `renderer.compile` 預熱，避免第一次擊殺卡頓。
- 與等級有關的數值（斬擊長度／粗細／傷害／連砍數、怪物數量／生成間隔／血量／精英機率）一律由 `systems/Progression.js` 換算，其他模組不要自己套成長公式。
- 精英怪用同一個幾何體，靠 `mesh.scale` 與材質 `color`（乘在頂點色上）區分；切片會沿用原材質顏色。
- 建築：全村方塊共用一個 InstancedMesh（per-instance color）。Rapier 在 `systems/Physics.js` 動態載入（約 4.3 MB 的獨立 chunk），載入前建築仍會顯示與擋路，只是不能切。
- 建築切下的部分是一個複合剛體；切下後 `slideTime` 內用低摩擦（CombineRule.Min）讓它沿切面滑落。消失用「方塊依序縮小」，不要用下沉（會穿過底下的廢墟）。
- 建築自動修復：被切過的建築 `config.building.repairTime` 秒後修好（每切一次重新計時）。模型版存一份原本的碰撞體（`group.original`，切開時碰撞體物件會被搬到碎塊上），修好時重建碰撞體、清掉切割平面、併回聚落共用 mesh、標記遠景投影重拍；方塊版等切下的碎塊都消失了才把方塊放回原位。修好時呼叫 `onRepair(pos)`（Game 在玩家附近時播放 'repair' 音效；牆段修好也用它）。
- 玩家／怪物與建築的碰撞是簡單的 XZ 矩形推出（`BuildingSystem.resolveCircle`），不經過 Rapier。
- 測試物理或動畫時，可以 `__game.loop.stop()` 後手動呼叫 `__game.update(1/60)`／`__game.render(1, 1/60)` 逐步推進再截圖，避免軟體渲染太慢拍不到。
- 地形高度一律用 `game/terrain.js` 的 `heightAt(x, z)`（純函式、決定性；在橋上回傳橋面高度）；地形網格用 `terrainHeight`／`terrainNormalAt`（地面本身，不含橋）。不要對地形網格做射線檢測。原始丘陵噪聲、山脊與平地區在 `game/baseTerrain.js`。山脊（`config.terrain.ridges`，目前沒有：蓋城時剷平了）沿指定道路隆起：稜線高度 `peak·sin(πs)^profilePower`（兩端村莊為 0、中間最高），往兩側 `halfWidth` 以餘弦降為 0，並壓低原本的丘陵起伏讓道路走在稜線上；河流不要穿過山脊。折線工具（Catmull-Rom 取樣、格子索引）在 `utils/polyline.js`。平地區（出生點、村莊）在 `config.terrain.flatZones`，Rapier 地面仍是 y=0 的平面，所以建築只能放在平地區內。
- 河流、道路、橋：`config.waterways`（控制點 → Catmull-Rom）。`game/waterways.js` 是純資料＋查詢：控制點從源頭寫到下游，水位沿河取地形移動平均、往下游只降不升；支流用 `joins` 指向它匯入的河（寫在那條河之後、最後一點落在那條河上；北溪 → 東溪 → 長河），匯流從最上游的支流開始處理：下游在匯流點之後降到不高於支流、支流末段再降到下游水位，支流水面畫到主流岸邊為止；`carvedHeight` 把河道挖進地形（河床＋依高差變寬的河岸斜坡）；道路與河流相交處自動產生橋（橋面依兩端地面，中央不夠高就拱起）。查詢用 32m 格子索引。`systems/WaterwaySystem.js` 畫水面（水紋捲動）、道路（貼地帶狀網格＋polygonOffset，橋上斷開）、橋（方塊合併），全地圖共 3 個 draw call。河水過不去、只能走橋：`resolveWater(pos, prev, r)` 把玩家、怪物、同伴推回岸上，上一步在橋上的話只能沿橋走（不能跨欄杆進水）；生成點不能在河裡也不能與參考點隔著河（`crossesWater`）；同伴被河隔開時傳回玩家身邊，也不會鎖定隔著河的敵人；植被避開河岸、道路與橋。改控制點後用小地圖或俯視圖確認：河流離村莊、商店、巢穴夠遠，道路不穿過房子、離巢穴 aggroRadius 以外。
- 地圖分塊：`systems/ChunkManager.js`。植被（松樹、闊葉樹、石頭）各一個全域 InstancedMesh，區塊變動時重寫連續的實例清單；種子固定，同一位置永遠長出同樣的樹。
- 樹木、石頭、建築的材質掛了 `utils/cameraFade.js`：離鏡頭太近時網點淡出，避免擋住玩家。新增會擋視線的材質時也要掛上。
- 敵人：種類定義在 `config.enemies`（行為 chase／zigzag／ranged／windup），模型在 `entities/monsterModels.js`。`Monster.fixedUpdate` 只回傳「事件」，由 `game/EncounterDirector.js` 處理傷害、射箭、Boss 重踏與召喚、音效；新增攻擊方式時沿用這個模式。
- 遠距離攻擊只在畫面內：弓手（behavior 'ranged'）與飛刀警察每幀（鏡頭更新後、render 前）由 `MonsterSpawner.markOnScreen`／`TownsfolkSystem.markOnScreen` 用 `utils/screenMath.isOnScreen` 記下 `onScreen`（四邊往內縮 `onScreenMargin`，NDC）；不在畫面內就走近玩家、不拉弓，拉弓中被移出畫面就取消。手機直式畫面很窄，不要只用距離判斷。
- Boss 也是 `Monster`（type 'boss'），每 `config.boss.everyLevels` 級由 EncounterDirector 排程出現。
- 區域魔王：`config.js` 開頭的 `LAIRS`：城牆外三個巢穴（避開城門與城外道路，地形自動整平），數值在 `config.areaBoss`（以 `config.boss` 為基準：血量、重踏傷害、經驗、金幣各 ×2）。也是 `Monster`（`isBoss` 為真、`lair` 指向巢穴，`spawner.boss` 只指排程出現的 Boss）。`MonsterSpawner._updateLairs` 在玩家走近（activateDistance）才生成、沒開戰且走遠就收起來；被擊敗後 `respawnTime` 秒重生（不存檔）。`Monster._lairBehavior`：目標進入 aggroRadius 或被砍到才開戰（`engage` 事件），目標離巢穴超過 leashRadius 就脫戰（`disengage`）回巢回血。模型 Orc_Skull／BlueDemon／MushroomKing（`config.monsterModels.types`）；方塊版沿用 Boss 外型。開戰中的區域魔王會顯示 Boss 血條、切換 Boss 戰音樂。
- 玩家倒下：`Game.onPlayerDeath` 開始演出（`config.respawn`）並選好離倒下位置最近的村莊（`_nearestRespawn`）：倒地動作＋`ui/ScreenFade` 漸暗 → 全黑時 `_respawnAt` 回滿血、移到那個村莊的醒來地點、清場、同伴 `regroup`、存檔 → 漸亮。醒來地點在啟動時算好（`_findRespawnPoints`）：有冒險者公會的村莊在公會門口，其他村莊從村中心一圈圈往外找空地（不在房子上、在牆內、離商店門口夠遠）。倒下中不能移動與斬擊（黑幕攔下指標事件）、音樂壓低；倒下中存檔會存醒來地點的位置。
- 城牆：`systems/WallSystem.js`，`config.walls.rings`（目前只有一圈：晨星城的石造城牆，`CITY.wallRadius`；`kind` 可以是 'stone' 或 'fence'）、數值在 `config.walls`。一圈是一個圓，切成牆段＋`gates`（度，0 = 東 +x、90 = 南 +z）各一道門；河流穿過的牆段是「水門」（`seg.water`：不畫、不能砍，照樣擋住）。規則（who）：'ally'（玩家、同伴）可以過門、'monster' 只能從缺口（被砍斷的牆段）進出、'attack'（箭、重踏、近戰、同伴的攻擊）門與完好牆段都擋。`resolve(pos, prev, r, who)` 推出牆；`blocks(a, b, who)` 線段與圓求交後查那一段；`EncounterDirector.hurt` 與 `Projectiles.blocked` 用它讓牆內安全；生成點不能在牆內或隔著牆（找不到就不生成，Boss 延後 `boss.retryDelay` 再試）——所以城裡沒有魔物；`MonsterSpawner.route` 每 `waypointInterval` 秒算繞路點（有缺口就先到缺口外再穿過去，沒有就在牆外等），`Monster` 有 waypoint 時往那裡走、不攻擊。牆段用 InstancedMesh（砍斷縮成 0）＋`SliceEffects.sliceTree`（切口色參數）倒下，`repairTime` 秒後修好；城牆要 `stone.cutMinLevel` 才砍得斷（不夠時提示砍不動）。門框／塔樓合併一個 mesh、門板一個 InstancedMesh，玩家或同伴靠近就開。城門要接上道路（城門大道）；改城門方向時用 wall 分析確認離河流穿過城牆的地方夠遠。
- 教堂：位置在 `config.js` 開頭的 `CHAPEL_LOCATIONS`（每個村莊一間＋野外四間；野外的位置是用固定種子隨機挑、檢查過限制後寫死的，野外教堂自動加平地區）。建築系統把它們建成不可破壞的 'chapel'（`villageTemplates.chapel`：正殿 4×6＋後方兩層鐘樓，區域座標 z ∈ [-7.2, 3]；方塊版用塔樓代替）。`systems/ChapelSystem.js`：教堂中心 `healRadius` 內玩家與同伴每秒回血（怪物照樣能攻擊），地面光圈與屋頂上方十字各一個 InstancedMesh，`nearest()` 給第三行指引箭頭；HUD 回血中血條發綠光；小地圖畫十字（範圍外的貼邊、半透明）。改村莊配置時注意教堂不要擋住門口通道。
- 冒險者公會：起始村莊（`VILLAGES[0]`）裡 `guild: true` 的建築（不可破壞），`systems/GuildSystem.js` 算出門口的醒來位置並掛招牌（Sprite）。
- 音效全部在 `systems/Audio.js` 用 Web Audio 合成；AudioContext 在第一次觸控／按鍵時才建立（避免自動播放警告）。新增音效：在 SOUNDS 加一個配方，呼叫 `game.sfx.play(name)`。
- 背景音樂：`public/assets/music/`（使用者提供，已重新編碼成 128 kbps）：平常 `steel_against_the_sky.mp3`、Boss 戰 `crown_of_broken_blades.mp3`（`config.audio.music.tracks`）。`Game.render` 依 `spawner.boss` 呼叫 `sfx.setMusic('boss'|'main')` 交叉淡入淡出；Boss 曲每次從頭播，主曲從停下處接著播。新增曲目時加進 tracks 再呼叫 `setMusic`。`Sfx` 在解鎖 AudioContext 時為每首曲子建一個 `<audio>`（loop）＋`createMediaElementSource`＋自己的 GainNode（手機 Safari 要在使用者操作中先播過一次才能之後切換，所以解鎖時每首都先播一下再停），音量一律走 GainNode（手機 Safari 不理會 `audio.volume`）；暫停時壓低（`setDucked`），切到背景時停播。數值在 `config.audio.music`，玩家設定多一個 `musicVolume`（選填欄位）。
- 小地圖（`ui/Minimap.js`）：範圍是整座城（`config.city` 的圓心、`wallRadius + minimap.margin`），玩家走出範圍時貼邊。鏡頭方位固定（畫面上方 = 世界 -z），地圖不旋轉。城牆底色、河流、道路、城牆與城門、每棟房子（`villageTemplates.footprints` 的佔地，目前所在的區比較亮）、市政府、目前區名畫在離屏 canvas（只在進出各區時重畫），每 `updateInterval` 秒重畫區域魔王巢穴（紅色菱形；開戰中閃爍、擊敗後灰色打叉，讀 `spawner.lairs`）與玩家箭頭。桌機在左下、手機在右側指引箭頭下方，不攔截觸控。
- 橫幅（`ui/Banner.js`）會排隊，連續觸發時依序播放。
- 存檔：`systems/SaveSystem.js`，進度與設定分兩個 localStorage key（「重新開始」只清進度）。所有讀寫包 try/catch；讀取時驗證欄位，格式或 `config.save.version` 不符就當作沒有存檔。改存檔格式時遞增 version。
- 自動存檔：每 `config.save.autosaveInterval` 秒、升級、擊敗 Boss、暫停、切到背景（visibilitychange）、關閉頁面（pagehide）。地圖與建築狀態不存（重新載入會恢復原狀）。
- 測試存檔時注意：頁面在 reload／pagehide 時會把目前進度寫回去，直接改 localStorage 再 reload 會被蓋掉；要測讀檔邏輯就直接呼叫 `loadProgress()`。
- 暫停（`ui/PauseMenu.js`）：停掉 GameLoop；選單蓋住整個畫面，攔下指標事件，暫停時不會誤觸斬擊。
- 砍樹：CombatSystem 只在有斬擊的幀，取玩家周圍 `config.trees.cutRange` 內的樹做投影判定。被砍的樹由 `ChunkManager.removeTree` 移出實例清單與碰撞，id 記在 `cutTrees`（區塊重新載入不會長回來，但不存檔）。倒下動畫是 `entities/TreePiece.js` 的鉸鏈旋轉，不經過 Rapier。
- 切片材質的切口顏色是各材質自己的 uniform（`userData.capColor`）：怪物是血紅、樹是木頭色。
- 模型建築（Quaternius Medieval Village MegaKit，CC0 免費版）：`scripts/prepare-village-assets.mjs <MegaKit glTF 資料夾>` 挑出用到的零件、移除貼圖參照、底色貼圖縮成 512px JPG，輸出到 `public/assets/village/`（已 commit）。新增零件時改腳本的 PIECES 與 `config.villageModels.pieces` 後重跑。
- 執行時 `game/villageAssets.js` 依材質名稱建立全村共用的 Lambert 材質；`game/villageTemplates.js` 用 2m 格子組出建築（牆外側朝 +z、屋頂 Roof_RoundTiles_AxB 的 A 是 x 跨度）。
- 晨星城（6a）：`config.js` 開頭的 `CITY`（圓心是三個村莊的外接圓圓心、`wallRadius`、`gates`）與 `config.city`（再加市政府 `CITY_HALL`、城裡地面顏色）。整座城是一個平地區（`terrain.flatZones` 第一個），原本河谷村與松林村之間的山脊已剷平（`terrain.ridges` 是空的）。`ChunkManager._groundColor` 把城牆內的地面混成踩實的泥土色。`systems/CitySystem.js`：`inside()`、走進／走出城的橫幅（`update()` 回傳 'enter'／'leave'）、指引箭頭（城裡指向市政府門口、城外指向最近的城門）、市政府招牌（`utils/signSprite.js`，公會招牌也用它）。市政府是不可破壞的 `cityHall`（`villageTemplates`：三層正廳＋兩側四層塔樓，x ∈ [-7, 7]、z ∈ [-4, 4]），建築系統併入所在的區；方塊版以塔樓代替。
- 城裡的「區」：`VILLAGES` 前三個是原本的村莊（晨風區、松林區、河谷區，手寫配置）；其餘標 `planned: true` 的「坊」是 `node scripts/plan-city.mjs` 沿著所有街道兩側用固定種子排出來的街屋（正面朝街、離路邊 `SETBACK`、巷道 3 公尺、只有 `KEEP` 比例的空位真的蓋，其他留空地；避開道路、橋、河岸斜坡（地面必須正好是 0）、手寫的房子、商店、教堂光圈、市政府廣場、出生點、城門口），再用 k-means 分成十幾區、依 NAMES 命名，印出來貼回 `// @@CITY_DISTRICTS@@` 的位置（先把舊的 planned 區刪掉、換回這個標記）。腳本只讀沒有 planned 的區，所以重跑結果一樣。改了街道、商店、教堂或手寫的房子就要重跑。效能：每棟模型房子約 5–11k 個三角形，全城約 200 棟，靠每區的遠景投影圖撐著；不要再大幅增加密度。
- 市民與警察（6b）：`entities/Townsfolk.js`（role 'citizen'／'police'；位置、移動、受傷、動畫，介面和怪物相容：`mesh`＋`localBox`、`hit()`、`anim`、`velocity`、`size`、`alive`，`townsfolk` 為真）＋`systems/TownsfolkSystem.js`（只生成在玩家附近、城牆內的街道點上；市民沿道路折線走在中心線一側、偶爾停下、`panic(x, z)` 時逃跑；警察依 `wanted.stars` 生成（`townsfolk.police.maxByStars`），近戰追上去砍、飛刀警察保持距離用 `projectiles.fire` 丟飛刀（可以斬落）；隔著城牆時先走到最近的城門；通緝解除後改成巡邏、走遠就回收）。數值在 `config.townsfolk`，警察血量由 `Progression.policeHp()` 換算。模型沿用 RPG Characters：市民藏起武器（`AnimatedModel` 的 `hide`）＋隨機色調；警察的貼圖偏暗，所以用藍色 emissive（`glow`）當制服色，不要只靠色調（會變黑）。碰撞：建築、樹、河、城牆（'ally'，走城門），只和玩家互推，彼此不推擠。同伴不會攻擊市民或警察（只打 `spawner.monsters`）。
- 斬擊打到 townsfolk：`CombatSystem` 把 `townsfolk.targets` 和怪物一起判定（佔連砍數），`_strike` 先呼叫 `onTownsfolkHit(person, killed)`（Game：`wanted.crime()`、附近市民 panic），倒下時 `_kill` 改呼叫 `onTownsfolkKill(person, plane)`（Game：`sliceAnimated` 切成兩半（傳入色調；`sliceAnimated` 只畫和身體同材質的零件，武器隱藏）、掉金幣、不給經驗、不算擊殺數）。
- 通緝：`systems/WantedSystem.js`（0～5 星；`crime(kind)` 依 `config.wanted` 加星；`update(dt, seen, inCity)`：沒被看到 `evadeTime + evadeTimePerStar·(星-1)` 秒降一星，城外 × `outsideFactor`；`bust()` 回傳罰款並清除）。「看到」= 追捕中的警察在 `sightRange` 內、沒隔著河或城牆。通緝中倒下（`death.busted`）在 `_respawnAt` 之後付罰款（`economy.charge`，不夠記欠款）、清掉所有市民與警察、橫幅「被逮捕了」。HUD 在金幣旁畫星星（被看到時紅藍閃、增加時跳一下）。通緝不存檔。音效 'scream'、'whistle'、'busted'。
- 非法商店（6c）：`SHOP_LOCATIONS` 每間有 `name`、`priceFactor`；後兩間（北門、東門）是放在街屋之間的空地，沒有重跑 plan-city（重跑會讓街屋重新排）。`game/IllegalShop.js` 組商品列表（分頁：武器、同伴）、算價格（基本價 × 店家倍率 × 每樣商品在每間店的固定浮動 `shop.priceJitter`，取 5 的倍數；同伴雇用／升級／復活也照這個算）、處理購買；`ui/ShopMenu.js` 只是通用的分頁選單（`render(state)`，按鈕回報 `(id, action)`）。`ShopSystem` 的 onEnter 會傳入是哪一間店。小地圖畫金色圓點。
- 槍械（6c）：`systems/WeaponSystem.js`（持有的武器與子彈 `owned`、目前的武器、開火、子彈／火箭飛行、命中、爆炸、槍口火光）＋`input/GunInput.js`（和斬擊共用畫面：放開時移動 ≤ `tapMaxMove` 就算點擊，`tapMaxTime` 上限要寬——事件時間戳會對齊畫面更新，幀率低時一下普通的點擊會被量成 0.3～0.5 秒，太嚴就完全打不出去；連發武器按住不動 `autoHoldDelay` 後持續開火）＋`ui/WeaponBar.js`（右下角按鈕；數字鍵、Q／E）。開火在 render 之後（`weapons.handleInput`，用這一幀的矩陣）：點擊位置附近有目標（投影框外擴 `aimPadding`）就瞄準它的中心，否則瞄準點擊位置在胸口高度水平面上的點；主角 `aimAt(yaw, aimTime)` 面向目標。子彈每個固定步長檢查城牆（'attack'）、建築擋路矩形、樹、地面、目標（XZ 線段距離＋高度）；傷害 `Progression.gunDamage(武器倍率)` 走 `combat.damageMonster()`（怪物切兩半、給經驗；townsfolk 會觸發 `onTownsfolkHit` 算犯罪）。火箭碰到任何東西就爆炸，範圍內全部受傷（玩家、同伴不會），不會破壞建築。子彈與火箭共用一個 InstancedMesh（instanceColor）。在城裡開槍或爆炸：`panic(x, z, weapons.panicRadius)`。存檔選填欄位 `weapons`（{武器: 子彈數}）與 `weapon`。
- 魔物寶寶（6d）：`entities/Pet.js`（沿用怪物模型 `assets.monsters`／方塊版 `getMonsterGeometry`，整個物件依成長階段縮放；頭上愛心 Sprite 分辨自己的寶寶，大小抵銷縮放）＋`systems/PetSystem.js`（`owned` 種類 → 成長值、`active` 帶出門的一隻（最多一隻）；AI 只打 `spawner.monsters`、不隔河／城牆，沒目標就跟在玩家身後一側，被隔開或太遠就傳回；雪怪重踏（範圍）、惡魔噴火（扇形）；傷害 `Progression.petDamage(ratio, stage.power)` 走 `combat.damageMonster()`；不會受傷）。成長值：自己打倒 `xpPerKill`（在 `_attack` 裡算，期間 `_attacking` 讓 `onKill` 不重複算），玩家或同伴在附近打倒 `xpPerAssist`（`Game.onKill → pets.onKill`），Boss ×`bossXpFactor`；`stages` 門檻到了就長大（`onGrow` 橫幅＋存檔）。商店分頁「魔物寶寶」在 `IllegalShop._petItems`（購買、帶出門、留在家）。存檔選填欄位 `pets`（{種類: 成長值}）與 `pet`。
- 市政府懸賞（6e）：`systems/BountySystem.js`（`offers` 公告欄、`active` 進行中；種類 hunt（`config.enemies` 的種類，只出現 minLevel ≤ 等級的；同種類重複時降權重，低等級時公告欄仍補得滿）、elite、lair（區域魔王）；金幣與經驗在產生時用 `Progression.bountyReward` 依等級換算好存在懸賞上；`onKill(monster)` 更新進度並回傳剛完成的；`restore()` 逐張驗證）＋`game/BountyBoard.js`（選單內容與按鈕：接下、放棄、領賞；沿用 `ui/ShopMenu.js`，關閉按鈕文字可以傳入）＋`ui/BountyTracker.js`（HUD 旁的進行中清單）。觸發：`CitySystem.atHallDoor(pos)`（市政府正面 `hallDoorOffset`、半徑 `hallTriggerRadius`，要先走出去才會再開），開著時暫停（`openBoard`／`closeBoard`，Esc 也能關）。`Game.onKill` 呼叫 `bounties.onKill`（所有擊殺方式都算），領賞 `claimBounty` 加金幣與經驗（可能升級）。存檔選填欄位 `bounties`（{offers, active, nextId}）。
- 車子（7a）：`entities/Car.js`（程式產生的低多邊形車：車身頂點色白色部分乘上 `material.color`；警車另外有紅藍閃的警示燈；`heading` 和角色 yaw 同定義；車身碰撞用前後兩個圓 `circles()`；`endStep` 依四點地面高度算傾斜）＋`systems/VehicleSystem.js`（玩家開的車 `driving`、路人車（沿 `townsfolk.roadPoints` 的街道靠右行駛、前方有人或車就煞車、路的盡頭或接近城牆就迴轉、只在城附近生成）、警車（通緝 `police.maxByStars` 台，直接開向玩家；玩家走路時開到 `deployDistance` 內停下並放出警察 `townsfolk.spawnAt`，玩家開車時撞過去扣 `damageInCar`））。開車：搖桿／WASD 的世界方向就是想去的方向，差太多就倒車；`syncPlayer()` 讓玩家的位置、朝向跟著車（玩家模型隱藏，其他系統照常以玩家位置運作：同伴、寶寶、怪物目標、城門）。開車中不能斬擊開槍、不會觸發商店與市政府。碰撞：前後圓各自 `resolveCircle`（建築、樹）取平均、河、城牆（'ally'，走城門），撞到就減速；車與車互推（和玩家的車互推時大部分推對方 `wreck.playerPushShare`；掉速度有 `bumpCooldown`，不要每一步都乘——以前每步 ×0.6，警車圍上來時玩家的車會被黏住開不動）；車身把人與魔物推開。報廢：別人的車碰到玩家的車（正在開的、或 `playerOwned` 停在路邊的）不管速度都報廢（`playerHitSpeed` 只決定撞擊聲與玩家的車掉速度），兩台別人的車互撞超過 `wreck.crashSpeed` 也會 → `Car.wreck()`（`driver = null`、車身混成 `burntColor`（線性色彩空間，混太少看不出來）、警示燈熄掉），`onWreck` 讓司機下車（警察照樣追、路人逃跑），冒煙 `smokeTime` 秒、`lifetime` 秒後淡出移除；玩家開過的車（`playerOwned`）永遠不報廢，報廢的車不能上。撞倒：玩家的車超過 `killSpeed` 碰到的魔物 → `combat.killOutright`（不切開，經驗金幣照給）＋`KnockdownEffects`；市民、警察 → `onTownsfolkHit(…, true)` 算犯罪＋`onTownsfolkKill(person, null, impact)`；Boss 只受 `bossImpactDamage` 傷害、車子彈回。`EncounterDirector.hurtPlayer` 在開車時把傷害改成 `damageInCar`、不擊退。搶車（`enter`）不算犯罪：原本的司機用 `spawnAt` 放到車旁逃跑。`systems/KnockdownEffects.js`：複製骨架與姿勢，市民／警察播 `Death` 動作，魔物（沒有倒地動作）用 `fallTime` 往後倒，飛出、滑行、躺 `lieTime` 秒後淡出。`ui/CarButton.js`（走到車旁出現，F 鍵）。柏油路：`WaterwaySystem._createRoads` 在城牆內改用 `road.paved` 的橫截面（路緣、柏油）加中央白色虛線，只影響畫面（房子與道路的距離仍以 `road.width` 計算）。車子不存檔。
- 訓練場（7b）：`config.js` 開頭的 `TRAINING`（晨風區東邊的空地）與 `config.training`。圍欄是 `walls.rings` 的第二圈（'fence'、`uncuttable`：`segmentsNear` 略過，砍不斷也不收修繕費；機器人照「monster」規則出不去，玩家與同伴走門）。`systems/TrainingSystem.js`：走進圍欄（`inside`）開始、走出去結束，`robots` 為零時隔 `waveDelay` 秒出下一波（`spawner.spawnRobot`，哥布林、`monster.robot = true`）；按「結束訓練」（`ui/TrainingPanel.js`）結束後 `armed` 為 false，要先走出去才會再開始；門口招牌。機器人：`Monster.render` 用 `training.tint`／`glow` 上色；`EncounterDirector.handleEvents` 略過它們的攻擊（只播 'dull'）；`CombatSystem._kill` 不算擊殺數；`Game.onKill` 只呼叫 `training.onRobotKilled()`（沒有經驗、金幣、懸賞、寶寶助攻）；`PetSystem._attack` 不給成長值。倒下醒來時結束訓練。
- 魔物與市民／警察互打（`config.brawl`；不增加相遇機會，只在碰到面時：追你出城的警察、警車放出的警察、從城牆缺口闖進城的魔物）：`MonsterSpawner._chooseTarget` 也看 `townsfolkTargets()`（比到玩家距離 × `monsterTargetFactor` 近、在 `monsterTargetRange` 內就改打；機器人不會）。`EncounterDirector.hurt` 遇到 townsfolk 交給 `Game.hurtTownsfolk`（傷害 = 同等級魔物血量 × `monsterHitFactor`；倒下 → `KnockdownEffects` 播倒地動作，不算你的犯罪、不掉金幣；附近市民 panic），Boss 重踏也打得到他們。`Projectiles` 有 team：'monster'（弓手的箭：打玩家、同伴、市民、警察）與 'police'（飛刀：打魔物，通緝中也打玩家；丟向魔物的飛刀傷害是 0，飛過頭不會傷到你）。`TownsfolkSystem`：`_nearestMonster`（不隔河、城牆）→ 警察 `_fightMonster`（巡邏中直接打；追捕中魔物比你近到 `policePreferFactor` 才先打魔物），市民看到 `citizenFleeRange` 內的魔物就逃跑。警察打魔物走 `Game.policeHitMonster` → `combat.damageMonster(…, { reward: false })`：`monster.noReward`（Monster.spawn 會重設），`CombatSystem._kill` 不算擊殺數、`Game.onKill` 直接略過（沒有經驗、金幣、懸賞、寶寶成長）。
- 核彈（weapons.types.nuke、`config.nuke`）：特效 `src/vfx/doomsdayMeteor.js`（00GameDevs，MIT，保留授權聲明；我們只加了 `createVFX(options, vfxOptions)` 的第二個參數與匯出 `DOOMSDAY_METEOR` 時間軸）。動態光源一律關掉（場景多了光源，所有材質都要重新編譯，會卡很久），手機用 `mobileQuality`。`unlimited`：`WeaponSystem.ammo()` 回傳 Infinity、不扣子彈（存檔裡是 0）。`_fireNuke`：落點用 `_groundPoint`（射線打主角腳下高度的平面，不要用胸口高度的瞄準點，會偏向鏡頭）；坑洞半徑 = `_groundWidth()`（主角那一排畫面看得到的地面寬度）× `screenFactor` ÷ 2，夾在 `minRadius`～`maxRadius`。`Game.launchNuke`（同時只能一顆；`townsfolk.evacuate(x, z, evacuateRange)`：範圍內的市民警察愣 `reactionTime` 秒後往外逃，`_detonate` 後 `clearEvacuation`）→ `_updateNukes` 在 `DOOMSDAY_METEOR.detonation / speed` 秒時 `_detonate`：`craters.addCrater`、`chunks.rebuildArea`（重建範圍內已載入的區塊；之後產生的區塊本來就照坑的形狀）、`waterways.rebuildRoads`、`buildings.destroyInRadius`（`destroyed`，不修；公共建築跳過）、魔物 `combat.killOutright`（含 Boss，給獎勵）、範圍內的市民警察 `KnockdownEffects` 炸飛（`blastLaunch`）＋`townsfolk.remove`，不算犯罪（不呼叫 `wanted.crime`）、別人的車 `vehicles.remove`。`game/craters.js`：`craterOffset` 加在 `terrainHeight`／`heightAt` 上（純函式；一直留到重新載入，不存檔），坑緣微微隆起；`protect(rect)` 登記公共建築佔地（`buildings.protectedRects()`），周圍 `protectMargin` 保留原地面、`protectFalloff` 接回坑底（太寬會讓整個坑變淺）；`scorchAt` 給地面燒焦色；`inCrater` 讓植被不長。城牆段、圍欄、橋的高度不會跟著變。
- 手寫的區在 `config.js` 開頭的 `VILLAGES`（三角形配置：晨風區在南、松林區 `PINE` 在東北、河谷區 `VALE` 在西北；晨風區 13 棟、松林區 7 棟、河谷區 6 棟；用 `around(cx, cz, [...])` 寫相對座標，`placed([...])` 寫世界座標）。地形會在每個村莊的半徑內自動整平；房子之間至少留 3 公尺巷道、全部要落在半徑內。屋頂可用的尺寸只有 4x4、4x6、6x6、6x8（有對應的 Roof_RoundTiles 零件）。材質可設 `castShadow: false`（窗框、玻璃已關閉，省陰影的三角形）。
- 記憶體（iOS 的 WebKit——包括 iOS 上的 Chrome——對單一分頁的記憶體限制比 Android 嚴，超過就整頁重新載入，看起來像「一直載入失敗」）：投影圖不要每個聚落各開一個有反鋸齒、有深度的 render target（以前 21 張加起來約 570 MB）；現在用一張共用的暫存畫布拍，拍完 `copyFramebufferToTexture` 只把顏色複製到 `FramebufferTexture`、暫存畫布丟掉，手機解析度 `lod.mobileResolution`。聚落合併 mesh 的頂點資料上傳 GPU 後用 `onUpload` 丟掉 CPU 那份（先算好 boundingSphere）。每棟建築不再常駐自己的合併幾何體：只存共用零件＋變換（`group.parts`），`_geometriesOf(group)` 需要時才合併，沒被切過的（`everCut` 為假）在聚落合併完就丟掉。`index.html` 有一段一般 script 把錯誤訊息顯示在畫面上（手機看不到 console）。
- 遠景投影（impostor）：每個村莊（與村外的商店）是一個聚落，啟動時用遊戲鏡頭的固定方向拍一張透明背景的投影圖（`_capture`）。離聚落中心超過 `villageModels.lod.fullDetailDistance` 只畫投影圖（1 個 draw call，依距離混入天空色），走近才換回完整模型；只有完整顯示的聚落在 `standing` 裡（遠方的村莊砍不到）。被切過的聚落在切換成投影圖時重拍。
- `systems/ModelBuildingSystem.js`：完整建築依材質合併成全村共用 mesh；切開時改用 clipping plane（平整切口、背面塗切口色），每零件一個 Rapier 方塊碰撞體，切下的一側依碰撞體中心分群成複合剛體。模型載入失敗時（`main.js`）自動改用方塊版 `BuildingSystem`，兩者介面相同。
- 動畫怪物（Quaternius Ultimate Monsters，CC0）：原始 .gltf 放在 `assets-src/ultimate-monsters/`（不部署）；`node scripts/prepare-monster-assets.mjs` 只轉用到的模型（腳本的 MODELS）與動作成 `.glb` 到 `public/assets/monsters/`。種類↔模型對應與身高在 `config.monsterModels`。
- `game/monsterAssets.js` 載入並換成共用 Lambert（共用 Atlas 貼圖），包圍盒用「待機動作第一格」量（綁定姿勢是 T-pose，太寬）。每隻怪物一個 `entities/AnimatedModel.js`（SkeletonUtils.clone＋自己的材質與 AnimationMixer）；`Monster.animate(dt)` 依狀態選動作。
- 砍死動畫怪物：`SliceEffects.sliceAnimated` 複製目前姿勢（定格，不再播放動作）再用 clipping plane 切成兩半。怪物用 `monster.mesh`（根物件）＋`monster.localBox` 做判定，不要再讀 `mesh.geometry`。
- 金幣：`systems/Economy.js`（殺怪入帳，數值在 `config.economy`）；「+N」浮字 `ui/GoldPopups.js`（負數是紅色的「-N」）。
- 修繕費：砍開房屋（`Game.onBuildingCut(group)`）或砍斷牆段（`onWallCut(seg)`）時 `Game._chargeRepair(kind, pos)` 依 `config.economy.repairCosts` 當場扣金幣；不夠的部分記在 `economy.debt`，之後 `economy.add()` 先還欠款。HUD 顯示「欠 N」；存檔多一個選填欄位 `debt`。商店只能用手上的金幣。
- 商店小屋（非法商店）：位置在 `config.js` 開頭的 `SHOP_LOCATIONS`（地形自動在那裡整平）。建築系統把它們建成 `indestructible` 群組：會畫、會擋路，但不在 `standing` 清單裡、`cut()` 也會拒絕。`systems/ShopSystem.js` 管門口觸發（要先走出觸發區才會再開）、屋頂金幣標記（fog: false）。五間商店：三個原本的村莊各一間，北門坊、東門坊各一間。`ui/Compass.js` 是多行指引箭頭：商店（最近的一間）、城市（城裡指向市政府、城外指向最近的城門，`CitySystem.guide`）、教堂（最近的，在回血範圍內時隱藏）。
- 同伴：`systems/CompanionSystem.js`（AI、巫師火球、神官治療、勇者光環），模型 `entities/companionModels.js`（身體＋武器各一個 mesh）。攻擊力 = 玩家斬擊傷害 × damageRatio × 等級加成；擊殺走 `combat.damageMonster()`（一樣切成兩半、經驗金幣歸玩家，但不觸發命中停頓）。勇者光環透過 `combat.damageMultiplier` 注入。
- 同伴血量：`MonsterSpawner._chooseTarget` 讓怪物在同伴明顯比玩家近時改打同伴（`config.monster.targetCompanionFactor`）；事件帶 `target`，由 `EncounterDirector.hurt()` 分派給玩家或 `companions.hurt()`。箭與 Boss 重踏也會打到同伴。血量歸零就倒下（等級保留），只能在商店付費復活（`config.companions.reviveCostFactor`）。神官的回血對同伴也有效；玩家升級時同伴回滿血。
- 存檔裡的 `gold`、`debt`（欠下的修繕費）、`companions`、`downed`（倒下中的職業）是選填欄位：舊存檔沒有就用預設值，所以沒有升 `save.version`。
- 主角與同伴模型（Quaternius RPG Characters，CC0，原檔只有 FBX）：`node scripts/prepare-character-assets.mjs <「RPG Characters - Nov 2020」資料夾>` 在無頭 Chromium 裡用 three.js 的 FBXLoader 讀、GLTFExporter 匯出，依材質名稱補上貼圖（縮成 512px JPG 內嵌），只留用到的動作，再用 gltf-transform 精簡（resample／dedup／量化），輸出到 `public/assets/characters/`。需要 Playwright。
- 角色↔模型對應在 `config.characterModels`（主角 Warrior；大劍戰士 Warrior＋鋼灰色調＋劍放大；盜賊 Rogue；巫師 Wizard；神官 Cleric；勇者 Monk＋金色調）。`AnimatedModel` 在 entry 沒有共用材質時保留每個 mesh 自己的材質（各複製一份），可依角色身高縮放、放大指定的武器 mesh。主角與同伴依速度切換待機／走／跑，攻擊、受擊、倒下各有動作；模型載入失敗時退回方塊人。
- headless 軟體渲染（SwiftShader）約 5–15 FPS，合成的滑動事件速度會被幀率限制；自動測試時把 `__config.slash.minSpeed` 調低。
