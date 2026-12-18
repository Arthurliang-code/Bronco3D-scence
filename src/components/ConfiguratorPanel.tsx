import { memo, useId, type CSSProperties } from 'react';
import { Check, ImageDown, Link2, Loader2, Lock, Play, RotateCcw } from 'lucide-react';
import {
  BRONCO_PAINTS,
  DADAO_PAINTS,
  type SceneViewMode,
  type TestDrivePhase,
  type VehicleId,
} from '../types/scene';
import {
  applyConfigPatch,
  evaluateOptionAvailability,
  getCatalogForVehicle,
  isDefaultVehicleConfig,
  readConfigField,
  type CatalogOption,
  type OptionAvailability,
  type VehicleConfig,
} from '../types/catalog';
import type { I18nDict } from '../utils/i18n';

export type ShareActionState = 'idle' | 'copied' | 'failed';
export type CardActionState = 'idle' | 'saved';

export interface ConfiguratorPanelProps {
  config: VehicleConfig;
  campMode: boolean;
  msg: I18nDict;
  accentColor: string;
  compact?: boolean;
  dense?: boolean;
  viewMode: SceneViewMode;
  testDrivePhase: TestDrivePhase;
  shareState: ShareActionState;
  shareFallbackUrl?: string | null;
  cardState: CardActionState;
  onPatchConfig: (patch: Partial<VehicleConfig>) => void;
  onResetConfig: () => void;
  onShareConfig: () => void;
  onExportConfigCard: () => void;
  onStartTestDrive: () => void;
  onCancelTestDrive: () => void;
}

interface EvaluatedOption {
  option: CatalogOption;
  availability: OptionAvailability;
  isSelected: boolean;
}

function getPaintName(msg: I18nDict, vehicle: VehicleId, paintId: string): string {
  const paints = vehicle === 'dadao' ? DADAO_PAINTS : BRONCO_PAINTS;
  const paint = paints.find((item) => item.id === paintId);
  if (paint) {
    return msg.garage.paintNames[paint.id] ?? paint.name;
  }
  return msg.garage.paintNames[paintId] ?? paintId;
}

function getPaintHex(vehicle: VehicleId, paintId: string): string {
  const paints = vehicle === 'dadao' ? DADAO_PAINTS : BRONCO_PAINTS;
  return paints.find((item) => item.id === paintId)?.hex ?? '#6b7280';
}

function getOptionLabel(msg: I18nDict, option: CatalogOption): string {
  const labels = msg.configurator.options as unknown as Record<string, string>;
  return labels[option.labelKey] ?? option.labelKey;
}

function getLockReason(msg: I18nDict, reasonKey: string | undefined): string | undefined {
  if (!reasonKey) return undefined;
  const reasons = msg.configurator.lockReasons as unknown as Record<string, string>;
  return reasons[reasonKey] ?? reasonKey;
}

function groupEntriesByField(entries: EvaluatedOption[]): EvaluatedOption[][] {
  const groups: EvaluatedOption[][] = [];
  const groupIndex = new Map<string, number>();
  for (const entry of entries) {
    const groupKey = entry.option.field;
    const index = groupIndex.get(groupKey);
    if (index === undefined) {
      groupIndex.set(groupKey, groups.length);
      groups.push([entry]);
    } else {
      groups[index].push(entry);
    }
  }
  return groups;
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.trim().replace('#', '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return hex;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const ConfiguratorPanel = memo(function ConfiguratorPanel({
  config,
  campMode,
  msg,
  accentColor,
  compact = false,
  dense = false,
  viewMode,
  testDrivePhase,
  shareState,
  shareFallbackUrl,
  cardState,
  onPatchConfig,
  onResetConfig,
  onShareConfig,
  onExportConfigCard,
  onStartTestDrive,
  onCancelTestDrive,
}: ConfiguratorPanelProps) {
  const idPrefix = useId();
  const tight = compact || dense;
  const catalog = getCatalogForVehicle(config.vehicle);

  const categorized = catalog.categories.map((category) => ({
    category,
    entries: catalog.optionsByCategory[category.id].map((option) => ({
      option,
      availability: evaluateOptionAvailability(config, option, { campMode }),
      isSelected: readConfigField(config, option.field) === option.value,
    })),
  }));

  const lockedReasons: string[] = [];
  for (const { entries } of categorized) {
    for (const { availability } of entries) {
      if (availability.status !== 'locked') continue;
      const reason =
        getLockReason(msg, availability.reasonKey) ??
        msg.configurator.lockReasons.incompatibleVehicle;
      if (!lockedReasons.includes(reason)) {
        lockedReasons.push(reason);
      }
    }
  }

  const activePaintName = getPaintName(msg, config.vehicle, config.paintId);
  const isDefault = isDefaultVehicleConfig(config);
  const shareLabel =
    shareState === 'copied'
      ? msg.configurator.actions.shareCopied
      : shareState === 'failed'
        ? msg.configurator.actions.shareFailed
        : msg.configurator.actions.shareConfig;
  const cardSaved = cardState === 'saved';
  const cardLabel = cardSaved
    ? msg.configurator.actions.exportSaved
    : msg.configurator.actions.exportCard;
  const testDriveActive = testDrivePhase !== 'idle';
  const testDriveLabel =
    testDrivePhase === 'preparing'
      ? msg.configurator.actions.testDrivePreparing
      : testDrivePhase === 'camera-blend'
        ? msg.configurator.actions.testDriveLaunching
        : msg.configurator.actions.testDrive;
  const testDriveTitle =
    testDrivePhase === 'idle'
      ? msg.configurator.actions.testDriveTitle
      : msg.configurator.actions.testDriveCancel;
  const handleTestDriveClick =
    testDrivePhase === 'idle' ? onStartTestDrive : onCancelTestDrive;

  const handleSelectOption = (option: CatalogOption) => {
    const nextConfig = applyConfigPatch(config, option.field, option.value);
    onPatchConfig(nextConfig);
  };

  const rootStyle: CSSProperties & Record<'--cfg-accent', string> = {
    '--cfg-accent': accentColor,
  };

  const rootScrollClass = dense
    ? 'max-h-[min(42vh,210px)] overflow-y-auto overflow-x-hidden scroll-smooth overscroll-contain touch-pan-y pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(247,244,238,0.22)_transparent]'
    : compact
      ? 'max-h-[min(40vh,calc(74vh-350px))] overflow-y-auto overflow-x-hidden scroll-smooth overscroll-contain touch-pan-y pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(247,244,238,0.22)_transparent]'
      : '';

  const sectionPadding = tight ? 'px-2 py-1.5' : 'px-2.5 py-2';
  const headingText = tight ? 'text-[10px]' : 'text-[11px]';
  const optionSize = dense
    ? 'px-1.5 py-0.5 text-[11px]'
    : compact
      ? 'px-2 py-1 text-[11px]'
      : 'px-2.5 py-1 text-xs';
  const actionSize = dense
    ? 'px-2 py-0.5 text-[11px]'
    : compact
      ? 'px-2 py-1 text-[11px]'
      : 'px-2.5 py-1.5 text-xs';

  const actionClass = (active: boolean, disabled: boolean) =>
    `inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cfg-accent)] ${actionSize} ${
      disabled
        ? 'cursor-not-allowed border-white/10 text-[#a3a7ad] opacity-45'
        : active
          ? 'cursor-pointer text-[#f7f4ee]'
          : 'cursor-pointer border-white/12 bg-[#0d0f12] text-[#d6d2c8] hover:bg-[#1f242a] hover:text-[#f7f4ee]'
    }`;

  return (
    <div
      role="region"
      aria-label={msg.configurator.panelAria}
      data-configurator-panel="true"
      data-view-mode={viewMode}
      style={rootStyle}
      className={`flex w-full min-w-0 max-w-full flex-col text-[#f3eee5] ${
        tight ? 'gap-1.5' : 'gap-2'
      }`}
    >
      <div
        className={`flex min-w-0 flex-col ${
          tight ? 'gap-1.5' : 'gap-2'
        } ${rootScrollClass}`}
      >
        <div
          className={`grid min-w-0 grid-cols-1 ${
            compact ? 'gap-1.5' : dense ? 'gap-1.5 sm:grid-cols-2' : 'gap-2 sm:grid-cols-2'
          }`}
        >
        {categorized.map(({ category, entries }) => {
          const headingId = `${idPrefix}-cat-${category.id}`;
          const categoryLabel = msg.configurator.categories[category.id];
          const isPaint = category.id === 'paint';
          return (
            <section
              key={category.id}
              aria-labelledby={headingId}
              data-configurator-category={category.id}
              className={`min-w-0 rounded-lg border border-white/8 bg-white/[0.025] ${sectionPadding} ${
                isPaint && !compact ? 'sm:col-span-2' : ''
              }`}
            >
              <div
                className={`flex min-w-0 items-center justify-between gap-2 ${
                  tight ? 'mb-1' : 'mb-1.5'
                }`}
              >
                <h3
                  id={headingId}
                  className={`shrink-0 font-semibold uppercase tracking-[0.08em] text-[#8e959c] ${headingText}`}
                >
                  {categoryLabel}
                </h3>
                {isPaint ? (
                  <span
                    className={`min-w-0 truncate font-semibold text-[#f3eee5] ${
                      tight ? 'text-[11px]' : 'text-xs'
                    }`}
                  >
                    {activePaintName}
                  </span>
                ) : null}
              </div>

              {isPaint ? (
                <div
                  className="flex min-w-0 flex-wrap items-center gap-2"
                  role="group"
                  aria-label={msg.garage.paintAria}
                >
                  {entries.map(({ option, availability, isSelected }) => {
                    const paintId = String(option.value);
                    const paintName = getPaintName(msg, config.vehicle, paintId);
                    const isLocked = availability.status === 'locked';
                    const lockReason = isLocked
                      ? (getLockReason(msg, availability.reasonKey) ??
                        msg.configurator.lockReasons.incompatibleVehicle)
                      : undefined;
                    const sideEffectReason =
                      availability.status === 'available'
                        ? getLockReason(msg, availability.reasonKey)
                        : undefined;
                    const tooltip = lockReason ?? sideEffectReason ?? paintName;
                    return (
                      <button
                        key={option.skuId}
                        type="button"
                        data-sku-id={option.skuId}
                        title={tooltip}
                        aria-label={msg.garage.selectPaintAria(paintName)}
                        aria-pressed={isSelected}
                        aria-disabled={isLocked ? 'true' : undefined}
                        disabled={isLocked}
                        onClick={() => handleSelectOption(option)}
                        className={`relative h-5 w-5 shrink-0 rounded-full transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cfg-accent)] ${
                          isLocked
                            ? 'cursor-not-allowed opacity-45'
                            : isSelected
                              ? 'scale-105 cursor-pointer ring-2 ring-[#f7f4ee] ring-offset-2 ring-offset-[#111418]'
                              : 'cursor-pointer border border-white/25 hover:scale-105'
                        }`}
                        style={{
                          backgroundColor:
                            option.swatchHex ?? getPaintHex(config.vehicle, paintId),
                        }}
                      >
                        {isLocked ? (
                          <Lock
                            className="absolute inset-0 m-auto h-2.5 w-2.5 text-[#f7f4ee] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`flex min-w-0 flex-wrap items-center ${
                    tight ? 'gap-1' : 'gap-1.5'
                  }`}
                  role="group"
                  aria-labelledby={headingId}
                >
                  {groupEntriesByField(entries).map((group) => (
                    <div
                      key={group[0].option.field}
                      className="flex min-w-0 max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-white/8 bg-[#0d0f12] p-0.5"
                    >
                      {group.map(({ option, availability, isSelected }) => {
                        const isLocked = availability.status === 'locked';
                        const lockReason = isLocked
                          ? (getLockReason(msg, availability.reasonKey) ??
                            msg.configurator.lockReasons.incompatibleVehicle)
                          : undefined;
                        const sideEffectReason =
                          availability.status === 'available'
                            ? getLockReason(msg, availability.reasonKey)
                            : undefined;
                        const tooltip = lockReason ?? sideEffectReason;
                        const label = getOptionLabel(msg, option);
                        return (
                          <button
                            key={option.skuId}
                            type="button"
                            data-sku-id={option.skuId}
                            title={tooltip}
                            aria-pressed={isSelected}
                            aria-disabled={isLocked ? 'true' : undefined}
                            disabled={isLocked}
                            onClick={() => handleSelectOption(option)}
                            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cfg-accent)] ${optionSize} ${
                              isLocked
                                ? 'cursor-not-allowed border-white/8 text-[#a3a7ad] opacity-45'
                                : isSelected
                                  ? 'cursor-pointer text-[#f7f4ee]'
                                  : 'cursor-pointer border-transparent text-[#a3a7ad] hover:bg-white/[0.04] hover:text-[#f0ede6]'
                            }`}
                            style={
                              isSelected && !isLocked
                                ? {
                                    backgroundColor: hexToRgba(accentColor, 0.2),
                                    borderColor: hexToRgba(accentColor, 0.55),
                                  }
                                : undefined
                            }
                          >
                            {isLocked ? (
                              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : null}
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {lockedReasons.length > 0 ? (
        <div
          role="note"
          className={`flex items-start gap-1.5 rounded-lg border border-white/8 bg-[#0d0f12] text-[#a5a8ad] ${
            tight ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
          }`}
        >
          <Lock className="mt-[1px] h-3 w-3 shrink-0 text-[#8e959c]" aria-hidden="true" />
          <span className="min-w-0 leading-snug">{lockedReasons.join(' · ')}</span>
        </div>
      ) : null}
      </div>

      <div
        className={`flex flex-col border-t border-white/8 ${
          tight ? 'gap-1.5 pt-1.5' : 'gap-2 pt-2'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-test-drive-cta="true"
            data-test-drive-phase={testDrivePhase}
            onClick={handleTestDriveClick}
            title={testDriveTitle}
            aria-busy={testDriveActive}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-bold transition-[filter,transform] duration-150 cursor-pointer hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f7f4ee] ${actionSize} ${
              testDriveActive ? 'opacity-95' : ''
            }`}
            style={{
              backgroundColor: accentColor,
              borderColor: accentColor,
              color: '#12100d',
              boxShadow: `0 4px 14px ${hexToRgba(accentColor, 0.32)}`,
            }}
          >
            {testDriveActive ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
            )}
            <span>{testDriveLabel}</span>
          </button>

          <button
            type="button"
            onClick={onShareConfig}
            title={msg.configurator.actions.shareTitle}
            className={actionClass(shareState === 'copied', false)}
            style={
              shareState === 'copied'
                ? {
                    backgroundColor: hexToRgba(accentColor, 0.18),
                    borderColor: hexToRgba(accentColor, 0.55),
                  }
                : undefined
            }
          >
            {shareState === 'copied' ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{shareLabel}</span>
          </button>

          <button
            type="button"
            onClick={onExportConfigCard}
            title={msg.configurator.actions.exportTitle}
            className={actionClass(cardSaved, false)}
            style={
              cardSaved
                ? {
                    backgroundColor: hexToRgba(accentColor, 0.18),
                    borderColor: hexToRgba(accentColor, 0.55),
                  }
                : undefined
            }
          >
            {cardSaved ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ImageDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{cardLabel}</span>
          </button>

          <button
            type="button"
            onClick={onResetConfig}
            disabled={isDefault}
            aria-disabled={isDefault ? 'true' : undefined}
            title={msg.configurator.actions.resetTitle}
            className={`${actionClass(false, isDefault)} ml-auto`}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{msg.configurator.actions.resetDefault}</span>
          </button>
        </div>

        {shareState === 'failed' && shareFallbackUrl ? (
          <input
            type="text"
            readOnly
            value={shareFallbackUrl}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={msg.configurator.actions.shareFailed}
            className="w-full min-w-0 rounded-lg border border-white/10 bg-[#0d0f12] px-2.5 py-1.5 font-mono-nums text-[11px] text-[#d6d2c8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cfg-accent)]"
          />
        ) : null}
      </div>
    </div>
  );
});
