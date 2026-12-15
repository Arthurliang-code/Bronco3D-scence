import { memo, useState } from 'react';
import {
  Camera,
  Compass,
  Gamepad2,
  Gauge,
  Keyboard,
  RotateCcw,
  Settings2,
  Sparkles,
  Tent,
  Volume2,
  X,
} from 'lucide-react';
import { getMessages, type Locale } from '../utils/i18n';

interface GuideModalProps {
  open: boolean;
  locale: Locale;
  onToggleLocale: () => void;
  onClose: () => void;
}

type GuideTabId = 'quickstart' | 'shortcuts' | 'offroad' | 'recipes';

function Keycap({ label }: { label: string }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded bg-[#0c0e11] border border-white/18 text-[11px] font-mono-nums font-semibold text-[#f7f4ee] shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]">
      {label}
    </kbd>
  );
}

export const GuideModal = memo(function GuideModal({
  open,
  locale,
  onToggleLocale,
  onClose,
}: GuideModalProps) {
  const [activeTab, setActiveTab] = useState<GuideTabId>('quickstart');

  if (!open) return null;

  const msg = getMessages(locale);
  const g = msg.guide;
  const tabs: { id: GuideTabId; label: string }[] = [
    { id: 'quickstart', label: g.tabs.quickstart },
    { id: 'shortcuts', label: g.tabs.shortcuts },
    { id: 'offroad', label: g.tabs.offroad },
    { id: 'recipes', label: g.tabs.recipes },
  ];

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
        className="w-[min(780px,95vw)] max-h-[86vh] flex flex-col rounded-xl bg-[#111418]/[0.96] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.72)] text-[#ece8df] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-[#d94e28] shrink-0" aria-hidden="true" />
              <h2
                id="bronco-guide-title"
                className="font-display text-xl sm:text-2xl font-bold tracking-[0.04em] text-[#f7f4ee] leading-none"
              >
                {g.title}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#a5abb2]">{g.subtitle}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLocale}
              title={msg.localeToggle.switchToTitle}
              aria-label={msg.localeToggle.ariaLabel}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border border-white/12 bg-[#1a1f24] hover:bg-[#262d34] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
            >
              <span className={locale === 'zh' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>中</span>
              <span className="text-white/25">/</span>
              <span className={locale === 'en' ? 'text-[#f7f4ee]' : 'text-[#848a91]'}>EN</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={g.closeAria}
              title={g.closeTitle}
              className="inline-flex items-center justify-center p-1.5 rounded-lg text-[#a5abb2] hover:text-[#f7f4ee] hover:bg-[#23282e] border border-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e88a3a]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="px-5 pt-3 pb-2.5 border-b border-white/8 shrink-0">
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0c0e11] border border-white/10"
            role="tablist"
            aria-label={g.tabsAria}
          >
            {tabs.map((tab) => {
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                  <Compass className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span>{g.quickstart.biomesTitle}</span>
                </div>
                <p className="text-[#b8bec5]">
                  {g.quickstart.biomesBodyPrefix}{' '}
                  <strong className="text-[#f7f4ee]">
                    {msg.biomes.label.desert} / {msg.biomes.label.forest} / {msg.biomes.label.snow}
                  </strong>{' '}
                  {g.quickstart.biomesBodyMid} <Keycap label="Space" />{' '}
                  {g.quickstart.biomesBodySuffix}
                </p>
                <p className="text-[#9ea4ab]">{g.quickstart.biomesOrbitNote}</p>
              </section>

              <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                  <Gamepad2 className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span>{g.quickstart.vehiclesTitle}</span>
                </div>
                <ul className="space-y-1 text-[#b8bec5]">
                  {g.quickstart.vehiclesBullets.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <p className="text-[#9ea4ab]">{g.quickstart.vehiclesPaintNote}</p>
                <p className="text-[#9ea4ab]">{g.quickstart.vehiclesDadaoNote}</p>
              </section>

              <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                  <Camera className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span>{g.quickstart.cameraTitle}</span>
                </div>
                <p className="text-[#b8bec5]">
                  {g.quickstart.cameraBodyPrefix}{' '}
                  <strong className="text-[#f7f4ee]">{msg.toggles.photo}</strong>{' '}
                  {g.quickstart.cameraBodyMid} <Keycap label="C" /> {g.quickstart.cameraBodySuffix}
                </p>
              </section>

              <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f7f4ee] font-semibold">
                  <Volume2 className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span>{g.quickstart.audioTitle}</span>
                </div>
                <p className="text-[#b8bec5]">
                  {g.quickstart.audioBodyPrefix} <Keycap label="B" />{' '}
                  {g.quickstart.audioBodySuffix}
                </p>
                <p className="text-[#9ea4ab]">{g.quickstart.audioTelemetryNote}</p>
              </section>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-[#1e1a15] border border-[#e88a3a]/35 px-3 py-2 text-[#f3cfa0]">
                <Keyboard className="w-4 h-4 shrink-0 text-[#e88a3a]" aria-hidden="true" />
                <span>
                  {g.shortcuts.plateBannerPrefix}
                  <strong className="text-[#fff3e2]">{g.shortcuts.plateBannerHighlight}</strong>
                  {g.shortcuts.plateBannerSuffix}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {g.shortcuts.items.map((item) => (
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
              {/* Bronco G.O.A.T. Modes Table */}
              <section className="space-y-2">
                <h3 className="font-display text-base font-bold tracking-[0.04em] text-[#f7f4ee]">
                  {g.offroad.broncoTableTitle}
                </h3>
                <div className="overflow-x-auto rounded-lg border border-white/10">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0e1114] text-[11px] uppercase tracking-wider text-[#9ea4ab] border-b border-white/10">
                        <th className="py-2 px-3">{g.offroad.colMode}</th>
                        <th className="py-2 px-2.5">{g.offroad.colCruise}</th>
                        <th className="py-2 px-2.5">{g.offroad.colManual}</th>
                        <th className="py-2 px-3">{g.offroad.colTraits}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 bg-[#181c20]">
                      {g.offroad.goatRows.map((row) => (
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

              {/* Dadao ATS 6-Mode Table */}
              <section className="space-y-2">
                <h3 className="font-display text-base font-bold tracking-[0.04em] text-[#f7f4ee]">
                  {g.offroad.dadaoTableTitle}
                </h3>
                <div className="overflow-x-auto rounded-lg border border-white/10">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0e1114] text-[11px] uppercase tracking-wider text-[#9ea4ab] border-b border-white/10">
                        <th className="py-2 px-3">{g.offroad.colMode}</th>
                        <th className="py-2 px-2.5">{g.offroad.colCruise}</th>
                        <th className="py-2 px-2.5">{g.offroad.colManual}</th>
                        <th className="py-2 px-3">{g.offroad.colTraits}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 bg-[#181c20]">
                      {g.offroad.dadaoRows.map((row) => (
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

              {/* Dadao Crawl Control + Tank Turn Card */}
              <section className="rounded-lg bg-[#18211f] border border-[#34d399]/30 p-3.5 space-y-2">
                <div className="font-semibold text-[#f7f4ee] flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-[#34d399]" aria-hidden="true" />
                  <span>{g.offroad.dadaoAssistTitle}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[#c7d3ce]">
                  <div className="flex items-start gap-2">
                    <Gauge className="w-3.5 h-3.5 text-[#34d399] shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{g.offroad.crawlDesc}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <RotateCcw className="w-3.5 h-3.5 text-[#f59e0b] shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{g.offroad.tankTurnDesc}</p>
                  </div>
                </div>
              </section>

              {/* Dadao Factory Powertrain, Dampers & Kit */}
              <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#f7f4ee] flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                  <span>{g.offroad.dadaoFactoryTitle}</span>
                </div>
                <p className="text-[#b8bec5]">{g.offroad.dadaoFactoryPowertrain}</p>
                <p className="text-[#b8bec5]">{g.offroad.dadaoFactoryDamper}</p>
                <p className="text-[#b8bec5]">{g.offroad.dadaoFactoryKit}</p>
              </section>

              {/* Manual Driving + Camp / Collision */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#f7f4ee]">
                    {g.offroad.manualCollisionTitle}
                  </div>
                  <p className="text-[#b8bec5]">{g.offroad.manualCollisionBody}</p>
                  <p className="text-[#9ea4ab]">{g.offroad.manualTouchNote}</p>
                </section>

                <section className="rounded-lg bg-[#1a1e23] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-[#f7f4ee]">
                    <Tent className="w-3.5 h-3.5 text-[#e88a3a]" aria-hidden="true" />
                    <span>{g.offroad.campTitle}</span>
                  </div>
                  <p className="text-[#b8bec5]">{g.offroad.campBroncoDesc}</p>
                  <p className="text-[#b8bec5]">{g.offroad.campDadaoDesc}</p>
                  <p className="text-[#e8ba82]">{g.offroad.campRoofNote}</p>
                </section>
              </div>
            </>
          )}

          {activeTab === 'recipes' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {g.recipes.map((recipe) => (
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
            <span>{g.footerPress}</span>
            <Keycap label="?" />
            <span>{g.footerOr}</span>
            <Keycap label="F1" />
            <span>{g.footerOpen}</span>
            <Keycap label="Esc" />
            <span>{g.footerClose}</span>
          </div>
          <span>{g.footerManual}</span>
        </div>
      </div>
    </div>
  );
});
