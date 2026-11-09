/** Data-driven toy list for the temporary level picker (PRODUCT-82).
 * Adding a new toy = one entry here (+ its game module when ready).
 */
export type PuzzleStatus = 'playable' | 'coming';

export interface CatalogEntry {
  /** URL hash / deep-link id, e.g. "luban6". */
  id: string;
  name: { zh: string; en: string };
  /** One-line blurb shown on the card. */
  blurb: string;
  status: PuzzleStatus;
  /** Optional PRODUCT task id for coming-soon toys. */
  product?: string;
  /** CSS accent colour used by the lightweight thumbnail. */
  accent: string;
  /** Simple glyph for the thumbnail (no image fetch). */
  glyph: string;
}

export const CATALOG: CatalogEntry[] = [
  {
    id: 'luban6',
    name: { zh: '六根鲁班锁', en: 'Six-Stick Luban Lock' },
    blurb: '六根木条相扣，找出关键条抽开即可拆解。',
    status: 'playable',
    accent: '#a4472b',
    glyph: '六',
  },
  {
    id: 'luban9',
    name: { zh: '九根鲁班锁', en: 'Nine-Stick Luban Lock' },
    blurb: '小菠萝式三长六短，直线抽拉拆解。',
    status: 'playable',
    product: 'PRODUCT-77',
    accent: '#8b5a2b',
    glyph: '九',
  },
  {
    id: 'luban12',
    name: { zh: '十二根鲁班锁', en: 'Twelve-Stick Luban Lock' },
    blurb: 'Altekruse 十二同形 SOS 木条，直线抽拉拆解。',
    status: 'playable',
    product: 'PRODUCT-83',
    accent: '#6b4423',
    glyph: '十二',
  },
  {
    id: 'octaball',
    name: { zh: '八角球', en: 'Octahedral Ball' },
    blurb: '组装后近似球体的造型孔明锁。',
    status: 'coming',
    product: 'PRODUCT-84',
    accent: '#9a6b3f',
    glyph: '球',
  },
  {
    id: 'huarongdao',
    name: { zh: '华容道', en: 'Huarong Dao' },
    blurb: '三国华容道：挪开将士，放曹操出走。',
    status: 'playable',
    product: 'PRODUCT-78',
    accent: '#b33a2b',
    glyph: '道',
  },
  {
    id: 'kongmingqi',
    name: { zh: '孔明棋', en: 'Peg Solitaire' },
    blurb: '跳子吃子，留下最后一枚即为通关。',
    status: 'playable',
    product: 'PRODUCT-79',
    accent: '#7a5c3a',
    glyph: '棋',
  },
  {
    id: 'tangram',
    name: { zh: '七巧板', en: 'Tangram' },
    blurb: '七块木板拼出给定剪影，可旋转与翻面。',
    status: 'coming',
    product: 'PRODUCT-85',
    accent: '#c47a3a',
    glyph: '巧',
  },
  {
    id: 'jiulianhuan',
    name: { zh: '九连环', en: 'Nine Linked Rings' },
    blurb: '经典九连环，按规则套入套出。',
    status: 'playable',
    product: 'PRODUCT-80',
    accent: '#5a6a7a',
    glyph: '环',
  },
  {
    id: 'yuanyangkou',
    name: { zh: '鸳鸯扣', en: 'Mandarin Duck Buckle' },
    blurb: '益智铁第一件：相扣铁丝，找对动作解开。',
    status: 'playable',
    product: 'PRODUCT-81',
    accent: '#6a7a8a',
    glyph: '扣',
  },
  {
    id: 'crossbuckle',
    name: { zh: '十字扣', en: 'Cross Buckle' },
    blurb: '益智铁第二件：十字相扣的铁丝扣。',
    status: 'coming',
    product: 'PRODUCT-86',
    accent: '#4a5a6a',
    glyph: '十',
  },
];

export function findEntry(id: string): CatalogEntry | undefined {
  return CATALOG.find((e) => e.id === id);
}

export function playableIds(): string[] {
  return CATALOG.filter((e) => e.status === 'playable').map((e) => e.id);
}
