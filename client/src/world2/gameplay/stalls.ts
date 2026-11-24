import type { SliceLedger } from "./task";

/** One night-market stall. Buying spends the local ledger immediately. */
export interface StallOffer {
  id: string;
  /** Two-to-four character sign on the stall. */
  sign: string;
  name: string;
  item: string;
  price: number;
  hunger: number;
  mood: number;
  /** Awning stripe pair, hex strings. */
  stripes: [string, string];
  neon: string;
}

export const STALLS: StallOffer[] = [
  { id: "siu", sign: "烧腊", name: "烧腊档", item: "叉烧饭", price: 28, hunger: 38, mood: 6, stripes: ["#c23b2e", "#f4e1c1"], neon: "#ff5a36" },
  { id: "tong", sign: "糖水", name: "糖水档", item: "杨枝甘露", price: 18, hunger: 22, mood: 8, stripes: ["#e8a317", "#fff6d8"], neon: "#ffd15c" },
  { id: "fruit", sign: "水果", name: "水果档", item: "切果盒", price: 12, hunger: 16, mood: 4, stripes: ["#2f9e44", "#e8f6e4"], neon: "#7dff9a" },
  { id: "tea", sign: "凉茶", name: "凉茶铺", item: "廿四味", price: 8, hunger: 6, mood: 5, stripes: ["#1f6b4a", "#d7efe3"], neon: "#5dffa8" },
  { id: "snack", sign: "小吃", name: "小吃档", item: "煎酿三宝", price: 16, hunger: 24, mood: 5, stripes: ["#d35400", "#ffe0c2"], neon: "#ff9a3c" },
  { id: "phone", sign: "手机", name: "手机配件", item: "手机壳", price: 35, hunger: 0, mood: 10, stripes: ["#243b8f", "#d9e2ff"], neon: "#7eb6ff" },
  { id: "flower", sign: "花档", name: "鲜花档", item: "一束花", price: 22, hunger: 0, mood: 14, stripes: ["#b83280", "#ffd6ea"], neon: "#ff7ad1" },
  { id: "books", sign: "旧书", name: "旧书摊", item: "一本旧书", price: 15, hunger: 0, mood: 8, stripes: ["#6b4f2a", "#f3e6cf"], neon: "#ffcf8a" },
];

export function stallById(id: string): StallOffer | undefined {
  return STALLS.find((stall) => stall.id === id);
}

/** Pay for a stall item. The ledger is unchanged when the balance is short. */
export function payForStall(ledger: SliceLedger, id: string): { ok: boolean; stall?: StallOffer; error?: string } {
  const stall = stallById(id);
  if (!stall) return { ok: false, error: "这个摊收了" };
  if (!ledger.debit(stall.price)) return { ok: false, error: "钱不够" };
  return { ok: true, stall };
}
