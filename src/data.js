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
];
export const PROD = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));

export const CAT_NAMES = { cold: '冷藏飲料', shelf: '常溫商品', fresh: '鮮食', frozen: '冰品', hot: '熱食', book: '書報', coffee: '咖啡' };

// ---------- 陳列設備 ----------
// w × d：佔幾格（面向前方時）；slots：可放幾種商品；tiers：每個欄位在第幾層（eye＝視線高度）
export const FIXTURES = {
  shelf:   { name: '雙層貨架',   w: 2, d: 1, cost: 12000, cats: ['shelf'],  slots: 4, cap: 30, tiers: ['eye', 'eye', 'low', 'low'], color: '#e8d2a8', h: 1.5 },
  fridge:  { name: '飲料冷藏櫃', w: 2, d: 1, cost: 38000, cats: ['cold'],   slots: 4, cap: 30, tiers: ['eye', 'eye', 'low', 'low'], color: '#cfe8f5', h: 1.9 },
  chiller: { name: '開放鮮食櫃', w: 2, d: 1, cost: 32000, cats: ['fresh'],  slots: 3, cap: 16, tiers: ['eye', 'eye', 'eye'], color: '#e6f2ea', h: 1.4 },
  freezer: { name: '臥式冰櫃',   w: 2, d: 1, cost: 26000, cats: ['frozen'], slots: 2, cap: 24, tiers: ['low', 'low'], color: '#dfefff', h: 0.9 },
  hot:     { name: '熱食台',     w: 1, d: 1, cost: 22000, cats: ['hot'],    slots: 2, cap: 30, tiers: ['eye', 'eye'], color: '#f2c9a0', h: 1.1, needCounter: true },
  rack:    { name: '書報架',     w: 1, d: 1, cost: 6000,  cats: ['book'],   slots: 3, cap: 15, tiers: ['eye', 'eye', 'low'], color: '#d8c4e8', h: 1.5 },
  coffee:  { name: '咖啡機',     w: 1, d: 1, cost: 45000, cats: ['coffee'], slots: 1, cap: 200, tiers: ['eye'], color: '#5a4a44', h: 1.3, needCounter: true },
  counter: { name: '收銀櫃台',   w: 2, d: 1, cost: 20000, cats: [], slots: 0, cap: 0, tiers: [], color: '#c08850', h: 1.0, isCounter: true },
};
export const TIER_MULT = { eye: 1.25, low: 0.8 };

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

// ---------- 天氣與季節 ----------
export const WEATHER = {
  sun:     { name: '晴天', icon: '☀️', traffic: 1.0 },
  cloud:   { name: '多雲', icon: '⛅', traffic: 1.0 },
  rain:    { name: '下雨', icon: '🌧️', traffic: 0.85, boost: { umbrella: 12, noodle: 1.4, oden: 1.5 } },
  hot:     { name: '大熱天', icon: '🥵', traffic: 0.95, boost: { water: 2, tea: 1.6, soda: 1.6, popsicle: 2.5, icecream: 2, beer: 1.5 } },
  cold:    { name: '寒流', icon: '🥶', traffic: 0.9, boost: { oden: 2.5, egg: 1.8, noodle: 1.8, coffee: 1.4, popsicle: 0.3, icecream: 0.4 } },
  typhoon: { name: '颱風', icon: '🌀', traffic: 0.55, boost: { noodle: 4, battery: 6, water: 3, umbrella: 5 } },
};
export const FESTIVALS = [
  { m: 1, w: 1, name: '元旦連假', traffic: 1.15 },
  { m: 2, w: 1, name: '春節', traffic: 0.85, boost: { chips: 2, cookie: 2.5, beer: 2, soda: 1.6 } },
  { m: 2, w: 2, name: '情人節', boost: { choco: 5, dessert: 2, icecream: 1.5 } },
  { m: 4, w: 1, name: '兒童節連假', boost: { chips: 1.8, popsicle: 1.5, soda: 1.4 } },
  { m: 6, w: 4, name: '期末考週', boost: { coffee: 1.8, energy: 2, noodle: 1.5 } },
  { m: 9, w: 3, name: '中秋烤肉', boost: { beer: 3, soda: 2.5, tea: 2, tissue: 2, chips: 1.5 } },
  { m: 12, w: 4, name: '聖誕跨年', traffic: 1.2, boost: { choco: 2, dessert: 2, beer: 1.6, coffee: 1.3 } },
];

export const DIFFICULTY = {
  monkey: { name: '新手', cash: 1500000, rivalStart: 1, rivalMax: 3, rivalCash: 300000 },
  mom:    { name: '普通', cash: 1100000, rivalStart: 2, rivalMax: 6, rivalCash: 800000 },
  doctor: { name: '困難', cash: 800000,  rivalStart: 3, rivalMax: 10, rivalCash: 1500000 },
};

export const RIVAL_NAME = '大鯨超商';
export const OPEN_COST = 250000; // 裝潢費
