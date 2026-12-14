import { useState } from 'react';
import {
  Camera,
  Compass,
  Gamepad2,
  Keyboard,
  Sparkles,
  Tent,
  Volume2,
  X,
} from 'lucide-react';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideTabId = 'quickstart' | 'shortcuts' | 'offroad' | 'recipes';

const GUIDE_TABS: { id: GuideTabId; label: string }[] = [
  { id: 'quickstart', label: '快速上手' },
  { id: 'shortcuts', label: '快捷键' },
  { id: 'offroad', label: '越野与露营' },
  { id: 'recipes', label: '精选组合' },
];

interface ShortcutItem {
  keys: string[];
  action: string;
  note?: string;
}

const SHORTCUTS: ShortcutItem[] = [
  {
    keys: ['Space'],
    action: 'Desert → Forest → Snow 径向生态循环',
    note: '按空格依次切换三生态；也可点选分段按钮直达目标',
  },
  {
    keys: ['W', 'A', 'S', 'D'],
    action: '手动驾驶（油门 / 转向 / 刹车倒车）',
    note: '亦支持方向键；仅在 Manual 模式下控制车辆',
  },
  {
    keys: ['Shift'],
    action: '手刹漂移 / 油门冲刺',
    note: 'Manual 模式下配合 W + A/D 甩尾漂移，单按手刹制动',
  },
  {
    keys: ['W'],
    action: 'Autopilot 下切换 Weather 天气',
    note: '切入 Manual 后 W 变为前进油门，不再切换天气',
  },
  {
    keys: ['V'],
    action: '切换键盘 / 虚拟摇杆驾驶',
    note: 'iPad 与平板默认启用虚拟摇杆，也可在 Drive → Keys / Pad 中切换',
  },
  {
    keys: ['E'],
    action: '随时开关 Weather 天气特效',
    note: 'Autopilot 与 Manual 模式下均有效',
  },
  {
    keys: ['P'],
    action: 'Cruise 巡航 / Parked 驻车',
    note: '在 Photo Mode 下切换 Freeze 冻结 / Resume 恢复',
  },
  {
    keys: ['H'],
    action: '收起 / 展开底部控制栏',
    note: '在 Photo Mode 下隐藏 / 显示摄影工具栏',
  },
  {
    keys: ['L'],
    action: '开关大灯与车顶 LED 灯条',
    note: '夜间与森林环境下光束与 Bloom 更明显',
  },
  {
    keys: ['B'],
    action: '鸣响 JMC 双音越野喇叭（Horn）',
    note: '无需先开 Sound 即可直接发声',
  },
  {
    keys: ['C'],
    action: '进入 / 退出 Photo Mode 摄影模式',
    note: '支持冻结、24°–72° FOV、16:9 / 21:9 导出 PNG',
  },
  {
    keys: ['T'],
    action: '循环切换昼夜时段预设',
    note: 'Dawn (06:12) → Day (14:12) → Sunset (18:12) → Night (22:30)',
  },
  {
    keys: ['?', 'F1'],
    action: '打开 / 关闭本快捷指南',
    note: '按 Esc 优先关闭弹窗，或退出摄影模式',
  },
];

const GOAT_ROWS = [
  {
    badge: 'NORM',
    name: 'Normal',
    color: '#e88a3a',
    cruise: '23 km/h',
    manual: '49 km/h',
    traits: '标准悬架与自然扬尘，日常全地形巡航',
  },
  {
    badge: 'BAJA',
    name: 'Baja',
    color: '#f59e0b',
    cruise: '41 km/h',
    manual: '76 km/h',
    traits: '长行程高频避震 + 2.2x 浓烈沙尘 + 高亢 V6 声浪',
  },
  {
    badge: 'MUD',
    name: 'Mud',
    color: '#b38353',
    cruise: '19 km/h',
    manual: '41 km/h',
    traits: '大行程高轮轴交叉 + 深色甩泥粒子 + 强阻力',
  },
  {
    badge: 'ROCK',
    name: 'Rock',
    color: '#6eb5a0',
    cruise: '9 km/h',
    manual: '24 km/h',
    traits: '1.9x 极限慢爬行程与 1.68x 交叉，低尘高扭',
  },
];

const RECIPES = [
  {
    title: '深夜森林星空露营',
    tag: '氛围沉浸',
    steps: [
      '生态切至 Forest，World 选择 Night (22:30)',
      '开启 Weather、Lights、Sound；Garage 选 Bronco + Eruption Green',
      '点击 Camp 展开车顶帐篷与石圈篝火，配 Hero 3/4 低视角欣赏星空与篝火噼啪声',
    ],
  },
  {
    title: '大道魔盒雪原露营',
    tag: 'JMC 大道',
    steps: [
      '顶部切换至 大道 Dadao，生态切至 Snow，World 选 Day 或 Sunset',
      'Garage 展开 大道魔盒 Mobox 与 露营尾门阳台，再点 Camp 进入魔盒露营',
      '切 Chase / Aerial 机位，开启 Weather 看雪雾与车身 Glacier Silver 反光',
    ],
  },
  {
    title: '敞篷 Baja 沙丘漂移',
    tag: '越野操控',
    steps: [
      '保持 Desert，Garage 选 Bronco + Cyber Orange 并开启 Roof Off + Doors Off',
      'Drive 切至 Manual + Baja，机位切 Chase 并开启 Sound',
      '按 W 冲离主路爬上两侧沙丘，按住 Shift + A/D 甩尾漂移；擦到岩石时注意右上碰撞徽标',
    ],
  },
  {
    title: '黄金日落 21:9 电影大片',
    tag: '摄影出片',
    steps: [
      '在 Desert / Forest / Snow 分段中停在过渡态，World 选 Sunset (18:12)',
      'Garage 选 Race Red 或 Canyon Copper 并自定义 8 位 Plate 车牌',
      '按 C 进入摄影模式 → 按 P 冻结瞬间 → 调 FOV 至 32°、画幅选 21:9 → 点击 Capture PNG',
    ],
  },
];

function Keycap({ label }: { label: string }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded bg-[#0c0e11] border border-white/18 text-[11px] font-mono-nums font-semibold text-[#f7f4ee] shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]">
      {label}
    </kbd>
  );
}

export function GuideModal({ open, onClose }: GuideModalProps) {
  const [activeTab, setActiveTab] = useState<GuideTabId>('quickstart');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bronco-guide-title"
      onClick={onClose}
    >
      {/* Solid dark panel — zero backdrop-filter over WebGL */}
      <div
        className="w-[min(760px,95vw)] max-h-[86vh] flex flex-col rounded-xl bg-[#111418]/[0.96] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.72)] text-[#ece8df] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-white/10 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-[#d94e28]" aria-hidden="true" />
              <h2
                id="bronco-guide-title"
                className="font-display text-2xl font-bold tracking-[0.04em] text-[#f7f4ee] leading-none"
              >
                JMC OFFROAD · 操作指南
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#a5abb2]">
              Bronco ↔ 大道 Dadao · Desert / Forest / Snow · G.O.A.T. 越野 · 魔盒露营与碰撞反馈
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭操作指南"
            title="关闭 (Esc)"
            className="inline-flex items-center justify-center p-1.5 rounded-lg text-[#a5abb2] hover:text-[#f7f4ee] hover:bg-[#23282e] border border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-5 pt-3 pb-2.5 border-b border-white/8 shrink-0">
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0c0e11] border border-white/10"
            role="tablist"
            aria-label="指南章节"
          >
            {GUIDE_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a] ${
                    active
                      ? 'bg-[#252b31] text-[#f7f4ee] border border-[#e88a3a]/50'
                      : 'text-[#9ea4ab] hover:text-[#f0ede6] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs leading-relaxed text-[#cfd3d8]">
          {activeTab === 'quickstart' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                    <Compass className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>三生态径向切换</span>
                  </div>
                  <p className="text-[#b8bec5]">
                    底部快捷栏或 World 页的{' '}
                    <strong className="text-[#f7f4ee]">Desert / Forest / Snow</strong> 分段一键直达目标生态；按{' '}
                    <Keycap label="Space" /> 按 Desert → Forest → Snow → Desert 循环。顶栏权重条实时显示三生态混合比例。
                  </p>
                  <p className="text-[#9ea4ab]">
                    除 <strong className="text-[#ece8df]">Cockpit</strong> 外，均支持鼠标左键拖拽旋转、滚轮缩放镜头。
                  </p>
                </section>

                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                    <Gamepad2 className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>Bronco ↔ 大道 Dadao</span>
                  </div>
                  <ul className="space-y-1 text-[#b8bec5]">
                    <li>
                      顶部或 Garage 的 <strong className="text-[#f7f4ee]">Bronco / 大道 Dadao</strong> 分段无缝换车，位姿与速度连续
                    </li>
                    <li>
                      <strong className="text-[#f7f4ee]">Bronco</strong>：Roof Off / Doors Off 敞篷拆卸
                    </li>
                    <li>
                      <strong className="text-[#f7f4ee]">大道</strong>：大道魔盒 Mobox（roofOff）与露营尾门阳台（doorsOff）
                    </li>
                  </ul>
                  <p className="text-[#9ea4ab]">
                    Garage 车漆会随车型切换：Bronco 五色官方漆 / Dadao 六色 JMC 漆面。
                  </p>
                </section>

                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                    <Camera className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>6 机位与摄影模式</span>
                  </div>
                  <p className="text-[#b8bec5]">
                    底部第三行提供 <strong className="text-[#f7f4ee]">Hero 3/4 · Chase · Profile · Aerial · Cockpit · Wheel</strong>{' '}
                    六大机位；点击 <strong className="text-[#f7f4ee]">Photo</strong> 或按 <Keycap label="C" /> 进入摄影模式，可冻结画面、调{' '}
                    <span className="font-mono-nums text-[#f7f4ee]">24°–72°</span> FOV 并按{' '}
                    <span className="font-mono-nums text-[#f7f4ee]">Full / 16:9 / 21:9</span> 导出 PNG。
                  </p>
                </section>

                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                    <Volume2 className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>音效、遥测与碰撞反馈</span>
                  </div>
                  <p className="text-[#b8bec5]">
                    点击右下 <strong className="text-[#f7f4ee]">Sound</strong> 解锁引擎、风声与篝火；按 <Keycap label="B" /> 鸣响 JMC 双音喇叭。
                  </p>
                  <p className="text-[#9ea4ab]">
                    右上遥测显示车速、P/R 倾角与 G.O.A.T. 徽标。擦碰岩石 / 树木 / 仙人掌时会出现短暂{' '}
                    <strong className="text-[#f5c792]">ROCK IMPACT / TREE BRUSH / CACTUS HIT</strong> 强度条，不遮挡标题与摇杆。
                  </p>
                </section>
              </div>
            </>
          )}

          {activeTab === 'shortcuts' && (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-[#1e1a15] border border-[#e88a3a]/35 px-3 py-2 text-[#f3cfa0]">
                <Keyboard className="w-4 h-4 shrink-0 text-[#e88a3a]" aria-hidden="true" />
                <span>
                  在 <strong className="text-[#fff3e2]">Garage → Plate</strong> 输入车牌时，所有单键快捷键会自动避让，不会误触场景操作。
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SHORTCUTS.map((item) => (
                  <div
                    key={item.keys.join('-') + item.action}
                    className="flex items-start justify-between gap-3 rounded-lg bg-[#1a1e23] border border-white/8 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#f7f4ee]">{item.action}</div>
                      {item.note && (
                        <div className="text-[11px] text-[#989fa7] mt-0.5">{item.note}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0 pt-0.5">
                      {item.keys.map((k) => (
                        <Keycap key={k} label={k} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'offroad' && (
            <>
              {/* G.O.A.T. Modes Table */}
              <section className="space-y-2">
                <h3 className="font-display text-base font-bold tracking-[0.04em] text-[#f7f4ee]">
                  G.O.A.T. 四种越野模式对比
                </h3>
                <div className="overflow-x-auto rounded-lg border border-white/10">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0e1114] text-[11px] uppercase tracking-wider text-[#9ea4ab] border-b border-white/10">
                        <th className="py-2 px-3">模式</th>
                        <th className="py-2 px-2.5">巡航</th>
                        <th className="py-2 px-2.5">手动极速</th>
                        <th className="py-2 px-3">悬架与扬尘特点</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 bg-[#181c20]">
                      {GOAT_ROWS.map((row) => (
                        <tr key={row.badge}>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className="font-mono-nums text-[11px] font-bold px-1.5 py-0.5 rounded bg-white/6 mr-1.5"
                              style={{ color: row.color }}
                            >
                              {row.badge}
                            </span>
                            <span className="text-[#f7f4ee] font-medium">{row.name}</span>
                          </td>
                          <td className="py-2 px-2.5 font-mono-nums text-[#e3dfd6] whitespace-nowrap">
                            {row.cruise}
                          </td>
                          <td className="py-2 px-2.5 font-mono-nums text-[#e3dfd6] whitespace-nowrap">
                            {row.manual}
                          </td>
                          <td className="py-2 px-3 text-[#b8bec5]">{row.traits}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Manual Driving + Camp / Collision */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#f7f4ee]">手动越野与障碍碰撞</div>
                  <p className="text-[#b8bec5]">
                    在 <strong className="text-[#f7f4ee]">Drive → Manual</strong> 下使用{' '}
                    <Keycap label="W" /> <Keycap label="A" /> <Keycap label="S" /> <Keycap label="D" />{' '}
                    或方向键冲上沙丘 / 林坡 / 雪原；擦碰岩石、树木、仙人掌、台地会触发物理反馈与右上碰撞徽标。
                  </p>
                  <p className="text-[#9ea4ab]">
                    平板触控：切至 <strong className="text-[#f7f4ee]">Drive → Pad</strong>（或按 <Keycap label="V" />）后，左侧摇杆转向与油门，右侧 GAS / BRAKE / DRIFT / HORN。
                  </p>
                </section>

                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-[#f7f4ee]">
                    <Tent className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>Camp · 魔盒与尾门阳台</span>
                  </div>
                  <p className="text-[#b8bec5]">
                    <strong className="text-[#f7f4ee]">Bronco</strong>：Camp 展开车顶帐篷、遮阳篷与石圈篝火（状态条显示 Overland Camp Deployed）。
                  </p>
                  <p className="text-[#b8bec5]">
                    <strong className="text-[#f7f4ee]">大道 Dadao</strong>：Garage 中{' '}
                    <strong className="text-[#fff0d9]">大道魔盒 Mobox</strong> 与{' '}
                    <strong className="text-[#fff0d9]">露营尾门阳台</strong> 对应 roofOff / doorsOff；Camp 后状态条显示「大道魔盒露营已展开」。
                  </p>
                  <p className="text-[#e8ba82]">
                    Bronco 露营与 Roof Off 互斥：开 Camp 会自动装回硬顶；露营中拆顶或恢复行驶会收起营地。
                  </p>
                </section>
              </div>
            </>
          )}

          {activeTab === 'recipes' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {RECIPES.map((recipe) => (
                <section
                  key={recipe.title}
                  className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold tracking-[0.03em] text-[#f7f4ee] leading-tight">
                      {recipe.title}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2a2118] border border-[#e88a3a]/40 text-[10px] font-semibold text-[#f5c792] shrink-0">
                      <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                      {recipe.tag}
                    </span>
                  </div>
                  <ol className="space-y-1 text-[#b8bec5] list-decimal list-inside">
                    {recipe.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-t border-white/10 bg-[#101316] text-[11px] text-[#8f969e] shrink-0">
          <div className="flex items-center gap-1.5">
            <span>随时按</span>
            <Keycap label="?" />
            <span>或</span>
            <Keycap label="F1" />
            <span>唤出 ·</span>
            <Keycap label="Esc" />
            <span>关闭</span>
          </div>
          <span>完整详细手册见项目根目录 USER_GUIDE.md</span>
        </div>
      </div>
    </div>
  );
}
