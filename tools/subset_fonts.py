#!/usr/bin/env python3
"""把介面字型縮成遊戲用得到的字（要先 pip install fonttools brotli）。

用法：python3 tools/subset_fonts.py <放 ChironGoRoundTC 的 ttf 的資料夾>
字型來源：npm 套件 @expo-google-fonts/chiron-goround-tc（SIL OFL 1.1）。
程式裡新增了原本沒有的字，就重跑一次；tests/style.test.js 會檢查有沒有漏字。
"""
import pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'vendor' / 'fonts'
WEIGHTS = {'500Medium': 'goround-500.woff2', '800ExtraBold': 'goround-800.woff2'}
# 地圖上的路名、玩家取的店名常用字（沒收到的字會自動用系統字型）
EXTRA = '''一二三四五六七八九十百千萬東西南北中上下左右前後大小新老路街道巷弄段號橋站區里鄰
忠孝仁愛信義和平民生族權主復興建國敦化光林松山內湖士重慶延長安承德環河洲科基隆辛亥羅斯福汀館景美木柵興隆文德成功康寧
青島濟市府松高永吉虎饒麗水潮金華杭紹齊寶清江龍富貴春夏秋冬日月星晴天幸喜福祿壽寶發旺來利便當店超商家好美佳味香甜快樂阿伯嬸哥姐弟妹王李張陳黃吳劉蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余盧梁趙顏柯翁魏孫戴范宋方鄧杜傅侯曹薛丁卓馬阮董唐蔣石藍紀姚連馮歐程湯田康姜白'''


def chars():
    text = EXTRA + ''.join(map(chr, range(0x20, 0x7f))) + '，。、；：？！「」『』（）《》〈〉【】…—～・×÷±％＋－＝／＜＞＄｜　▲▼▶◀△▽○●◎★☆✔✕↻→←↑↓─'
    for f in [ROOT / 'index.html', *sorted((ROOT / 'src').glob('*.js')), *sorted((ROOT / 'src').glob('*.css'))]:
        text += f.read_text('utf-8')
    return ''.join(sorted(c for c in set(text) if ord(c) >= 0x20 and not 0x1f000 <= ord(c) <= 0x1faff and ord(c) != 0xfe0f))


def main(src):
    OUT.mkdir(parents=True, exist_ok=True)
    listing = OUT / 'chars.txt'
    listing.write_text(chars(), 'utf-8')
    for weight, name in WEIGHTS.items():
        ttf = next(pathlib.Path(src).rglob(f'*_{weight}.ttf'))
        subprocess.run([sys.executable, '-m', 'fontTools.subset', str(ttf), f'--text-file={listing}', '--flavor=woff2',
                        '--layout-features=kern,tnum,palt', '--no-hinting', '--desubroutinize', f'--output-file={OUT / name}'], check=True)


if __name__ == '__main__':
    main(sys.argv[1])
