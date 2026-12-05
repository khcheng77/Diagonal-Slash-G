// 所有可調數值集中在這裡。程式碼中不要寫魔術數字。

// 晨星城：原本的三個村莊（晨風村、松林村、河谷村）連成一座大城市，外圍一圈石造城牆（畫面上方 = 世界 -z = 北）。
// 城內完全整平、沒有魔物（魔物只在城外出現）；原本的三個村莊變成城裡的三個區，中間的空地蓋滿房子。
const CITY = {
  name: '晨星城',
  x: -10, // 三個村莊的外接圓圓心
  z: -222,
  wallRadius: 248, // 城牆半徑（公尺）
  // 城門的方向（度；0 = 東 +x、90 = 南 +z、180 = 西、270 = 北）。東門、西門避開河流穿過城牆的地方
  gates: [30, 90, 195, 270],
};
const PINE = { x: 190, z: -250 }; // 松林區中心（原松林村）
const VALE = { x: -210, z: -230 }; // 河谷區中心（原河谷村）

// 非法商店（不可破壞的小屋）。地形會在這些位置自動整平（見 terrain.flatZones）。
// 每間店的價格都不一樣：priceFactor 是整體倍率，另外每樣商品再依店家浮動（shop.priceJitter）。
// 後兩間是 6c 加的：放在街屋之間的空地（沒有重跑 plan-city，重跑的話街屋會重新排）
const SHOP_LOCATIONS = [
  { x: 14, z: -32, rot: 0, name: '老鼠窩黑市', priceFactor: 1 }, // 晨風區北側
  { x: PINE.x + 8, z: PINE.z + 17, rot: 0, name: '松林走私站', priceFactor: 0.9 }, // 松林區南側
  { x: VALE.x - 6, z: VALE.z - 17, rot: 0, name: '河谷地下兵器行', priceFactor: 1.15 }, // 河谷區北側
  { x: -11, z: -380, rot: 0, name: '北門贓物店', priceFactor: 0.8 }, // 北門坊：最便宜，但離出生點最遠
  { x: 130, z: -107, rot: 0, name: '東門軍火商', priceFactor: 1.05 }, // 東門坊
];

/** 把相對於村莊中心的配置換成世界座標：[種類, x, z, 旋轉] */
const around = (cx, cz, list) => list.map(([type, x, z, rot]) => ({ type, x: cx + x, z: cz + z, rot }));
/** 世界座標的配置：[種類, x, z, 旋轉] */
const placed = (list) => list.map(([type, x, z, rot]) => ({ type, x, z, rot }));

// 城裡的「區」：中心、半徑、房子配置（房子之間至少留 3 公尺巷道）。
// 每個區是一個聚落：遠方的區以「投影圖」顯示（見 villageModels.lod），走近才換成完整模型。
// 前三個是原本的村莊；其他的區是城市擴建時沿著街道蓋的房子（scripts/plan-city.mjs 用固定種子排好後寫在這裡）。
const VILLAGES = [
  {
    name: '晨風區',
    x: -2,
    z: -24,
    radius: 36,
    layout: [
        { type: 'cottage', x: -8, z: -15, rot: 0 },
        { type: 'longhouse', x: 7, z: -18, rot: 0, guild: true, indestructible: true }, // 冒險者公會（不可破壞）
        { type: 'tower', x: -1, z: -29, rot: 0 },
        { type: 'shed', x: -14, z: -26, rot: 90 },
        { type: 'cottage', x: 15, z: -6, rot: 90 },
        { type: 'townhouse', x: -20, z: -14, rot: 90 },
        { type: 'smallCottage', x: -19, z: -37, rot: 0 },
        { type: 'brickHouse', x: 26, z: -32, rot: 90 },
        { type: 'townhouse', x: -8, z: -41, rot: 0 },
        { type: 'cottage', x: 5, z: -41, rot: 0 },
        { type: 'longhouse', x: -30, z: -38, rot: 90 },
        { type: 'smallCottage', x: 24, z: -10, rot: 0 },
        { type: 'brickHouse', x: 21, z: -41, rot: 0 },
    ],
  },
  {
    name: '松林區',
    ...PINE,
    radius: 28,
    layout: around(PINE.x, PINE.z, [
      ['townhouse', 0, -6, 0],
      ['cottage', -11, -4, 90],
      ['smallCottage', 10, -8, 0],
      ['brickHouse', -6, 8, 90],
      ['longhouse', 8, 9, 90],
      ['tower', -14, -16, 0],
      ['shed', 14, -18, 0],
    ]),
  },
  {
    name: '河谷區',
    ...VALE,
    radius: 28,
    layout: around(VALE.x, VALE.z, [
      ['longhouse', -8, -4, 0],
      ['cottage', 4, -8, 0],
      ['townhouse', 15, -9, 90],
      ['smallCottage', -2, 8, 0],
      ['brickHouse', -16, 10, 90],
      ['shed', 9, 12, 90],
    ]),
  },
  {
    name: '北門東坊',
    x: 64,
    z: -412,
    radius: 75,
    planned: true,
    layout: placed([
      ['cottage', 16, -426, 0],
      ['tenement', 26, -425, 0],
      ['tenement', 36, -423.5, 0],
      ['cottage', 54, -421, 0],
      ['townhouse', 72, -417.5, 0],
      ['cottage', 89.5, -413.5, 0],
      ['cityHouse', 130, -403, 0],
      ['cityHouse', 26, -409.5, 180],
      ['cottage', 53.5, -405.5, 180],
      ['tenement', 93.5, -396.5, 180],
      ['mansion', 110.5, -391, 180],
    ]),
  },
  {
    name: '北門西坊',
    x: -99,
    z: -398,
    radius: 68,
    planned: true,
    layout: placed([
      ['tenement', -126.5, -349, 0],
      ['cottage', -110.5, -339.5, 180],
      ['cottage', -101.5, -344, 180],
      ['tenement', -146, -409, 0],
      ['smallCottage', -136, -410, 0],
      ['smallCottage', -126.5, -412.5, 0],
      ['cottage', -101, -419, 0],
      ['cityHouse', -75, -423.5, 0],
      ['smallCottage', -63, -424, 0],
      ['tenement', -53, -426, 0],
      ['cityHouse', -115.5, -400, 180],
      ['mansion', -73, -407.5, 180],
      ['townhouse', -61.5, -409.5, 180],
    ]),
  },
  {
    name: '北門坊',
    x: -21,
    z: -376,
    radius: 66,
    planned: true,
    layout: placed([
      ['smallCottage', -49.5, -347, 0],
      ['townhouse', -33.5, -341.5, 0],
      ['brickHouse', -22.5, -335.5, 0],
      ['tenement', -62, -336, 180],
      ['cottage', -45.5, -329.5, 180],
      ['tenement', -27, -427.5, 0],
      ['tenement', -16.5, -427.5, 0],
      ['cityHouse', -42, -411.5, 180],
      ['cottage', -30, -412, 180],
      ['tenement', 2.5, -398, 270],
      ['cottage', 3.5, -388, 270],
      ['townhouse', 5.5, -370, 270],
      ['tenement', 5, -358, 270],
      ['townhouse', -12.5, -406.5, 90],
      ['cityHouse', -11.5, -394.5, 90],
      ['cottage', -8, -361.5, 90],
      ['cityHouse', -8.5, -343.5, 90],
    ]),
  },
  {
    name: '環路坊',
    x: 13,
    z: -314,
    radius: 61,
    planned: true,
    layout: placed([
      ['tenement', -6, -327.5, 0],
      ['brickHouse', 5.5, -325.5, 0],
      ['townhouse', 31, -331, 0],
      ['tenement', -28.5, -320.5, 180],
      ['longhouse', -11.5, -312, 180],
      ['tenement', 14.5, -311, 180],
      ['tenement', 25, -313.5, 180],
      ['tenement', 41, -316.5, 180],
      ['cottage', 56, -312, 180],
      ['mansion', 65.5, -305.5, 180],
      ['cityHouse', -14.5, -293, 90],
      ['tenement', -4, -269.5, 270],
      ['townhouse', 5, -306.5, 270],
      ['townhouse', 6.5, -348, 270],
    ]),
  },
  {
    name: '河谷北坊',
    x: -174,
    z: -310,
    radius: 60,
    planned: true,
    layout: placed([
      ['townhouse', -213, -278, 90],
      ['brickHouse', -201.5, -297.5, 90],
      ['cottage', -193, -307.5, 0],
      ['tenement', -184.5, -313.5, 0],
      ['cityHouse', -174, -320.5, 0],
      ['cityHouse', -163, -327, 0],
      ['cityHouse', -152.5, -332.5, 0],
      ['smallCottage', -135.5, -341.5, 0],
      ['cityHouse', -197.5, -274, 270],
      ['tenement', -193.5, -284, 270],
      ['tenement', -158.5, -311, 180],
      ['cottage', -126.5, -328.5, 180],
    ]),
  },
  {
    name: '松林西坊',
    x: 120,
    z: -303,
    radius: 47,
    planned: true,
    layout: placed([
      ['brickHouse', 89, -313.5, 0],
      ['tenement', 113, -307.5, 0],
      ['brickHouse', 122.5, -306, 0],
      ['tenement', 132, -304.5, 0],
      ['tenement', 150, -303, 0],
      ['cottage', 158.5, -302, 0],
      ['longhouse', 83.5, -297.5, 180],
      ['cityHouse', 110.5, -292.5, 180],
    ]),
  },
  {
    name: '市政坊',
    x: -9,
    z: -217,
    radius: 67,
    planned: true,
    layout: placed([
      ['tenement', -19, -235.5, 0],
      ['cityHouse', 21, -234.5, 0],
      ['smallCottage', 41, -232.5, 0],
      ['mansion', -34.5, -219, 180],
      ['brickHouse', -17, -220.5, 180],
      ['townhouse', -7, -220.5, 180],
      ['tenement', 20.5, -219.5, 180],
      ['tenement', 38, -218.5, 180],
      ['cityHouse', -17.5, -253.5, 90],
      ['cottage', -3.5, -234, 270],
      ['cityHouse', -2.5, -244, 270],
      ['brickHouse', -36.5, -165.5, 270],
      ['cottage', -37.5, -175.5, 270],
      ['tenement', -38.5, -187.5, 270],
      ['mansion', -39, -199.5, 270],
    ]),
  },
  {
    name: '大道西坊',
    x: -93,
    z: -215,
    radius: 65,
    planned: true,
    layout: placed([
      ['longhouse', -135, -220.5, 0],
      ['cottage', -125.5, -222, 0],
      ['tenement', -115.5, -224.5, 0],
      ['cityHouse', -81.5, -231, 0],
      ['brickHouse', -71.5, -232.5, 0],
      ['cottage', -61.5, -233.5, 0],
      ['tenement', -134.5, -203.5, 180],
      ['townhouse', -117.5, -208.5, 180],
      ['smallCottage', -77.5, -217, 180],
      ['smallCottage', -51, -178, 90],
      ['tenement', -53, -195.5, 90],
    ]),
  },
  {
    name: '大道東坊',
    x: 106,
    z: -210,
    radius: 71,
    planned: true,
    layout: placed([
      ['smallCottage', 52.5, -178, 90],
      ['tenement', 59.5, -186.5, 90],
      ['tenement', 96.5, -212, 0],
      ['brickHouse', 137.5, -246, 90],
      ['tenement', 70.5, -175.5, 270],
      ['townhouse', 100.5, -194.5, 180],
      ['tenement', 111, -201.5, 180],
      ['cottage', 121, -208, 180],
      ['brickHouse', 137, -222, 270],
      ['tenement', 148.5, -236, 270],
      ['cityHouse', 113.5, -230.5, 0],
      ['tenement', 123.5, -231.5, 0],
    ]),
  },
  {
    name: '河谷南坊',
    x: -178,
    z: -192,
    radius: 42,
    planned: true,
    layout: placed([
      ['brickHouse', -195.5, -176.5, 90],
      ['cityHouse', -206, -184.5, 180],
      ['cityHouse', -176, -174.5, 270],
      ['smallCottage', -183.5, -185.5, 270],
      ['cottage', -198.5, -199.5, 0],
      ['cottage', -160.5, -214.5, 0],
      ['townhouse', -155.5, -199.5, 180],
      ['tenement', -145, -201, 180],
    ]),
  },
  {
    name: '西河畔坊',
    x: -146,
    z: -110,
    radius: 35,
    planned: true,
    layout: placed([
      ['cottage', -140, -87, 90],
      ['cityHouse', -128, -98.5, 270],
      ['cityHouse', -143.5, -112.5, 0],
      ['smallCottage', -154, -120.5, 270],
      ['tenement', -162.5, -130.5, 270],
    ]),
  },
  {
    name: '河畔坊',
    x: 24,
    z: -99,
    radius: 64,
    planned: true,
    layout: placed([
      ['townhouse', 16.5, -114.5, 0],
      ['cottage', 27, -124, 90],
      ['cityHouse', 7.5, -70.5, 270],
      ['cityHouse', 41, -117, 270],
      ['tenement', 5.5, -102.5, 0],
      ['cityHouse', -7.5, -88.5, 180],
      ['smallCottage', -29, -98.5, 270],
      ['cottage', -30, -108.5, 270],
      ['mansion', 70, -90, 180],
      ['cityHouse', 58, -90.5, 180],
      ['tenement', 48.5, -89.5, 180],
      ['tenement', 38.5, -89, 180],
      ['mansion', 20.5, -86, 180],
      ['cityHouse', 61.5, -105.5, 0],
      ['mansion', 35, -105, 0],
    ]),
  },
  {
    name: '東門坊',
    x: 128,
    z: -99,
    radius: 58,
    planned: true,
    layout: placed([
      ['cottage', 173.5, -94, 180],
      ['cityHouse', 163.5, -94.5, 180],
      ['brickHouse', 128, -93.5, 180],
      ['cottage', 118, -93, 180],
      ['cityHouse', 108, -92.5, 180],
      ['tenement', 80, -91.5, 180],
      ['cottage', 165.5, -109.5, 0],
      ['cottage', 139, -109, 0],
      ['tenement', 113, -108, 0],
      ['mansion', 95.5, -108, 0],
    ]),
  },
  {
    name: '晨風西坊',
    x: -68,
    z: -59,
    radius: 67,
    planned: true,
    layout: placed([
      ['smallCottage', -81, -31, 180],
      ['cityHouse', -97.5, -41.5, 180],
      ['tenement', -45, -32, 0],
      ['brickHouse', -55, -35.5, 0],
      ['townhouse', -71.5, -43, 0],
      ['smallCottage', -81, -48.5, 0],
      ['cottage', -89.5, -58.5, 0],
      ['tenement', -104.5, -71.5, 270],
      ['townhouse', -66, -73.5, 180],
      ['brickHouse', -48.5, -79, 180],
      ['cityHouse', -31, -83, 180],
      ['smallCottage', -44, -113, 90],
    ]),
  },
];

// 市政府（不可破壞）：面向中央大道的廣場
const CITY_HALL = { x: -40, z: -245, rot: 0 };

// 訓練場（7b）：晨風區東邊的空地，一圈木圍欄、西邊一道門（朝晨風區）
const TRAINING = { x: 44, z: -12, radius: 13, gate: 180 };

// 教堂（不可破壞，周邊會持續回血）：每個村莊一間，野外另外四間。
// 村莊裡的位置與野外的四個位置由固定種子隨機挑選（避開村莊、巢穴、商店、河流、道路、橋與山脊，彼此至少 260 公尺，
// 而且附近地形接近平地），挑好後寫在這裡，地圖每次都一樣。
// rot：門的方向（0 = 朝南 +z，90 = 朝東，180 = 朝北，270 = 朝西）
const CHAPEL_LOCATIONS = [
  { x: -14, z: 5, rot: 270, village: '晨風區' },
  { x: PINE.x - 19, z: PINE.z + 13, rot: 0, village: '松林區' },
  { x: VALE.x + 20, z: VALE.z + 7, rot: 180, village: '河谷區' },
  { x: 186, z: 432, rot: 0 },
  { x: 483, z: 269, rot: 270 },
  { x: -414, z: 31, rot: 90 },
  { x: 408, z: -455, rot: 0 },
];

// 區域魔王的巢穴：城牆外三個方向各一個（避開城門與城外的道路）
const LAIRS = [
  { type: 'skullWarlord', x: -229, z: -3, village: '晨風區' }, // 西南
  { type: 'frostDemon', x: 209, z: -441, village: '松林區' }, // 東北
  { type: 'mushroomKing', x: -209, z: -459, village: '河谷區' }, // 西北
];

export const config = {
  render: {
    maxPixelRatio: 2, // 手機效能：devicePixelRatio 上限
    antialias: true,
    fov: 55,
    near: 0.1,
    far: 400,
    shadowMapSize: 1024, // 只有主角投影，解析度保守
    shadowArea: 14, // 陰影相機涵蓋範圍（半邊長，公尺），會跟著玩家移動
    // 樹木、石頭、建築離鏡頭太近時網點淡出（鏡頭到玩家約 13.5 公尺）
    cameraFade: { near: 5, far: 9 },
  },

  loop: {
    fixedStep: 1 / 60, // 固定邏輯步長（秒）
    maxFrameTime: 0.25, // 單幀最多補多少時間，避免分頁切回後的「死亡螺旋」
    maxSubSteps: 8,
  },

  world: {
    playBounds: 600, // 玩家可活動範圍（半邊長，公尺）：地圖約 1.2 km 見方
    skyTopColor: '#5b8fd6',
    skyHorizonColor: '#cfe3f2',
    fogColor: '#cfe3f2',
    // 霧要在「已載入地形的最近邊緣」之前完全不透明，才看不到地形邊界
    fogNear: 35,
    fogFar: 125,
  },

  terrain: {
    seed: 1337,
    chunkSize: 64, // 一個區塊的邊長（公尺）
    segments: 32, // 每個區塊的網格分段（2 公尺一格）
    loadRadius: 2, // 載入玩家周圍幾圈區塊（5×5）
    unloadRadius: 3, // 超過幾圈才卸載（避免邊界來回載入）
    maxBuildsPerFrame: 1, // 每幀最多產生幾個新區塊，避免卡頓
    // 地形高度：大起伏 + 小起伏
    hillScale: 0.006, // 頻率（越小越平緩）
    hillHeight: 24,
    detailScale: 0.03,
    detailHeight: 1.6,
    // 平地區（出生點、村莊）：半徑內完全平坦，再往外 falloff 公尺內漸漸接回地形
    flatZones: [
      { x: CITY.x, z: CITY.z, radius: CITY.wallRadius + 8, falloff: 34 }, // 整座城（含城牆）完全整平
      ...SHOP_LOCATIONS.map((s) => ({ x: s.x, z: s.z, radius: 7, falloff: 14 })),
      ...CHAPEL_LOCATIONS.filter((c) => !c.village).map((c) => ({ x: c.x, z: c.z, radius: 12, falloff: 16 })), // 野外教堂
      ...LAIRS.map((l) => ({ x: l.x, z: l.z, radius: 11, falloff: 16 })), // 區域魔王的戰場
    ],
    colors: {
      grassLow: '#5f8a42',
      grassHigh: '#8fa356',
      dirt: '#8a7350',
      rock: '#8c8a83',
    },
    cameraClearance: 1.5, // 鏡頭至少比地面高多少（避免鑽進山坡）
    // 山脊：沿著指定道路隆起的山（[{ road, peak, profilePower, halfWidth, crestHalfWidth, flatten }]）。
    // 原本河谷村與松林村之間的山脊，在蓋城時被剷平了
    ridges: [],
  },

  // 河流與道路（game/waterways.js）。控制點用 Catmull-Rom 曲線平滑；
  // 道路與河流相交的地方自動架橋。河水可以涉水而過（變慢），橋上照常行走。
  waterways: {
    // 河流從右上（東北）的支流匯合（北溪 → 東溪 → 長河），再彎彎曲曲地往左（西）流出地圖。
    // 控制點從源頭寫到下游；支流用 joins 指向主流（寫在主流之後，最後一點落在主流上）。
    rivers: [
      {
        name: '長河', // 主流：從匯流處往西，穿過三個村莊之間，經過河谷村南邊流出地圖
        width: 12,
        points: [[175, -150], [128, -128], [80, -150], [36, -142], [-8, -158], [-50, -140], [-96, -122], [-140, -136], [-180, -158], [-230, -150], [-272, -196], [-322, -194], [-352, -146], [-404, -124], [-446, -172], [-500, -214], [-548, -176], [-596, -150], [-660, -178]],
      },
      {
        name: '東溪', // 從地圖右邊流進來，接住北溪後繞過松林村東南側
        width: 8,
        joins: '長河',
        points: [[660, -470], [586, -432], [520, -470], [458, -420], [400, -380], [348, -398], [300, -350], [276, -292], [262, -224], [222, -176], [175, -150]],
      },
      {
        name: '北溪', // 從地圖上方流下來，在松林村東北邊匯入東溪（不會穿過山脊）
        width: 8,
        joins: '東溪',
        points: [[318, -660], [290, -592], [330, -522], [304, -462], [334, -424], [348, -398]],
      },
    ],
    roads: [
      // 城裡的街道（原本連接三個村莊的路）＋城門出去的大道。房子沿著街道蓋（見 VILLAGES）
      {
        name: '晨風區 → 河谷區', // 過長河
        points: [[-46, -24], [-76, -36], [-106, -62], [-136, -94], [-162, -118], [-176, -140], [-180, -164], [-192, -184], [-208, -196]],
      },
      {
        name: '晨風區 → 松林區', // 過長河
        points: [[-2, -68], [10, -94], [30, -116], [44, -140], [50, -160], [66, -182], [100, -204], [128, -224], [146, -244], [156, -250]],
      },
      {
        name: '北環路', // 河谷區 → 松林區（原本的山脊已剷平）
        points: [[-210, -264], [-198, -290], [-172, -312], [-140, -330], [-100, -352], [-50, -340], [0, -318], [46, -324], [86, -306], [124, -298], [160, -294], [188, -286]],
      },
      {
        name: '中央大道', // 長河北岸的東西向大道（市政府面向這裡）
        points: [[-196, -206], [-150, -208], [-110, -218], [-60, -226], [-10, -228], [40, -226], [90, -222], [128, -224]],
      },
      { name: '市政府街', points: [[-10, -228], [-10, -250], [-10, -275], [0, -318]] }, // 中央大道 → 北環路
      { name: '河畔街', points: [[-106, -62], [-80, -76], [-60, -84], [-35, -90], [-10, -96], [10, -94]] }, // 長河南岸
      { name: '中央橋街', points: [[-35, -90], [-38, -120], [-41, -145], [-45, -185], [-50, -226]] }, // 河畔街 → 過長河 → 中央大道
      { name: '北城街', points: [[-150, -400], [-80, -415], [-10, -420], [60, -412], [130, -395]] }, // 北環路北邊
      // 城門大道：從城門往城外延伸（城門方向見 CITY.gates）
      { name: '南門大道', points: [[-18, 150], [-14, 90], [-10, 26], [-4, 10]] }, // 南門就在出生點旁邊
      { name: '東門大道', points: [[290, -50], [250, -72], [205, -98], [160, -102], [110, -100], [60, -98], [10, -94]] },
      { name: '西門大道', points: [[-330, -312], [-290, -298], [-250, -286], [-226, -274], [-210, -264]] },
      { name: '北門大道', points: [[-14, -540], [-12, -500], [-10, -470], [-6, -420], [-2, -370], [0, -318]] },
    ],
    river: {
      sampleStep: 4, // 曲線取樣間距（公尺）
      depth: 0.55, // 河道中央比水面低多少（加上 lip，中央水深約 0.85 公尺：大約到腰）
      lip: 0.3, // 河岸高出水面（河道邊緣低於水面）的落差
      bankBase: 5, // 河岸斜坡寬度（公尺）
      bankSlope: 0.9, // 地形比水面高越多，斜坡越寬（每公尺高差）
      bankMax: 26,
      levelSmoothing: 80, // 水位：沿河取地形高度的移動平均視窗（公尺）
      levelDrop: 0.8, // 水面比平均地形低多少
      joinRamp: 40, // 支流最後幾公尺平順接上主流水位
      color: '#3f86b8',
      opacity: 0.84,
      flowSpeed: 0.35, // 水紋流動速度（每秒）
      rippleScale: 10, // 水紋貼圖沿河重複間距（公尺）
      // 河水過不去，只能走橋（waterways.resolveWater）
      bedColor: '#6f6a4c',
      bankColor: '#9c8e62',
    },
    road: {
      width: 3.6,
      sampleStep: 2,
      lift: 0.07, // 貼地抬高（再加 polygonOffset），避免與地形互相遮擋
      color: '#a38a5f',
      edgeColor: '#8a7350',
      treeClearance: 2.5, // 道路兩側多寬不長樹
      // 城裡的街道鋪成柏油路（7a）：比泥土路寬，兩側有路緣，中間有白色虛線。
      // 只影響畫面；房子與道路的距離仍以 width 計算（街屋離中心線至少約 3.4 公尺）
      paved: {
        halfWidth: 3.1, // 含路緣
        curbWidth: 0.4,
        asphaltColor: '#4b4d52',
        curbColor: '#a9a49a',
        lineColor: '#e9e4d2',
        lineWidth: 0.16,
        dash: 3, // 虛線長度（公尺），間隔一樣長
        lineLift: 0.02, // 標線比路面再高一點
        cityMargin: 2, // 城牆內側幾公尺內才鋪柏油
      },
    },
    bridge: {
      width: 4.4,
      extra: 3.5, // 橋頭超出水面邊緣多少（公尺）
      deckLift: 0.18, // 橋面高出橋頭地面
      clearance: 1.0, // 橋中央至少高出水面多少（不夠就拱起來）
      plankColor: '#8b6a43',
      beamColor: '#5e4329',
      postSpacing: 2.2,
    },
  },

  scatter: {
    // 每個區塊嘗試放置的數量；實際數量受森林密度噪聲、坡度、平地區影響
    pineAttempts: 34,
    oakAttempts: 16,
    rockAttempts: 12,
    forestScale: 0.012, // 森林分布噪聲的頻率
    forestThreshold: -0.15, // 噪聲高於此值才長樹（越低森林越多）
    maxSlope: 0.55, // 坡度（法線水平分量）超過此值不放樹
    clearMargin: 6, // 平地區外再留多寬的空地
    treeScale: [0.8, 1.5],
    rockScale: [0.5, 1.6],
    trunkRadius: 0.35, // 碰撞半徑（乘上縮放）
    rockRadius: 0.75,
    colors: {
      trunk: '#5a3d26',
      pine: '#2f5e34',
      pineTop: '#3b7040',
      oak: '#4f8a38',
      rock: '#85837c',
    },
  },

  lights: {
    hemiSkyColor: '#dfefff',
    hemiGroundColor: '#5a4a32',
    hemiIntensity: 1.4,
    sunColor: '#fff1d6',
    sunIntensity: 2.2,
    sunOffset: [18, 30, 12], // 太陽相對玩家的位置
  },

  player: {
    moveSpeed: 6, // 公尺／秒
    acceleration: 40, // 公尺／秒²（起步）
    deceleration: 30, // 公尺／秒²（放開輸入後）
    turnSpeed: 14, // 轉向平滑係數（越大越快）
    bodyColor: '#3a5ba0',
    skinColor: '#e8c39e',
    legColor: '#4a3b2a',
    walkCycleSpeed: 1.6, // 每公尺擺動幾個相位（弧度倍率）
    walkSwing: 0.7, // 手腳擺動最大角度（弧度）
    maxHp: 100,
    invulnTime: 0.6, // 受傷後無敵時間（秒）
    hurtKnockback: 7, // 受傷時被推開的速度（公尺／秒）
    hurtFlashTime: 0.25,
    hurtFlashColor: '#ff3030',
  },

  monster: {
    maxAlive: 6, // 同時存在的最大數量
    spawnInterval: 2.2, // 秒
    initialCount: 2, // 開場先生成幾隻
    spawnDistanceMin: 10, // 距玩家多遠生成（公尺）
    spawnDistanceMax: 15,
    despawnDistance: 40, // 離玩家太遠就回收
    spawnRiseTime: 0.45, // 從地面升起的時間（秒）
    // 以下為所有種類共用；各種類的速度、傷害等見 enemies
    turnSpeed: 8,
    hp: 1, // 等級 1 時的基礎血量（乘上各種類的 hpMultiplier）
    hpPerLevel: 0.3, // 玩家每升一級，新生成的怪物血量 +此值（傷害成長比這快）
    xp: 10, // 基礎經驗值（乘上各種類的 xpMultiplier）
    radius: 0.5, // 碰撞半徑（彼此推擠用，乘上體型）
    separationStrength: 5,
    // 怪物的攻擊目標：同伴比玩家近到「玩家距離 × 此倍率」以內時，改打同伴
    targetCompanionFactor: 0.75,
    hitKnockback: 6, // 被砍但沒死時往後退的速度
    hitFlashTime: 0.12,
    bobHeight: 0.08, // 走路上下彈跳
    bobSpeed: 9,
    windupColor: '#ff2a1a', // 蓄力攻擊時的發光顏色
    blobShadowRadius: 0.55,
    blobShadowOpacity: 0.35,
    // 難度隨玩家等級上升
    maxAlivePerLevel: 0.5,
    maxAliveCap: 14,
    spawnIntervalPerLevel: -0.08,
    spawnIntervalMin: 0.8,
  },

  // 敵人種類。minLevel：玩家達到此等級才會出現；weight：生成權重
  // behavior：chase 直接追、zigzag 蛇行衝刺、ranged 保持距離射箭、windup 近身後蓄力重擊
  enemies: {
    goblin: {
      name: '哥布林',
      minLevel: 1,
      weight: 10,
      behavior: 'chase',
      scale: 1,
      hpMultiplier: 1,
      xpMultiplier: 1,
      speed: 2.4,
      damage: 8,
      contactDistance: 1.1,
      attackCooldown: 1.2,
    },
    runner: {
      name: '斥候',
      minLevel: 2,
      weight: 4,
      behavior: 'zigzag',
      scale: 0.8,
      hpMultiplier: 0.6,
      xpMultiplier: 1,
      speed: 4.6,
      damage: 5,
      contactDistance: 0.95,
      attackCooldown: 0.9,
      zigzagFrequency: 2.4, // 每秒擺動幾次（弧度倍率）
      zigzagAngle: 0.8, // 最大偏離角（弧度）
    },
    archer: {
      name: '弓手',
      minLevel: 3,
      weight: 3,
      behavior: 'ranged',
      scale: 1,
      hpMultiplier: 0.8,
      xpMultiplier: 1.5,
      speed: 2.2,
      damage: 10, // 箭的傷害
      contactDistance: 1.1,
      attackCooldown: 1.4,
      keepMin: 7, // 與玩家保持的距離範圍（公尺）
      keepMax: 11,
      shootRange: 14,
      // 只有在畫面內（四邊再往內縮 onScreenMargin，NDC）才會拉弓；在畫面外會走近玩家，拉弓中被移出畫面就取消
      onScreenMargin: 0.12,
      drawTime: 0.6, // 拉弓時間（會發光，可預判）
      shootCooldown: 2.6,
    },
    brute: {
      name: '食人魔',
      minLevel: 4,
      weight: 2,
      behavior: 'windup',
      scale: 1.5,
      hpMultiplier: 3,
      xpMultiplier: 3,
      speed: 1.7,
      damage: 22,
      contactDistance: 1.0, // 乘上體型
      attackCooldown: 1.6,
      windupTime: 0.7, // 蓄力時間：發紅光，玩家可趁機退開或先砍死它
      reachMultiplier: 1.3, // 蓄力結束時，玩家在接觸距離 × 此倍率內才會被打中
    },
  },

  boss: {
    name: '惡魔領主',
    everyLevels: 3, // 每升到 3 的倍數級出現一次
    spawnDistance: 16,
    scale: 2.4,
    hpBase: 25, // 血量 = hpBase + hpPerLevel × 等級
    hpPerLevel: 6,
    xpBase: 150,
    xpPerLevel: 30,
    speed: 1.5,
    contactDistance: 1.0, // 乘上體型
    slamRange: 6, // 玩家在此距離內就會蓄力重踏
    slamRadius: 4, // 重踏範圍
    slamWindup: 0.9, // 地面警示圈顯示的時間
    slamDamage: 25,
    slamCooldown: 4.5,
    slamKnockback: 12,
    slamTrauma: 0.6,
    summonInterval: 10, // 每隔幾秒召喚小兵
    summonCount: 3,
    summonRadius: 3,
    spawnCapFactor: 0.5, // Boss 在場時，一般怪物上限乘以此倍率
    respawnDelay: 8, // 玩家倒下清場後，幾秒後 Boss 重新出現
    retryDelay: 3, // 附近找不到出現位置（玩家在村莊牆內）時，幾秒後再試
    telegraphColor: '#ff3b2a',
  },

  // 區域魔王：每個村莊外圍的巢穴各一隻，行為同 Boss（重踏＋召喚），數值以 boss 為基準放大。
  // 只在玩家走近巢穴時生成；玩家進入 aggroRadius（或砍牠）才開戰，離巢穴太遠就脫戰回巢並回血。
  areaBoss: {
    lairs: LAIRS,
    hpFactor: 2, // 血量 = Boss 血量 × 2
    damageFactor: 2, // 重踏傷害 = Boss × 2
    xpFactor: 2,
    goldFactor: 2,
    scale: 2.7,
    aggroRadius: 15, // 玩家離巢穴中心多近就開戰
    leashRadius: 36, // 開戰後玩家離巢穴超過此距離就脫戰
    regenPerSecond: 0.15, // 脫戰時每秒回復最大血量的比例
    activateDistance: 60, // 玩家離巢穴多近才生成（遠方不更新、不繪製）
    deactivateDistance: 80, // 沒開戰時，玩家離開多遠就收起來
    respawnTime: 300, // 被擊敗後幾秒（遊戲時間）重新出現；不存檔，重新載入就會回來
    types: {
      skullWarlord: { name: '骷髏督軍' },
      frostDemon: { name: '霜角魔' },
      mushroomKing: { name: '蕈菇王' },
    },
  },

  // 槍械（6c）：在非法商店購買，子彈另外買。點擊／輕觸畫面上的目標就朝那裡開火（拖曳仍然是斬擊）。
  // 傷害 = 玩家斬擊傷害 × damage（Progression.gunDamage），所以槍跟著等級一起變強。
  weapons: {
    order: ['sword', 'pistol', 'shotgun', 'smg', 'rocket', 'nuke'], // 切換順序
    types: {
      sword: { name: '劍', icon: '🗡', desc: '拖曳／滑動斬擊（永遠可以用）' },
      pistol: {
        name: '手槍',
        icon: '🔫',
        desc: '單發、射程中等',
        price: 150,
        ammo: 24, // 買槍附的子彈
        ammoPack: 24, // 一盒子彈
        ammoPrice: 30,
        cooldown: 0.35, // 兩發之間至少幾秒
        damage: 0.8,
        pellets: 1,
        spread: 0.015, // 散布（弧度）
        speed: 80, // 子彈速度（公尺／秒）
        range: 40,
        sound: 'pistol',
      },
      shotgun: {
        name: '霰彈槍',
        icon: '💥',
        desc: '一次 7 顆彈丸、近距離威力大',
        price: 380,
        ammo: 12,
        ammoPack: 12,
        ammoPrice: 45,
        cooldown: 0.85,
        damage: 0.5, // 每顆彈丸
        pellets: 7,
        spread: 0.14,
        speed: 70,
        range: 18,
        sound: 'shotgun',
      },
      smg: {
        name: '衝鋒槍',
        icon: '🔥',
        desc: '按住不放連發',
        price: 560,
        ammo: 90,
        ammoPack: 90,
        ammoPrice: 60,
        cooldown: 0.09,
        damage: 0.35,
        pellets: 1,
        spread: 0.06,
        speed: 85,
        range: 32,
        auto: true,
        sound: 'smg',
      },
      rocket: {
        name: '火箭筒',
        icon: '🚀',
        desc: '飛得慢、爆炸範圍傷害',
        price: 1200,
        ammo: 4,
        ammoPack: 4,
        ammoPrice: 160,
        cooldown: 1.3,
        damage: 4, // 爆炸範圍內每個目標
        pellets: 1,
        spread: 0,
        speed: 26,
        range: 60,
        blastRadius: 4.5,
        rocket: true,
        sound: 'rocket',
      },
      // 核彈：點擊地面，隕石從天而降、爆炸後留下大坑（見 nuke）。買一次就能無限使用，但同時只能有一顆在空中
      nuke: {
        name: '核彈',
        icon: '☢️',
        desc: '超大範圍攻擊：範圍內的魔物、樹、石頭、房屋全部消失，留下大坑（公共建築除外）；買一次無限使用',
        price: 6000,
        unlimited: true,
        cooldown: 1,
        nuke: true,
        sound: 'nukeLaunch',
      },
    },
    // 點擊判定：按下到放開移動不超過 tapMaxMove px 就算點擊（否則是斬擊）。
    // 時間上限放寬：事件時間會對齊畫面更新，幀率低（城裡、手機）時一下普通的點擊會被量成 0.3～0.5 秒
    tapMaxTime: 1.2,
    tapMaxMove: 20,
    autoHoldDelay: 0.12, // 連發武器：按住不動超過這麼久就開始連發
    aimPadding: 30, // 點在目標投影框外這麼多 px 內也算瞄準它
    muzzleHeight: 1.35, // 槍口高度（從腳底算）
    muzzleForward: 0.5,
    aimTime: 0.6, // 開槍後主角面向目標多久（之後才轉回移動方向）
    hitRadius: 0.3, // 子彈的判定半徑（加在目標半徑上）
    maxBullets: 96,
    tracerLength: 1.8,
    tracerWidth: 0.06,
    tracerColor: '#ffe9a0',
    rocketColor: '#5a6a48',
    rocketFlameColor: '#ffb040',
    flashColor: '#fff2b0',
    flashTime: 0.06,
    flashSize: 0.9,
    blastColor: '#ff9a3c',
    blastTime: 0.35,
    blastTrauma: 0.6, // 爆炸時畫面震動
    shotTrauma: 0.08,
    panicRadius: 22, // 在城裡開槍：這個距離內的市民嚇跑（開槍本身不算犯罪，打到人才算）
  },

  // 核彈（weapons.types.nuke）：特效是 src/vfx/doomsdayMeteor.js（00GameDevs，MIT）。爆炸時：
  // 坑洞半徑內的魔物（含 Boss）、市民與警察、樹、石頭、房屋、別人的車全部消失（打倒的魔物照樣給經驗金幣、不算犯罪、不收修繕費）；
  // 公共建築（教堂、冒險者公會、非法商店、市政府）留著，坑洞在它們周圍保留原本的地面。坑洞一直留到重新載入頁面
  nuke: {
    screenFactor: 1.3, // 坑洞直徑 = 開火時畫面在主角那一排看得到的地面寬度 × 此值
    minRadius: 12, // 坑洞半徑下限（手機直式畫面很窄）
    maxRadius: 40,
    maxRange: 110, // 落點最遠離主角多遠（點到地平線附近或天空時）
    depthRatio: 0.22, // 坑深 = 半徑 × 此值
    rimWidth: 0.25, // 坑緣隆起的寬度（半徑的比例）
    rimHeight: 0.8, // 坑緣隆起高度（公尺）
    protectMargin: 1.5, // 公共建築周圍保留原本地面的寬度
    protectFalloff: 3.5, // 從保留的地面斜坡接到坑底的寬度（太寬的話坑旁邊有公共建築時整個坑會變淺）
    groundColor: '#2e2620', // 坑裡燒焦的地面
    groundBlend: 0.95,
    speed: 2, // 特效播放速度（特效允許 0.25～2；2 倍時約 2.6 秒落地、4.25 秒爆炸、10 秒結束）
    effectSizePerRadius: 1 / 14, // 特效大小 = 坑洞半徑 × 此值（特效允許 0.25～2）
    quality: 'high', // 手機（觸控螢幕）自動用 mobileQuality
    mobileQuality: 'medium',
    trauma: 1, // 爆炸時畫面震動
    // 人類（市民、警察）看到核彈來了就逃跑：從發射到爆炸，落點 evacuateRange 公尺內的人全部往外跑（警察也不追你了）
    evacuateRange: 70,
    evacuateSpeedBonus: 1, // 逃命時的速度倍率（市民用 fleeSpeed、警察用自己的速度）
    reactionTime: [1.2, 2.4], // 先愣住、抬頭看隕石幾秒才開始跑（離中心太近的人來不及逃，靠近邊緣的逃得掉）
    blastLaunch: 14, // 範圍內的人被炸飛的速度（公尺／秒）
  },

  // 魔物寶寶（6d）：在非法商店買，帶出門的那一隻會跟著你、自動打魔物（不打市民和警察，也不會受傷）。
  // 跟著戰鬥會累積成長值，長大後體型變大、攻擊變強。攻擊力 = 玩家斬擊傷害 × damageRatio × 成長階段的 power
  pets: {
    species: {
      goblin: { name: '哥布林寶寶', model: 'goblin', icon: '👺', price: 300, desc: '均衡的近戰', speed: 5.5, damageRatio: 0.5, cooldown: 0.9, range: 1.3 },
      runner: { name: '忍者寶寶', model: 'runner', icon: '🥷', price: 450, desc: '跑得快、出手快', speed: 7.5, damageRatio: 0.32, cooldown: 0.45, range: 1.2 },
      brute: { name: '雪怪寶寶', model: 'brute', icon: '🦍', price: 700, desc: '重踏：周圍範圍傷害', speed: 4.6, damageRatio: 0.55, cooldown: 1.6, range: 1.6, stompRadius: 3 },
      boss: { name: '惡魔寶寶', model: 'boss', icon: '😈', price: 1500, desc: '噴火：前方扇形範圍傷害', speed: 5, damageRatio: 0.5, cooldown: 1.4, range: 5, coneAngle: 70 },
    },
    // 成長階段：累積成長值達到 xp 就長大
    stages: [
      { name: '寶寶', xp: 0, scale: 0.45, power: 1 },
      { name: '幼體', xp: 120, scale: 0.7, power: 1.8 },
      { name: '成體', xp: 400, scale: 1, power: 3 },
    ],
    xpPerKill: 10, // 寶寶自己打倒一隻魔物
    xpPerAssist: 3, // 你（或同伴）在寶寶附近打倒魔物
    assistRange: 20,
    bossXpFactor: 5, // 打倒 Boss／區域魔王的成長值倍率
    followDistance: 2.2, // 沒事時待在你身邊多遠
    aggroRange: 13, // 以你為中心，這個距離內的魔物才會去打
    leashDistance: 18, // 離你太遠就放棄目標回來
    teleportDistance: 30, // 被河或城牆隔開、或落後太遠：傳回你身邊
    radius: 0.4,
    heartColor: '#ff6f9a', // 頭上的愛心（分辨自己的寶寶和敵人）
    heartSize: 0.45, // 世界大小（公尺）
    heartOffset: 0.35, // 在模型頭頂上方多高（模型座標，會跟著體型縮放）
  },

  // 市政府懸賞任務（6e）：在市政府門口看公告、接任務；完成後回市政府領賞（金幣＋經驗）。
  // 獎勵隨等級成長：× (1 + rewardPerLevel·(等級-1))，由 Progression.bountyReward 換算
  bounties: {
    offers: 3, // 公告欄上同時有幾張懸賞
    maxActive: 3, // 最多同時接幾張
    rewardPerLevel: 0.15,
    weights: { hunt: 6, elite: 2, lair: 2 }, // 各種懸賞出現的權重
    // 討伐：打倒 N 隻某種魔物（只會出現你目前等級遇得到的種類）
    hunt: { count: [6, 12], countPerLevel: 0.4, goldPer: 7, xpPer: 5, typeFactor: { goblin: 1, runner: 1.1, archer: 1.5, brute: 2 } },
    // 精英：打倒 N 隻精英怪（精英怪出現後才有）
    elite: { minLevel: 3, count: [2, 4], goldPer: 45, xpPer: 30 },
    // 區域魔王：打倒某一隻區域魔王
    lair: { minLevel: 3, gold: 260, xp: 160 },
  },

  // 車子（7a）：城裡的街道上有路人開的車（可以搶來開，不算犯罪），通緝 2 星起警車出動。
  // 開車時：搖桿／WASD 推向哪個方向，車子就轉向並開過去，放開就煞車；不能斬擊、開槍。
  // 坐在車上受到任何攻擊都只扣 damageInCar；你開的車撞到怪物、市民、警察會直接把他們撞倒（Boss 只會受傷）。
  vehicles: {
    car: {
      length: 4,
      width: 1.9,
      maxSpeed: 17, // 公尺／秒（走路是 6）
      reverseSpeed: 5,
      acceleration: 11,
      brake: 22,
      drag: 1.2, // 沒踩油門時的減速
      turnRate: 2.4, // 弧度／秒（低速時轉得慢）
      reverseAngle: 115, // 推的方向和車頭差超過幾度就倒車
      collisionRadius: 1, // 車身用前後兩個圓近似
      circleOffset: 1.05, // 兩個圓離車中心多遠（沿車頭方向）
      crashSpeedLoss: 0.45, // 撞到房子、牆、樹時速度剩多少
      crashSoundSpeed: 5, // 超過這個速度撞到東西才播撞擊聲
    },
    damageInCar: 1, // 坐在車上受到任何攻擊只扣這麼多
    enterRange: 3.6, // 離車子中心多近可以上車
    killSpeed: 4, // 你開的車超過這個速度撞到人或怪物就撞倒
    impactRadius: 0.5, // 撞擊判定：加在車身半徑與目標半徑上
    bossImpactDamage: 3, // 撞到 Boss／區域魔王：造成「斬擊傷害 × 此值」，車子停下
    bossImpactCooldown: 0.8,
    traffic: {
      maxNear: 5, // 玩家附近同時最多幾台路人車
      spawnInterval: 1.5,
      spawnDistance: [38, 60], // 在霧裡生成
      despawnDistance: 80,
      cruiseSpeed: 7,
      lane: 1.5, // 靠右行駛：離中心線多遠
      brakeDistance: 7, // 前方這個距離內有人或車就煞車
      lookAhead: 3, // 往前看幾個道路取樣點（2 公尺一個）
      colors: ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#ecf0f1', '#8e44ad', '#d35400', '#34495e'],
    },
    police: {
      maxByStars: [0, 0, 1, 2, 2, 3], // 通緝 N 星時最多幾台警車
      spawnInterval: 4,
      spawnDistance: [40, 60],
      despawnDistance: 90,
      chaseSpeed: 14,
      speedPerStar: 0.8,
      deployDistance: 10, // 你在走路時，警車開到這個距離內就停下、放出警察
      officers: 2,
      ramDamage: 15, // 撞到走路的你
      ramCooldown: 1.2,
      bodyColor: '#f4f4f4',
      trimColor: '#1d2b50',
      sirenInterval: 1.2, // 警笛聲的間隔（離你 sirenDistance 內才播）
      sirenDistance: 45,
      lightFlash: 0.25, // 警示燈紅藍切換（秒）
    },
    // 報廢：別人的車被你的車撞到（或兩台車互撞得夠快）就報廢：變黑、冒煙、司機下車，lifetime 秒後淡出消失。
    // 你開過的車永遠不會報廢。互撞時推開的距離大部分算在對方身上，你的車每次撞擊只掉一點速度（不會被擠到動不了）
    wreck: {
      playerHitSpeed: 1.5, // 別人的車碰到你的車不管速度都報廢；超過這個相對速度才播撞擊聲、你的車才掉速度
      crashSpeed: 3, // 兩台別人的車互撞超過這個相對速度，兩台都報廢
      burntColor: '#2b2622', // 報廢後車身混成燒焦的炭黑色
      burnt: 0.95, // 混入多少（1 = 完全變成 burntColor；線性色彩空間，0.8 還看得出原本的顏色）
      smokeTime: 5, // 冒煙幾秒
      smokeInterval: 0.3,
      lifetime: 12, // 幾秒後開始淡出
      fadeTime: 1,
      friction: 9, // 報廢的車滑行減速（公尺／秒²）
      playerPushShare: 0.15, // 和你的車互推時，你的車只被推開這個比例
      playerSpeedKeep: 0.85, // 你的車每次撞擊保留多少速度
      bumpCooldown: 0.5, // 同一台車多久才會再因為碰撞掉速度
    },
    // 被撞倒：往車子前進方向飛出、倒地，停留一陣子後淡出
    knockdown: {
      maxActive: 12,
      launchFactor: 0.6, // 飛出速度 = 車速 × 此值
      upSpeed: 3,
      fallTime: 0.35, // 魔物沒有倒地動作：用這麼久往後倒
      lieTime: 2.2,
      fadeTime: 0.7,
      friction: 6, // 落地後滑行的減速（公尺／秒²）
    },
  },

  // 訓練場（7b）：走進圍欄就開始，哥布林機器人一波打完再來一波，沒完沒了；
  // 機器人打你不會痛、打倒也沒有經驗和金幣（不算擊殺、不算懸賞、寶寶不會成長）。按「結束訓練」或走出圍欄就結束
  training: {
    ...TRAINING,
    firstWave: 4, // 第一波幾隻
    perWave: 1, // 每一波多幾隻
    maxWave: 10, // 一波最多幾隻
    waveDelay: 1.5, // 一波打完後幾秒出下一波
    spawnRing: [0.45, 0.85], // 生成在訓練場半徑的這個比例之間
    minPlayerDistance: 4, // 不要生在玩家身上
    hpFactor: 1, // 血量 = 同等級哥布林 × 此值
    tint: '#a9b8cc', // 機器人：金屬灰藍
    glow: '#2f6bff',
    glowIntensity: 0.18,
    signHeight: 3.6, // 門口招牌高度
    signOffset: 1.5, // 招牌在門外多遠
  },

  // 晨星城：城內沒有魔物；市政府是城中心的地標（不可破壞）
  city: {
    ...CITY,
    hall: CITY_HALL,
    hallSignHeight: 3.6, // 市政府招牌高度（正門上方）
    hallSignOffset: 4.6, // 招牌在建築中心前方多遠（正面在 +4）
    hallDoorOffset: 5.6, // 懸賞公告的觸發點在建築中心前方多遠
    hallTriggerRadius: 2, // 走到這個距離內就打開懸賞公告（要先走出去才會再開）
    compassColor: '#ffd9a0', // 「市政府」指引箭頭
    groundColor: '#a39274', // 城裡踩實的泥土地
    groundBlend: 0.8, // 混入多少（1 = 完全蓋掉草地）
    groundFade: 14, // 城牆內側幾公尺漸漸接回草地
    groundJitter: 0.06, // 每個頂點的隨機明暗
    enterBanner: ['城裡沒有魔物', '出城門才會遇到魔物'], // 第一次走進城（或從城外回來）時的橫幅副標
  },

  // 城裡的居民（6b）：市民沿著街道散步，被攻擊或看到有人行兇就逃跑；警察在你被通緝時出現追捕。
  // 只生成在玩家附近（城牆內、街道上），走遠就回收。模型沿用 RPG Characters（藏起武器、隨機色調）
  townsfolk: {
    citizens: {
      maxNear: 8, // 玩家附近同時最多幾位市民
      spawnInterval: 0.7, // 秒
      spawnDistance: [22, 36], // 離玩家多遠生成（霧裡，不會突然冒出來）
      despawnDistance: 48,
      walkSpeed: 1.4, // 公尺／秒
      fleeSpeed: 4.6,
      fleeTime: 7, // 受驚後逃跑幾秒
      panicRadius: 16, // 行兇時這個距離內的市民會逃跑
      idleChance: 0.25, // 走到一個路點後停下來的機率
      idleTime: [2, 5],
      laneOffset: [0.8, 2.6], // 走在街道中心線的哪一側、偏多少
      hp: 0.5, // 斬擊傷害單位（等級 1 一刀 = 1）：一刀就倒
      radius: 0.35,
      // 外觀：模型（藏起武器）× 色調
      models: [
        { file: 'Rogue', height: 1.72 },
        { file: 'Cleric', height: 1.78 },
        { file: 'Wizard', height: 1.8 },
        { file: 'Monk', height: 1.75 },
      ],
      hideMeshes: ['Rogue_Dagger', 'Wizard_Staff', 'Cleric_Staff'],
      tints: ['#ffffff', '#f0d6b0', '#c8e0b0', '#d8c8f0', '#f0c0b0', '#b8d4e8', '#e8e0a0'],
      goldDrop: [0, 4], // 被打倒時掉出的金幣（城裡治安很亂）
    },
    police: {
      name: '警察',
      model: { file: 'Warrior', height: 1.9, tint: '#dfe8ff', glow: '#2f6bff', attack: 'Sword_AttackFast' },
      // 飛刀警察：通緝 rangedMinStars 星起出現，保持距離丟飛刀（可以在空中斬落，和弓手的箭一樣）
      ranged: { file: 'Rogue', height: 1.8, tint: '#dfe8ff', glow: '#2f6bff', attack: 'Dagger_Attack' },
      glowIntensity: 0.22, // 警察制服的藍光（模型貼圖偏暗，只靠色調會變成黑色）
      rangedMinStars: 3,
      rangedShare: 0.4, // 新生成的警察有多少比例是飛刀警察
      maxByStars: [0, 2, 3, 4, 6, 8], // 通緝 N 星時附近同時最多幾位警察
      spawnInterval: 2.5,
      spawnDistance: [20, 32],
      despawnDistance: 70, // 通緝解除後走遠就回收
      speed: 5.2, // 比玩家（6）慢一點，跑得掉
      speedPerStar: 0.15,
      hpFactor: 2.5, // 血量 = 同等級怪物血量 × 此值
      damage: 7, // 近戰傷害
      damagePerStar: 1.5,
      attackRange: 1.7,
      attackCooldown: 1.1,
      rangedRange: 14,
      rangedMinRange: 6, // 太近時往後退
      onScreenMargin: 0.12, // 飛刀警察只在畫面內（四邊往內縮，NDC）才丟飛刀
      rangedCooldown: 2.4,
      sightRange: 20, // 這個距離內、沒有隔著河或城牆就算「看到」玩家
      radius: 0.4,
      goldDrop: 10,
      xp: 0, // 打倒警察不給經驗（只會讓通緝更嚴重）
    },
  },

  // 魔物與市民／警察互相攻擊（只在碰到面時：追你出城的警察、牆被砍出缺口後闖進城的魔物…）
  brawl: {
    monsterTargetRange: 14, // 魔物會注意到這個距離內的市民、警察
    monsterTargetFactor: 0.75, // 比「到你的距離 × 此值」還近，魔物就改打他們
    monsterHitFactor: 0.8, // 魔物打市民、警察的傷害 = 同等級魔物血量 × 此值（市民一下就倒，警察約撐 3 下）
    policeAggroRange: 14, // 警察會攻擊這個距離內的魔物
    policePreferFactor: 0.6, // 追捕你的警察：魔物比「到你的距離 × 此值」還近就先打魔物
    policeDamageRatio: 0.6, // 警察打魔物的傷害 = 你的斬擊傷害 × 此值（打倒的魔物不給你經驗、金幣）
    citizenFleeRange: 12, // 市民看到這個距離內的魔物就逃跑
  },

  // 通緝（6b）：攻擊市民或警察就會被通緝（最多 5 星），警察出動追捕。
  // 不被警察看到 evadeTime 秒就降一星；在城外降得更快。通緝中倒下 = 被逮捕：付罰款、通緝解除
  wanted: {
    maxStars: 5,
    hitCitizen: 1, // 砍傷市民：至少 1 星
    killCitizen: 1, // 砍倒市民：+1 星
    hitPolice: 2, // 攻擊警察：至少 2 星
    killPolice: 1, // 打倒警察：+1 星
    evadeTime: 10, // 沒被看到幾秒降一星
    evadeTimePerStar: 3,
    outsideFactor: 2.5, // 在城外降星速度的倍率
    finePerStar: 40, // 被逮捕的罰款（金幣不夠就記成欠款）
    flashTime: 0.6, // 星星增加時閃爍
  },

  // 小地圖：整座城（城牆內）與周圍一圈；玩家走出範圍時貼在邊緣
  minimap: {
    size: 168, // 桌機邊長（CSS px）
    mobileSize: 112, // 手機（寬度 ≤ 640px）
    margin: 40, // 城牆外再多涵蓋幾公尺
    updateInterval: 0.1, // 秒；玩家標記的重繪間隔
    background: 'rgba(30, 40, 28, 0.62)',
    border: 'rgba(232, 214, 170, 0.75)',
    villageColor: 'rgba(232, 182, 92, 0.75)', // 房子
    currentVillageColor: '#ffe39a', // 目前所在的區的房子
    cityColor: 'rgba(150, 140, 110, 0.35)', // 城牆內
    gateColor: '#f6ecd2',
    hallColor: '#ffd9a0', // 市政府
    shopColor: '#ffd34d', // 非法商店
    arenaColor: 'rgba(170, 120, 70, 0.95)', // 訓練場的圍欄
    labelColor: '#f6ecd2',
    playerColor: '#7fd3ff',
    riverColor: '#4f9fd8',
    ridgeColor: 'rgba(120, 92, 60, 0.35)',
    stoneWallColor: 'rgba(225, 222, 214, 0.9)',
    chapelColor: '#c8ffd8',
    roadColor: 'rgba(214, 182, 128, 0.85)',
    lairColor: '#e0443a', // 區域魔王巢穴（菱形）
    lairEngagedColor: '#ff7a5c', // 開戰中（閃爍）
    lairDefeatedColor: 'rgba(150, 150, 150, 0.6)', // 已擊敗、等待重生
    lairSize: 6.5, // 菱形半徑（px，桌機；手機依地圖大小縮放，最小 5）
  },

  // 教堂：不可破壞；周邊（以教堂為中心 healRadius 內）的玩家與同伴會持續回血，但怪物照樣可以攻擊
  chapel: {
    locations: CHAPEL_LOCATIONS,
    healRadius: 9, // 回血範圍（從教堂中心算，教堂本身約 4×10 公尺）
    healPerSecond: 6, // 每秒回多少血（玩家最大 100）
    companionHealPerSecond: 8,
    ringColor: '#9ff0c0', // 地面上的回血範圍光圈
    ringOpacity: 0.32,
    ringActiveOpacity: 0.55, // 玩家在範圍內時
    markerColor: '#ffe9a8', // 屋頂上方的十字（不受霧影響，遠遠看得到）
    markerHeight: 12,
    markerSize: 1.1,
    compassColor: '#b8f5c8', // 「最近的教堂」指引箭頭
  },

  // 城牆：整座城外圍一圈石造城牆（rings；kind 是 'stone' 城牆或 'fence' 木圍欄）。
  // 一圈分成許多段，每段可以被玩家砍斷（出現缺口，魔物可以從缺口進來）；城門（gates，度）玩家與同伴可以通過（門會自動打開），魔物不能。
  // 牆內不會被魔物攻擊（箭、重踏、近戰都擋住）。河流穿過城牆的地方不蓋牆（河水本來就過不去）。
  walls: {
    rings: [
      { name: CITY.name, x: CITY.x, z: CITY.z, radius: CITY.wallRadius, kind: 'stone', gates: CITY.gates },
      // 訓練場的圍欄：砍不斷（機器人跑不出來），也不收修繕費
      { name: '訓練場', x: TRAINING.x, z: TRAINING.z, radius: TRAINING.radius, kind: 'fence', gates: [TRAINING.gate], uncuttable: true },
    ],
    waterClearance: 1.5, // 牆段兩端離水面多近就不蓋（河流穿過城牆的水門）
    doorOpenDistance: 7, // 玩家或同伴離門多近時門會打開
    doorSpeed: 2.2, // 開關門的速度（每秒，0..1）
    repairTime: 150, // 缺口幾秒後由村民修好（0 = 不修，重新載入才恢復）
    waypointInterval: 0.25, // 怪物每隔幾秒重新判斷要不要繞去缺口
    cutRange: 18, // 只判定玩家周圍這個距離內的牆段
    maxPerStroke: 2, // 一筆劃最多砍斷幾段
    fence: {
      segmentLength: 3, // 每段長度（公尺）
      height: 2.3,
      thickness: 0.6, // 碰撞厚度
      gateWidth: 4.4,
      stakeSpacing: 0.42,
      stakeColor: '#7a5634',
      railColor: '#5e4329',
      capColor: '#d9b47a', // 砍斷時切口顏色
      cutMinLevel: 1, // 幾級可以砍斷
    },
    stone: {
      segmentLength: 4,
      height: 3.6,
      thickness: 1.4,
      gateWidth: 5,
      towerSize: 3.2,
      towerHeight: 5.6,
      stoneColor: '#9a958c',
      stoneDarkColor: '#7d7870',
      capColor: '#c9c3b6',
      woodColor: '#6b4a2b', // 城門
      cutMinLevel: 5, // 跟建築一樣，等級夠才能打破城牆
    },
  },

  // 玩家倒下：畫面漸暗 → 在起始村莊的冒險者公會門口醒來 → 畫面漸亮
  respawn: {
    fadeOut: 1.8, // 秒
    hold: 0.9, // 全黑停留
    fadeIn: 1.2,
    doorOffset: 4.6, // 公會正面（+z）前方多遠醒來（從建築中心算）
    safeTime: 5, // 醒來後幾秒內不生成新怪物
    fadeColor: '#000000',
    signHeight: 3.35, // 公會招牌高度（門上方）
    signOffset: 4.4, // 招牌在建築中心前方多遠（公會是 6×8 的長屋，正面在 +4）
    // 在離倒下位置最近的村莊醒來：有冒險者公會的村莊在公會門口，其他村莊在村中心附近找一塊空地
    searchStep: 3, // 找空地時每圈半徑增加多少（公尺）
    searchAngles: 16, // 每圈試幾個方向
    clearance: 2, // 離建築至少多遠
    shopClearance: 4, // 離商店門口的觸發區至少多遠（醒來時不要直接打開商店）
  },

  projectile: {
    speed: 14, // 公尺／秒
    lifetime: 3,
    hitRadius: 0.55, // 打中玩家的距離
    slashPadding: 16, // 斬擊判定箭矢時外擴的 CSS px（箭很細，給寬一點）
    maxActive: 24,
    color: '#6b4a2b',
    tipColor: '#c9ccd1',
  },

  // 金幣：殺怪直接入帳
  economy: {
    goldPerEnemy: { goblin: 5, runner: 4, archer: 6, brute: 15 },
    eliteMultiplier: 3,
    bossGoldBase: 120,
    bossGoldPerLevel: 20,
    popupDuration: 0.9, // 「+N」浮字顯示時間（秒）
    // 修繕費：砍壞村莊的房屋、城牆或圍欄要付錢讓村民修（當場扣；金幣不夠就記成欠款，之後賺的金幣先拿去還）
    repairCosts: {
      building: 30, // 每切開一次房屋
      buildingPerLevel: 6, // 每一級多收（等級越高越有錢）
      stone: 20, // 城牆一段
      fence: 6, // 圍欄一段
    },
    repairNoticeCooldown: 8, // 修繕費提示橫幅的最短間隔（秒）
  },

  shop: {
    locations: SHOP_LOCATIONS,
    priceJitter: 0.2, // 每樣商品在每間店的價格再隨機浮動 ±20%（固定種子，每次都一樣）
    label: '非法商店', // 指引箭頭
    triggerRadius: 1.8, // 走到門口這個距離內就進入商店
    doorOffset: 3.2, // 觸發點在小屋正面前方多遠（公尺）
    markerHeight: 7.5, // 屋頂上金幣標記的高度
    markerSize: 0.8,
    markerColor: '#ffd34d',
    compassHideDistance: 14, // 離商店這麼近時隱藏指引箭頭
  },

  // 同伴：每種職業雇用一位，之後可以升級（最高 maxLevel）
  // 攻擊力 = 玩家目前的斬擊傷害 × damageRatio × (1 + levelBonus × (等級 - 1))
  companions: {
    maxLevel: 5,
    upgradeCostFactor: 0.75, // 升級價格 = 雇用價格 × 此值 × 目前等級
    levelBonus: 0.25,
    followDistance: 2.6, // 待命時圍在玩家身邊的距離
    aggroRange: 11, // 以玩家為中心，這個範圍內的敵人才會被同伴攻擊
    leashDistance: 16, // 離玩家太遠就回來
    reviveCostFactor: 0.25, // 復活價格 = 雇用價格 × 此值 × 等級（設成 0 就是免費復活）
    downedLingerTime: 2.5, // 倒下後躺在原地多久才消失（秒）
    hurtFlashTime: 0.2,
    teleportDistance: 40, // 卡住太遠直接傳回玩家身邊
    waterCheckInterval: 0.3, // 每隔幾秒檢查同伴與玩家之間是否隔著河（隔著就傳回玩家身邊）
    types: {
      warrior: {
        name: '大劍戰士',
        role: '衝向敵人，大劍橫掃前方，一次打中多隻',
        price: 120,
        maxHp: 120, // Lv1 的血量（乘上等級加成）
        color: '#8a5a3a',
        speed: 5,
        attackRange: 2.2,
        cooldown: 1.4,
        damageRatio: 1.2,
        cleaveRadius: 2.6, // 橫掃範圍
        cleaveAngle: 2.2, // 橫掃角度（弧度）
      },
      rogue: {
        name: '盜賊',
        role: '動作很快，連續刺擊單一目標，優先處理弓手',
        price: 100,
        maxHp: 70,
        color: '#3d3d4a',
        speed: 7,
        attackRange: 1.5,
        cooldown: 0.55,
        damageRatio: 0.5,
      },
      wizard: {
        name: '巫師',
        role: '待在你身邊，朝遠處的敵人丟火球，範圍爆炸',
        price: 200,
        maxHp: 60,
        color: '#4a3a9a',
        speed: 5,
        attackRange: 12,
        cooldown: 2.4,
        damageRatio: 1.0,
        fireballSpeed: 13,
        blastRadius: 2.4,
      },
      priest: {
        name: '神官',
        role: '持續幫你回血，每隔一段時間大量治療',
        price: 180,
        maxHp: 70,
        color: '#e8e2cf',
        speed: 5,
        regenPerSecond: 1.2, // 每秒回血（乘上等級加成）
        healInterval: 10,
        healFraction: 0.2, // 大量治療：最大血量的比例（乘上等級加成）
      },
      hero: {
        name: '勇者',
        role: '強力近戰，並讓你的斬擊傷害提高',
        price: 500,
        maxHp: 150,
        color: '#d9b23a',
        speed: 6,
        attackRange: 2.3,
        cooldown: 1.1,
        damageRatio: 1.5,
        auraDamage: 0.2, // 玩家斬擊傷害加成（乘上等級加成）
      },
    },
    fireball: {
      color: '#ff8a2a',
      size: 0.35,
      maxActive: 12,
      lifetime: 2,
    },
  },

  save: {
    progressKey: 'diagonal-slash:progress',
    settingsKey: 'diagonal-slash:settings',
    version: 1, // 存檔格式版本；格式改變時遞增，舊檔會被當成沒有存檔
    autosaveInterval: 10, // 秒
  },

  // 設定的預設值（玩家在暫停選單調整後會存起來）
  defaultSettings: {
    volume: 0.8, // 0..1，乘上 audio.masterVolume
    musicVolume: 0.7, // 0..1，背景音樂（再乘上 volume 與 audio.music.volume）
    muted: false,
    showFps: true,
  },

  audio: {
    masterVolume: 0.55,
    minInterval: 0.035, // 同一種音效的最短間隔（秒），避免疊太多
    // 背景音樂（循環播放）；音檔原本很大聲，壓在音效底下
    music: {
      enabled: true,
      tracks: {
        main: 'assets/music/steel_against_the_sky.mp3',
        boss: 'assets/music/crown_of_broken_blades.mp3', // Boss 在場時
      },
      crossfade: 1.6, // 切換曲目的交叉淡入淡出秒數
      restartOnEnter: ['boss'], // 這些曲目每次切進來都從頭播放
      volume: 0.32,
      fadeIn: 2.5, // 開始播放時的淡入秒數
      duckFactor: 0.35, // 暫停選單開著時的音量比例
      duckFade: 0.4,
    },
  },

  // 精英怪：可套用在任何一般種類上。體型大、血厚、經驗多，讓傷害成長有意義（需要多刀）
  elite: {
    minLevel: 3, // 玩家達到此等級後才會出現（Boss 不會是精英）
    chancePerLevel: 0.04, // 每級增加的出現機率（從 minLevel 起算）
    chanceMax: 0.35,
    scale: 1.4,
    hpMultiplier: 5,
    xpMultiplier: 4,
    damageMultiplier: 1.5,
    speedMultiplier: 0.8,
    tint: '#ff8a7a', // 乘在頂點色上
  },

  progression: {
    maxLevel: 30,
    // 升到下一級所需經驗：round(xpBase * level ^ xpGrowth)
    xpBase: 30,
    xpGrowth: 1.45,
    healOnLevelUp: 1, // 升級時回復最大血量的比例
    shockwaveRadius: 5, // 升級震波：把附近怪物推開
    shockwaveSpeed: 12,
    trauma: 0.3,
  },

  // 斬擊隨等級成長（以 slash 的基礎值為起點）
  slashGrowth: {
    lengthPerLevel: 0.08, // 有效長度（螢幕短邊比例）
    lengthMax: 2.4,
    paddingPerLevel: 3, // 判定粗細（CSS px）
    paddingMax: 60,
    damagePerLevel: 0.75,
    targetsEveryLevels: 2, // 每幾級可多砍一隻
    targetsMax: 12,
  },

  slash: {
    // 以下為等級 1 的基礎值；依 slashGrowth 隨等級放大
    maxLength: 0.9, // 一筆劃的有效長度，佔螢幕短邊的比例
    minSpeed: 350, // 低於此速度（CSS px／秒）的滑動不算斬擊
    hitPadding: 10, // 判定粗細：包圍盒向外擴張多少 CSS px
    damage: 1,
    maxTargets: 3, // 一筆劃最多砍中幾隻
  },

  trail: {
    fadeTime: 0.3, // 刀光淡出時間（秒）
    coreWidth: 5, // CSS px
    glowWidth: 18,
    coreColor: '#ffffff',
    glowAlpha: 0.55,
    weakAlpha: 0.25, // 太慢或超過有效長度的部分：較暗、無光暈
    // 依等級改變刀光顏色（rgb，供 rgba() 使用）；粗細隨判定粗細放大
    tiers: [
      { level: 1, glow: '255, 196, 92' },
      { level: 5, glow: '110, 215, 255' },
      { level: 10, glow: '190, 130, 255' },
      { level: 20, glow: '255, 80, 80' },
    ],
    widthScaleMax: 2.5,
  },

  physics: {
    gravity: -18, // 比真實重力強一點，倒塌比較俐落
    blockFriction: 0.8,
    blockRestitution: 0.05,
  },

  village: {
    blockSize: 0.5, // 建築方塊邊長（公尺）
    // 建築擺放：type 對應 game/buildingTemplates.js；rot 為 0 或 90（度）
    layout: [
      { type: 'cottage', x: -7, z: -16, rot: 0 },
      { type: 'longhouse', x: 6, z: -18, rot: 0, indestructible: true }, // 冒險者公會
      { type: 'tower', x: 0, z: -27, rot: 0 },
      { type: 'shed', x: -12, z: -24, rot: 90 },
      { type: 'cottage', x: 13, z: -8, rot: 90 },
    ],
    colors: {
      stone: '#8f8b84',
      plaster: '#e4d5b0',
      timber: '#5b3a24',
      roof: '#9a3a28',
      door: '#4a2c18',
    },
    colorJitter: 0.06, // 每塊顏色的隨機明暗，讓牆面不死板
    collisionRadius: 0.35, // 玩家與建築碰撞時的半徑
  },

  // Quaternius RPG Characters（CC0）：主角與同伴的動畫模型（載入失敗時改用方塊人）
  characterModels: {
    enabled: true,
    path: 'assets/characters/',
    // 角色 → 模型檔、身高（公尺）、色調（乘在貼圖上）、攻擊動作、武器放大
    player: { file: 'Warrior', height: 1.85, attack: 'Sword_AttackFast' },
    companions: {
      warrior: { file: 'Warrior', height: 2.0, tint: '#b8c2d6', attack: 'Sword_AttackFast', weapon: 'Warrior_Sword', weaponScale: 1.6 },
      rogue: { file: 'Rogue', height: 1.75, attack: 'Dagger_Attack' },
      wizard: { file: 'Wizard', height: 1.9, attack: 'Spell1' },
      priest: { file: 'Cleric', height: 1.85, attack: 'Spell2' },
      hero: { file: 'Monk', height: 1.95, tint: '#ffe2a0', attack: 'Attack' },
    },
    clips: { idle: 'Idle', walk: 'Walk', run: 'Run', hit: 'RecieveHit', death: 'Death' },
    walkReferenceSpeed: 2.2, // 動作「正常速度」對應的移動速度（公尺／秒），用來調整播放速度
    runReferenceSpeed: 5.5,
    runThreshold: 3.4, // 移動速度超過此值改播跑步
    attackAnimTime: 0.45, // 攻擊動作播放多久
    hitAnimTime: 0.35,
  },

  // Quaternius Ultimate Monsters 動畫怪物（載入失敗時改用 entities/monsterModels.js 的方塊模型）
  monsterModels: {
    enabled: true,
    path: 'assets/monsters/',
    // 敵人種類 → 模型檔與基本身高（公尺，再乘上各種類／精英的體型倍率）
    types: {
      goblin: { file: 'Orc', height: 1.75 },
      runner: { file: 'Ninja', height: 1.55 },
      archer: { file: 'Tribal', height: 1.8 },
      brute: { file: 'Yeti', height: 1.9 },
      boss: { file: 'Demon', height: 2.1 },
      // 區域魔王
      skullWarlord: { file: 'Orc_Skull', height: 2.1 },
      frostDemon: { file: 'BlueDemon', height: 2.1 },
      mushroomKing: { file: 'MushroomKing', height: 2.1 },
    },
    // 動作：clip 名稱與「正常速度」對應的移動速度（公尺／秒），用來調整播放速度讓腳步不打滑
    clips: {
      idle: 'Idle',
      walk: 'Walk',
      run: 'Run',
      attack: 'Punch',
      aim: 'Weapon', // 弓手拉弓、Boss 蓄力
      hit: 'HitReact',
    },
    walkReferenceSpeed: 1.8,
    runReferenceSpeed: 4.2,
    runThreshold: 3.2, // 移動速度超過此值改播跑步
    fadeTime: 0.15, // 動作切換的淡入淡出（秒）
    attackAnimTime: 0.45, // 近戰攻擊動作播放多久
    hitAnimTime: 0.3,
    flashIntensity: 0.9,
    windupIntensity: 0.8,
  },

  // Quaternius Medieval Village MegaKit 模型建築（載入失敗時改用 village 的方塊建築）
  villageModels: {
    enabled: true,
    path: 'assets/village/',
    pieces: [
      'Wall_Plaster_Straight',
      'Wall_Plaster_Door_Round',
      'Wall_Plaster_Window_Wide_Round',
      'Wall_Plaster_WoodGrid',
      'Wall_UnevenBrick_Straight',
      'Wall_UnevenBrick_Door_Round',
      'Wall_UnevenBrick_Window_Wide_Round',
      'Corner_Exterior_Wood',
      'Floor_WoodDark',
      'Floor_UnevenBrick',
      'Door_1_Round',
      'Window_Wide_Round1',
      'Roof_RoundTiles_4x4',
      'Roof_RoundTiles_4x6',
      'Roof_RoundTiles_6x6',
      'Roof_RoundTiles_6x8',
      'Roof_Front_Brick4',
      'Roof_Front_Brick6',
      'Roof_Tower_RoundTiles',
      'Prop_Chimney',
    ],
    // 材質名稱 → 底色貼圖（public/assets/village/textures/*.jpg）與切口顏色
    materials: {
      MI_WoodTrim: { texture: 'woodtrim', cap: '#6e4a2c' },
      MI_WoodTrim_Wear: { texture: 'woodtrim', cap: '#6e4a2c', castShadow: false }, // 窗框：三角形多、陰影不明顯
      MI_Plaster: { texture: 'plaster', cap: '#d8c9a6' },
      MI_RockTrim: { texture: 'rocktrim', cap: '#8d8780' },
      MI_Brick: { texture: 'brick', cap: '#8d8780' },
      MI_UnevenBrick: { texture: 'unevenbrick', cap: '#8d8780' },
      MI_RedBrick: { color: '#9c5a44', cap: '#8a4a36' },
      MI_RoundTiles: { texture: 'roundtiles', cap: '#7a3524' },
      MI_MetalOrnaments: { texture: 'metal', cap: '#555a60' },
      MI_WindowGlass: { color: '#cfe3f2', opacity: 0.35, cap: '#cfe3f2', castShadow: false },
    },
    defaultCap: '#9c8f7a',
    gridSize: 2, // 牆面模組寬度（公尺）
    storyHeight: 3.12, // 一層樓高（牆面模組高度）
    // 建築擺放：type 對應 game/villageTemplates.js；rot 為 0 或 90（度）
    villages: VILLAGES,
    // 遠景投影（impostor）：離村莊中心超過 fullDetailDistance 就只畫一張預先拍好的投影圖（1 個 draw call）
    lod: {
      fullDetailDistance: 100, // 公尺（從村莊中心算）
      hysteresis: 10, // 切換的緩衝，避免在邊界來回切換
      maxDistance: 380, // 超過這個距離連投影圖都不畫（鏡頭的 far 是 400）
      resolution: 1024, // 投影圖寬度（px），高度依村莊比例
      maxHeight: 1024,
      mobileResolution: 512, // 手機（觸控螢幕）：記憶體有限，iOS 超過上限會整頁重新載入
      mobileMaxHeight: 512,
      hazeNear: 0.25, // 投影圖混入天空色的比例：fullDetailDistance 時
      hazeFar: 0.8, // maxDistance 時（越遠越淡，像遠山）
    },
    maxCutsPerBuilding: 3, // 同一棟最多被切幾次（每次切都會多一個 clipping plane）
    minColliderHalf: 0.06, // 很薄的零件（地板）碰撞盒的最小半厚度
  },

  building: {
    cutMinLevel: 5, // 達到此等級才能斬斷建築
    tooLowCooldown: 3, // 「等級不足」提示的間隔（秒）
    minMovingBlocks: 2, // 切下的部分少於此數就不算切開
    slidePush: 5, // 切下部分沿切面滑落的初速度
    outwardPush: 2.5, // 沿法線離開的初速度
    tipSpin: 1.2, // 往外翻倒的角速度（弧度／秒）
    // 刀切面很光滑：切下後一小段時間內摩擦力很低，讓上半部滑得下來；落地或時間到才恢復
    slideFriction: 0.08,
    slideTime: 2,
    settleTime: 2.5, // 碎塊靜止後多久開始消失
    maxLifetime: 10, // 碎塊最多存在多久
    vanishTime: 1.2, // 消失動畫：方塊依序縮小
    maxDebris: 6, // 同時存在的碎塊上限，超過時最舊的提早消失
    repairTime: 180, // 被切過的建築幾秒後由村民修好（每切一次重新計時；0 = 不修，重新載入才恢復）
    repairSoundDistance: 40, // 修好時玩家在這個距離內才播放音效
    hitStop: 0.12,
    trauma: 0.6,
  },

  // 砍樹：松樹與闊葉樹可以一刀兩段（石頭不行）
  trees: {
    cutMinLevel: 1, // 達到此等級才能砍樹
    cutRange: 24, // 只判定玩家周圍這個距離內的樹（公尺）
    maxPerStroke: 3, // 一筆劃最多砍倒幾棵（不佔怪物的連砍數）
    capColor: '#d9b47a', // 切口的木頭顏色
    maxCutOffset: 0.4, // 切割平面離樹幹中心最多多遠（公尺），確保切得到
    splitThreshold: 0.5, // 切面法線的垂直分量小於此值視為「直劈」：整棵縱向剖開往兩側倒
    fallAccel: 6, // 倒下的角加速度（弧度／秒²）
    maxFallAngle: 1.45, // 倒到幾乎平躺（弧度）
    fallBounce: 0.25, // 倒地時的反彈
    lifetime: 4.5, // 倒下的樹（含樹樁）存在多久（秒）
    fadeTime: 0.8,
    chipParticles: 10, // 切口噴出的木屑（煙塵粒子）
    landParticles: 22, // 倒地時揚起的煙塵
    hitStop: 0.04,
    trauma: 0.15,
  },

  dust: {
    maxParticles: 500,
    color: '#cdbb9a',
    size: 0.9, // 公尺
    lifetime: 1.4,
    riseSpeed: 1.2,
    spread: 1.6,
    drag: 1.8,
    cutParticlesPerBlock: 1, // 沿切口每塊方塊噴出幾顆
    maxCutParticles: 140,
    impactParticles: 40,
  },

  levelUpFx: {
    duration: 1.0, // 秒
    ringColor: '#ffe27a',
    ringMaxRadius: 5,
    beamColor: '#fff2b0',
    beamHeight: 6,
    beamRadius: 0.9,
  },

  slice: {
    lifetime: 1.3, // 兩半存在多久（秒）
    fadeTime: 0.5, // 最後多久開始淡出
    pushSpeed: 3.5, // 沿切面法線推開的速度
    upSpeed: 3.5,
    spinSpeed: 7, // 弧度／秒
    gravity: 20,
    bounce: 0.3,
    groundFriction: 0.6,
    capColor: '#8c1c1c', // 切口顏色
  },

  feedback: {
    hitStop: 0.07, // 命中停頓（秒）
    hitStopMax: 0.14, // 連砍時停頓累加的上限
    killTrauma: 0.35, // 擊殺造成的畫面震動量（0..1）
    hurtTrauma: 0.5,
    shakeMaxOffset: 0.35, // trauma=1 時的最大位移（公尺）
    shakeDecay: 2.2, // 每秒衰減的 trauma
  },

  camera: {
    // 固定方位的第三人稱鏡頭（相對玩家的位移）。
    // 俯角約 22°，畫面上緣可看到一點天空。
    offset: [0, 6.5, 12],
    lookAtHeight: 1.5,
    followSharpness: 8, // 越大跟得越緊
  },

  input: {
    // 觸控：只有按在搖桿上的手指控制移動，畫面其他地方都是斬擊／開槍
    joystick: {
      radius: 56, // 底座半徑（CSS px）
      knobRadius: 26,
      deadZone: 0.12, // 0..1
      restMargin: 36, // 搖桿底座距左下角的距離（CSS px）
      grabPadding: 24, // 按在底座外這麼多 px 內也算抓住搖桿（手指比較好按到）
    },
  },

  ui: {
    fpsUpdateInterval: 0.5, // 秒
  },
};
