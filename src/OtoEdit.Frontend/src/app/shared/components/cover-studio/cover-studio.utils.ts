import { CoverLayer } from '../../../core/models/youtube-package.model';

export interface CanvasPresetSize {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const STUDIO_CANVAS_PRESETS: CanvasPresetSize[] = [
  { id: '16:9', label: '16:9 YouTube (1920×1080)', width: 1920, height: 1080 },
  { id: '9:16', label: '9:16 Shorts/Reels (1080×1920)', width: 1080, height: 1920 },
  { id: '1:1', label: '1:1 Kare Gönderi (1080×1080)', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 Portre (1080×1350)', width: 1080, height: 1350 },
  { id: '4:3', label: '4:3 Sunum (1440×1080)', width: 1440, height: 1080 }
];

export const PHOTOSHOP_BLEND_MODES: { value: string; label: string }[] = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Çoğalt (Multiply)' },
  { value: 'screen', label: 'Ekran (Screen)' },
  { value: 'overlay', label: 'Kaplama (Overlay)' },
  { value: 'soft-light', label: 'Yumuşak Işık (Soft Light)' },
  { value: 'hard-light', label: 'Sert Işık (Hard Light)' },
  { value: 'darken', label: 'Koyulaştır (Darken)' },
  { value: 'lighten', label: 'Açıklaştır (Lighten)' },
  { value: 'color-dodge', label: 'Renk Soldurma (Dodge)' },
  { value: 'color-burn', label: 'Renk Yakma (Burn)' },
  { value: 'difference', label: 'Fark (Difference)' },
  { value: 'exclusion', label: 'Hariç Tut (Exclusion)' },
  { value: 'hue', label: 'Ton (Hue)' },
  { value: 'saturation', label: 'Doygunluk (Saturation)' },
  { value: 'color', label: 'Renk (Color)' },
  { value: 'luminosity', label: 'Parlaklık (Luminosity)' }
];

let _measureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!_measureCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    _measureCtx = c.getContext('2d');
  }
  return _measureCtx;
}

/**
 * Tek satır veya çok satırlı bir metni hedef kutu genişliğine KELİME KIRMADAN sığdırır
 * ve hesaplanan gerçek yüksekliği döndürür.
 */
export function fitTextToBox(
  text: string,
  fontFamily: string,
  fontWeight: string,
  desiredFontSize: number,
  maxWidth: number,
  lineHeight: number,
  minFontSize = 26,
  strokeWidth = 0
): { fontSize: number; renderedHeight: number; lineCount: number } {
  const clean = (text || '').trim();
  if (!clean) {
    return { fontSize: desiredFontSize, renderedHeight: desiredFontSize * lineHeight, lineCount: 1 };
  }

  const lines = clean.split('\n').map((s) => s.trim()).filter(Boolean);
  const ctx = getMeasureCtx();
  const safeMaxW = Math.max(80, maxWidth - strokeWidth * 1.6 - 14);
  let fs = Math.max(minFontSize, desiredFontSize);

  if (ctx) {
    const isItalic = (fontWeight || '').toLowerCase().includes('italic');
    const weightNum = (fontWeight || '900').replace(/italic/gi, '').trim() || '900';
    while (fs > minFontSize) {
      ctx.font = `${isItalic ? 'italic ' : ''}${weightNum} ${fs}px "${fontFamily || 'Public Sans'}", sans-serif`;
      let allFit = true;
      for (const ln of lines) {
        if (ctx.measureText(ln).width > safeMaxW) {
          allFit = false;
          break;
        }
      }
      if (allFit) break;
      fs -= 2;
    }
  }

  const renderedHeight = Math.round(lines.length * fs * (lineHeight || 1.0));
  return { fontSize: fs, renderedHeight, lineCount: lines.length };
}

/**
 * Arayış kanalının imza başlıklarını birbirinin üstüne binmeyecek ve
 * kelimeyi bölmeden kutuya sığacak şekilde otomatik hizalar + Beyaz Şerit / Kırmızı Yazı standardını uygular.
 */
export function autoLayoutSignatureTypography(layers: CoverLayer[]): CoverLayer[] {
  const white = layers.find((l) => l.id === 'layer_headline_white' || l.id === 'txt_top');
  const yellow = layers.find((l) => l.id === 'layer_headline_yellow' || l.id === 'txt_mid');
  const rect = layers.find((l) => l.id === 'layer_banner_rect' || l.id === 'badge_bg');
  const badge = layers.find((l) => l.id === 'layer_badge_text' || l.id === 'badge_txt');

  if (!white && !yellow && !badge) return layers;

  const whiteFit = white
    ? fitTextToBox(
        white.text || '',
        white.fontFamily || 'Public Sans',
        white.fontWeight || '900 italic',
        Math.min(140, Math.max(82, white.fontSize || 132)),
        white.width || 950,
        white.lineHeight || 0.98,
        48,
        white.strokeWidth ?? 0
      )
    : null;

  const yellowFit = yellow
    ? fitTextToBox(
        yellow.text || '',
        yellow.fontFamily || 'Public Sans',
        yellow.fontWeight || '900 italic',
        Math.min(158, Math.max(92, yellow.fontSize || 148)),
        yellow.width || 950,
        yellow.lineHeight || 0.98,
        50,
        yellow.strokeWidth ?? 0
      )
    : null;

  const badgeTextLen = (badge?.text || '').trim().length;
  const rectW = rect?.width || 820;
  const targetBadgeWidth = Math.max(260, rectW - 40);
  const badgeFit = badge
    ? fitTextToBox(
        badge.text || '',
        badge.fontFamily || 'Public Sans',
        badge.fontWeight || '900',
        badgeTextLen > 20 ? 50 : 58,
        targetBadgeWidth,
        1.0,
        30,
        badge.strokeWidth || 0
      )
    : null;

  const topY = white ? Math.min(280, Math.max(155, white.y || 215)) : 215;
  const whiteH = whiteFit ? whiteFit.renderedHeight : 0;
  const yellowY = topY + (white ? whiteH + 6 : 0);
  const yellowH = yellowFit ? yellowFit.renderedHeight : 0;
  const badgeRectY = yellowY + (yellow ? yellowH + 22 : 180);
  const badgeRectH = rect?.height || 96;

  return layers.map((l) => {
    if (white && l.id === white.id && whiteFit) {
      return {
        ...l,
        y: topY,
        fontFamily: 'Public Sans',
        fontSize: whiteFit.fontSize,
        height: whiteFit.renderedHeight + 12,
        lineHeight: l.lineHeight || 0.98,
        strokeWidth: 0,
        skewX: l.skewX ?? -0.06
      };
    }
    if (yellow && l.id === yellow.id && yellowFit) {
      return {
        ...l,
        y: yellowY,
        fontFamily: 'Public Sans',
        fontSize: yellowFit.fontSize,
        height: yellowFit.renderedHeight + 16,
        lineHeight: l.lineHeight || 0.98,
        strokeWidth: 0,
        skewX: l.skewX ?? -0.06
      };
    }
    if (rect && l.id === rect.id) {
      return {
        ...l,
        y: badgeRectY,
        fill: '#FFFFFF',
        cornerRadius: 0,
        skewX: l.skewX ?? -0.22
      };
    }
    if (badge && l.id === badge.id && badgeFit) {
      const rx = rect ? rect.x + 20 : l.x;
      const rw = rect ? Math.max(240, rect.width - 40) : l.width;
      const centeredY = badgeRectY + Math.max(10, Math.round((badgeRectH - badgeFit.fontSize) / 2) + 2);
      return {
        ...l,
        x: rx,
        y: centeredY,
        width: rw,
        height: badgeFit.fontSize + 14,
        fontFamily: 'Public Sans',
        fontSize: badgeFit.fontSize,
        fill: '#8B0000',
        strokeWidth: 0,
        skewX: l.skewX ?? -0.06
      };
    }
    return l;
  });
}

/**
 * İmza Arayış şablonunun temiz 8 katmanlı başlangıç düzenini kurar.
 */
export function buildSignatureTemplateLayers(
  templateId: string,
  badgeDefault: string,
  canvasWidth = 1920,
  canvasHeight = 1080
): CoverLayer[] {
  const cleanBadge = (badgeDefault || 'ÖZGÜR İRADE #3').toLocaleUpperCase('tr-TR');

  if (templateId === 'blank_studio') {
    return [
      {
        id: 'layer_bg',
        type: 'ai_background',
        name: 'Tuval Arka Planı',
        x: 0,
        y: 0,
        width: canvasWidth,
        height: canvasHeight,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        blurRadius: 0,
        brightness: 0,
        contrast: 0
      }
    ];
  }

  if (templateId === 'arayis_reverse_v1') {
    return autoLayoutSignatureTypography([
      {
        id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 2, brightness: -0.06, contrast: 10
      },
      {
        id: 'layer_vignette', type: 'shape_rect', shapeKind: 'gradient_vignette', name: 'Atmosferik Vinyet',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 0.42, visible: true, locked: true, zIndex: 2,
        gradientColor1: 'rgba(5,8,16,0.0)', gradientColor2: 'rgba(5,8,16,0.85)', gradientAngle: 180
      },
      {
        id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sol Portre)',
        x: 62, y: 52, width: 880, height: 994, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 3, shadowColor: '#000000', shadowBlur: 34, shadowOpacity: 0.72
      },
      {
        id: 'layer_banner_rect', type: 'shape_rect', shapeKind: 'rect', name: 'Beyaz Alt Şerit',
        x: 910, y: 690, width: 820, height: 96, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.22,
        opacity: 1, visible: true, locked: false, zIndex: 4, fill: '#FFFFFF', cornerRadius: 0, shadowColor: '#000000', shadowBlur: 24, shadowOpacity: 0.55
      },
      {
        id: 'layer_badge_text', type: 'text', name: 'Bordo Alt Başlık',
        x: 930, y: 708, width: 780, height: 68, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
        opacity: 1, visible: true, locked: false, zIndex: 5,
        text: cleanBadge, fontFamily: 'Public Sans', fontWeight: '900', fontSize: 56, lineHeight: 1.0, align: 'center', fill: '#8B0000', stroke: '#000000', strokeWidth: 0
      },
      {
        id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
        x: 890, y: 340, width: 940, height: 320, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
        opacity: 1, visible: true, locked: false, zIndex: 6,
        text: 'DİJİTAL\nHÜCRE!', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 148, lineHeight: 0.98, align: 'left',
        fill: '#FFD400', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
      },
      {
        id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
        x: 885, y: 195, width: 940, height: 140, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
        opacity: 1, visible: true, locked: false, zIndex: 7,
        text: 'KAPISI AÇIK', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 132, lineHeight: 0.98, align: 'left',
        fill: '#FFFFFF', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
      },
      {
        id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 8, inset: 38, borderWidth: 26, stroke: '#254E8A'
      },
      {
        id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 9, inset: 0, borderWidth: 38, stroke: '#FFD000'
      }
    ]);
  }

  if (templateId === 'arayis_centered_v1') {
    return autoLayoutSignatureTypography([
      {
        id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 2, brightness: -0.06, contrast: 10
      },
      {
        id: 'layer_vignette', type: 'shape_rect', shapeKind: 'gradient_vignette', name: 'Atmosferik Vinyet',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 0.42, visible: true, locked: true, zIndex: 2,
        gradientColor1: 'rgba(5,8,16,0.0)', gradientColor2: 'rgba(5,8,16,0.85)', gradientAngle: 180
      },
      {
        id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sağ Portre)',
        x: 960, y: 52, width: 900, height: 994, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 3, shadowColor: '#000000', shadowBlur: 34, shadowOpacity: 0.72
      },
      {
        id: 'layer_banner_rect', type: 'shape_rect', shapeKind: 'rect', name: 'Beyaz Alt Şerit',
        x: 116, y: 690, width: 820, height: 96, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0,
        opacity: 1, visible: true, locked: false, zIndex: 4, fill: '#FFFFFF', cornerRadius: 0, shadowColor: '#000000', shadowBlur: 24, shadowOpacity: 0.55
      },
      {
        id: 'layer_badge_text', type: 'text', name: 'Bordo Alt Başlık',
        x: 136, y: 708, width: 780, height: 68, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0,
        opacity: 1, visible: true, locked: false, zIndex: 5,
        text: cleanBadge, fontFamily: 'Public Sans', fontWeight: '900', fontSize: 54, lineHeight: 1.0, align: 'center', fill: '#8B0000', stroke: '#000000', strokeWidth: 0
      },
      {
        id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
        x: 112, y: 340, width: 940, height: 320, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0,
        opacity: 1, visible: true, locked: false, zIndex: 6,
        text: 'DİJİTAL\nHÜCRE!', fontFamily: 'Public Sans', fontWeight: '900', fontSize: 146, lineHeight: 0.98, align: 'left',
        fill: '#FFD400', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
      },
      {
        id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
        x: 112, y: 195, width: 940, height: 140, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0,
        opacity: 1, visible: true, locked: false, zIndex: 7,
        text: 'KAPISI AÇIK', fontFamily: 'Public Sans', fontWeight: '900', fontSize: 130, lineHeight: 0.98, align: 'left',
        fill: '#FFFFFF', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
      },
      {
        id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 8, inset: 38, borderWidth: 26, stroke: '#254E8A'
      },
      {
        id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
        x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 9, inset: 0, borderWidth: 38, stroke: '#FFD000'
      }
    ]);
  }

  // Varsayılan: Arayış İmza Kapak Şablonu (Sol Eğik Dev Tipografi + Arkaya Giren Beyaz Paralelkenar Şerit + Sağ Portre)
  return autoLayoutSignatureTypography([
    {
      id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
      x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
      opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 2, brightness: -0.06, contrast: 10
    },
    {
      id: 'layer_vignette', type: 'shape_rect', shapeKind: 'gradient_vignette', name: 'Atmosferik Vinyet',
      x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
      opacity: 0.42, visible: true, locked: true, zIndex: 2,
      gradientColor1: 'rgba(5,8,16,0.0)', gradientColor2: 'rgba(5,8,16,0.85)', gradientAngle: 180
    },
    {
      id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sağ Portre)',
      x: 878, y: 52, width: 980, height: 994, scaleX: 1, scaleY: 1, rotation: 0,
      opacity: 1, visible: true, locked: false, zIndex: 3, shadowColor: '#000000', shadowBlur: 34, shadowOpacity: 0.72
    },
    {
      id: 'layer_banner_rect', type: 'shape_rect', shapeKind: 'rect', name: 'Beyaz Alt Şerit',
      x: 118, y: 690, width: 820, height: 96, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.22,
      opacity: 1, visible: true, locked: false, zIndex: 4, fill: '#FFFFFF', cornerRadius: 0, shadowColor: '#000000', shadowBlur: 24, shadowOpacity: 0.55
    },
    {
      id: 'layer_badge_text', type: 'text', name: 'Bordo Alt Başlık',
      x: 138, y: 708, width: 780, height: 68, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
      opacity: 1, visible: true, locked: false, zIndex: 5,
      text: cleanBadge, fontFamily: 'Public Sans', fontWeight: '900', fontSize: 56, lineHeight: 1.0, align: 'center', fill: '#8B0000', stroke: '#000000', strokeWidth: 0
    },
    {
      id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
      x: 112, y: 340, width: 950, height: 320, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
      opacity: 1, visible: true, locked: false, zIndex: 6,
      text: 'GERÇEKTEN\nSENİN Mİ?', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 148, lineHeight: 0.98, align: 'left',
      fill: '#FFD400', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
    },
    {
      id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
      x: 110, y: 195, width: 950, height: 140, scaleX: 1, scaleY: 1, rotation: -5.0, skewX: -0.06,
      opacity: 1, visible: true, locked: false, zIndex: 7,
      text: 'SEÇİMLERİN', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 132, lineHeight: 0.98, align: 'left',
      fill: '#FFFFFF', stroke: '#000000', strokeWidth: 0, shadowColor: '#000000', shadowBlur: 28, shadowOffsetX: 6, shadowOffsetY: 10, shadowOpacity: 0.92
    },
    {
      id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
      x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
      opacity: 1, visible: true, locked: true, zIndex: 8, inset: 38, borderWidth: 26, stroke: '#254E8A'
    },
    {
      id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
      x: 0, y: 0, width: canvasWidth, height: canvasHeight, scaleX: 1, scaleY: 1, rotation: 0,
      opacity: 1, visible: true, locked: true, zIndex: 9, inset: 0, borderWidth: 38, stroke: '#FFD000'
    }
  ]);
}

/**
 * Bir görsel katmanına Photoshop sıcaklık/dış silgi maskesi/parlaklık/keskinlik gibi işlemleri
 * tam çözünürlüklü Canvas2D üzerinde non-destructive uygular (piksel kaybı yaratmaz).
 */
export function renderProcessedImageCanvas(
  htmlImg: HTMLImageElement,
  layer: CoverLayer
): HTMLCanvasElement | null {
  const needsWarmth = Math.abs(layer.warmth || 0) > 1;
  const needsErase = !!(layer.eraseStrokes && layer.eraseStrokes.length > 0);
  const needsRim = (layer.rimGlowOpacity || 0) > 0.01 && (layer.rimGlowBlur || 0) > 0;
  if (!needsWarmth && !needsErase && !needsRim) {
    return null;
  }

  const w = Math.max(1, htmlImg.naturalWidth || Math.round(layer.width) || 512);
  const h = Math.max(1, htmlImg.naturalHeight || Math.round(layer.height) || 512);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (needsRim) {
    ctx.save();
    ctx.shadowColor = layer.rimGlowColor || '#FFD400';
    ctx.shadowBlur = Math.max(4, Math.round((layer.rimGlowBlur || 16) * (w / Math.max(1, layer.width || w))));
    ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.rimGlowOpacity || 0.6));
    ctx.drawImage(htmlImg, 0, 0, w, h);
    ctx.restore();
  }

  ctx.drawImage(htmlImg, 0, 0, w, h);

  // Sıcaklık / Renk Dengesi (R/B kanalları)
  if (needsWarmth) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const warm = Math.max(-50, Math.min(50, layer.warmth || 0)) * 0.9;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      data[i] = Math.max(0, Math.min(255, data[i] + warm));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] - warm));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Non-destructive Maske Silgisi (katman yerel koordinatlarından doğal çözünürlüğe ölçeklenir)
  if (needsErase && layer.eraseStrokes) {
    const sx = w / Math.max(1, layer.width || w);
    const sy = h / Math.max(1, layer.height || h);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const st of layer.eraseStrokes) {
      if (!st.points || st.points.length < 2) continue;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = Math.max(2, (st.size || 32) * Math.max(sx, sy));
      ctx.beginPath();
      ctx.moveTo(st.points[0] * sx, st.points[1] * sy);
      for (let i = 2; i < st.points.length; i += 2) {
        ctx.lineTo(st.points[i] * sx, st.points[i + 1] * sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  return canvas;
}
