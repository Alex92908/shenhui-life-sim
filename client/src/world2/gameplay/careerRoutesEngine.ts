import type { SliceBuilding, SliceRoad } from "../cityData";

export type CareerRouteJobId =
  | "delivery_rider"
  | "ridehail_driver"
  | "programmer"
  | "designer"
  | "clerk"
  | "sales"
  | "finance"
  | "doctor"
  | "barista"
  | "realtor";

export interface CareerRouteStop {
  id: string;
  title: string;
  streetName: string;
  unitLabel: string;
  actionLabel: string;
  x: number;
  z: number;
  rewardMoney: number;
  completed: boolean;
}

export interface CareerRouteSpec {
  jobId: CareerRouteJobId;
  name: string;
  emoji: string;
  summary: string;
  mode: "door_to_door" | "street_hail" | "workday_shift";
  basePay: number;
}

export const CAREER_ROUTE_SPECS: readonly CareerRouteSpec[] = [
  { jobId: "delivery_rider", name: "外卖骑手（逐街逐户）", emoji: "🛵", summary: "覆盖每条街道、每栋楼宇与门牌号，取餐→送到家门口", mode: "door_to_door", basePay: 38 },
  { jobId: "ridehail_driver", name: "网约车司机（全城接送）", emoji: "🚖", summary: "在各条真实街道接驾乘客，导航送达终点赚车费与五星好评", mode: "street_hail", basePay: 65 },
  { jobId: "programmer", name: "湾区程序员", emoji: "💻", summary: "早高峰通勤 → 科技园工位迭代上线 → 午间咖啡 → 联调发版", mode: "workday_shift", basePay: 280 },
  { jobId: "designer", name: "室内/空间设计师", emoji: "📐", summary: "量房勘测 → 建材选样 → 方案评审 → 样板间验收", mode: "workday_shift", basePay: 260 },
  { jobId: "clerk", name: "行政文员", emoji: "🗂️", summary: "晨会纪要 → 园区盖章送件 → 物资采买 → 日报归档", mode: "workday_shift", basePay: 190 },
  { jobId: "sales", name: "大客户销售", emoji: "🤝", summary: "沿街拜访客户 → 写字楼路演报价 → 商务茶叙 → 签约回款", mode: "workday_shift", basePay: 320 },
  { jobId: "finance", name: "金融/投研分析师", emoji: "📈", summary: "早盘复盘 → 企业实地调研 → 路演答辩 → 收盘研报", mode: "workday_shift", basePay: 360 },
  { jobId: "doctor", name: "全科/急诊医生", emoji: "🩺", summary: "晨间查房 → 门诊接诊 → 社区巡诊 → 病例会诊", mode: "workday_shift", basePay: 340 },
  { jobId: "barista", name: "精品咖啡师", emoji: "☕", summary: "烘豆调试 → 早高峰拉花出杯 → 外送写字楼 → 晚间品鉴", mode: "workday_shift", basePay: 180 },
  { jobId: "realtor", name: "湾区房产经纪", emoji: "🏡", summary: "实勘房源 → 带看写字楼/住宅 → 别墅区带看 → 促成定金", mode: "workday_shift", basePay: 310 },
];

export interface ActiveCareerRoute {
  jobId: CareerRouteJobId;
  spec: CareerRouteSpec;
  stops: CareerRouteStop[];
  currentIndex: number;
  totalEarned: number;
  completedCount: number;
}

function buildingCenter(b: SliceBuilding): { x: number; z: number } {
  let sx = 0;
  let sz = 0;
  for (const [x, z] of b.footprint) {
    sx += x;
    sz += z;
  }
  const n = Math.max(1, b.footprint.length);
  return { x: sx / n, z: sz / n };
}

function nearestRoadName(x: number, z: number, roads: readonly SliceRoad[]): string {
  let bestName = "湾区大道";
  let bestD2 = Infinity;
  for (const r of roads) {
    if (!r.name || !r.points.length) continue;
    const p = r.points[Math.floor(r.points.length / 2)]!;
    const d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestName = r.name;
    }
  }
  return bestName;
}

/**
 * Generates a real, playable multi-stop route using the live city's actual
 * OSM streets and building footprints around the player.
 */
export function generateCareerRoute(
  jobId: CareerRouteJobId,
  origin: { x: number; z: number },
  roads: readonly SliceRoad[],
  buildings: readonly SliceBuilding[],
  seed = 1,
): ActiveCareerRoute {
  const spec = CAREER_ROUTE_SPECS.find((s) => s.jobId === jobId) ?? CAREER_ROUTE_SPECS[0]!;
  const stops: CareerRouteStop[] = [];

  // Collect real nearby buildings sorted by distance (30m..420m)
  const nearBuildings = buildings
    .filter((b) => b.footprint.length >= 3)
    .map((b) => {
      const c = buildingCenter(b);
      return { b, x: c.x, z: c.z, d: Math.hypot(c.x - origin.x, c.z - origin.z) };
    })
    .filter((item) => item.d >= 25 && item.d <= 480)
    .sort((a, b) => a.d - b.d);

  // Collect real named road waypoints (45m..520m)
  const nearRoadPts = roads
    .filter((r) => r.points.length >= 2 && !/footway|steps|path/i.test(r.kind))
    .map((r) => {
      const mid = r.points[Math.floor(r.points.length / 2)]!;
      return { name: r.name ?? "城市主干道", x: mid[0], z: mid[1], d: Math.hypot(mid[0] - origin.x, mid[1] - origin.z) };
    })
    .filter((p) => p.d >= 35 && p.d <= 540)
    .sort((a, b) => a.d - b.d);

  const pickBuilding = (i: number) => {
    if (nearBuildings.length > 0) {
      const idx = (i * 7 + seed * 3) % nearBuildings.length;
      return nearBuildings[idx]!;
    }
    const ang = (i * 1.4 + seed) % (Math.PI * 2);
    const r = 65 + i * 35;
    return { b: null, x: origin.x + Math.cos(ang) * r, z: origin.z + Math.sin(ang) * r, d: r };
  };

  const pickRoad = (i: number) => {
    if (nearRoadPts.length > 0) {
      const idx = (i * 5 + seed * 2) % nearRoadPts.length;
      return nearRoadPts[idx]!;
    }
    const ang = (i * 1.7 + seed) % (Math.PI * 2);
    const r = 90 + i * 55;
    return { name: "深南大道", x: origin.x + Math.cos(ang) * r, z: origin.z + Math.sin(ang) * r, d: r };
  };

  if (jobId === "delivery_rider") {
    const unitPool = ["A座 1204室", "3栋 502室", "写字楼大堂前台", "B座 806室", "临街商铺 108号", "花园 6栋 301室"];
    const foodPool = ["烧鹅饭+冻柠茶", "手打柠檬茶2杯", "猪脚饭套餐", "精品冰美式", "潮汕牛肉火锅外卖", "港式菠萝油套餐"];
    for (let i = 0; i < 6; i++) {
      const target = pickBuilding(i);
      const street = nearestRoadName(target.x, target.z, roads);
      const bName = target.b?.name ?? `${(i + 1) * 2}号楼`;
      const isPickup = i % 2 === 0;
      stops.push({
        id: `deliv-${seed}-${i}`,
        title: isPickup ? `🍱 取餐：${foodPool[i % foodPool.length]}` : `🚪 送达：${bName} ${unitPool[i % unitPool.length]}`,
        streetName: street,
        unitLabel: isPickup ? `${street} 商户出餐口` : `${bName} · ${unitPool[i % unitPool.length]}`,
        actionLabel: isPickup ? "确认取餐" : "交付客户 (+¥38)",
        x: target.x,
        z: target.z,
        rewardMoney: isPickup ? 0 : spec.basePay + (i % 3) * 8,
        completed: false,
      });
    }
  } else if (jobId === "ridehail_driver") {
    const riders = ["陈先生（赶高铁）", "林小姐（去科技园开会）", "张总（去口岸过关）"];
    for (let i = 0; i < 6; i++) {
      const pt = pickRoad(i);
      const isPickup = i % 2 === 0;
      const rider = riders[Math.floor(i / 2) % riders.length]!;
      stops.push({
        id: `ride-${seed}-${i}`,
        title: isPickup ? `🙋 接驾：${rider}` : `🏁 送达目的地：${pt.name}`,
        streetName: pt.name,
        unitLabel: isPickup ? `${pt.name} 路边上车点` : `${pt.name} 落客区`,
        actionLabel: isPickup ? "乘客上车出发" : "完成行程收款 (+¥65)",
        x: pt.x,
        z: pt.z,
        rewardMoney: isPickup ? 0 : spec.basePay + Math.round(pt.d * 0.12),
        completed: false,
      });
    }
  } else {
    const stageTemplates: Record<string, Array<[string, string]>> = {
      programmer: [["🚇 早高峰打卡到达科技园", "打卡开工"], ["💻 需求评审与核心代码上线", "提交 PR"], ["☕ 下楼买咖啡并排查线上日志", "修复热更"], ["🚀 版本发布与日报复盘", "完成今日排班"]],
      designer: [["📐 客户住宅现场激光量房", "完成量房"], ["🪵 建材馆核对岩板与木饰面", "选材确认"], ["🖥️ 3D 样板间渲染汇报", "通过评审"], ["🏡 工地竣工巡检交付", "签署验收"]],
      clerk: [["🗂️ 晨会记录与工单派发", "整理纪要"], ["📮 园区政务大厅递交盖章", "办结盖章"], ["🛒 办公物资与茶水间补货", "入库登记"], ["📊 考勤统计与行政日报", "归档下班"]],
      sales: [["🤝 沿街商户陌生拜访", "递交名片"], ["🏢 写字楼大客户方案路演", "提交报价"], ["🍵 商圈茶室商务谈判", "敲定条款"], ["✍️ 签约回款冲刺业绩", "完成签单"]],
      finance: [["📈 晨会宏观与港美股复盘", "发布晨报"], ["🏭 科技企业现场尽调访谈", "记录纪要"], ["📊 投委会路演估值答辩", "通过评审"], ["💼 收盘调仓与深度研报", "提交研报"]],
      doctor: [["🩺 早班住院部查房", "完成查房"], ["🏥 专家门诊接诊问诊", "开具处方"], ["🚑 社区义诊健康宣教", "完成巡诊"], ["📋 疑难病例多学科会诊", "结束值班"]],
      barista: [["🫘 校准磨豆机与意式萃取", "完成调试"], ["☕ 早高峰手冲与拉花出杯", "连续出杯"], ["🛵 写字楼团单咖啡配送", "交付团单"], ["🌙 晚间特调新品品鉴", "打烊结算"]],
      realtor: [["🔑 实勘挂牌二手房与拍照", "上架房源"], ["🏢 写字楼带看企业选址", "完成带看"], ["🏡 别墅区VIP专车带看", "客户满意"], ["📝 促成意向定金协议", "签单佣金"]],
    };
    const stages = stageTemplates[jobId] ?? stageTemplates.programmer!;
    for (let i = 0; i < stages.length; i++) {
      const target = pickBuilding(i);
      const street = nearestRoadName(target.x, target.z, roads);
      const [title, actionLabel] = stages[i]!;
      const isLast = i === stages.length - 1;
      stops.push({
        id: `work-${jobId}-${seed}-${i}`,
        title,
        streetName: street,
        unitLabel: `${street} · ${target.b?.name ?? `第 ${i + 1} 站点`}`,
        actionLabel,
        x: target.x,
        z: target.z,
        rewardMoney: isLast ? spec.basePay : Math.round(spec.basePay * 0.25),
        completed: false,
      });
    }
  }

  return {
    jobId,
    spec,
    stops,
    currentIndex: 0,
    totalEarned: 0,
    completedCount: 0,
  };
}
