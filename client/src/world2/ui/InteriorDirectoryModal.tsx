import React, { useState } from "react";
import type { CommercialLayout } from "../gameplay/commercialInteriors";

export interface InteriorShowcaseItem {
  layout: CommercialLayout;
  emoji: string;
  name: string;
  subtitle: string;
  category: "hub" | "commerce" | "home" | "civic" | "leisure";
  size: { w: number; d: number; h: number };
}

export const ALL_39_INTERIORS: readonly InteriorShowcaseItem[] = [
  // 🚆 交通枢纽 (5)
  { layout: "szNorthHsr", emoji: "🚄", name: "深圳北站 · 高铁候车大厅", subtitle: "28m 宏伟钢桁架穹顶 · 检票直发大湾区城际", category: "hub", size: { w: 28, d: 22, h: 9.5 } },
  { layout: "baoanAirportT3", emoji: "✈️", name: "宝安国际机场 T3 航站楼", subtitle: "30m 大飞鱼蜂巢天窗 · 安检 [E] 一键起飞", category: "hub", size: { w: 30, d: 22, h: 10.0 } },
  { layout: "metroHubHall", emoji: "🚇", name: "湾区三线换乘地铁枢纽厅", subtitle: "22m 换乘大厅 · 扶梯闸机与线路灯箱", category: "hub", size: { w: 22, d: 16, h: 5.5 } },
  { layout: "busTerminal", emoji: "🚌", name: "大湾区长途汽车客运总站", subtitle: "18m 候车大厅 · 发车检票口与班次大屏", category: "hub", size: { w: 18, d: 14, h: 5.2 } },
  { layout: "borderPort", emoji: "🛂", name: "深港口岸联检通关大厅", subtitle: "自助通关 e-道 · 跨境免税通道", category: "hub", size: { w: 18, d: 14, h: 4.5 } },

  // 🛍️ 商圈食肆 (11)
  { layout: "mall", emoji: "🏬", name: "深圳宝安壹方城 / 万象城（B2-L5 七层）", subtitle: "B2直连宝安中心地铁1/5号线F口+超市+超充 · L1-L5扶梯观光直梯+影城露台", category: "commerce", size: { w: 42, d: 26, h: 21 } },
  { layout: "daqianli", emoji: "🏮", name: "深圳宝安大仟里购物中心（B1-L5 六层）", subtitle: "B1直连坪洲地铁1号线A口+超市+就好潮玩 · L3上河坊国潮街区 · L4影城", category: "commerce", size: { w: 40, d: 24, h: 18 } },
  { layout: "market", emoji: "🛒", name: "盒马鲜生 / 湾区生鲜大卖场", subtitle: "海鲜水产档口 · 蔬果货架与熟食区", category: "commerce", size: { w: 18, d: 13.5, h: 4.1 } },
  { layout: "convenienceStore", emoji: "🏪", name: "24H 社区便利店", subtitle: "冰柜饮品 · 关东煮热食台与收银柜台", category: "commerce", size: { w: 13, d: 10, h: 3.5 } },
  { layout: "teahouse", emoji: "🫖", name: "岭南粤式早茶茶楼", subtitle: "红木圆桌 · 点心蒸笼与岭南花窗", category: "commerce", size: { w: 16, d: 12, h: 3.9 } },
  { layout: "nightMarketDiner", emoji: "🍜", name: "港式大排档与深夜食堂", subtitle: "明档镬气灶台 · 霓虹招牌与折桌烟火气", category: "commerce", size: { w: 15, d: 11.5, h: 3.7 } },
  { layout: "cafe", emoji: "☕", name: "精品手冲咖啡馆", subtitle: "意式咖啡吧台 · 落地窗卡座与烘焙柜", category: "commerce", size: { w: 14, d: 10.5, h: 3.6 } },
  { layout: "restaurant", emoji: "🍽️", name: "米其林粤菜酒楼", subtitle: "星级包间 · 暖金吊灯与酒柜陈列", category: "commerce", size: { w: 17, d: 13, h: 4.0 } },
  { layout: "barLounge", emoji: "🍸", name: "微醺鸡尾酒威士忌吧", subtitle: "霓虹发光酒墙 · 调酒吧台与卡座", category: "commerce", size: { w: 15, d: 11.5, h: 3.8 } },
  { layout: "barberFashion", emoji: "💈", name: "潮牌造型美发沙龙", subtitle: "镜台灯光区 · 洗护区与潮流陈列", category: "commerce", size: { w: 14, d: 10.5, h: 3.6 } },
  { layout: "carShowroom", emoji: "🚘", name: "新能源汽车旗舰 4S 展厅", subtitle: "聚光展车台 · 洽谈区与配置大屏", category: "commerce", size: { w: 20, d: 15, h: 4.8 } },

  // 🏠 居家与 7 大装修风格 (8)
  { layout: "apartment", emoji: "🏢", name: "湾区精装都市公寓", subtitle: "全屋客厅卧室厨房 · 现代温馨户型", category: "home", size: { w: 15, d: 11.5, h: 3.65 } },
  { layout: "villaResort", emoji: "🏡", name: "滨海度假独栋别墅", subtitle: "挑高大客厅 · 阳光露台与度假木饰", category: "home", size: { w: 18, d: 14, h: 4.4 } },
  { layout: "villaGlass", emoji: "✨", name: "全景落地窗玻璃豪宅", subtitle: "360° 透明幕墙 · 现代艺术中岛厅", category: "home", size: { w: 19, d: 14.5, h: 4.6 } },
  { layout: "styleNordic", emoji: "🪴", name: "北欧极简风样板间", subtitle: "原木白墙 · 柔和织物与绿植角", category: "home", size: { w: 15.5, d: 12, h: 3.65 } },
  { layout: "styleLuxury", emoji: "💎", name: "意式轻奢风样板间", subtitle: "大理石背景墙 · 金属线条与绒面沙发", category: "home", size: { w: 16.5, d: 12.5, h: 3.8 } },
  { layout: "styleIndustrial", emoji: "🧱", name: "复古工业 Loft 样板间", subtitle: "红砖肌理 · 铁艺书架与暖钨丝吊灯", category: "home", size: { w: 16, d: 12, h: 4.0 } },
  { layout: "styleJapanese", emoji: "🎋", name: "日式原木侘寂样板间", subtitle: "榻榻米茶席 · 障子格栅与浅橡木", category: "home", size: { w: 15, d: 11.5, h: 3.6 } },
  { layout: "styleChinese", emoji: "🏮", name: "雅致新中式大宅样板间", subtitle: "水墨屏风 · 禅意茶台与胡桃木家具", category: "home", size: { w: 16.5, d: 12.5, h: 3.85 } },

  // 🏢 公共与职场 (10)
  { layout: "clinic", emoji: "🏥", name: "三甲医院 / 福永医院大厅", subtitle: "18m 导诊挂号大厅 · 诊室与急诊走廊", category: "civic", size: { w: 18, d: 14, h: 4.6 } },
  { layout: "classroom", emoji: "🎓", name: "湾区名校礼堂与阶梯教室", subtitle: "18m 讲台黑板 · 阶梯课桌与书廊", category: "civic", size: { w: 18, d: 14, h: 4.5 } },
  { layout: "library", emoji: "📚", name: "城市静谧图书馆", subtitle: "双层藏书架 · 阅览长桌与台灯", category: "civic", size: { w: 17, d: 13, h: 4.2 } },
  { layout: "bankHall", emoji: "🏦", name: "私人银行与财富管理大厅", subtitle: "大理石柜台 · VIP 理财室与叫号屏", category: "civic", size: { w: 17, d: 13, h: 4.2 } },
  { layout: "techOffice", emoji: "💻", name: "南山科技大厂研发大厅", subtitle: "开放工位 · 路演大屏与咖啡茶水间", category: "civic", size: { w: 18, d: 14, h: 4.3 } },
  { layout: "officeLobby", emoji: "🏙️", name: "甲级写字楼挑高大堂", subtitle: "石材前台 · 电梯厅与商务会客区", category: "civic", size: { w: 18, d: 14, h: 4.8 } },
  { layout: "policeStation", emoji: "🏛️", name: "湾区智慧联防指挥大厅", subtitle: "11 城情报大屏 · 值班台与接警大厅", category: "civic", size: { w: 16, d: 12, h: 3.9 } },
  { layout: "courthouse", emoji: "⚖️", name: "大湾区庄严审判法庭", subtitle: "审判席 · 旁听席与木质护墙板", category: "civic", size: { w: 17, d: 13, h: 4.4 } },
  { layout: "undergroundParking", emoji: "🅿️", name: "地下智慧立体车库", subtitle: "B1 自动道闸超充站 · B2 精洗美容龙门架", category: "civic", size: { w: 20, d: 16, h: 3.6 } },
  { layout: "fireStation", emoji: "🚒", name: "119 湾区消防特勤站", subtitle: "2F 战斗服装备库 · 接警调度台与体能区", category: "civic", size: { w: 18, d: 14, h: 4.5 } },
  { layout: "worldTheater", emoji: "🎭", name: "滨海大剧院演艺厅", subtitle: "阶梯观众席 · 聚光大舞台与幕布", category: "civic", size: { w: 22, d: 16, h: 5.8 } },

  // 🎮 娱乐与运动 (7)
  { layout: "hotel", emoji: "🏨", name: "五星级海景度假酒店", subtitle: "2F 鎏金礼宾大堂 · 海景行政套房与酒廊", category: "leisure", size: { w: 18, d: 14, h: 4.5 } },
  { layout: "macauCasinoHall", emoji: "🎰", name: "澳门威尼斯人旗舰娱乐场", subtitle: "2F 鎏金百家乐/轮盘厅 · 霓虹老虎机与贵宾厅", category: "leisure", size: { w: 24, d: 18, h: 5.8 } },
  { layout: "cinema", emoji: "🎬", name: "IMAX 巨幕影城 (2层7厅)", subtitle: "巨幕红绒座椅 · 爆米花卖品吧与 VIP 厅", category: "leisure", size: { w: 21, d: 16, h: 5.3 } },
  { layout: "ktv", emoji: "🎤", name: "豪华量贩 KTV 欢唱包房", subtitle: "点歌屏 · 环绕沙发与炫彩氛围灯", category: "leisure", size: { w: 15, d: 11.5, h: 3.7 } },
  { layout: "gym", emoji: "🏋️", name: "24H 都市健身会所", subtitle: "跑步机矩阵 · 力量深蹲架与镜墙", category: "leisure", size: { w: 16, d: 12, h: 3.8 } },
  { layout: "dojo", emoji: "🥋", name: "岭南咏春木人桩武馆", subtitle: "木人桩 · 兵器架与醒狮锣鼓堂", category: "leisure", size: { w: 15, d: 11.5, h: 3.8 } },
  { layout: "esportsLounge", emoji: "🎮", name: "赛博电竞黑科技馆", subtitle: "RGB 电竞舱 · 五连坐对战台与观赛屏", category: "leisure", size: { w: 16, d: 12, h: 3.9 } },
];

const TABS: { id: InteriorShowcaseItem["category"]; label: string }[] = [
  { id: "hub", label: "🚆 交通枢纽 (5)" },
  { id: "commerce", label: "🛍️ 商圈食肆 (10)" },
  { id: "home", label: "🏠 精装样板间 (8)" },
  { id: "civic", label: "🏢 公共职场 (11)" },
  { id: "leisure", label: "🎮 娱乐酒店 (7)" },
];

export interface InteriorDirectoryModalProps {
  currentLayout?: CommercialLayout | null;
  onEnter: (item: InteriorShowcaseItem) => void;
  onTeleportOutdoorZone?: (zoneId: "open_parking" | "community_park" | "residential_compound") => void;
  onOpenHomeDesigner?: () => void;
  onExit?: () => void;
  onClose: () => void;
}

export const InteriorDirectoryModal: React.FC<InteriorDirectoryModalProps> = ({
  currentLayout,
  onEnter,
  onTeleportOutdoorZone,
  onOpenHomeDesigner,
  onExit,
  onClose,
}) => {
  const [tab, setTab] = useState<InteriorShowcaseItem["category"]>("home");
  const list = ALL_39_INTERIORS.filter((x) => x.category === tab);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 98,
        background: "rgba(6, 10, 18, 0.56)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(740px, 95vw)",
          maxHeight: "84vh",
          borderRadius: 20,
          background: "linear-gradient(180deg, rgba(14,22,36,0.96), rgba(9,14,24,0.98))",
          border: "1px solid rgba(56,189,248,0.38)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.58)",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
        }}
      >
        <div style={{ padding: "16px 20px 12px", borderBottom: "1px solid rgba(148,163,184,0.18)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800 }}>🏛️ 大湾区 39 套 3D 精装室内空间 · 一键直达</div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                点击任意室内立即进入 3D 漫游互动；在街上走到各大建筑/商场/医院/写字楼门口也可直接点击「🚪 进去」
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {onOpenHomeDesigner && (
                <button
                  type="button"
                  onClick={() => { onClose(); onOpenHomeDesigner(); }}
                  style={{ padding: "6px 12px", borderRadius: 9, border: "1px solid #38bdf8", background: "linear-gradient(135deg, rgba(2,132,199,0.42), rgba(37,99,235,0.42))", color: "#e0f2fe", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  📐 我的家 · 平面图→3D搭建
                </button>
              )}
              {currentLayout && onExit && (
                <button
                  type="button"
                  onClick={() => { onExit(); onClose(); }}
                  style={{ padding: "6px 12px", borderRadius: 9, border: "1px solid #f97316", background: "rgba(249,115,22,0.22)", color: "#fed7aa", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  🚪 走出室内
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                style={{ padding: "6px 12px", borderRadius: 9, border: "none", background: "rgba(255,255,255,0.12)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                ✕ 关闭
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  padding: "6px 11px",
                  borderRadius: 999,
                  border: tab === t.id ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                  background: tab === t.id ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.65)",
                  color: tab === t.id ? "#e0f2fe" : "#cbd5e1",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          {onTeleportOutdoorZone && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.16)" }}>
              <span style={{ fontSize: 11.5, color: "#86efac", fontWeight: 700 }}>🌳 当前城市户外公共区直达：</span>
              {([
                { id: "open_parking", label: "🅿️ 露天智慧停车场 · 超充站" },
                { id: "community_park", label: "🏀 社区体育休闲公园" },
                { id: "residential_compound", label: "🏘️ 住宅小区院落 · 丰巢与夜市" },
              ] as const).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => { onTeleportOutdoorZone(z.id); onClose(); }}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid rgba(74,222,128,0.4)",
                    background: "rgba(22,101,52,0.35)",
                    color: "#dcfce7",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {z.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "14px 20px 18px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10 }}>
          {list.map((item) => {
            const active = currentLayout === item.layout;
            return (
              <button
                key={item.layout}
                type="button"
                onClick={() => { onEnter(item); onClose(); }}
                style={{
                  textAlign: "left",
                  padding: "11px 12px",
                  borderRadius: 13,
                  border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.24)",
                  background: active ? "rgba(14,165,233,0.24)" : "rgba(30,41,59,0.66)",
                  color: "#f8fafc",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 22 }}>{item.emoji}</span>
                  <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 999, background: active ? "#0ea5e9" : "rgba(14,165,233,0.2)", color: active ? "#fff" : "#7dd3fc", fontWeight: 700 }}>
                    {active ? "当前所在" : "🚪 点击进入"}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{item.name}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.4 }}>{item.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
