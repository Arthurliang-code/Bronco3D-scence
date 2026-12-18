export interface ConfigCardBadge {
  label: string;
  value: string;
}

export interface ConfigCardPayload {
  brandTitle: string;
  vehicleTitle: string;
  paintName: string;
  paintHex: string;
  accentHex: string;
  licensePlate: string;
  plateLabel: string;
  skuTags: ConfigCardBadge[];
  shareHint: string;
  timestampText: string;
}

export const CONFIG_CARD_WIDTH = 1600;
export const CONFIG_CARD_HEIGHT = 900;

const DARK_BASE = '#111418';
const CREAM = '#f7f4ee';
const DEFAULT_ACCENT = '#f2a43a';
const DEFAULT_PAINT = '#c9c4b8';

function displayFont(sizePx: number): string {
  return `700 ${sizePx}px "Barlow Condensed", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif`;
}

function bodyFont(sizePx: number): string {
  return `600 ${sizePx}px "Plus Jakarta Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif`;
}

function monoFont(sizePx: number): string {
  return `600 ${sizePx}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (!text || !Number.isFinite(maxWidth) || maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;

  const ellipsis = '…';
  const ellipsisWidth = ctx.measureText(ellipsis).width;
  if (ellipsisWidth > maxWidth) return '';

  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidateWidth = ctx.measureText(text.slice(0, mid)).width + ellipsisWidth;
    if (candidateWidth <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  if (low <= 0) return ellipsis;
  return `${text.slice(0, low).trimEnd()}${ellipsis}`;
}

export function renderConfigCardOnCanvas(
  ctx: CanvasRenderingContext2D,
  webglCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  payload: ConfigCardPayload,
): void {
  if (!ctx || !(width > 0) || !(height > 0)) return;

  const sx = width / CONFIG_CARD_WIDTH;
  const sy = height / CONFIG_CARD_HEIGHT;
  const s = Math.min(sx, sy);
  const hairline = Math.max(1, s);

  const brandTitle = (payload.brandTitle || '').trim();
  const vehicleTitle = (payload.vehicleTitle || '').trim();
  const paintName = (payload.paintName || '').trim();
  const paintHexRaw = (payload.paintHex || '').trim();
  const paintHex = (paintHexRaw || DEFAULT_PAINT).toUpperCase();
  const accentHex = (payload.accentHex || '').trim() || DEFAULT_ACCENT;
  const licensePlate = (payload.licensePlate || '').trim();
  const plateLabel = (payload.plateLabel || '').trim();
  const shareHint = (payload.shareHint || '').trim();
  const timestampText = (payload.timestampText || '').trim();
  const skuTags = Array.isArray(payload.skuTags) ? payload.skuTags : [];

  ctx.save();

  // Base fill + centered cover crop of the WebGL canvas.
  ctx.fillStyle = DARK_BASE;
  ctx.fillRect(0, 0, width, height);

  const srcW = webglCanvas ? webglCanvas.width : 0;
  const srcH = webglCanvas ? webglCanvas.height : 0;
  if (webglCanvas && srcW > 0 && srcH > 0) {
    const srcRatio = srcW / srcH;
    const targetRatio = width / height;
    let cropX = 0;
    let cropY = 0;
    let cropW = srcW;
    let cropH = srcH;

    if (srcRatio > targetRatio) {
      cropW = srcH * targetRatio;
      cropX = (srcW - cropW) / 2;
    } else if (srcRatio < targetRatio) {
      cropH = srcW / targetRatio;
      cropY = (srcH - cropH) / 2;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try {
      ctx.drawImage(webglCanvas, cropX, cropY, cropW, cropH, 0, 0, width, height);
    } catch {
      // Keep the dark base if the WebGL canvas cannot be read.
    }
  }

  // Bottom dark gradient scrim.
  const scrimTop = height * 0.6;
  const scrim = ctx.createLinearGradient(0, scrimTop, 0, height);
  scrim.addColorStop(0, 'rgba(17,20,24,0)');
  scrim.addColorStop(1, 'rgba(17,20,24,0.94)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimTop, width, height - scrimTop);

  // Top-left metadata capsule.
  const topBadgeX = 40 * sx;
  const topBadgeY = 36 * sy;
  const topBadgeH = 44 * sy;
  const topBadgePadX = 20 * sx;
  const topDotRadius = 5 * s;
  const topDotGap = 10 * sx;
  const topDividerGap = 14 * sx;

  ctx.font = bodyFont(18 * s);
  const brandWidth = brandTitle ? ctx.measureText(brandTitle).width : 0;
  ctx.font = monoFont(15 * s);
  const timeWidth = timestampText ? ctx.measureText(timestampText).width : 0;
  const hasBrand = brandTitle.length > 0;
  const hasTime = timestampText.length > 0;

  if (hasBrand || hasTime) {
    let innerWidth = 0;
    if (hasBrand) {
      innerWidth += topDotRadius * 2 + topDotGap + brandWidth;
    }
    if (hasTime) {
      innerWidth += (hasBrand ? topDividerGap * 2 + 1 : 0) + timeWidth;
    }
    const capsuleWidth = topBadgePadX * 2 + innerWidth;

    drawRoundedRect(ctx, topBadgeX, topBadgeY, capsuleWidth, topBadgeH, topBadgeH / 2);
    ctx.fillStyle = 'rgba(17, 20, 24, 0.72)';
    ctx.fill();
    ctx.lineWidth = hairline;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    const centerY = topBadgeY + topBadgeH / 2;
    let cursorX = topBadgeX + topBadgePadX;

    if (hasBrand) {
      ctx.beginPath();
      ctx.arc(cursorX + topDotRadius, centerY, topDotRadius, 0, Math.PI * 2);
      ctx.fillStyle = accentHex;
      ctx.fill();

      cursorX += topDotRadius * 2 + topDotGap;
      ctx.font = bodyFont(18 * s);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(247, 244, 238, 0.94)';
      ctx.fillText(brandTitle, cursorX, centerY);
      cursorX += brandWidth;
    }

    if (hasBrand && hasTime) {
      const dividerX = cursorX + topDividerGap;
      ctx.beginPath();
      ctx.moveTo(dividerX + 0.5, topBadgeY + topBadgeH * 0.28);
      ctx.lineTo(dividerX + 0.5, topBadgeY + topBadgeH * 0.72);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.stroke();
      cursorX = dividerX + 1 + topDividerGap;
    }

    if (hasTime) {
      ctx.font = monoFont(15 * s);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(247, 244, 238, 0.68)';
      ctx.fillText(timestampText, cursorX, centerY);
    }
  }

  // Bottom floating info card.
  const cardX = 40 * sx;
  const cardY = 688 * sy;
  const cardW = width - 80 * sx;
  const cardH = 172 * sy;
  const cardR = 18 * s;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = 'rgba(17, 20, 24, 0.88)';
  ctx.fill();
  ctx.lineWidth = hairline;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  const padX = 36 * sx;
  const innerLeft = cardX + padX;
  const innerRight = cardX + cardW - padX;
  const innerWidth = Math.max(0, innerRight - innerLeft);
  const row1Y = cardY + 56 * sy;
  const row2Y = cardY + 120 * sy;

  // First row: share hint on the right.
  let shareWidth = 0;
  if (shareHint) {
    ctx.font = bodyFont(17 * s);
    const maxShareWidth = Math.min(440 * sx, innerWidth * 0.32);
    const shareText = truncateText(ctx, shareHint, maxShareWidth);
    if (shareText) {
      shareWidth = ctx.measureText(shareText).width;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(247, 244, 238, 0.68)';
      ctx.fillText(shareText, innerRight, row1Y);
    }
  }

  const row1RightLimit = innerRight - (shareWidth > 0 ? shareWidth + 28 * sx : 0);
  const leftAvailable = Math.max(0, row1RightLimit - innerLeft);

  // Plate micro-badge (reserved space before sizing title/paint).
  const plateFontSize = 15 * s;
  const platePadX = 12 * sx;
  const plateHeight = 32 * sy;
  let plateText = '';
  let plateWidth = 0;
  if (licensePlate) {
    ctx.font = monoFont(plateFontSize);
    const rawPlate = plateLabel ? `${plateLabel} · ${licensePlate}` : licensePlate;
    const maxPlateTextWidth = Math.min(230 * sx, Math.max(0, innerWidth * 0.2));
    plateText = truncateText(ctx, rawPlate, maxPlateTextWidth);
    if (plateText) {
      plateWidth = ctx.measureText(plateText).width + platePadX * 2;
    }
  }

  // Left cluster: vehicle title + paint swatch + paint label + plate badge.
  const swatchRadius = 11 * s;
  const swatchDiameter = swatchRadius * 2;
  const swatchGap = 12 * sx;
  const titleGap = 22 * sx;
  const paintPlateGap = 16 * sx;
  const swatchBlock = swatchDiameter + swatchGap;
  const plateBlock = plateWidth > 0 ? plateWidth + paintPlateGap : 0;
  const fixedOverhead = swatchBlock + plateBlock;

  const paintRaw = paintName ? `${paintName} · ${paintHex}` : paintHex;
  const paintMaxWidth = Math.min(
    300 * sx,
    Math.max(0, leftAvailable - fixedOverhead - titleGap - 120 * sx),
  );
  ctx.font = bodyFont(19 * s);
  const paintText = truncateText(ctx, paintRaw, paintMaxWidth);
  const paintWidth = paintText ? ctx.measureText(paintText).width : 0;

  const titleBudget = Math.max(0, leftAvailable - fixedOverhead - titleGap - paintWidth);
  ctx.font = displayFont(42 * s);
  const titleText = truncateText(ctx, vehicleTitle, titleBudget);
  const titleWidth = titleText ? ctx.measureText(titleText).width : 0;

  let cursorX = innerLeft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (titleText) {
    ctx.font = displayFont(42 * s);
    ctx.fillStyle = CREAM;
    ctx.fillText(titleText, cursorX, row1Y);
    cursorX += titleWidth + titleGap;
  }

  const swatchCenterX = cursorX + swatchRadius;
  ctx.beginPath();
  ctx.arc(swatchCenterX, row1Y, swatchRadius, 0, Math.PI * 2);
  ctx.fillStyle = paintHexRaw || DEFAULT_PAINT;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 2 * s);
  ctx.strokeStyle = CREAM;
  ctx.stroke();
  cursorX += swatchBlock;

  if (paintText) {
    ctx.font = bodyFont(19 * s);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(247, 244, 238, 0.82)';
    ctx.fillText(paintText, cursorX, row1Y);
    cursorX += paintWidth;
  }

  if (plateWidth > 0 && plateText) {
    if (cursorX > innerLeft) cursorX += paintPlateGap;
    const plateY = row1Y - plateHeight / 2;
    drawRoundedRect(ctx, cursorX, plateY, plateWidth, plateHeight, 8 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.lineWidth = hairline;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    ctx.font = monoFont(plateFontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(247, 244, 238, 0.88)';
    ctx.fillText(plateText, cursorX + plateWidth / 2, row1Y);
  }

  // Second row: SKU tag capsules with overflow counter.
  const chipEntries: string[] = [];
  for (const badge of skuTags) {
    if (!badge) continue;
    const label = typeof badge.label === 'string' ? badge.label.trim() : '';
    const value = typeof badge.value === 'string' ? badge.value.trim() : '';
    if (label && value) {
      chipEntries.push(`${label} · ${value}`);
    } else if (label || value) {
      chipEntries.push(label || value);
    }
  }

  if (chipEntries.length > 0 && innerWidth > 0) {
    const chipH = 38 * sy;
    const chipPadX = 16 * sx;
    const chipGap = 12 * sx;
    const chipRadius = chipH / 2;
    const chipFontSize = 16 * s;
    const chipTextMaxWidth = Math.max(0, innerWidth - chipPadX * 2);

    ctx.font = bodyFont(chipFontSize);
    const measured: Array<{ text: string; width: number }> = [];
    for (const rawText of chipEntries) {
      const text = truncateText(ctx, rawText, chipTextMaxWidth);
      if (!text) continue;
      measured.push({
        text,
        width: ctx.measureText(text).width + chipPadX * 2,
      });
    }

    let placed = 0;
    let usedWidth = 0;
    for (let i = 0; i < measured.length; i++) {
      const requirement = (placed > 0 ? chipGap : 0) + measured[i].width;
      if (usedWidth + requirement > innerWidth) break;
      usedWidth += requirement;
      placed += 1;
    }

    let remaining = measured.length - placed;
    const measureCounter = (count: number): { text: string; width: number } => {
      const text = `+${count}`;
      return {
        text,
        width: ctx.measureText(text).width + chipPadX * 2,
      };
    };

    let counter = remaining > 0 ? measureCounter(remaining) : null;
    while (counter && placed > 0) {
      const requirement = chipGap + counter.width;
      if (usedWidth + requirement <= innerWidth) break;
      placed -= 1;
      remaining += 1;
      usedWidth -= measured[placed].width + (placed > 0 ? chipGap : 0);
      counter = measureCounter(remaining);
    }

    const chipY = row2Y - chipH / 2;
    let chipX = innerLeft;
    ctx.font = bodyFont(chipFontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawChip = (text: string, chipWidth: number, isCounter: boolean): void => {
      drawRoundedRect(ctx, chipX, chipY, chipWidth, chipH, chipRadius);
      ctx.fillStyle = isCounter ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.07)';
      ctx.fill();
      ctx.lineWidth = hairline;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCounter ? accentHex : 'rgba(247, 244, 238, 0.9)';
      ctx.fillText(text, chipX + chipWidth / 2, row2Y);
      chipX += chipWidth + chipGap;
    };

    for (let i = 0; i < placed; i++) {
      drawChip(measured[i].text, measured[i].width, false);
    }
    if (counter && remaining > 0) {
      if (chipX + counter.width <= innerRight + 0.5) {
        drawChip(counter.text, counter.width, true);
      }
    }
  }

  ctx.restore();
}
