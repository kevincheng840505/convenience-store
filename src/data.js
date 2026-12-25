// 遊戲資料表：商品、陳列設備、客群、地段、員工
// 所有名稱與角色都是原創。

// ---------- 客群 ----------
// sens：價格敏感度（越高越在意價錢）；patience：願意排隊幾分鐘；browse：會順便逛逛的機率
// hours：0 點到 23 點，每小時來店的相對比例
export const CUSTOMER_TYPES = {
  student: {
    name: '學生', color: '#4f8fe8', sens: 1.4, patience: 6, browse: 0.55, spend: 0.8,
    hours: [1,0,0,0,0,0,1,6,5,1,1,2,6,4,2,3,7,8,6,4,3,2,2,1],
    like: { soda: 3, tea: 2, chips: 3, choco: 2, noodle: 2, popsicle: 3, icecream: 2, comic: 3, magazine: 1, rice: 1.5, sandwich: 1, water: 1, hotdog: 2, egg: 1.5 },
  },
  office: {
    name: '上班族', color: '#5d6b7a', sens: 0.8, patience: 4, browse: 0.2, spend: 1.2,
    hours: [0,0,0,0,0,0,2,8,9,3,2,4,9,7,2,2,2,3,6,4,2,1,1,0],
    like: { coffee: 4, cancoffee: 2, rice: 3, sandwich: 3, bento: 3, tea: 2, water: 1.5, paper: 1.5, magazine: 1, egg: 1.5, energy: 1, dessert: 1, gum: 1.5 },
  },
  worker: {
    name: '工人', color: '#e8a33a', sens: 1.1, patience: 6, browse: 0.15, spend: 1.0,
    hours: [0,0,0,0,1,5,9,6,2,2,3,8,5,2,2,3,5,6,3,1,1,0,0,0],
    like: { energy: 4, water: 3, bento: 3, egg: 2, noodle: 2, tea: 2, cancoffee: 2, hotdog: 2, beer: 2, rice: 1, battery: 0.5 },
  },
  rich: {
    name: '高收入住戶', color: '#b05fc4', sens: 0.45, patience: 5, browse: 0.4, spend: 1.6,
    hours: [0,0,0,0,0,0,1,4,4,3,3,3,3,3,3,3,3,4,5,5,4,3,1,0],
    like: { milk: 3, cookie: 3, dessert: 3, coffee: 2, water: 2, magazine: 2, icecream: 2, sandwich: 1.5, tissue: 1, wine: 0 },
  },
  resident: {
    name: '一般住戶', color: '#5aa85a', sens: 1.2, patience: 7, browse: 0.35, spend: 1.0,
    hours: [0,0,0,0,0,1,3,5,4,4,4,4,4,3,3,3,4,5,6,6,4,3,2,1],
    like: { milk: 2.5, tissue: 3, paper: 2, battery: 1, tea: 1.5, noodle: 1.5, egg: 2, bento: 1.5, rice: 1, umbrella: 0.3, choco: 0.8, water: 1, toothbrush: 1.5 },
  },
  night: {
    name: '夜貓族', color: '#3a3f8f', sens: 1.0, patience: 7, browse: 0.5, spend: 1.0,
    hours: [7,6,4,3,2,1,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,6,7,8],
    like: { noodle: 3, beer: 3, chips: 2, hotdog: 2.5, icecream: 2, soda: 2, comic: 1.5, choco: 1, energy: 1.5, oden: 2 },
  },
  driver: {
    name: '過路司機', color: '#8a6a44', sens: 0.9, patience: 3, browse: 0.1, spend: 1.0,
    hours: [2,2,2,2,3,4,5,5,4,3,3,4,5,4,3,3,4,5,5,4,3,3,2,2],
    like: { coffee: 3, energy: 3, water: 3, cancoffee: 2, hotdog: 2, rice: 1.5, gum: 2, bento: 1, battery: 0.5 },
  },
};

// ---------- 商品 ----------
// cat：要放在哪種設備；impulse：路過時順手拿的傾向；perish：生鮮（會報廢）；dayEnd：熱食，打烊（隔天早上）全部報廢
export const PRODUCTS = [
  { id: 'water',     name: '礦泉水',     cat: 'cold',   cost: 9,  ref: 20,  impulse: 0.6, color: '#bfe6ff' },
  { id: 'tea',       name: '冰綠茶',     cat: 'cold',   cost: 12, ref: 25,  impulse: 0.8, color: '#8fd07a' },
  { id: 'soda',      name: '汽水',       cat: 'cold',   cost: 15, ref: 29,  impulse: 0.9, color: '#e85a4a' },
  { id: 'milk',      name: '鮮奶',       cat: 'cold',   cost: 52, ref: 79,  impulse: 0.2, color: '#ffffff', perish: true },
  { id: 'energy',    name: '能量飲',     cat: 'cold',   cost: 20, ref: 35,  impulse: 0.6, color: '#f2d43a' },
  { id: 'cancoffee', name: '罐裝咖啡',   cat: 'cold',   cost: 15, ref: 30,  impulse: 0.6, color: '#8a5a3a' },
  { id: 'beer',      name: '啤酒',       cat: 'cold',   cost: 30, ref: 49,  impulse: 0.5, color: '#f0b030' },
  { id: 'chips',     name: '洋芋片',     cat: 'shelf',  cost: 20, ref: 39,  impulse: 1.0, color: '#f5c542' },
  { id: 'choco',     name: '巧克力',     cat: 'shelf',  cost: 22, ref: 39,  impulse: 1.3, color: '#7a4a2a', impulseZone: true },
  { id: 'cookie',    name: '進口餅乾',   cat: 'shelf',  cost: 45, ref: 89,  impulse: 0.7, color: '#d9a46a' },
  { id: 'noodle',    name: '泡麵',       cat: 'shelf',  cost: 18, ref: 32,  impulse: 0.6, color: '#e8743a' },
  { id: 'gum',       name: '口香糖',     cat: 'shelf',  cost: 12, ref: 25,  impulse: 1.6, color: '#7ad0c8', impulseZone: true },
  { id: 'tissue',    name: '衛生紙',     cat: 'shelf',  cost: 70, ref: 109, impulse: 0.2, color: '#f0f0e8' },
  { id: 'battery',   name: '電池',       cat: 'shelf',  cost: 40, ref: 69,  impulse: 0.4, color: '#3a3a3a', impulseZone: true },
  { id: 'toothbrush',name: '牙刷',       cat: 'shelf',  cost: 25, ref: 45,  impulse: 0.3, color: '#5ab0f0' },
  { id: 'umbrella',  name: '雨傘',       cat: 'shelf',  cost: 70, ref: 129, impulse: 0.2, color: '#4a5ae8', impulseZone: true },
  { id: 'rice',      name: '飯糰',       cat: 'fresh',  cost: 18, ref: 32,  impulse: 0.7, color: '#f5f0e0', perish: true },
  { id: 'sandwich',  name: '三明治',     cat: 'fresh',  cost: 22, ref: 39,  impulse: 0.6, color: '#f0d890', perish: true },
  { id: 'bento',     name: '便當',       cat: 'fresh',  cost: 50, ref: 85,  impulse: 0.3, color: '#c0603a', perish: true },
  { id: 'dessert',   name: '甜點杯',     cat: 'fresh',  cost: 30, ref: 59,  impulse: 0.9, color: '#f0a0c0', perish: true },
  { id: 'popsicle',  name: '冰棒',       cat: 'frozen', cost: 8,  ref: 20,  impulse: 1.0, color: '#ff8ab0' },
  { id: 'icecream',  name: '杯裝冰淇淋', cat: 'frozen', cost: 28, ref: 55,  impulse: 0.8, color: '#fff0c0' },
  { id: 'egg',       name: '茶葉蛋',     cat: 'hot',    cost: 6,  ref: 13,  impulse: 1.0, color: '#8a5a2a', dayEnd: true },
  { id: 'hotdog',    name: '熱狗堡',     cat: 'hot',    cost: 18, ref: 35,  impulse: 0.9, color: '#d05a3a', dayEnd: true },
  { id: 'oden',      name: '關東煮',     cat: 'hot',    cost: 15, ref: 30,  impulse: 0.8, color: '#e8c070', dayEnd: true },
  { id: 'paper',     name: '報紙',       cat: 'book',   cost: 8,  ref: 15,  impulse: 0.3, color: '#dddddd' },
  { id: 'magazine',  name: '雜誌',       cat: 'book',   cost: 50, ref: 89,  impulse: 0.4, color: '#e05a8a' },
  { id: 'comic',     name: '漫畫週刊',   cat: 'book',   cost: 30, ref: 55,  impulse: 0.5, color: '#5a8ae0' },
  { id: 'coffee',    name: '現煮咖啡',   cat: 'coffee', cost: 12, ref: 45,  impulse: 0.7, color: '#6a3a1a' },
  // 季節商品：永久留在清單裡（存檔的售價／倉庫要齊全），只有當季能進貨、客人才會特地來買
  // season：哪幾個月是當季；fans：各客群特地來買的傾向（只有店裡有陳列時才會想買，不影響沒賣的店）
  { id: 'tangyuan',  name: '湯圓',       cat: 'frozen', cost: 45, ref: 79,  impulse: 0.4, color: '#fff4f4', season: [12, 1, 2],     fans: { resident: 2, rich: 1.5, student: 1, office: 0.5 } },
  { id: 'gingertea', name: '薑母茶',     cat: 'hot',    cost: 15, ref: 35,  impulse: 0.7, color: '#c8822a', dayEnd: true, season: [11, 12, 1, 2], fans: { worker: 2, driver: 1.5, resident: 1.5, night: 1, office: 1 } },
  { id: 'xmascake',  name: '聖誕蛋糕',   cat: 'fresh',  cost: 180, ref: 320, impulse: 0.3, color: '#e84a5a', perish: true, season: [12], fans: { rich: 2.5, office: 1.5, resident: 1.5, student: 1 } },
  { id: 'cocoa',     name: '熱可可',     cat: 'coffee', cost: 14, ref: 50,  impulse: 0.6, color: '#5a2e1a', season: [11, 12, 1, 2], fans: { student: 2, rich: 1.5, office: 1, night: 1 } },
  { id: 'luckybag',  name: '福袋',       cat: 'shelf',  cost: 300, ref: 499, impulse: 0.3, color: '#d42a2a', season: [1, 2],         fans: { student: 1.5, resident: 1.5, rich: 1, office: 1 } },
  { id: 'giftmini',  name: '交換禮物小物', cat: 'shelf', cost: 60, ref: 120, impulse: 0.8, color: '#3aa85a', impulseZone: true, season: [12], fans: { student: 2.5, office: 1.5, rich: 1 } },
  { id: 'sparkling', name: '氣泡飲',     cat: 'cold',   cost: 16, ref: 35,  impulse: 0.9, color: '#a8f0e8', season: [5, 6, 7, 8, 9, 1], fans: { student: 2, office: 1.5, night: 1.5, rich: 1 } },
  { id: 'latesnack', name: '宵夜組合',   cat: 'fresh',  cost: 55, ref: 99,  impulse: 0.4, color: '#e89a4a', perish: true, season: [6, 7, 8, 1],  fans: { night: 3, student: 1.5, worker: 1, driver: 1 } },
];
export const PROD = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
export const inSeason = (pid, month) => !PROD[pid].season || PROD[pid].season.includes(month);
export const SEASON_WANT = 0.05;      // 有陳列當季商品時，每位客人特地想買的機率 × fans
export const OFF_SEASON_BOOST = 0.15; // 過季還擺在架上的季節商品，順手買的機率打折

export const CAT_NAMES = { cold: '冷藏飲料', shelf: '常溫商品', fresh: '鮮食', frozen: '冰品', hot: '熱食', book: '書報', coffee: '咖啡' };

// ---------- 陳列設備 ----------
// w × d：佔幾格（面向前方時）；slots：可放幾種商品；tiers：每個欄位在第幾層（eye＝視線高度）
export const FIXTURES = {
  shelf:   { name: '雙層貨架',   w: 2, d: 1, cost: 12000, cats: ['shelf'],  slots: 4, cap: 30, tiers: ['eye', 'eye', 'low', 'low'], color: '#f4f7f6', h: 1.5 },
  fridge:  { name: '飲料冷藏櫃', w: 2, d: 1, cost: 38000, cats: ['cold'],   slots: 4, cap: 30, tiers: ['eye', 'eye', 'low', 'low'], color: '#cfe8f5', h: 1.9 },
  chiller: { name: '開放鮮食櫃', w: 2, d: 1, cost: 32000, cats: ['fresh'],  slots: 3, cap: 16, tiers: ['eye', 'eye', 'eye'], color: '#e6f2ea', h: 1.4 },
  freezer: { name: '臥式冰櫃',   w: 2, d: 1, cost: 26000, cats: ['frozen'], slots: 2, cap: 24, tiers: ['low', 'low'], color: '#dfefff', h: 0.9 },
  hot:     { name: '熱食台',     w: 1, d: 1, cost: 22000, cats: ['hot'],    slots: 2, cap: 30, tiers: ['eye', 'eye'], color: '#eef1f0', h: 1.1, needCounter: true },
  rack:    { name: '書報架',     w: 1, d: 1, cost: 6000,  cats: ['book'],   slots: 3, cap: 15, tiers: ['eye', 'eye', 'low'], color: '#e3e8ea', h: 1.5 },
  coffee:  { name: '咖啡機',     w: 1, d: 1, cost: 45000, cats: ['coffee'], slots: 1, cap: 200, tiers: ['eye'], color: '#5a4a44', h: 1.3, needCounter: true },
  counter: { name: '收銀櫃台',   w: 2, d: 1, cost: 20000, cats: [], slots: 0, cap: 0, tiers: [], color: '#eef1f0', h: 1.0, isCounter: true },
  // 服務設施（第 3 階段）：不放商品，帶來額外客人（見 SERVICES）。fixed＝廠商合約設備，只能移動、不能賣掉，套用建議配置也不會被拆
  atm:     { name: 'ATM 提款機', w: 1, d: 1, cost: 15000, cats: [], slots: 0, cap: 0, tiers: [], color: '#2f6db5', h: 1.7, service: true, fixed: true },
  parcel:  { name: '包裹櫃',     w: 2, d: 1, cost: 18000, cats: [], slots: 0, cap: 0, tiers: [], color: '#e0a030', h: 1.9, service: true, fixed: true },
  seats:   { name: '座位區',     w: 2, d: 1, cost: 16000, cats: [], slots: 0, cap: 0, tiers: [], color: '#ffd91f', h: 1.0, service: true },
  copier:  { name: '多功能事務機', w: 1, d: 1, cost: 24000, cats: [], slots: 0, cap: 0, tiers: [], color: '#e8e8e8', h: 1.2, service: true },
};
export const TIER_MULT = { eye: 1.25, low: 0.8 };
// 服務設施的效果：traffic＝全部客群多來的比例；byType＝某些客群再多來的比例（多來的人會走去用設施，順路可能順手買）
// rep＝每週口碑。每家店每種一台；同一客群的加成合計有上限 SERVICE_RULES.cap（保守，balance harness 量過）
export const SERVICES = {
  atm:    { traffic: 0.01, byType: { resident: 0.02, rich: 0.02, driver: 0.02, worker: 0.01 }, desc: '領錢順便買東西：住戶、司機、高收入住戶多來一點' },
  parcel: { traffic: 0.005, byType: { resident: 0.03, student: 0.02, office: 0.02 }, desc: '取寄包裹：住戶、學生、上班族多來一點' },
  seats:  { traffic: 0, byType: { student: 0.03, office: 0.02, night: 0.03 }, rep: 0.05, desc: '坐下來吃：學生、夜貓族多來，口碑每週 +0.05' },
  copier: { traffic: 0, byType: { student: 0.03, office: 0.03 }, desc: '影印、繳費、列印：學生和上班族多來一點' },
};
export const SERVICE_RULES = { cap: 0.06, repCap: 0.1 };

// ---------- 地段 ----------
export const DISTRICTS = {
  site:     { name: '工地旁',     icon: '🏗️', color: '#d8a84a', traffic: [420, 620], rentPer: 55, size: [10, 7], mix: { worker: 0.55, driver: 0.15, office: 0.1, resident: 0.2 },
              desc: '工人一大早就來買能量飲和便當，價錢普通就好，重點是快。' },
  school:   { name: '學區',       icon: '🏫', color: '#6fae5a', traffic: [520, 760], rentPer: 62, size: [9, 7],  mix: { student: 0.55, resident: 0.25, office: 0.08, night: 0.12 },
              desc: '上學前和放學後兩波學生潮，零食、汽水、冰品、漫畫最好賣，對價錢很敏感。' },
  office:   { name: '商辦區',     icon: '🏢', color: '#7a8aa8', traffic: [650, 950], rentPer: 80, size: [9, 6],  mix: { office: 0.65, rich: 0.08, night: 0.1, resident: 0.17 },
              desc: '早餐和午餐時段大排長龍，上班族沒耐心排隊，咖啡和鮮食是主力。' },
  luxury:   { name: '高級住宅區', icon: '🏡', color: '#b88ad0', traffic: [300, 430], rentPer: 90, size: [10, 8], mix: { rich: 0.55, resident: 0.3, office: 0.15 },
              desc: '人不多但很捨得花，進口餅乾、鮮奶、甜點賣得好，比較在意服務。' },
  housing:  { name: '一般住宅區', icon: '🏘️', color: '#8ac07a', traffic: [450, 650], rentPer: 58, size: [10, 7], mix: { resident: 0.5, student: 0.18, night: 0.16, office: 0.16 },
              desc: '什麼都賣一點的社區店，日用品和鮮奶是基本盤。' },
  suburb:   { name: '郊區公路旁', icon: '🛣️', color: '#a8b870', traffic: [400, 540], rentPer: 30, size: [12, 8], mix: { driver: 0.5, worker: 0.2, resident: 0.3 },
              desc: '租金便宜、店面大，過路司機要的是咖啡、能量飲和停車方便。' },
  station:  { name: '車站夜市',   icon: '🏮', color: '#e07a5a', traffic: [700, 1000], rentPer: 85, size: [8, 6],  mix: { night: 0.38, student: 0.22, office: 0.22, resident: 0.18 },
              desc: '人潮整天不斷，晚上更熱鬧，店面小但寸土寸金。' },
};

// ---------- 城市地圖配置 ----------
// 8 × 6 的城市；字母代表地段種類
export const CITY_MAP = [
  'SSSHHLLL',
  'SSSHHLLL',
  'WWOOOHHH',
  'WWOOTTHH',
  'WWHHTTSS',
  'UUUUUUSS',
];
export const CITY_KEY = { S: 'school', H: 'housing', L: 'luxury', W: 'site', O: 'office', T: 'station', U: 'suburb' };
export const STREETS = ['杏林路', '青田街', '中興路', '和平東路', '民生街', '環河快速道路'];

// ---------- 員工 ----------
export const SURNAMES = '陳林黃張李王吳劉蔡楊許鄭謝洪郭邱曾廖賴周徐蘇葉莊呂';
export const GIVEN = ['小美', '阿明', '志豪', '雅婷', '家豪', '怡君', '俊傑', '佳穎', '冠宇', '詩涵', '阿國', '小芬', '建宏', '淑芬', '宗翰', '欣怡', '阿德', '小玲', '承恩', '宜蓁', '柏翰', '思妤', '品妍', '育誠', '阿珠', '金水', '美玉', '文雄'];
export const TRAITS = {
  owl:    { name: '夜貓子',   desc: '大夜班不會累，心情也不受影響' },
  smile:  { name: '笑容滿分', desc: '客人滿意度加成' },
  quick:  { name: '手腳俐落', desc: '補貨速度加倍' },
  late:   { name: '常遲到',   desc: '偶爾會晚一個小時才到' },
  loyal:  { name: '死忠派',   desc: '心情掉得比較慢，不太會被挖角' },
  picky:  { name: '愛比較',   desc: '很在意薪水有沒有比別人高' },
  student:{ name: '工讀生',   desc: '要求時薪低，但不能排大夜班' },
};
export const SHIFTS = [
  { name: '早班', from: 6, to: 14 },
  { name: '中班', from: 14, to: 22 },
  { name: '大夜', from: 22, to: 30 },
];
export const MIN_WAGE = 196; // 基本時薪

// ---------- 員工生涯（第 3 階段） ----------
// 專長＝最高的能力（同分照這個順序）；年資＝有排班的週數
export const SPECIALTIES = {
  spd:  { name: '收銀快手', desc: '速度最高：結帳快，排隊的人少' },
  fri:  { name: '親切招牌', desc: '親和最高：客人比較有耐心，口碑加分' },
  care: { name: '補貨達人', desc: '細心最高：補貨快，比較少缺貨' },
  sta:  { name: '鐵人',     desc: '體力最高：連班、大夜比較撐得住' },
};
export const SENIORITY = [
  { weeks: 0, name: '新人' }, { weeks: 4, name: '正職' }, { weeks: 12, name: '資深' }, { weeks: 24, name: '老鳥' }, { weeks: 48, name: '元老' },
];
// 稀有度＝四項能力總和＋個性分（好個性 +1、壞個性 -1）；純粹看數值，沒有抽卡、沒有付費
export const TRAIT_SCORE = { owl: 1, smile: 1, quick: 1, loyal: 1, late: -1, picky: -1, student: 0 };
export const RARITY = [
  { id: 'common', name: '普通', min: 0,  color: '#8a8a8a' },
  { id: 'rare',   name: '優秀', min: 13, color: '#2f7fd0' },
  { id: 'legend', name: '傳奇', min: 17, color: '#d08a1a' },
];
// 徵才：普通刊登＝便宜、人多、品質普通；金牌獵才＝貴、人少、品質好（q：能力加成等級）
export const JOB_ADS = {
  normal: { name: '普通刊登', cost: 8000,  n: 4, desc: '4 位應徵者，偶爾有不錯的人' },
  gold:   { name: '金牌獵才', cost: 40000, n: 2, desc: '2 位應徵者，能力明顯比較好，期望薪資也高' },
};
// 店長：條件與加成（保守）
export const MANAGER_RULES = { weeks: 12, level: 3, mood: 50, rep: 0.3, teamMood: 0.5, expect: 25 };
export const RETIRE_WEEKS = 48; // 年資滿一年可以光榮退休，進名人堂
export const HALL_MAX = 50;

// ---------- 天氣與季節 ----------
export const WEATHER = {
  sun:     { name: '晴天', icon: '☀️', traffic: 1.0 },
  cloud:   { name: '多雲', icon: '⛅', traffic: 1.0 },
  rain:    { name: '下雨', icon: '🌧️', traffic: 0.85, boost: { umbrella: 12, noodle: 1.4, oden: 1.5 } },
  hot:     { name: '大熱天', icon: '🥵', traffic: 0.95, boost: { water: 2, tea: 1.6, soda: 1.6, popsicle: 2.5, icecream: 2, beer: 1.5 } },
  cold:    { name: '寒流', icon: '🥶', traffic: 0.9, boost: { oden: 2.5, egg: 1.8, noodle: 1.8, coffee: 1.4, popsicle: 0.3, icecream: 0.4 } },
  typhoon: { name: '颱風', icon: '🌀', traffic: 0.55, boost: { noodle: 4, battery: 6, water: 3, umbrella: 5 } },
};
// 節慶：m＝遊戲內月份、w＝第幾週（數字或陣列，週次精確觸發）；同一週可以有好幾個節慶，加成相乘
// coin：活動期間額外出的季節任務給哪種代幣（snow 雪花幣／lucky 福袋券），沒有就不出季節任務
// 原本的「聖誕跨年」拆成冬至（12 月第 3 週）、聖誕（12 月第 4 週）、跨年（1 月第 1 週）
export const FESTIVALS = [
  { id: 'newyear',   m: 1,  w: 1, name: '跨年',       icon: '🎆', traffic: 1.15, coin: 'lucky', boost: { luckybag: 3, sparkling: 2, latesnack: 2, beer: 1.5, chips: 1.3 } },
  { id: 'cny',       m: 2,  w: 1, name: '春節',       icon: '🧧', traffic: 0.85, coin: 'lucky', boost: { chips: 2, cookie: 2.5, beer: 2, soda: 1.6, luckybag: 3, tangyuan: 1.5 } },
  { id: 'valentine', m: 2,  w: 2, name: '情人節',     icon: '💝', boost: { choco: 5, dessert: 2, icecream: 1.5, cocoa: 1.5 } },
  { id: 'lantern',   m: 2,  w: 3, name: '元宵節',     icon: '🏮', coin: 'lucky', boost: { tangyuan: 3 } },
  { id: 'kids',      m: 4,  w: 1, name: '兒童節連假', icon: '🎈', boost: { chips: 1.8, popsicle: 1.5, soda: 1.4 } },
  { id: 'finals',    m: 6,  w: 4, name: '期末考週',   icon: '📚', boost: { coffee: 1.8, energy: 2, noodle: 1.5, latesnack: 2 } },
  { id: 'moon',      m: 9,  w: 3, name: '中秋烤肉',   icon: '🥮', boost: { beer: 3, soda: 2.5, tea: 2, tissue: 2, chips: 1.5, sparkling: 1.5 } },
  { id: 'dongzhi',   m: 12, w: 3, name: '冬至',       icon: '🥣', coin: 'snow', boost: { tangyuan: 3, gingertea: 2, oden: 1.2 } },
  { id: 'xmas',      m: 12, w: 4, name: '聖誕節',     icon: '🎄', traffic: 1.15, coin: 'snow', boost: { xmascake: 3, cocoa: 2, giftmini: 3, choco: 1.6, dessert: 1.6, coffee: 1.2 } },
];
export const COINS = { snow: { name: '雪花幣', icon: '❄️' }, lucky: { name: '福袋券', icon: '🧧' } };

export const DIFFICULTY = {
  monkey: { name: '新手', cash: 1500000, rivalStart: 1, rivalMax: 3, rivalCash: 300000 },
  mom:    { name: '普通', cash: 1100000, rivalStart: 2, rivalMax: 6, rivalCash: 800000 },
  doctor: { name: '困難', cash: 800000,  rivalStart: 3, rivalMax: 10, rivalCash: 1500000 },
};

export const RIVAL_NAME = '大鯨超商';
// 跟對手過招：都是熱鬧的小手段。hit＝對手吸引力打折幾週、rep＝對手口碑增減、risk＝出糗的機率（自己附近的店口碑 -3）
export const RIVAL_MOVES = {
  taste:  { name: '門口試吃大會', icon: '🍢', cost: 8000, hit: 2, desc: '把客人香過來，兩週內它比較沒人去' },
  mascot: { name: '吉祥物踩街', icon: '🎭', cost: 15000, rep: -14, risk: 0.2, desc: '搶走風采，它的口碑大跌；小心跌倒出糗' },
  poach:  { name: '挖角它的店員', icon: '🤝', cost: 25000, rep: -6, fail: 0.35, desc: '成功的話，一位好手會來應徵' },
};
export const RIVAL_RULES = { hitK: 0.65, storeWait: 3, fightBack: 0.4, close: 3 }; // hitK＝被搶客時的吸引力；同一家店隔幾週才能再出招；對手回擊機率；連幾個月生意差就關門
export const OPEN_COST = 250000; // 裝潢費

// ---------- 任務（第 1 階段留存） ----------
// metric：用每週結算的哪個數字（都已換算成整週）；kind：sum＝累積到目標、peak＝最高達到目標、cap＝整段期間不能超過目標
// base：沒有上週數據時，每家店一週的預估值；pay：主要獎勵（cash 現金／rep 全店口碑）；param：要額外指定客群或分類
// need：要有陳列這個商品才會出這個任務
export const QUEST_TEMPLATES = {
  coffee:   { name: '咖啡飄香', text: '賣出 {n} 杯現煮咖啡',   metric: 'coffee', kind: 'sum',  base: 400,    pay: 'cash', need: 'coffee' },
  revenue:  { name: '業績衝刺', text: '營業額達到 ${n}',       metric: 'rev',    kind: 'sum',  base: 250000, pay: 'cash', money: true },
  items:    { name: '貨如輪轉', text: '總共賣出 {n} 件商品',   metric: 'items',  kind: 'sum',  base: 6500,   pay: 'cash' },
  served:   { name: '收銀不停', text: '結帳 {n} 位客人',       metric: 'served', kind: 'sum',  base: 3300,   pay: 'cash' },
  happy:    { name: '笑容服務', text: '讓 {n} 位客人很滿意',   metric: 'happy',  kind: 'sum',  base: 2400,   pay: 'rep' },
  stockout: { name: '貨架不空', text: '缺貨不超過 {n} 次',     metric: 'outN',   kind: 'cap',  base: 400,    pay: 'rep' },
  rep:      { name: '口碑相傳', text: '任一家店口碑維持在 {n} 以上', metric: 'maxRep', kind: 'peak', base: 55, pay: 'rep' },
  crowd:    { name: '熟客經營', text: '接待 {n} 位{p}',        metric: 'byType', kind: 'sum',  base: 1200,   pay: 'cash', param: 'type' },
  category: { name: '主打分類', text: '賣出 {n} 件{p}',        metric: 'byCat',  kind: 'sum',  base: 1500,   pay: 'cash', param: 'cat' },
  // 只在節慶期間出（event: true，一般週任務不會抽到）；獎勵是季節代幣
  fest:     { name: '節慶限定', text: '賣出 {n} 件{p}',        metric: 'byProd', kind: 'sum',  base: 120,    pay: 'coin', param: 'prod', event: true },
  festcrowd:{ name: '節慶人潮', text: '節慶週結帳 {n} 位客人', metric: 'served', kind: 'sum',  base: 3000,   pay: 'coin', event: true },
};
export const QUEST_RULES = {
  weekN: 3,             // 每週幾個週任務
  weekCash: 0.015,      // 週任務現金＝預估週營收 × 這個比例
  monthCash: 0.025,     // 月任務現金＝預估月營收 × 這個比例
  weekRep: 1, monthRep: 3,
  weekDecor: 5, monthDecor: 20,
  eventCoins: { fest: 4, festcrowd: 3 }, // 季節任務給幾枚代幣
  minCash: 1000,
  logMax: 20,
};

// ---------- 圖鑑：分類全部賣過就拿到稱號 ----------
export const CAT_TITLES = { cold: '冷飲達人', shelf: '雜貨百事通', fresh: '鮮食職人', frozen: '冰品控', hot: '熱食守護者', book: '書報攤主', coffee: '咖啡師' };

// ---------- 成就 ----------
// stat：比較 achStats() 算出的哪個數字；goal：達到多少；bp：品牌點數；title：拿到的稱號
export const ACHIEVEMENTS = [
  { id: 'branch',   name: '開枝散葉', desc: '開第一間分店',           stat: 'maxStores',    goal: 2,        bp: 10, title: '連鎖新秀' },
  { id: 'profit',   name: '開始賺錢', desc: '有一個月獲利',           stat: 'profitMonths', goal: 1,        bp: 5,  title: '小老闆' },
  { id: 'rep90',    name: '人氣名店', desc: '任一家店口碑達到 90',    stat: 'maxRep',       goal: 90,       bp: 10, title: '巷口名人' },
  { id: 'noout',    name: '貨源充足', desc: '有一週完全沒缺貨',       stat: 'noOutWeeks',   goal: 1,        bp: 5,  title: '補貨達人' },
  { id: 'rivalko',  name: '趕走大鯨', desc: '讓一家對手店關門',       stat: 'rivalsClosed', goal: 1,        bp: 15, title: '捕鯨人' },
  { id: 'year1',    name: '週年慶',   desc: '經營滿 12 個月',         stat: 'months',       goal: 12,       bp: 20, title: '老字號' },
  { id: 'chain3',   name: '三店鼎立', desc: '同時擁有 3 家店',        stat: 'maxStores',    goal: 3,        bp: 15, title: '區域霸主' },
  { id: 'chain6',   name: '巷口便利王', desc: '同時擁有 6 家店',      stat: 'maxStores',    goal: 6,        bp: 30, title: '便利王' },
  { id: 'rev10m',   name: '千萬營收', desc: '累計營收 1,000 萬',      stat: 'rev',          goal: 10000000, bp: 15, title: '千萬店長' },
  { id: 'quest10',  name: '使命必達', desc: '完成 10 個任務',         stat: 'questsDone',   goal: 10,       bp: 10, title: '任務達人' },
  { id: 'collect',  name: '商品百科', desc: '7 個分類的商品全部賣過', stat: 'catsDone',     goal: 7,        bp: 25, title: '圖鑑大師' },
];

// ---------- 每日簽到（真實日期，獨立存在 meta 存檔） ----------
// event：在遊戲裡做什麼會算進度；只給裝飾點，沒有現金、沒有離線收益
export const DAILY_TASKS = [
  { id: 'run1',   name: '營業 1 週',         event: 'week',  goal: 1, decor: 3 },
  { id: 'run3',   name: '營業 3 週',         event: 'week',  goal: 3, decor: 6 },
  { id: 'buy',    name: '進一次貨',          event: 'buy',   goal: 1, decor: 3 },
  { id: 'price',  name: '調整一次售價',      event: 'price', goal: 1, decor: 3 },
  { id: 'staff',  name: '排班或調整員工',    event: 'staff', goal: 1, decor: 3 },
  { id: 'quests', name: '打開任務分頁',      event: 'tab:quest', goal: 1, decor: 2 },
  { id: 'book',   name: '翻翻圖鑑',          event: 'tab:book',  goal: 1, decor: 2 },
];
export const DAILY_RULES = { tasks: 3, checkIn: 5, streakBonus: 1, streakCap: 7 }; // 簽到 5 點＋連續天數 ×1（最多 +7）

// ---------- 裝飾（第 2 階段）：獨立放在 st.decor[]，不佔陳列格 ----------
// pts：用裝飾點買；coin：也可以用季節代幣兌換（{ snow: n } 或 { lucky: n }）
// rep：每週口碑 +；traffic：人流加成。每家店最多 DECOR_RULES.max 件，加成有上限，活動結束照樣保留
export const DECOR = {
  plant:    { name: '門口盆栽', icon: '🪴', pts: 15, rep: 0.03, traffic: 0.005 },
  cat:      { name: '招財貓',   icon: '🐱', pts: 40, rep: 0.05, traffic: 0.01 },
  xmastree: { name: '聖誕樹',   icon: '🎄', pts: 40, coin: { snow: 6 }, rep: 0.05, traffic: 0.01, season: 'winter' },
  lights:   { name: '燈串',     icon: '✨', pts: 25, coin: { snow: 4 }, rep: 0.03, traffic: 0.01, season: 'winter' },
  snowman:  { name: '雪人',     icon: '⛄', pts: 30, coin: { snow: 5 }, rep: 0.04, traffic: 0.005, season: 'winter' },
  couplet:  { name: '春聯',     icon: '🧧', pts: 25, coin: { lucky: 4 }, rep: 0.04, traffic: 0.005, season: 'cny' },
  lantern:  { name: '燈籠',     icon: '🏮', pts: 35, coin: { lucky: 5 }, rep: 0.04, traffic: 0.01, season: 'cny' },
};
export const DECOR_RULES = { max: 4, repCap: 0.12, trafficCap: 0.03 };
// 招牌色、制服色：只有外觀。lv＝品牌等級到了就免費解鎖；coin＝用季節代幣兌換；pts＝用裝飾點買
export const SIGN_COLORS = {
  green:  { name: '經典綠', main: '#3f8f4a', accent: '#f0731f', lv: 1 },
  orange: { name: '活力橘', main: '#e0701f', accent: '#3f8f4a', lv: 2 },
  teal:   { name: '湖水青', main: '#1f8f8a', accent: '#f2c12e', lv: 3 },
  wine:   { name: '酒紅',   main: '#9a2f45', accent: '#f2c12e', lv: 5 },
  navy:   { name: '午夜藍', main: '#27407a', accent: '#f0731f', lv: 7 },
  gold:   { name: '金字招牌', main: '#b8862a', accent: '#5a2a14', lv: 9 },
  xmas:   { name: '聖誕紅', main: '#c8283a', accent: '#2f8f4a', coin: { snow: 8 } },
  newyear:{ name: '新春金紅', main: '#d42a2a', accent: '#f2c12e', coin: { lucky: 8 } },
};
export const UNIFORMS = {
  green:  { name: '經典綠', color: '#3f8f4a', lv: 1 },
  orange: { name: '活力橘', color: '#e0701f', lv: 2 },
  navy:   { name: '海軍藍', color: '#27407a', lv: 4 },
  xmas:   { name: '聖誕紅', color: '#c8283a', coin: { snow: 6 } },
  newyear:{ name: '新春紅', color: '#d42a2a', coin: { lucky: 6 } },
  mint:   { name: '薄荷綠', color: '#5ac8a8', pts: 30 },
};

// ---------- 等級（由累計數字推算，不另外存） ----------
// 店面經驗＝累計營收 / 5 萬＋經營週數＋口碑超過 50 的部分 ×0.5；品牌經驗＝成就點數＋最多店數 ×10＋累計營收 / 50 萬
export const STORE_LEVELS = [
  { xp: 0,   title: '巷口小店' }, { xp: 40,  title: '街坊熟店' }, { xp: 120, title: '人氣好店' },
  { xp: 260, title: '區域名店' }, { xp: 480, title: '地標旗艦' }, { xp: 800, title: '傳奇老店' },
];
export const BRAND_LEVELS = [
  { xp: 0,   title: '巷口新手' },   { xp: 15,  title: '社區好鄰居' }, { xp: 40,  title: '街區連鎖' },
  { xp: 80,  title: '城市品牌' },   { xp: 140, title: '雙城連鎖' },   { xp: 220, title: '北中南通吃' },
  { xp: 330, title: '六都名牌' },   { xp: 480, title: '國民超商' },   { xp: 680, title: '便利帝國' }, { xp: 950, title: '全台便利王' },
];
// 人流加成（保守）：店面每升一級 +0.5%（最多 +2%），品牌每升一級 +0.25%（最多 +1%）。
// 用 balance harness 量過：+1%／級會讓 steady 機器人 12 個月破產率從 67% 掉到 27%，所以壓到這個幅度
export const LEVEL_BONUS = { store: 0.0025, storeCap: 0.01, brand: 0, brandCap: 0 };

// ---------- 地段稱號（第 3 階段）：同一種地段的店數與市佔（全台已解鎖城市，我的店／（我的＋大鯨）） ----------
// tier 1：至少 2 家、市佔 ≥ 50%；tier 2：至少 4 家、市佔 ≥ 70%（稱號前面加「全台」）。拿到就保留，給品牌點數
export const DISTRICT_TITLES = { school: '學區王', station: '夜市王', office: '商辦王', site: '工地王', luxury: '豪宅區王', housing: '社區王', suburb: '公路王' };
export const DISTRICT_TITLE_RULES = [null, { stores: 2, share: 0.5, bp: 5, prefix: '' }, { stores: 4, share: 0.7, bp: 10, prefix: '全台' }];
// 對手撐不下去關門後，舊店面可以「收購接手」：含整套設備、留下部分老客人的口碑；幾週內有效
export const BUYOUT_RULES = { weeks: 8, extra: 150000, rep: 62, max: 10 };

// ---------- 集章冊（第 3 階段）：7 種客群＋7 種地段，各 3 章 ----------
// 客群：累計接待人數（換算成整週）；地段：在這種地段經營的「店×週」數
export const STAMP_RULES = {
  type: [1000, 10000, 50000],
  site: [1, 8, 24],
  // 每個格子至少 1 章＝集滿；全部 3 章＝大師。各給一次稱號與品牌點數
  rewards: [{ min: 1, title: '集章達人', bp: 10 }, { min: 3, title: '集章大師', bp: 25 }],
};

// ---------- 每週挑戰（第 3 階段）：照真實週次，同一週每個人拿到同一個 seed、同一塊地 ----------
// 獨立的一局（不碰主存檔），玩 weeks 週，成績記在本地排行榜（另一個 localStorage key），只給裝飾點
// tiers：銅／銀／金的門檻，是「這塊地每日人潮」的倍數（rev 是錢、served 是人數，rep 直接是分數）。
// 校準：104 個週次 × 照預設配置、每週一鍵補貨不做調整 → 營收 中位數 484／p90 708／最高 854 倍；結帳 6.2／7.4／8.0 倍；口碑 69／75／79。
// 銅＝放著不管大約一半拿得到、銀＝要稍微調整、金＝比放著不管的最好成績還高
export const CHALLENGE_GOALS = {
  rev:    { name: '單週營收王', text: '單週營業額越高越好', unit: '$', tiers: [480, 650, 820] },
  served: { name: '來客破表',   text: '單週結帳人數越多越好', unit: '人', tiers: [6.2, 7.2, 8.1] },
  rep:    { name: '口碑衝刺',   text: '最後一週店面口碑越高越好', unit: '分', tiers: [68, 75, 80] },
};
export const CHALLENGE_RULES = { weeks: 4, rewards: [5, 10, 20], boardMax: 10, keepWeeks: 12 };

// ---------- 新手教學（第 3 階段）：阿福伯一步一步帶，可以跳過；每步給一點裝飾點 ----------
export const TUTORIAL = [
  { id: 'open',    title: '開店',   line: '這是真實的台北街道。拖曳、縮放找地方，點一條街邊的位置，看看阿福伯的評價，然後按「在這裡開總店」。', reward: 3 },
  { id: 'fixture', title: '擺設備', line: '用工具列放收銀櫃台和貨架，熱食台、咖啡機要貼著櫃台。懶得擺就按「幫我擺好」，之後都能再改。', reward: 3 },
  { id: 'staff',   title: '排班',   line: '到「員工」分頁錄取幾個人，早班、中班、大夜每一班都至少排一個。也可以按「幫我排班」。', reward: 3 },
  { id: 'stock',   title: '進貨',   line: '倉庫有貨才能上架。到「進貨」按「🚚 一鍵補貨」，或是按「幫我進貨」。', reward: 3 },
  { id: 'run',     title: '營業',   line: '準備好了！按下方「▶ 開始營業」，看客人進來買東西。', reward: 3 },
  { id: 'report',  title: '看報表', line: '營業完打開「報表」，看看客人反應、缺貨、排隊的情形。', reward: 3 },
  { id: 'price',   title: '調價',   line: '最後到「價格」調一個商品的售價。便宜客人多、貴一點毛利高，自己拿捏。', reward: 3 },
];
export const TUTORIAL_DONE_REWARD = 10;

// ---------- 裝飾商店兌換（第 3 階段）：季節代幣換裝飾點（只能用來買外觀；沒有任何付費） ----------
export const COIN_EXCHANGE = { snow: 3, lucky: 3 }; // 1 枚換幾點裝飾點

// ---------- 宣傳活動（promo.js）：stores＝要有幾家店才能辦；cost＝每家店的費用（flat＝整個連鎖一筆） ----------
// traffic＝人流加成、byType＝客群加成、boost＝商品想買倍率、price＝結帳價打幾折、rep＝口碑
export const PROMOS = {
  flyer:  { name: '發傳單',       icon: '📄', stores: 1, cost: 4000,  traffic: 0.12, desc: '附近的人都收到，來客多一成多' },
  sale:   { name: '全店九五折',   icon: '🏷️', stores: 1, cost: 1500,  traffic: 0.18, price: 0.95, rep: 1.2, desc: '賺得少一點，換人潮和口碑' },
  coffee: { name: '咖啡第二杯半價', icon: '☕', stores: 2, cost: 5000,  traffic: 0.06, byType: { office: 0.25 }, boost: { coffee: 1.8, sandwich: 1.3, dessert: 1.4 }, desc: '上班族變多，咖啡和點心賣得好' },
  points: { name: '集點換公仔',   icon: '🧸', stores: 3, cost: 5000,  traffic: 0.14, byType: { student: 0.2 }, rep: 1.5, desc: '學生愛收集，口碑也會變好' },
  night:  { name: '宵夜祭',       icon: '🌙', stores: 4, cost: 6000,  traffic: 0.14, boost: { oden: 1.6, noodle: 1.6, beer: 1.6, hotdog: 1.4 }, desc: '關東煮、泡麵、啤酒大賣' },
  tv:     { name: '電視廣告',     icon: '📺', stores: 5, cost: 50000, flat: true, traffic: 0.28, rep: 1, desc: '整個連鎖一起紅，來客多快三成' },
};
export const PROMO_RULES = { tired: 3, tiredK: 0.5 }; // 三週內重複辦同一檔，效果剩一半
