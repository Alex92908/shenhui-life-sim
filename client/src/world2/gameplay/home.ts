import type { SliceLedger } from "./task";

/** First month on the Nanshan flat. Starting cash can cover it; furnishing cannot. */
export const HOME_RENT = 280;
export const COOK_COST = 6;

export interface FurnitureOffer {
  id: string;
  name: string;
  price: number;
  blurb: string;
}

export const FURNITURE: FurnitureOffer[] = [
  { id: "sofa", name: "意式模块布沙发", price: 220, blurb: "客厅能坐，休息恢复精力" },
  { id: "tv", name: "巨幕壁挂电视", price: 360, blurb: "对着沙发，看片放松提升心情" },
  { id: "plant", name: "岭南落地绿植", price: 40, blurb: "门口那一盆，清新治愈" },
  { id: "dining", name: "原木餐桌椅", price: 160, blurb: "厨房边上吃饭，温馨烟火气" },
  { id: "bed", name: "主卧双人床", price: 260, blurb: "睡觉比沙发恢复更多精力" },
  { id: "coffeeTable", name: "现代极简茶几", price: 110, blurb: "配沙发喝功夫茶与咖啡" },
  { id: "desk", name: "智能电动升降桌", price: 290, blurb: "在家远程办公与写代码效率翻倍" },
  { id: "chair", name: "人体工学办公椅", price: 180, blurb: "久坐不累，配升降桌绝佳" },
  { id: "bookshelf", name: "实木艺术书架", price: 150, blurb: "陈列藏书与湾区纪念手办" },
  { id: "dispenser", name: "即热智能饮水机", price: 120, blurb: "随时泡茶冲咖啡，便捷生活" },
  { id: "smartRack", name: "极客影音服务器柜", price: 480, blurb: "全屋智能中枢 + 4K 家庭影院" },
];

export interface HomeState {
  readonly rented: boolean;
  readonly owned: readonly string[];
  owns(id: string): boolean;
  rent(ledger: SliceLedger): { ok: boolean; error?: string };
  rentOnline(): Promise<{ ok: boolean; balance?: number; error?: string }>;
  buy(ledger: SliceLedger, id: string): { ok: boolean; offer?: FurnitureOffer; error?: string };
  buyOnline(id: string): Promise<{ ok: boolean; offer?: FurnitureOffer; balance?: number; error?: string }>;
  syncState(rented: boolean, furniture: string[]): void;
  cook(ledger: SliceLedger): { ok: boolean; error?: string };
  snapshot(): { rented: boolean; furniture: string[] };
}

export function createHome(saved: { rented?: boolean; furniture?: string[] } = {}, authoritative?: {
  rent: () => Promise<{ ok: boolean; rented?: boolean; furniture?: string[]; balance?: number; error?: string }>;
  buy: (id: string) => Promise<{ ok: boolean; rented?: boolean; furniture?: string[]; balance?: number; error?: string }>;
}): HomeState {
  let rented = saved.rented === true;
  const owned = new Set(
    (saved.furniture ?? []).filter((id) => FURNITURE.some((item) => item.id === id)),
  );
  return {
    get rented() {
      return rented;
    },
    get owned() {
      return [...owned];
    },
    owns(id: string) {
      return owned.has(id);
    },
    rent(ledger) {
      if (rented) return { ok: true };
      if (!ledger.debit(HOME_RENT)) return { ok: false, error: `月租 ¥${HOME_RENT}，钱不够` };
      rented = true;
      return { ok: true };
    },
    async rentOnline() {
      if (rented) return { ok: true };
      if (!authoritative) return { ok: false, error: "住房服务尚未连接" };
      const result = await authoritative.rent();
      if (!result.ok) return { ok: false, error: result.error ?? "租房失败" };
      rented = result.rented ?? true;
      if (result.furniture) {
        owned.clear();
        result.furniture.filter((id) => FURNITURE.some((item) => item.id === id)).forEach((id) => owned.add(id));
      }
      return { ok: true, balance: result.balance };
    },
    buy(ledger, id) {
      const offer = FURNITURE.find((item) => item.id === id);
      if (!offer) return { ok: false, error: "没有这件家具" };
      if (!rented) return { ok: false, error: "先租下这套房子" };
      if (owned.has(id)) return { ok: false, error: "已经买过了" };
      if (!ledger.debit(offer.price)) return { ok: false, error: "钱不够" };
      owned.add(id);
      return { ok: true, offer };
    },
    async buyOnline(id) {
      const offer = FURNITURE.find((item) => item.id === id);
      if (!offer) return { ok: false, error: "没有这件家具" };
      if (!rented) return { ok: false, error: "先租下这套房子" };
      if (owned.has(id)) return { ok: false, error: "已经买过了" };
      if (!authoritative) return { ok: false, error: "住房服务尚未连接" };
      const result = await authoritative.buy(id);
      if (!result.ok) return { ok: false, error: result.error ?? "购买失败" };
      if (result.furniture) {
        owned.clear();
        result.furniture.filter((itemId) => FURNITURE.some((item) => item.id === itemId)).forEach((itemId) => owned.add(itemId));
      } else owned.add(id);
      return { ok: true, offer, balance: result.balance };
    },
    syncState(serverRented, furniture) {
      rented = serverRented;
      owned.clear();
      furniture.filter((id) => FURNITURE.some((item) => item.id === id)).forEach((id) => owned.add(id));
    },
    cook(ledger) {
      if (!rented) return { ok: false, error: "还不是你的厨房" };
      if (!ledger.debit(COOK_COST)) return { ok: false, error: "连买菜的钱都不够" };
      return { ok: true };
    },
    snapshot() {
      return { rented, furniture: [...owned] };
    },
  };
}
