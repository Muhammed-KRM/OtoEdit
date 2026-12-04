import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Konva from 'konva';
import { YoutubePackageService } from '../../../core/services/youtube-package.service';
import {
  CoverDesign,
  CoverHeadlineSuggestion,
  CoverLayer,
  PoseCandidate,
  SpeakerCutoutResult
} from '../../../core/models/youtube-package.model';
import {
  PHOTOSHOP_BLEND_MODES,
  STUDIO_CANVAS_PRESETS,
  autoLayoutSignatureTypography,
  buildSignatureTemplateLayers,
  renderProcessedImageCanvas
} from './cover-studio.utils';

export type StudioTool = 'move' | 'pan' | 'text' | 'brush' | 'eraser' | 'shape' | 'eyedropper';

@Component({
  selector: 'app-cover-studio',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="h-full flex flex-col bg-[#0b0e14] text-slate-100 select-none overflow-hidden">

      <!-- 1. ÜST ARAÇ ÇUBUĞU (Mod Aksiyonları, Undo/Redo, Tuval Boyutu, Hizalama, Zoom) -->
      <div class="px-3 py-2 border-b border-slate-800 bg-[#111622] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div class="flex flex-wrap items-center gap-1.5">
          <!-- YouTube Kapak Modu Ana Buton & Parça Yenileme -->
          <button
            *ngIf="mode === 'youtube_cover'"
            type="button"
            [disabled]="isBusy()"
            (click)="autoBuildFullCover()"
            class="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-rose-500 to-purple-600 hover:from-amber-300 hover:to-purple-500 text-slate-950 font-extrabold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <span *ngIf="!isAutoBuilding()">🪄</span>
            <span *ngIf="isAutoBuilding()" class="animate-spin">⏳</span>
            <span>{{ isAutoBuilding() ? autoBuildStepText() : 'Tek Tıkla Otomatik Kapak' }}</span>
          </button>

          <div
            *ngIf="mode === 'youtube_cover'"
            class="flex flex-wrap items-center gap-1 bg-[#090c12] border border-slate-800 rounded-xl p-0.5">
            <button
              type="button"
              [disabled]="isBusy() || !projectId"
              (click)="regeneratePortraitOnly()"
              title="Arka plan ve yazıları bozmadan sıradaki en iyi pozu bulur ve arka planla uyumlar"
              class="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-amber-500/20 hover:text-amber-300 border border-transparent hover:border-amber-500/40 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-40 flex items-center gap-1">
              <span>🧑</span>
              <span>{{ isPickingPoses() || isCuttingOut() ? 'Portre...' : 'Portreyi Yenile' }}</span>
            </button>
            <button
              type="button"
              [disabled]="isBusy()"
              (click)="aiCompositeSpeakerWithBackground()"
              title="Mevcut portre ile arka planı AI (Nano Banana) ile yeniden ışıklandırıp saç kenarlarını bütünleştir"
              class="px-2 py-1 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/30 border border-fuchsia-500/40 text-fuchsia-300 text-[11px] font-bold cursor-pointer disabled:opacity-40 flex items-center gap-1">
              <span>✨</span>
              <span>{{ isAiCompositing() ? 'Uyumlanıyor...' : 'Işık Uyumla (AI)' }}</span>
            </button>
            <button
              *ngIf="hasAiCompositeBg()"
              type="button"
              [disabled]="isBusy()"
              (click)="revertAiComposite()"
              title="AI bütünleştirilmiş arka plandan ayrı katmanlara geri dön"
              class="px-1.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer disabled:opacity-40">
              ↩️ Ayır
            </button>
            <button
              type="button"
              [disabled]="isBusy()"
              (click)="regenerateBackgroundOnly()"
              title="Portre ve yazıları koruyarak yalnızca AI konsept arka planını yeniden üret ve uyumla"
              class="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-cyan-500/20 hover:text-cyan-300 border border-transparent hover:border-cyan-500/40 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-40 flex items-center gap-1">
              <span>🖼️</span>
              <span>{{ isGeneratingBg() ? 'Sahne...' : 'Arka Planı Yenile' }}</span>
            </button>
            <button
              type="button"
              [disabled]="isBusy() || !projectId"
              (click)="regenerateHeadlineOnly()"
              title="Arka plan ve portreye dokunmadan farklı kapak başlığı/yazı varyasyonu uygula"
              class="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-purple-500/20 hover:text-purple-300 border border-transparent hover:border-purple-500/40 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-40 flex items-center gap-1">
              <span>✍️</span>
              <span>{{ isGeneratingConcept() ? 'Başlık...' : 'Yazıyı Yenile' }}</span>
            </button>
          </div>

          <!-- Undo / Redo -->
          <div class="flex items-center bg-[#090c12] border border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              [disabled]="!canUndo()"
              (click)="undo()"
              title="Geri Al (Ctrl+Z)"
              class="px-2 py-1 text-xs font-bold rounded hover:bg-slate-800 disabled:opacity-30 cursor-pointer">↶</button>
            <button
              type="button"
              [disabled]="!canRedo()"
              (click)="redo()"
              title="İleri Al (Ctrl+Y)"
              class="px-2 py-1 text-xs font-bold rounded hover:bg-slate-800 disabled:opacity-30 cursor-pointer">↷</button>
          </div>

          <!-- Şablon & Tuval Formatı -->
          <select
            [ngModel]="currentTemplateId()"
            (ngModelChange)="applyTemplateLayout($event)"
            class="px-2 py-1.5 rounded-lg bg-[#090c12] border border-slate-700 text-[11px] text-slate-200 font-semibold focus:border-brand-cyan focus:outline-none cursor-pointer">
            <option value="arayis_signature_v1">📐 Arayış İmza (Sol Eğik + Sağ Portre)</option>
            <option value="arayis_reverse_v1">📐 Ters Arayış (Sol Portre + Sağ Yazı)</option>
            <option value="arayis_centered_v1">📐 Merkez Düz Başlık + Sağ Portre</option>
            <option value="blank_studio">⬜ Boş Tuval (Serbest Tasarım)</option>
          </select>

          <select
            [ngModel]="activeCanvasPresetId()"
            (ngModelChange)="changeCanvasSizePreset($event)"
            title="Tuval Boyutu / Oranı"
            class="px-2 py-1.5 rounded-lg bg-[#090c12] border border-slate-700 text-[11px] font-mono text-slate-200 focus:border-brand-cyan focus:outline-none cursor-pointer">
            <option *ngFor="let p of canvasPresets" [value]="p.id">{{ p.label }}</option>
          </select>

          <!-- Hızlı Ekle -->
          <button
            type="button"
            (click)="addCustomTextLayer()"
            class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer">+ Yazı</button>
          <button
            type="button"
            (click)="addCustomShapeLayer('rect')"
            class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer">+ Şekil</button>
          <button
            type="button"
            (click)="extraLayerFileInput.click()"
            class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer">+ Görsel</button>
          <input #extraLayerFileInput type="file" accept="image/*" class="hidden" (change)="onExtraLayerImageSelected($event)" />

          <!-- İmza Düzeni Otomatik Sığdır & Düzelt -->
          <button
            *ngIf="hasSignatureLayers()"
            type="button"
            (click)="realignSignatureLayers()"
            title="Yazıları kelime kırmadan kutuya sığdır ve alttaki rozeti Beyaz Kutuya Kırmızı Yazı yap"
            class="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-bold cursor-pointer">
            ✨ Yazı & Rozeti Hizala
          </button>
        </div>

        <!-- Sağ Aksiyonlar -->
        <div class="flex flex-wrap items-center gap-1.5">
          <!-- Zoom -->
          <div class="hidden md:flex items-center bg-[#090c12] border border-slate-800 rounded-lg px-1 py-0.5 text-[11px] font-mono">
            <button type="button" (click)="adjustZoom(-0.15)" class="px-1.5 hover:text-brand-cyan cursor-pointer">−</button>
            <span class="px-1.5 text-slate-300">{{ Math.round(zoomLevel() * 100) }}%</span>
            <button type="button" (click)="adjustZoom(0.15)" class="px-1.5 hover:text-brand-cyan cursor-pointer">+</button>
            <button type="button" (click)="resetViewTransform()" class="px-1.5 text-[10px] text-slate-400 hover:text-white cursor-pointer" title="Tuvali Sığdır">Sığdır</button>
          </div>

          <ng-container *ngIf="mode === 'standalone'">
            <button
              type="button"
              (click)="projectJsonInput.click()"
              class="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold cursor-pointer">📂 Aç</button>
            <input #projectJsonInput type="file" accept=".json" class="hidden" (change)="importJsonProject($event)" />
            <button
              type="button"
              (click)="exportJsonProject()"
              class="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold cursor-pointer">💾 Proje JSON</button>
          </ng-container>

          <button
            *ngIf="mode === 'youtube_cover'"
            type="button"
            [disabled]="isSaving()"
            (click)="saveDesign()"
            class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50">
            <span>💾</span>
            <span>{{ isSaving() ? 'Kaydediliyor...' : 'Projeye Kaydet' }}</span>
          </button>

          <button
            *ngIf="mode === 'video_overlay'"
            type="button"
            (click)="emitToVideoTimeline()"
            class="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-cyan to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer">
            <span>🎬</span>
            <span>Videoya Katman Olarak Ekle</span>
          </button>

          <button
            type="button"
            (click)="exportCover('jpeg')"
            class="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shadow-sm flex items-center gap-1 cursor-pointer"
            title="YouTube 2 MB sınırına uyumlu yüksek kaliteli JPG">
            <span>⬇️ JPG</span>
          </button>

          <button
            type="button"
            (click)="exportCover('png')"
            class="px-2.5 py-1.5 rounded-xl bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-slate-950 border border-brand-cyan/40 font-extrabold text-xs cursor-pointer">
            PNG
          </button>
        </div>
      </div>

      <!-- 2. CONTEXTUAL TOOL OPTIONS BAR (Seçili Araca veya Katmana Göre Photoshop Seçenek Çubuğu) -->
      <div class="px-3 py-1.5 border-b border-slate-800/80 bg-[#0d111a] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
        <div class="flex flex-wrap items-center gap-3">
          <span class="font-bold text-brand-cyan uppercase tracking-wider text-[10px]">
            Araç: {{ toolLabel(activeTool()) }}
          </span>

          <!-- Fırça / Maske Silgisi Ayarları -->
          <div *ngIf="activeTool() === 'brush' || activeTool() === 'eraser'" class="flex items-center gap-2.5 border-l border-slate-800 pl-3">
            <label *ngIf="activeTool() === 'brush'" class="flex items-center gap-1.5">
              <span class="text-slate-400">Renk:</span>
              <input type="color" [(ngModel)]="brushColor" class="w-6 h-5 rounded border border-slate-700 bg-transparent cursor-pointer" />
            </label>
            <label class="flex items-center gap-1.5">
              <span class="text-slate-400">Boyut: <strong class="text-white font-mono">{{ brushSize }}px</strong></span>
              <input type="range" min="4" max="140" [(ngModel)]="brushSize" class="w-24 accent-cyan-400 cursor-pointer" />
            </label>
            <label *ngIf="activeTool() === 'brush'" class="flex items-center gap-1.5">
              <span class="text-slate-400">Opaklık: <strong class="text-white font-mono">{{ Math.round(brushOpacity * 100) }}%</strong></span>
              <input type="range" min="0.1" max="1" step="0.05" [(ngModel)]="brushOpacity" class="w-20 accent-cyan-400 cursor-pointer" />
            </label>
            <span *ngIf="activeTool() === 'eraser'" class="text-[10px] text-amber-300">
              İpucu: Seçili portre/görsel katmanı üstünden fırçalayarak yumuşakça silin (geri alınabilir).
            </span>
          </div>

          <!-- Şekil Aracı Ayarları -->
          <div *ngIf="activeTool() === 'shape'" class="flex items-center gap-1.5 border-l border-slate-800 pl-3">
            <span class="text-slate-400">Şekil:</span>
            <button type="button" (click)="addCustomShapeLayer('rect')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer">▭ Kutu</button>
            <button type="button" (click)="addCustomShapeLayer('circle')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer">◯ Daire</button>
            <button type="button" (click)="addCustomShapeLayer('arrow')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer">➔ Ok</button>
            <button type="button" (click)="addCustomShapeLayer('gradient_vignette')" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer">🌗 Vinyet</button>
          </div>

          <!-- Hizalama Butonları -->
          <div *ngIf="selectedLayer() as sel" class="flex items-center gap-1 border-l border-slate-800 pl-3">
            <span class="text-slate-500 text-[10px] mr-1">Hizala:</span>
            <button type="button" (click)="alignSelectedLayer('left')" title="Sola Hizala" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">◧</button>
            <button type="button" (click)="alignSelectedLayer('centerX')" title="Yatay Ortala" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">⬌</button>
            <button type="button" (click)="alignSelectedLayer('right')" title="Sağa Hizala" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">◨</button>
            <button type="button" (click)="alignSelectedLayer('top')" title="Üste Hizala" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">⬆</button>
            <button type="button" (click)="alignSelectedLayer('centerY')" title="Dikey Ortala" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">⬍</button>
            <button type="button" (click)="alignSelectedLayer('bottom')" title="Alta Oturt" class="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 cursor-pointer">⬇</button>
            <button type="button" (click)="duplicateSelectedLayer()" title="Katmanı Çoğalt (Ctrl+D)" class="ml-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] cursor-pointer">⧉ Çoğalt</button>
          </div>
        </div>

        <div class="flex items-center gap-2 text-[10px] text-slate-400">
          <span *ngIf="sampledHex()" class="flex items-center gap-1 font-mono text-white bg-slate-800 px-2 py-0.5 rounded">
            <span class="w-3 h-3 rounded-sm border border-white/40 inline-block" [style.backgroundColor]="sampledHex()"></span>
            {{ sampledHex() }}
          </span>
          <span>💡 Çift tıkla metin yaz • Ctrl+V görsel yapıştır • Del sil</span>
        </div>
      </div>

      <!-- Durum / Hata Bildirim Çubuğu -->
      <div
        *ngIf="banner() as b"
        class="px-4 py-1.5 text-xs font-semibold flex items-center justify-between shrink-0 border-b"
        [ngClass]="b.type === 'error' ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'">
        <span>{{ b.message }}</span>
        <button type="button" (click)="banner.set(null)" class="text-slate-400 hover:text-white cursor-pointer">✕</button>
      </div>

      <!-- 3. ANA ÇALIŞMA ALANI: TOOL RAIL + SOL AI STÜDYO + ORTA TUVAL + SAĞ PHOTOSHOP PANELİ -->
      <div class="flex-1 min-h-0 flex flex-row overflow-hidden">

        <!-- 3A. SOL DİKEY PHOTOSHOP ARAÇ ÇUBUĞU -->
        <div class="w-11 shrink-0 border-r border-slate-800 bg-[#101521] flex flex-col items-center py-2 gap-1.5">
          <button
            *ngFor="let t of toolList"
            type="button"
            (click)="setActiveTool(t.id)"
            [ngClass]="activeTool() === t.id ? 'bg-brand-cyan text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white hover:bg-slate-800'"
            [title]="t.label + ' (' + t.shortcut + ')'"
            class="w-8 h-8 rounded-lg flex flex-col items-center justify-center text-sm font-bold cursor-pointer transition-all">
            <span>{{ t.icon }}</span>
          </button>

          <div class="mt-auto flex flex-col items-center gap-1.5 pt-2 border-t border-slate-800">
            <div class="text-[9px] text-slate-500 font-mono">Fırça</div>
            <input
              type="color"
              [(ngModel)]="brushColor"
              title="Aktif Fırça / Ön Plan Rengi"
              class="w-7 h-7 rounded cursor-pointer border border-slate-700 bg-transparent" />
          </div>
        </div>

        <!-- 3B. SOL PANEL (AI Öneri, AI Görsel Üret, Konuşmacı / Dekupe & Uyumla) -->
        <div class="w-[295px] xl:w-[325px] shrink-0 border-r border-slate-800 bg-[#0e131e] flex flex-col min-h-0 overflow-hidden">
          <div class="grid border-b border-slate-800 bg-[#090c12] text-[10px] font-bold shrink-0"
               [ngClass]="mode === 'youtube_cover' ? 'grid-cols-3' : 'grid-cols-2'">
            <button
              *ngIf="mode === 'youtube_cover'"
              type="button"
              (click)="leftTab.set('concepts')"
              [ngClass]="leftTab() === 'concepts' ? 'text-purple-300 border-b-2 border-purple-400 bg-[#111622]' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              🧠 AI Öneri
            </button>
            <button
              type="button"
              (click)="leftTab.set('ai_gen')"
              [ngClass]="leftTab() === 'ai_gen' ? 'text-amber-300 border-b-2 border-amber-400 bg-[#111622]' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              🎨 AI Görsel
            </button>
            <button
              type="button"
              (click)="leftTab.set('speaker')"
              [ngClass]="leftTab() === 'speaker' ? 'text-brand-cyan border-b-2 border-brand-cyan bg-[#111622]' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              🧑 Portre/Dekupe
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-3 space-y-3.5">

            <!-- SOL SEKME 1: AI ÖNERİ MODU & VİDEO BAŞLIĞI SÜRÜCÜSÜ -->
            <ng-container *ngIf="leftTab() === 'concepts' && mode === 'youtube_cover'">
              <div class="p-3 rounded-xl bg-[#090c12] border border-purple-500/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-purple-300">🧠 Video Analizi & Başlık Öneri Modu</span>
                </div>

                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">
                    Video İsmi / Seri Rozeti (Kapak yazısını belirler)
                  </label>
                  <input
                    type="text"
                    [(ngModel)]="videoTitleInput"
                    placeholder="Örn: Özgür İrade #3"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-[#111622] border border-slate-700 text-xs text-white focus:border-purple-400 focus:outline-none" />
                </div>

                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Özel Odak / Yönerge (Opsiyonel)</label>
                  <input
                    type="text"
                    [(ngModel)]="headlineHint"
                    placeholder="Örn: Dijital manipülasyon ve Gazzali vurgusu..."
                    class="w-full px-2.5 py-1.5 rounded-lg bg-[#111622] border border-slate-700 text-xs text-white focus:border-purple-400 focus:outline-none" />
                </div>

                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="generateConceptOnly()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5">
                  <span *ngIf="!isGeneratingConcept()">✨</span>
                  <span *ngIf="isGeneratingConcept()" class="animate-spin">⏳</span>
                  <span>{{ isGeneratingConcept() ? 'Video İnceleniyor & Fikir Üretiliyor...' : 'Videoyu İncele & 5 Fikir Öner' }}</span>
                </button>
              </div>

              <div *ngIf="headlineSuggestions().length > 0" class="space-y-2.5">
                <div class="text-[10px] font-bold text-slate-400">
                  Bir öneriye tıklayın → Başlık kutuya tam sığar ve sahne istemi yüklenir:
                </div>
                <div
                  *ngFor="let h of headlineSuggestions()"
                  (click)="applyHeadlineSuggestion(h, true)"
                  class="p-2.5 rounded-xl bg-[#090c12] hover:bg-[#141a29] border border-slate-800 hover:border-purple-400/70 cursor-pointer space-y-1.5 transition-all">
                  <div class="flex items-center justify-between gap-1">
                    <span *ngIf="h.angleTag" class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold uppercase">
                      {{ h.angleTag }}
                    </span>
                    <span class="text-[9px] text-emerald-400 font-bold">Uygula →</span>
                  </div>
                  <div *ngIf="h.videoTitle" class="text-[11px] font-semibold text-slate-200 leading-snug">
                    🎬 {{ h.videoTitle }}
                  </div>
                  <div class="p-2 rounded-lg bg-black/50 border border-slate-800/80 space-y-0.5">
                    <div class="text-[11px] font-black text-white tracking-wide">{{ h.topWhiteLine }}</div>
                    <div class="text-xs font-black text-amber-300 whitespace-pre-line leading-tight">{{ h.middleYellowLine }}</div>
                    <div class="inline-block px-2 py-0.5 rounded bg-white text-[#B91C1C] text-[10px] font-black shadow-sm">
                      {{ h.bottomRedBadge }}
                    </div>
                  </div>
                  <p *ngIf="h.visualRationale" class="text-[10px] text-slate-400 leading-relaxed">
                    💡 {{ h.visualRationale }}
                  </p>
                </div>
              </div>
            </ng-container>

            <!-- SOL SEKME 2: SERBEST AI GÖRSEL ÜRETİM STÜDYOSU (Prompt + Yazılı/Yazısız + Stil + Oran) -->
            <ng-container *ngIf="leftTab() === 'ai_gen'">
              <div class="p-3 rounded-xl bg-[#090c12] border border-amber-500/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-amber-300">🎨 Nano Banana 2 Görsel Üretici</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono">AI</span>
                </div>

                <div>
                  <div class="flex items-center justify-between mb-1">
                    <label class="text-[10px] font-semibold text-slate-400">Görsel İstemi (Prompt)</label>
                    <button
                      *ngIf="mode === 'youtube_cover'"
                      type="button"
                      [disabled]="isBusy()"
                      (click)="generateConceptOnly()"
                      class="text-[10px] text-brand-cyan hover:underline cursor-pointer">
                      ✨ Videodan Üret
                    </button>
                  </div>
                  <textarea
                    rows="5"
                    [(ngModel)]="aiPrompt"
                    placeholder="İstediğiniz sahneyi yazın (ör. 35mm sinematik belgesel çekimi, karanlık cam mimari ve sıcak ışık hüzmesi...)"
                    class="w-full p-2 rounded-lg bg-[#111622] border border-slate-700 text-xs text-slate-200 focus:border-amber-400 focus:outline-none resize-none"></textarea>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Stil Ön Ayarı</label>
                    <select [(ngModel)]="aiStylePreset" class="w-full px-2 py-1 rounded-lg bg-[#111622] border border-slate-700 text-[11px] text-white">
                      <option value="editorial_cinema">🎞️ 35mm Belgesel Sinema</option>
                      <option value="photorealistic">📷 Gerçekçi Fotoğraf</option>
                      <option value="minimal_studio">🏛️ Minimalist Stüdyo</option>
                      <option value="fine_art">🖼️ Sanatsal İllüstrasyon</option>
                      <option value="freeform">✨ Serbest Prompt</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">En/Boy Oranı</label>
                    <select [(ngModel)]="aiAspectRatio" class="w-full px-2 py-1 rounded-lg bg-[#111622] border border-slate-700 text-[11px] text-white font-mono">
                      <option value="16:9">16:9 (1920×1080)</option>
                      <option value="9:16">9:16 (1080×1920)</option>
                      <option value="1:1">1:1 (1080×1080)</option>
                      <option value="4:5">4:5 (1080×1350)</option>
                      <option value="4:3">4:3 (1440×1080)</option>
                    </select>
                  </div>
                </div>

                <!-- Yazılı / Yazısız Görsel Seçeneği -->
                <div class="p-2 rounded-lg bg-[#111622] border border-slate-800 space-y-1.5">
                  <label class="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer font-semibold">
                    <input type="checkbox" [(ngModel)]="aiIncludeText" class="rounded accent-amber-400" />
                    <span>Görsel içinde AI yazı oluşturulsun</span>
                  </label>
                  <input
                    *ngIf="aiIncludeText"
                    type="text"
                    [(ngModel)]="aiTextInstruction"
                    placeholder="Görselin içine yazılacak metin (opsiyonel)..."
                    class="w-full px-2 py-1 rounded bg-[#090c12] border border-slate-700 text-[11px] text-white" />
                </div>

                <div class="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    [disabled]="isBusy()"
                    (click)="generateFreeformOrBackground('background')"
                    class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50">
                    {{ isGeneratingBg() ? '⏳ Görsel Üretiliyor...' : '🎨 Arka Plan Olarak Üret' }}
                  </button>
                  <button
                    type="button"
                    [disabled]="isBusy()"
                    (click)="generateFreeformOrBackground('layer')"
                    class="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/30 text-amber-200 font-bold text-[11px] cursor-pointer disabled:opacity-50">
                    + Yeni Görsel Katmanı Olarak Üret
                  </button>
                </div>

                <button
                  type="button"
                  (click)="bgFileInput.click()"
                  class="w-full py-1.5 px-3 rounded-lg bg-[#111622] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer">
                  📁 Bilgisayardan Arka Plan Yükle
                </button>
                <input #bgFileInput type="file" accept="image/*" class="hidden" (change)="onCustomBgFileSelected($event)" />
              </div>
            </ng-container>

            <!-- SOL SEKME 3: KONUŞMACI DEKUPESİ & SAHNEYE OTOMATİK UYUMLAMA -->
            <ng-container *ngIf="leftTab() === 'speaker'">
              <!-- AI Multimodal Sahne + Portre Bütünleştirme (Nano Banana 2) -->
              <div class="p-3 rounded-xl bg-gradient-to-br from-[#0e1526] to-[#110d20] border border-fuchsia-500/40 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-fuchsia-300">🪄 AI Sahne + Portre Bütünleştir</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-200 font-mono">Nano Banana 2</span>
                </div>
                <p class="text-[10px] text-slate-300 leading-relaxed">
                  Arka plan ile portreyi birlikte yapay zekâya verir; ışık yönünü eşitler, saç kenarı/halo hatalarını tamamen onarır ve yazılar yine üstte kalır.
                </p>
                <input
                  type="text"
                  [(ngModel)]="aiCompositeCustomNote"
                  placeholder="İsteğe bağlı not (örn: Sol taraftan soğuk mavi rim ışık gelsin)"
                  class="w-full px-2.5 py-1.5 rounded-lg bg-[#090d16] border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-fuchsia-400" />
                <button
                  type="button"
                  [disabled]="isBusy() || !canHarmonize()"
                  (click)="aiCompositeSpeakerWithBackground()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-fuchsia-500 via-purple-500 to-indigo-500 hover:from-fuchsia-400 hover:to-indigo-400 text-white font-extrabold text-xs cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5 shadow-lg">
                  <span *ngIf="!isAiCompositing()">🪄</span>
                  <span *ngIf="isAiCompositing()" class="animate-spin">⏳</span>
                  <span>{{ isAiCompositing() ? 'Işık & Saç AI ile Bütünleştiriliyor...' : '🪄 AI Sahne + Portre Bütünleştir (Işık + Saç Onarımı)' }}</span>
                </button>
                <button
                  *ngIf="hasAiCompositeBg()"
                  type="button"
                  [disabled]="isBusy()"
                  (click)="revertAiComposite()"
                  class="w-full py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-600 cursor-pointer">
                  ↩️ Ayrı Katmana Geri Dön
                </button>
              </div>

              <!-- Sahneye Renk & Kenar Işığı Uyumlama Kartı (TÜM MODLARDA) -->
              <div class="p-3 rounded-xl bg-[#090c12] border border-emerald-500/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-emerald-300">✨ Portreyi Sahneye Uyumla</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">Relight</span>
                </div>
                <p class="text-[10px] text-slate-400 leading-relaxed">
                  Portrenin pozlamasını/renk sıcaklığını arka planla eşler, yönlü kenar ışığı (rim light) ve ortam ışık sarması ekleyerek "yapıştırma çıkartma" görüntüsünü kaldırır.
                </p>

                <div class="grid grid-cols-2 gap-2 text-[10px]">
                  <div>
                    <label class="text-slate-400 block mb-0.5">Kenar Işığı Yönü</label>
                    <select [(ngModel)]="harmonizeRimSide" class="w-full px-2 py-1 rounded bg-[#111622] border border-slate-700 text-white">
                      <option value="left">⬅️ Sol (Sahne Işığı)</option>
                      <option value="right">➡️ Sağ</option>
                      <option value="both">↔️ Çift Taraf</option>
                    </select>
                  </div>
                  <div>
                    <label class="text-slate-400 block mb-0.5">Işık Rengi (Boş=Oto)</label>
                    <div class="flex items-center gap-1">
                      <input type="color" [(ngModel)]="harmonizeRimColor" class="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer" />
                      <label class="flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
                        <input type="checkbox" [(ngModel)]="harmonizeAutoColor" class="accent-emerald-400" />
                        <span>Oto</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <div class="flex justify-between text-[10px] text-slate-400">
                    <span>Kenar Işığı Gücü:</span>
                    <span class="font-mono text-emerald-300">{{ (harmonizeRimStrength * 100) | number:'1.0-0' }}%</span>
                  </div>
                  <input type="range" min="0" max="1" step="0.05" [(ngModel)]="harmonizeRimStrength" class="w-full accent-emerald-400 cursor-pointer" />
                </div>

                <div>
                  <div class="flex justify-between text-[10px] text-slate-400">
                    <span>Renk/Pozlama Uyumu:</span>
                    <span class="font-mono text-emerald-300">{{ (harmonizeColorMatch * 100) | number:'1.0-0' }}%</span>
                  </div>
                  <input type="range" min="0" max="1" step="0.05" [(ngModel)]="harmonizeColorMatch" class="w-full accent-emerald-400 cursor-pointer" />
                </div>

                <button
                  type="button"
                  [disabled]="isBusy() || !canHarmonize()"
                  (click)="harmonizeSpeakerWithBackground()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5">
                  <span *ngIf="!isHarmonizing()">🌈</span>
                  <span *ngIf="isHarmonizing()" class="animate-spin">⏳</span>
                  <span>{{ isHarmonizing() ? 'Işık & Renk Uyumlanıyor...' : '✨ Arka Plana Otomatik Uyumla' }}</span>
                </button>
              </div>

              <!-- Mod 1: Sen Belirle (Yalnızca YouTube Kapak Modunda) -->
              <div *ngIf="mode === 'youtube_cover'" class="p-3 rounded-xl bg-[#090c12] border border-brand-cyan/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-brand-cyan">✨ En İyi Poz ("Sen Belirle")</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-brand-cyan/15 text-brand-cyan font-mono">BiRefNet</span>
                </div>
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="runAutoBestPoses()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-brand-cyan to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50">
                  {{ isPickingPoses() ? '⏳ Pozlar Puanlanıyor...' : '✨ En İyi 5 Pozu Bul & Kes' }}
                </button>

                <div *ngIf="poseCandidates().length > 0" class="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-800">
                  <div
                    *ngFor="let cand of poseCandidates()"
                    (click)="selectPoseCandidate(cand)"
                    class="rounded-lg overflow-hidden border border-slate-700 hover:border-brand-cyan bg-[#111622] cursor-pointer transition-all">
                    <img [src]="assetUrl(cand.previewAssetKey)" class="w-full h-16 object-cover" alt="Aday poz" />
                    <div class="p-1 text-[9px] flex justify-between font-mono">
                      <span class="text-amber-300 font-bold">⭐ {{ cand.score }}</span>
                      <span class="text-slate-400">{{ formatSec(cand.timestampSec) }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Mod 2: Videodan Manuel Kare (YouTube Kapak) -->
              <div *ngIf="mode === 'youtube_cover'" class="p-3 rounded-xl bg-[#090c12] border border-slate-800 space-y-2">
                <span class="text-xs font-extrabold text-white block">📸 Videodan Manuel Kare</span>
                <div class="flex justify-between text-[11px]">
                  <span class="text-slate-400">Saniye:</span>
                  <span class="font-mono font-bold text-brand-cyan">{{ formatSec(manualTimestampSec) }}</span>
                </div>
                <input type="range" min="0" [max]="maxVideoSec()" step="0.2" [(ngModel)]="manualTimestampSec" class="w-full accent-cyan-400 cursor-pointer" />
                <label class="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input type="checkbox" [(ngModel)]="useNanoBananaPortraitEnhance" class="rounded accent-purple-500" />
                  <span>Nano Banana 2 DSLR stüdyo ışığı</span>
                </label>
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="cutoutManualTimestamp()"
                  class="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50">
                  {{ isCuttingOut() ? '⏳ Dekupe Ediliyor...' : '✂️ Kareyi Kes & Kapağa Koy' }}
                </button>
              </div>

              <!-- Mod 3: Bilgisayardan Portre/Özne Yükle (Oto Dekupe) -->
              <div class="p-3 rounded-xl bg-[#090c12] border border-slate-800 space-y-2">
                <span class="text-xs font-bold text-slate-200 block">📁 Fotoğraf Yükle & Arka Planı Sil</span>
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="speakerFileInput.click()"
                  class="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                  ✂️ Fotoğraf Seç (Oto-Dekupe)
                </button>
                <input #speakerFileInput type="file" accept="image/*" class="hidden" (change)="onSpeakerPhotoSelected($event)" />
              </div>
            </ng-container>

          </div>
        </div>

        <!-- 3C. ORTA PANEL: KONVA ETKİLEŞİMLİ PHOTOSHOP TUVALİ -->
        <div
          #canvasHost
          class="flex-1 min-w-0 bg-[#06080d] flex flex-col items-center justify-center p-3 relative overflow-hidden"
          (mousedown)="onHostBackgroundClick($event)"
          (wheel)="onHostWheel($event)">

          <div class="mb-1.5 flex items-center justify-between w-full max-w-[920px] text-[11px] text-slate-400 px-1">
            <span>
              Tuval: <strong class="text-slate-200 font-mono">{{ canvasWidth() }} × {{ canvasHeight() }} px</strong>
              <span *ngIf="activeTool() === 'pan'" class="ml-2 text-amber-300">(Sürükleyerek tuvali kaydırın)</span>
            </span>
            <span *ngIf="selectedLayer() as sel" class="text-brand-cyan font-semibold truncate max-w-[260px]">
              Seçili: {{ sel.name }}
            </span>
          </div>

          <div
            class="rounded-lg shadow-2xl ring-1 ring-slate-700/80 overflow-hidden bg-[#121620] relative"
            [style.cursor]="canvasCursor()"
            [style.backgroundImage]="'radial-gradient(#1f2937 1px, transparent 1px)'"
            [style.backgroundSize]="'16px 16px'">
            <div #konvaContainer></div>

            <!-- Çift Tıkla Inline Metin Düzenleyici -->
            <textarea
              *ngIf="inlineEditState() as ie"
              #inlineTextArea
              [(ngModel)]="ie.value"
              (blur)="commitInlineTextEdit()"
              (keydown.enter)="onInlineTextKeydown($event)"
              (keydown.escape)="cancelInlineTextEdit()"
              [style.left.px]="ie.left"
              [style.top.px]="ie.top"
              [style.width.px]="ie.width"
              [style.minHeight.px]="ie.height"
              [style.fontSize.px]="ie.fontSize"
              [style.fontFamily]="ie.fontFamily"
              [style.color]="ie.color"
              class="absolute z-30 bg-black/80 text-white border-2 border-brand-cyan rounded p-1 resize-none focus:outline-none leading-tight font-bold shadow-xl"></textarea>
          </div>
        </div>

        <!-- 3D. SAĞ PANEL: PHOTOSHOP KATMANLAR, KARIŞIM MODLARI, RENK & FX DENETÇİSİ -->
        <div class="w-[295px] xl:w-[325px] shrink-0 border-l border-slate-800 bg-[#0e131e] flex flex-col min-h-0 overflow-hidden">

          <!-- Üst Yarı: Katman Yığını -->
          <div class="p-3 border-b border-slate-800 flex flex-col max-h-[42%]">
            <div class="flex items-center justify-between mb-2 shrink-0">
              <span class="text-xs font-extrabold text-white uppercase tracking-wider">📚 Katmanlar ({{ sortedLayersDesc().length }})</span>
              <span class="text-[10px] text-slate-400">Üstten alta sıra</span>
            </div>

            <div class="overflow-y-auto space-y-1 pr-1">
              <div
                *ngFor="let layer of sortedLayersDesc()"
                (click)="selectLayer(layer.id)"
                [ngClass]="selectedLayerId() === layer.id ? 'border-brand-cyan bg-brand-cyan/10 text-white' : 'border-slate-800 bg-[#090c12] text-slate-300 hover:bg-[#141a28]'"
                class="px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1 text-xs cursor-pointer transition-colors">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="text-xs shrink-0">{{ layerIcon(layer) }}</span>
                  <span class="truncate font-semibold text-[11px]" [class.line-through]="!layer.visible">{{ layer.name }}</span>
                </div>

                <div class="flex items-center gap-0.5 shrink-0" (click)="$event.stopPropagation()">
                  <button
                    *ngIf="mode === 'youtube_cover' && (layer.type === 'speaker_cutout' || layer.type === 'ai_background' || layer.type === 'text')"
                    type="button"
                    [disabled]="isBusy()"
                    (click)="regenerateLayerByType(layer)"
                    class="px-1 text-[10px] text-amber-300 hover:text-amber-200 disabled:opacity-40 cursor-pointer"
                    title="Sadece bu katmanı yeniden üret / yenile">🔄</button>
                  <button type="button" (click)="moveLayerOrder(layer.id, 1)" class="px-1 text-[10px] text-slate-400 hover:text-white cursor-pointer" title="Üste Taşı">▲</button>
                  <button type="button" (click)="moveLayerOrder(layer.id, -1)" class="px-1 text-[10px] text-slate-400 hover:text-white cursor-pointer" title="Alta Taşı">▼</button>
                  <button type="button" (click)="toggleLayerVisible(layer.id)" class="px-1 text-[11px] cursor-pointer" [title]="layer.visible ? 'Gizle' : 'Göster'">
                    {{ layer.visible ? '👁️' : '🚫' }}
                  </button>
                  <button type="button" (click)="toggleLayerLock(layer.id)" class="px-1 text-[11px] cursor-pointer" [ngClass]="layer.locked ? 'text-amber-400' : 'text-slate-500'" title="Kilitle/Aç">
                    {{ layer.locked ? '🔒' : '🔓' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Alt Yarı: Photoshop Özellikler, Karışım Modu, Renk/Işık & Katman Stili (fx) -->
          <div class="flex-1 overflow-y-auto p-3 space-y-3">
            <ng-container *ngIf="selectedLayer() as sel; else noSelectionTpl">
              <div class="flex items-center justify-between border-b border-slate-800 pb-2 gap-1">
                <span class="text-xs font-extrabold text-brand-cyan truncate">{{ sel.name }}</span>
                <div class="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    (click)="duplicateSelectedLayer()"
                    class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold cursor-pointer">
                    ⧉
                  </button>
                  <button
                    *ngIf="sel.type !== 'ai_background'"
                    type="button"
                    (click)="deleteLayer(sel.id)"
                    class="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer">
                    🗑️ Sil
                  </button>
                </div>
              </div>

              <!-- Bağlamsal Parça Yenileme Kısayolları -->
              <div
                *ngIf="mode === 'youtube_cover' && (sel.type === 'speaker_cutout' || sel.type === 'ai_background' || sel.type === 'text')"
                class="flex flex-wrap gap-1.5">
                <ng-container *ngIf="sel.type === 'speaker_cutout'">
                  <button
                    type="button"
                    [disabled]="isBusy()"
                    (click)="regeneratePortraitOnly()"
                    class="flex-1 py-1.5 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold cursor-pointer disabled:opacity-40">
                    🔄 Başka Poz Seç &amp; Uyumla
                  </button>
                  <button
                    type="button"
                    [disabled]="isBusy()"
                    (click)="aiCompositeSpeakerWithBackground()"
                    class="flex-1 py-1.5 px-2 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/40 text-fuchsia-300 text-[10px] font-extrabold cursor-pointer disabled:opacity-40">
                    🪄 AI Işık &amp; Saç Uyumla
                  </button>
                </ng-container>
                <button
                  *ngIf="sel.type === 'ai_background'"
                  type="button"
                  [disabled]="isBusy()"
                  (click)="regenerateBackgroundOnly()"
                  class="w-full py-1.5 px-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[10px] font-extrabold cursor-pointer disabled:opacity-40">
                  🔄 Sadece Arka Planı Yenile &amp; Portreyle Uyumla
                </button>
                <button
                  *ngIf="sel.type === 'text'"
                  type="button"
                  [disabled]="isBusy()"
                  (click)="regenerateHeadlineOnly()"
                  class="w-full py-1.5 px-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-300 text-[10px] font-extrabold cursor-pointer disabled:opacity-40">
                  ✍️ Sadece Kapak Yazısını Yenile
                </button>
              </div>

              <!-- Karışım Modu & Saydamlık (TÜM KATMANLAR) -->
              <div class="grid grid-cols-2 gap-2 p-2 rounded-lg bg-[#090c12] border border-slate-800">
                <div>
                  <label class="block text-[10px] text-slate-400 mb-0.5">Karışım (Blend)</label>
                  <select
                    [ngModel]="sel.blendMode || 'source-over'"
                    (ngModelChange)="updateLayerProp(sel.id, 'blendMode', $event, true)"
                    class="w-full px-1.5 py-1 rounded bg-[#111622] border border-slate-700 text-[10px] text-white">
                    <option *ngFor="let bm of blendModes" [value]="bm.value">{{ bm.label }}</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[10px] text-slate-400 mb-0.5">Opaklık ({{ (sel.opacity * 100) | number:'1.0-0' }}%)</label>
                  <input
                    type="range"
                    min="0.05"
                    max="1"
                    step="0.02"
                    [ngModel]="sel.opacity"
                    (ngModelChange)="updateLayerProp(sel.id, 'opacity', +$event)"
                    class="w-full accent-cyan-400 cursor-pointer" />
                </div>
              </div>

              <!-- METİN KATMANI ÖZELLİKLERİ -->
              <ng-container *ngIf="sel.type === 'text'">
                <div>
                  <div class="flex items-center justify-between mb-1">
                    <label class="text-[10px] font-semibold text-slate-400">Metin</label>
                    <button type="button" (click)="autoFitSelectedText()" class="text-[10px] text-amber-300 hover:underline cursor-pointer">📐 Kutuya Sığdır</button>
                  </div>
                  <textarea
                    rows="2"
                    [ngModel]="sel.text"
                    (ngModelChange)="updateLayerProp(sel.id, 'text', $event)"
                    class="w-full p-2 rounded-lg bg-[#090c12] border border-slate-700 text-xs text-white font-bold focus:border-brand-cyan focus:outline-none resize-none"></textarea>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Yazı Tipi</label>
                    <select [ngModel]="sel.fontFamily || 'Public Sans'" (ngModelChange)="updateLayerProp(sel.id, 'fontFamily', $event)" class="w-full px-2 py-1 rounded bg-[#090c12] border border-slate-700 text-[11px] text-white">
                      <option value="Public Sans">Public Sans</option>
                      <option value="Montserrat">Montserrat</option>
                      <option value="Anton">Anton</option>
                      <option value="Archivo Black">Archivo Black</option>
                      <option value="Bebas Neue">Bebas Neue</option>
                      <option value="Oswald">Oswald</option>
                      <option value="Inter">Inter</option>
                      <option value="Poppins">Poppins</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Kalınlık / Hiza</label>
                    <div class="flex gap-1">
                      <select [ngModel]="sel.fontWeight || '900 italic'" (ngModelChange)="updateLayerProp(sel.id, 'fontWeight', $event)" class="flex-1 px-1 py-1 rounded bg-[#090c12] border border-slate-700 text-[10px] text-white">
                        <option value="900 italic">900 İtalik</option>
                        <option value="900">900 Kalın</option>
                        <option value="800">800</option>
                        <option value="700">700</option>
                      </select>
                      <select [ngModel]="sel.align || 'left'" (ngModelChange)="updateLayerProp(sel.id, 'align', $event)" class="w-12 px-1 py-1 rounded bg-[#090c12] border border-slate-700 text-[10px] text-white">
                        <option value="left">Sol</option>
                        <option value="center">Ort</option>
                        <option value="right">Sağ</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-0.5">Boyut ({{ sel.fontSize }}px)</label>
                    <input type="range" min="18" max="240" [ngModel]="sel.fontSize || 96" (ngModelChange)="updateLayerProp(sel.id, 'fontSize', +$event)" class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-0.5">Dış Kontur ({{ sel.strokeWidth || 0 }}px)</label>
                    <input type="range" min="0" max="28" [ngModel]="sel.strokeWidth || 0" (ngModelChange)="updateLayerProp(sel.id, 'strokeWidth', +$event)" class="w-full accent-cyan-400" />
                  </div>
                </div>

                <div class="flex items-center gap-1.5 flex-wrap">
                  <input type="color" [ngModel]="sel.fill || '#FFFFFF'" (ngModelChange)="updateLayerProp(sel.id, 'fill', $event)" class="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer" />
                  <button *ngFor="let c of quickPalette" type="button" (click)="updateLayerProp(sel.id, 'fill', c, true)" [style.backgroundColor]="c" class="w-4 h-4 rounded-full border border-slate-600 cursor-pointer"></button>
                  <div class="ml-auto flex items-center gap-1 text-[10px] text-slate-400">
                    <span>Kontur:</span>
                    <input type="color" [ngModel]="sel.stroke || '#000000'" (ngModelChange)="updateLayerProp(sel.id, 'stroke', $event)" class="w-6 h-5 rounded border border-slate-700 bg-transparent cursor-pointer" />
                  </div>
                </div>
              </ng-container>

              <!-- ŞEKİL / VİNYET / FIRÇA ÖZELLİKLERİ -->
              <ng-container *ngIf="sel.type === 'shape_rect' || sel.type === 'brush'">
                <div class="flex items-center justify-between flex-wrap gap-1.5">
                  <span class="text-[10px] text-slate-400">{{ sel.shapeKind === 'gradient_vignette' ? 'Vinyet Rengi:' : 'Renk:' }}</span>
                  <div class="flex items-center gap-1">
                    <button *ngFor="let c of quickPalette" type="button" (click)="updateLayerProp(sel.id, sel.type === 'brush' ? 'stroke' : 'fill', c, true)" [style.backgroundColor]="c" class="w-4 h-4 rounded-full border border-slate-600 cursor-pointer"></button>
                    <input type="color" [ngModel]="(sel.type === 'brush' ? sel.stroke : sel.fill) || '#FFFFFF'" (ngModelChange)="updateLayerProp(sel.id, sel.type === 'brush' ? 'stroke' : 'fill', $event)" class="w-6 h-6 rounded cursor-pointer bg-transparent" />
                  </div>
                </div>

                <div *ngIf="sel.type === 'shape_rect' && sel.shapeKind !== 'gradient_vignette'" class="grid grid-cols-3 gap-1.5">
                  <div>
                    <label class="block text-[9px] text-slate-400">Genişlik</label>
                    <input type="number" [ngModel]="Math.round(sel.width)" (ngModelChange)="updateLayerProp(sel.id, 'width', +$event)" class="w-full px-1.5 py-1 rounded bg-[#090c12] border border-slate-700 text-[11px] font-mono text-white" />
                  </div>
                  <div>
                    <label class="block text-[9px] text-slate-400">Yükseklik</label>
                    <input type="number" [ngModel]="Math.round(sel.height)" (ngModelChange)="updateLayerProp(sel.id, 'height', +$event)" class="w-full px-1.5 py-1 rounded bg-[#090c12] border border-slate-700 text-[11px] font-mono text-white" />
                  </div>
                  <div>
                    <label class="block text-[9px] text-slate-400">Köşe</label>
                    <input type="number" min="0" max="120" [ngModel]="sel.cornerRadius || 0" (ngModelChange)="updateLayerProp(sel.id, 'cornerRadius', +$event)" class="w-full px-1.5 py-1 rounded bg-[#090c12] border border-slate-700 text-[11px] font-mono text-white" />
                  </div>
                </div>
              </ng-container>

              <!-- ÇERÇEVE ÖZELLİKLERİ -->
              <ng-container *ngIf="sel.type === 'frame_border'">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] text-slate-400">Çerçeve Rengi:</span>
                  <div class="flex items-center gap-1">
                    <button *ngFor="let c of quickPalette" type="button" (click)="updateLayerProp(sel.id, 'stroke', c, true)" [style.backgroundColor]="c" class="w-4 h-4 rounded-full border border-slate-600 cursor-pointer"></button>
                    <input type="color" [ngModel]="sel.stroke || '#FFD400'" (ngModelChange)="updateLayerProp(sel.id, 'stroke', $event)" class="w-7 h-6 rounded cursor-pointer bg-transparent" />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400">Kalınlık ({{ sel.borderWidth || 20 }}px)</label>
                    <input type="range" min="2" max="64" [ngModel]="sel.borderWidth || 20" (ngModelChange)="updateLayerProp(sel.id, 'borderWidth', +$event)" class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400">İç Boşluk ({{ sel.inset || 0 }}px)</label>
                    <input type="range" min="0" max="90" [ngModel]="sel.inset || 0" (ngModelChange)="updateLayerProp(sel.id, 'inset', +$event)" class="w-full accent-cyan-400" />
                  </div>
                </div>
              </ng-container>

              <!-- PHOTOSHOP RENK, IŞIK, HSL, SICAKLIK & KENAR PARILTISI (GÖRSELLER) -->
              <ng-container *ngIf="sel.type === 'speaker_cutout' || sel.type === 'ai_background' || sel.type === 'image'">
                <div class="p-2.5 rounded-xl bg-[#090c12] border border-slate-800 space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-extrabold text-amber-300 uppercase tracking-wider">🎛️ Renk & Işık Ayarları</span>
                    <button type="button" (click)="resetImageAdjustments(sel.id)" class="text-[9px] text-slate-400 hover:text-white cursor-pointer">Sıfırla</button>
                  </div>

                  <div *ngIf="sel.type !== 'ai_background'" class="flex items-center gap-1.5">
                    <button type="button" (click)="updateLayerProp(sel.id, 'flipX', !sel.flipX, true)" class="flex-1 py-1 rounded bg-[#111622] hover:bg-slate-800 border border-slate-700 text-[10px] font-bold cursor-pointer">↔ Yatay Çevir</button>
                    <button *ngIf="sel.eraseStrokes?.length" type="button" (click)="clearEraseStrokes(sel.id)" class="flex-1 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-bold cursor-pointer">🧹 Silgiyi Sıfırla</button>
                  </div>

                  <div class="grid grid-cols-2 gap-x-2.5 gap-y-1.5 text-[10px]">
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Parlaklık</span><span class="font-mono text-white">{{ ((sel.brightness || 0) * 100) | number:'1.0-0' }}%</span></div>
                      <input type="range" min="-0.6" max="0.5" step="0.02" [ngModel]="sel.brightness || 0" (ngModelChange)="updateLayerProp(sel.id, 'brightness', +$event)" class="w-full accent-cyan-400" />
                    </div>
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Kontrast</span><span class="font-mono text-white">{{ sel.contrast || 0 }}</span></div>
                      <input type="range" min="-40" max="50" step="2" [ngModel]="sel.contrast || 0" (ngModelChange)="updateLayerProp(sel.id, 'contrast', +$event)" class="w-full accent-cyan-400" />
                    </div>
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Doygunluk</span><span class="font-mono text-white">{{ ((sel.saturation || 0) * 100) | number:'1.0-0' }}%</span></div>
                      <input type="range" min="-1" max="1" step="0.05" [ngModel]="sel.saturation || 0" (ngModelChange)="updateLayerProp(sel.id, 'saturation', +$event)" class="w-full accent-cyan-400" />
                    </div>
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Ton (Hue)</span><span class="font-mono text-white">{{ sel.hue || 0 }}°</span></div>
                      <input type="range" min="-180" max="180" step="4" [ngModel]="sel.hue || 0" (ngModelChange)="updateLayerProp(sel.id, 'hue', +$event)" class="w-full accent-cyan-400" />
                    </div>
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Sıcaklık</span><span class="font-mono text-white">{{ sel.warmth || 0 }}</span></div>
                      <input type="range" min="-45" max="45" step="3" [ngModel]="sel.warmth || 0" (ngModelChange)="updateLayerProp(sel.id, 'warmth', +$event)" class="w-full accent-amber-400" />
                    </div>
                    <div>
                      <div class="flex justify-between text-slate-400"><span>Bulanıklık</span><span class="font-mono text-white">{{ sel.blurRadius || 0 }}px</span></div>
                      <input type="range" min="0" max="35" step="1" [ngModel]="sel.blurRadius || 0" (ngModelChange)="updateLayerProp(sel.id, 'blurRadius', +$event)" class="w-full accent-cyan-400" />
                    </div>
                  </div>
                </div>

                <!-- Photoshop Dış Işık / Kenar Parıltısı (fx) -->
                <div *ngIf="sel.type !== 'ai_background'" class="p-2.5 rounded-xl bg-[#090c12] border border-slate-800 space-y-1.5 text-[10px]">
                  <span class="font-extrabold text-purple-300 uppercase tracking-wider block">✨ Katman Stili (fx Rim Glow)</span>
                  <div class="flex items-center gap-2">
                    <input type="color" [ngModel]="sel.rimGlowColor || '#FFD400'" (ngModelChange)="updateLayerProp(sel.id, 'rimGlowColor', $event)" class="w-6 h-5 rounded border border-slate-700 bg-transparent cursor-pointer" />
                    <div class="flex-1">
                      <div class="flex justify-between text-slate-400"><span>Parıltı Gücü</span><span>{{ ((sel.rimGlowOpacity || 0) * 100) | number:'1.0-0' }}%</span></div>
                      <input type="range" min="0" max="1" step="0.05" [ngModel]="sel.rimGlowOpacity || 0" (ngModelChange)="updateLayerProp(sel.id, 'rimGlowOpacity', +$event)" class="w-full accent-purple-400" />
                    </div>
                    <div class="flex-1">
                      <div class="flex justify-between text-slate-400"><span>Yayılma</span><span>{{ sel.rimGlowBlur || 18 }}px</span></div>
                      <input type="range" min="2" max="48" step="2" [ngModel]="sel.rimGlowBlur || 18" (ngModelChange)="updateLayerProp(sel.id, 'rimGlowBlur', +$event)" class="w-full accent-purple-400" />
                    </div>
                  </div>
                </div>
              </ng-container>

              <!-- GÖLGE + KONUM + AÇI -->
              <div *ngIf="sel.type !== 'frame_border' && sel.shapeKind !== 'gradient_vignette'" class="pt-2 border-t border-slate-800 space-y-2 text-[10px]">
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-slate-400 mb-0.5">Eğim / Açı ({{ sel.rotation | number:'1.1-1' }}°)</label>
                    <input type="range" min="-45" max="45" step="0.2" [ngModel]="sel.rotation" (ngModelChange)="updateLayerProp(sel.id, 'rotation', +$event)" class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-slate-400 mb-0.5">Paralelkenar Skew ({{ sel.skewX || 0 | number:'1.2-2' }})</label>
                    <input type="range" min="-0.6" max="0.6" step="0.02" [ngModel]="sel.skewX || 0" (ngModelChange)="updateLayerProp(sel.id, 'skewX', +$event)" class="w-full accent-amber-400" />
                  </div>
                </div>
                <div>
                  <label class="block text-slate-400 mb-0.5">Gölge ({{ sel.shadowBlur || 0 }}px)</label>
                  <input type="range" min="0" max="60" step="2" [ngModel]="sel.shadowBlur || 0" (ngModelChange)="updateLayerProp(sel.id, 'shadowBlur', +$event)" class="w-full accent-cyan-400" />
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-slate-400 mb-0.5">Konum X</label>
                    <input type="number" [ngModel]="Math.round(sel.x)" (ngModelChange)="updateLayerProp(sel.id, 'x', +$event)" class="w-full px-2 py-1 rounded bg-[#090c12] border border-slate-800 text-xs font-mono text-white" />
                  </div>
                  <div>
                    <label class="block text-slate-400 mb-0.5">Konum Y</label>
                    <input type="number" [ngModel]="Math.round(sel.y)" (ngModelChange)="updateLayerProp(sel.id, 'y', +$event)" class="w-full px-2 py-1 rounded bg-[#090c12] border border-slate-800 text-xs font-mono text-white" />
                  </div>
                </div>
              </div>
            </ng-container>

            <ng-template #noSelectionTpl>
              <div class="text-center py-8 text-xs text-slate-500">
                Tuvalde herhangi bir öğeye doğrudan tıklayın ya da sağ üstten katman seçin.
              </div>
            </ng-template>
          </div>
        </div>
      </div>
    </div>
  `
})
export class CoverStudioComponent implements AfterViewInit, OnChanges, OnDestroy {
  private youtubeService = inject(YoutubePackageService);
  readonly Math = Math;

  @Input() projectId = '';
  @Input() projectTitle = '';
  @Input() videoTitleInput = '';
  @Input() currentEditorTime = 0;
  @Input() videoDuration = 1200;
  @Input() initialDesign: CoverDesign | null = null;
  @Input() mode: 'youtube_cover' | 'standalone' | 'video_overlay' = 'youtube_cover';

  @Output() designSaved = new EventEmitter<CoverDesign>();
  @Output() insertToVideo = new EventEmitter<{ dataUrl: string; assetKey?: string; name: string }>();

  @ViewChild('konvaContainer', { static: true }) konvaContainerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('canvasHost', { static: true }) canvasHostRef!: ElementRef<HTMLDivElement>;
  @ViewChild('inlineTextArea') inlineTextAreaRef?: ElementRef<HTMLTextAreaElement>;

  private stage: Konva.Stage | null = null;
  private mainLayer: Konva.Layer | null = null;
  private guideLayer: Konva.Layer | null = null;
  private transformer: Konva.Transformer | null = null;
  private nodeMap = new Map<string, Konva.Node>();
  private imageCache = new Map<string, HTMLImageElement>();
  private displayScale = 0.42;

  // Fırça / Silgi / Kaydırma durumları
  private isPainting = false;
  private activePaintNode: Konva.Line | null = null;
  private activePaintPoints: number[] = [];
  private isPanning = false;
  private panStartClient: { x: number; y: number } | null = null;
  private panStartPos: { x: number; y: number } = { x: 0, y: 0 };
  private panOffset = { x: 0, y: 0 };
  private spaceKeyDown = false;

  // Undo / Redo yığını (40 adım)
  private undoStack: CoverLayer[][] = [];
  private redoStack: CoverLayer[][] = [];
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  readonly canvasPresets = STUDIO_CANVAS_PRESETS;
  readonly blendModes = PHOTOSHOP_BLEND_MODES;
  readonly quickPalette = ['#FFFFFF', '#FFD400', '#B91C1C', '#234E8E', '#000000', '#06B6D4', '#EF4444'];
  readonly toolList: { id: StudioTool; icon: string; label: string; shortcut: string }[] = [
    { id: 'move', icon: '↖️', label: 'Seç & Taşı', shortcut: 'V' },
    { id: 'pan', icon: '✋', label: 'Tuval Kaydır', shortcut: 'H' },
    { id: 'text', icon: 'T', label: 'Metin Ekle', shortcut: 'T' },
    { id: 'brush', icon: '🖌️', label: 'Fırça', shortcut: 'B' },
    { id: 'eraser', icon: '🩹', label: 'Maske Silgisi', shortcut: 'E' },
    { id: 'shape', icon: '▢', label: 'Şekil / Vinyet', shortcut: 'U' },
    { id: 'eyedropper', icon: '💧', label: 'Damlalık', shortcut: 'I' }
  ];

  readonly activeTool = signal<StudioTool>('move');
  readonly leftTab = signal<'concepts' | 'ai_gen' | 'speaker'>('concepts');
  readonly currentTemplateId = signal<string>('arayis_signature_v1');
  readonly canvasWidth = signal<number>(1920);
  readonly canvasHeight = signal<number>(1080);
  readonly zoomLevel = signal<number>(1.0);
  readonly layers = signal<CoverLayer[]>([]);
  readonly selectedLayerId = signal<string | null>('layer_headline_yellow');
  readonly headlineSuggestions = signal<CoverHeadlineSuggestion[]>([]);
  readonly poseCandidates = signal<PoseCandidate[]>([]);
  readonly banner = signal<{ type: 'success' | 'error'; message: string } | null>(null);
  readonly sampledHex = signal<string | null>(null);
  readonly inlineEditState = signal<{
    layerId: string;
    value: string;
    left: number;
    top: number;
    width: number;
    height: number;
    fontSize: number;
    fontFamily: string;
    color: string;
  } | null>(null);

  readonly isGeneratingConcept = signal(false);
  readonly isGeneratingBg = signal(false);
  readonly isPickingPoses = signal(false);
  readonly isCuttingOut = signal(false);
  readonly isHarmonizing = signal(false);
  readonly isAiCompositing = signal(false);
  readonly isSaving = signal(false);
  readonly isAutoBuilding = signal(false);
  readonly autoBuildStepText = signal('Hazırlanıyor...');
  aiCompositeCustomNote = '';

  aiPrompt = '';
  aiStylePreset = 'editorial_cinema';
  aiAspectRatio = '16:9';
  aiIncludeText = false;
  aiTextInstruction = '';
  headlineHint = '';
  manualTimestampSec = 10;
  useNanoBananaPortraitEnhance = false;

  brushColor = '#FFD400';
  brushSize = 26;
  brushOpacity = 0.85;

  harmonizeRimSide: 'left' | 'right' | 'both' = 'both';
  harmonizeRimColor = '#F5C46C';
  harmonizeAutoColor = true;
  harmonizeRimStrength = 0.45;
  harmonizeColorMatch = 0.25;

  private triedPoseTimestamps = new Set<number>();
  private headlineCycleIdx = 0;

  readonly isBusy = computed(
    () =>
      this.isGeneratingConcept() ||
      this.isGeneratingBg() ||
      this.isPickingPoses() ||
      this.isCuttingOut() ||
      this.isHarmonizing() ||
      this.isAiCompositing() ||
      this.isAutoBuilding()
  );

  readonly hasAiCompositeBg = computed(() => {
    const bg = this.layers().find((l) => l.type === 'ai_background');
    return !!bg?.baseAssetKey && !!bg?.assetKey && bg.baseAssetKey !== bg.assetKey;
  });

  readonly maxVideoSec = computed(() => Math.max(30, Math.floor(this.videoDuration || 1200)));

  readonly sortedLayersDesc = computed(() =>
    [...this.layers()].sort((a, b) => b.zIndex - a.zIndex)
  );

  readonly selectedLayer = computed(() => {
    const id = this.selectedLayerId();
    return this.layers().find((l) => l.id === id) || null;
  });

  readonly activeCanvasPresetId = computed(() => {
    const w = this.canvasWidth();
    const h = this.canvasHeight();
    const match = this.canvasPresets.find((p) => p.width === w && p.height === h);
    return match ? match.id : '16:9';
  });

  readonly hasSignatureLayers = computed(() =>
    this.layers().some((l) => l.id === 'layer_headline_white' || l.id === 'layer_badge_text' || l.id === 'txt_top')
  );

  readonly canHarmonize = computed(() => {
    const hasBg = !!this.layers().find((l) => l.type === 'ai_background' && l.assetKey);
    const hasPortrait = !!this.layers().find((l) => (l.type === 'speaker_cutout' || l.type === 'image') && l.assetKey);
    return hasBg && hasPortrait;
  });

  readonly canvasCursor = computed(() => {
    if (this.spaceKeyDown || this.activeTool() === 'pan') return this.isPanning ? 'grabbing' : 'grab';
    if (this.activeTool() === 'eyedropper' || this.activeTool() === 'brush' || this.activeTool() === 'eraser' || this.activeTool() === 'text') {
      return 'crosshair';
    }
    return 'default';
  });

  ngAfterViewInit(): void {
    if (!this.videoTitleInput && this.projectTitle) {
      this.videoTitleInput = this.projectTitle;
    }
    if (this.mode !== 'youtube_cover') {
      this.leftTab.set('ai_gen');
    }
    if (this.currentEditorTime > 0) {
      this.manualTimestampSec = this.round1(this.currentEditorTime);
    }
    this.initKonvaStage();
    this.loadOrCreateDefaultDesign();
    setTimeout(() => this.fitStageToHost(), 60);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['currentEditorTime'] && this.currentEditorTime > 0) {
      this.manualTimestampSec = this.round1(this.currentEditorTime);
    }
    if (changes['videoTitleInput'] && this.videoTitleInput && this.stage) {
      // Başlık dışarıdan değiştirildiğinde rozete yansıt
      const hasBadge = this.layers().some((l) => l.id === 'layer_badge_text' || l.id === 'badge_txt');
      if (hasBadge) {
        this.layers.update((list) =>
          autoLayoutSignatureTypography(
            list.map((l) =>
              l.id === 'layer_badge_text' || l.id === 'badge_txt'
                ? { ...l, text: this.deriveBadgeText(this.videoTitleInput) }
                : l
            )
          )
        );
        this.rebuildCanvasNodes();
      }
    }
    if (changes['initialDesign'] && this.stage && this.initialDesign?.layers?.length) {
      this.hydrateFromDesign(this.initialDesign);
    }
  }

  ngOnDestroy(): void {
    if (this.stage) {
      this.stage.destroy();
      this.stage = null;
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.fitStageToHost();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() || '';
    const inputType = tag === 'input' ? ((target as HTMLInputElement).type || 'text').toLowerCase() : '';
    const isNonTextInput = tag === 'input' && ['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(inputType);
    const isInput = !isNonTextInput && (tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable);
    if (isInput) return;

    if (e.code === 'Space') {
      this.spaceKeyDown = true;
      return;
    }

    const key = (e.key || '').toLowerCase();
    const isCtrlOrMeta = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (isCtrlOrMeta && (key === 'z' || e.code === 'KeyZ')) {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (isCtrlOrMeta && (key === 'y' || e.code === 'KeyY')) {
      e.preventDefault();
      this.redo();
      return;
    }
    if (isCtrlOrMeta && (key === 'd' || e.code === 'KeyD')) {
      e.preventDefault();
      this.duplicateSelectedLayer();
      return;
    }

    const sel = this.selectedLayer();
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel && sel.type !== 'ai_background') {
      e.preventDefault();
      this.deleteLayer(sel.id);
      return;
    }

    if (sel && !sel.locked && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
      const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
      this.pushUndoSnapshot();
      this.layers.update((list) =>
        list.map((l) => (l.id === sel.id ? { ...l, x: l.x + dx, y: l.y + dy } : l))
      );
      this.syncNodePropsInPlace(sel.id);
      return;
    }

    const keyToolMap: Record<string, StudioTool> = {
      v: 'move',
      h: 'pan',
      t: 'text',
      b: 'brush',
      e: 'eraser',
      u: 'shape',
      i: 'eyedropper'
    };
    const mapped = keyToolMap[e.key.toLowerCase()];
    if (mapped && !e.ctrlKey && !e.metaKey) {
      this.setActiveTool(mapped);
    }
  }

  @HostListener('window:keyup', ['$event'])
  onWindowKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space') {
      this.spaceKeyDown = false;
      this.isPanning = false;
    }
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(e: ClipboardEvent): void {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          this.uploadImageAsNewLayer(blob, 'Yapıştırılan Görsel');
          break;
        }
      }
    }
  }

  // =========================================================================
  // KONVA STAGE, ETKİLEŞİM & MANYETİK KILAVUZLAR
  // =========================================================================

  private initKonvaStage(): void {
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    this.stage = new Konva.Stage({
      container: this.konvaContainerRef.nativeElement,
      width: Math.round(cw * this.displayScale),
      height: Math.round(ch * this.displayScale),
      scaleX: this.displayScale,
      scaleY: this.displayScale
    });

    this.mainLayer = new Konva.Layer();
    this.guideLayer = new Konva.Layer({ listening: false });
    this.stage.add(this.mainLayer);
    this.stage.add(this.guideLayer);

    this.transformer = new Konva.Transformer({
      rotateEnabled: true,
      enabledAnchors: [
        'top-left', 'top-right', 'bottom-left', 'bottom-right',
        'middle-left', 'middle-right', 'top-center', 'bottom-center'
      ],
      borderStroke: '#38bdf8',
      borderStrokeWidth: 2,
      anchorFill: '#ffffff',
      anchorStroke: '#0284c7',
      anchorSize: 11,
      anchorCornerRadius: 5,
      padding: 6
    });
    this.mainLayer.add(this.transformer);

    this.stage.on('mousedown touchstart', (e) => this.handleStagePointerDown(e));
    this.stage.on('mousemove touchmove', () => this.handleStagePointerMove());
    this.stage.on('mouseup touchend', () => this.handleStagePointerUp());
  }

  private getCanvasPointerPos(): { x: number; y: number } | null {
    if (!this.stage) return null;
    const pos = this.stage.getPointerPosition();
    if (!pos) return null;
    const totScale = this.displayScale * this.zoomLevel();
    return {
      x: (pos.x - this.panOffset.x) / totScale,
      y: (pos.y - this.panOffset.y) / totScale
    };
  }

  private handleStagePointerDown(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>): void {
    if (!this.stage || !this.mainLayer) return;

    const tool = this.spaceKeyDown ? 'pan' : this.activeTool();
    if (tool === 'pan') {
      const evt = e.evt as MouseEvent;
      this.isPanning = true;
      this.panStartClient = { x: evt.clientX, y: evt.clientY };
      this.panStartPos = { ...this.panOffset };
      return;
    }

    if (tool === 'eyedropper') {
      const ptr = this.stage.getPointerPosition();
      if (ptr) {
        const hex = this.samplePixelHex(ptr.x, ptr.y);
        if (hex) {
          this.sampledHex.set(hex);
          this.brushColor = hex;
          this.harmonizeRimColor = hex;
          this.harmonizeAutoColor = false;
          this.banner.set({ type: 'success', message: `Renk örneklendi: ${hex}` });
        }
      }
      return;
    }

    const cPos = this.getCanvasPointerPos();
    if (!cPos) return;

    if (tool === 'text') {
      this.addCustomTextLayer(cPos.x, cPos.y);
      this.setActiveTool('move');
      return;
    }

    if (tool === 'brush') {
      this.isPainting = true;
      this.activePaintPoints = [Math.round(cPos.x), Math.round(cPos.y)];
      this.activePaintNode = new Konva.Line({
        points: this.activePaintPoints,
        stroke: this.brushColor,
        strokeWidth: this.brushSize,
        opacity: this.brushOpacity,
        lineCap: 'round',
        lineJoin: 'round',
        listening: false
      });
      this.mainLayer.add(this.activePaintNode);
      this.mainLayer.batchDraw();
      return;
    }

    if (tool === 'eraser') {
      const sel = this.selectedLayer();
      if (!sel || (sel.type !== 'speaker_cutout' && sel.type !== 'image')) {
        this.banner.set({ type: 'error', message: 'Maske silgisi için önce bir portre veya görsel katmanı seçin.' });
        return;
      }
      this.isPainting = true;
      this.activePaintPoints = [cPos.x - sel.x, cPos.y - sel.y];
      this.activePaintNode = new Konva.Line({
        points: [cPos.x, cPos.y],
        stroke: 'rgba(244, 63, 94, 0.55)',
        strokeWidth: this.brushSize,
        lineCap: 'round',
        lineJoin: 'round',
        listening: false
      });
      this.mainLayer.add(this.activePaintNode);
      this.mainLayer.batchDraw();
      return;
    }

    if (e.target === this.stage) {
      this.selectedLayerId.set(null);
      this.syncTransformer();
    }
  }

  private handleStagePointerMove(): void {
    if (!this.stage) return;
    if (this.isPanning && this.panStartClient) {
      const evt = window.event as MouseEvent | undefined;
      if (evt) {
        this.panOffset = {
          x: this.panStartPos.x + (evt.clientX - this.panStartClient.x),
          y: this.panStartPos.y + (evt.clientY - this.panStartClient.y)
        };
        this.applyStageTransform();
      }
      return;
    }

    if (!this.isPainting || !this.activePaintNode) return;
    const cPos = this.getCanvasPointerPos();
    if (!cPos) return;

    if (this.activeTool() === 'brush') {
      this.activePaintPoints.push(Math.round(cPos.x), Math.round(cPos.y));
      this.activePaintNode.points(this.activePaintPoints);
      this.mainLayer?.batchDraw();
    } else if (this.activeTool() === 'eraser') {
      const sel = this.selectedLayer();
      if (!sel) return;
      this.activePaintPoints.push(cPos.x - sel.x, cPos.y - sel.y);
      const disp = this.activePaintNode.points().concat([cPos.x, cPos.y]);
      this.activePaintNode.points(disp);
      this.mainLayer?.batchDraw();
    }
  }

  private handleStagePointerUp(): void {
    this.isPanning = false;
    this.panStartClient = null;
    if (!this.isPainting) return;
    this.isPainting = false;

    const previewLine = this.activePaintNode;
    this.activePaintNode = null;
    const pts = [...this.activePaintPoints];
    this.activePaintPoints = [];

    if (previewLine) previewLine.destroy();
    if (pts.length < 4) {
      this.mainLayer?.batchDraw();
      return;
    }

    if (this.activeTool() === 'brush') {
      this.pushUndoSnapshot();
      const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
      const id = `layer_brush_${Date.now()}`;
      const newLayer: CoverLayer = {
        id,
        type: 'brush',
        name: 'Fırça Çizimi',
        x: 0,
        y: 0,
        width: this.canvasWidth(),
        height: this.canvasHeight(),
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        opacity: this.brushOpacity,
        visible: true,
        locked: false,
        zIndex: maxZ + 1,
        stroke: this.brushColor,
        strokeWidth: this.brushSize,
        points: pts
      };
      this.layers.update((list) => [...list, newLayer]);
      this.selectedLayerId.set(id);
      this.rebuildCanvasNodes();
    } else if (this.activeTool() === 'eraser') {
      const sel = this.selectedLayer();
      if (sel) {
        this.pushUndoSnapshot();
        const stroke = { points: pts, size: this.brushSize, hardness: 0.7 };
        this.layers.update((list) =>
          list.map((l) =>
            l.id === sel.id ? { ...l, eraseStrokes: [...(l.eraseStrokes || []), stroke] } : l
          )
        );
        this.rebuildCanvasNodes();
      }
    }
  }

  private samplePixelHex(stageX: number, stageY: number): string | null {
    if (!this.stage) return null;
    try {
      const canvas = this.stage.toCanvas({ pixelRatio: 1 });
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round(stageX)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round(stageY)));
      const d = ctx.getImageData(px, py, 1, 1).data;
      const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
      return `#${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`;
    } catch {
      return null;
    }
  }

  private fitStageToHost(): void {
    if (!this.stage || !this.canvasHostRef?.nativeElement) return;
    const host = this.canvasHostRef.nativeElement;
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    const availW = Math.max(320, host.clientWidth - 44);
    const availH = Math.max(220, host.clientHeight - 76);
    this.displayScale = Math.min(availW / cw, availH / ch, 0.65);
    this.stage.width(Math.round(cw * this.displayScale));
    this.stage.height(Math.round(ch * this.displayScale));
    this.applyStageTransform();
  }

  private applyStageTransform(): void {
    if (!this.stage) return;
    const s = this.displayScale * this.zoomLevel();
    this.stage.scale({ x: s, y: s });
    this.stage.position(this.panOffset);
    this.stage.batchDraw();
  }

  adjustZoom(delta: number): void {
    const next = Math.max(0.35, Math.min(3.0, Number((this.zoomLevel() + delta).toFixed(2))));
    this.zoomLevel.set(next);
    this.applyStageTransform();
  }

  resetViewTransform(): void {
    this.zoomLevel.set(1.0);
    this.panOffset = { x: 0, y: 0 };
    this.fitStageToHost();
  }

  onHostWheel(e: WheelEvent): void {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.adjustZoom(e.deltaY < 0 ? 0.1 : -0.1);
  }

  changeCanvasSizePreset(presetId: string): void {
    const preset = this.canvasPresets.find((p) => p.id === presetId);
    if (!preset) return;
    this.pushUndoSnapshot();
    this.canvasWidth.set(preset.width);
    this.canvasHeight.set(preset.height);
    this.aiAspectRatio = preset.id;
    this.layers.update((list) =>
      list.map((l) =>
        l.type === 'ai_background' || l.type === 'frame_border' || l.shapeKind === 'gradient_vignette'
          ? { ...l, width: preset.width, height: preset.height }
          : l
      )
    );
    this.panOffset = { x: 0, y: 0 };
    this.fitStageToHost();
    this.rebuildCanvasNodes();
  }

  setActiveTool(tool: StudioTool): void {
    this.activeTool.set(tool);
    this.syncDraggableStates();
  }

  toolLabel(tool: StudioTool): string {
    return this.toolList.find((t) => t.id === tool)?.label || 'Seç & Taşı';
  }

  // =========================================================================
  // VERİ HİDRASYONU, ŞABLONLAR & UNDO/REDO
  // =========================================================================

  private loadOrCreateDefaultDesign(): void {
    if (this.initialDesign?.layers?.length) {
      this.hydrateFromDesign(this.initialDesign);
      return;
    }
    const defaultTemplate = this.mode === 'youtube_cover' ? 'arayis_signature_v1' : 'blank_studio';
    this.currentTemplateId.set(defaultTemplate);
    this.layers.set(
      buildSignatureTemplateLayers(
        defaultTemplate,
        this.deriveBadgeText(this.videoTitleInput || this.projectTitle || 'ÖZGÜR İRADE #3'),
        this.canvasWidth(),
        this.canvasHeight()
      )
    );
    this.rebuildCanvasNodes();
  }

  private hydrateFromDesign(design: CoverDesign): void {
    this.currentTemplateId.set(design.templateId || 'arayis_signature_v1');
    if (design.canvasWidth && design.canvasHeight) {
      this.canvasWidth.set(design.canvasWidth);
      this.canvasHeight.set(design.canvasHeight);
      this.fitStageToHost();
    }
    if (design.videoTitle) {
      this.videoTitleInput = design.videoTitle;
    }
    this.aiPrompt = design.aiPrompt || this.aiPrompt;
    if (design.headlineSuggestions?.length) {
      this.headlineSuggestions.set(design.headlineSuggestions);
    }
    if (design.poseCandidates?.length) {
      this.poseCandidates.set(design.poseCandidates);
    }

    // Eski kayıtlarda tuvali kilitleyen çerçeve / tam ekran vinyet katmanlarını otomatik kilitli (tıklama geçirgen) yap
    const normalized = design.layers.map((rawL) => {
      const l = { ...rawL };
      if (l.type === 'frame_border') {
        l.locked = true;
      }
      if (l.id === 'vignette_1' || l.id === 'layer_vignette') {
        l.locked = true;
        if (l.shapeKind !== 'gradient_vignette' && l.fill === '#000000') {
          l.shapeKind = 'gradient_vignette';
          l.opacity = Math.min(0.45, l.opacity || 0.45);
        }
      }
      return l;
    });

    this.layers.set(normalized);
    this.undoStack = [];
    this.redoStack = [];
    this.updateUndoRedoSignals();
    this.rebuildCanvasNodes();
  }

  private pushUndoSnapshot(): void {
    const snap = this.layers().map((l) => ({ ...l }));
    this.undoStack.push(snap);
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
    this.updateUndoRedoSignals();
  }

  undo(): void {
    if (!this.undoStack.length) return;
    const prev = this.undoStack.pop()!;
    this.redoStack.push(this.layers().map((l) => ({ ...l })));
    this.layers.set(prev);
    this.updateUndoRedoSignals();
    this.rebuildCanvasNodes();
  }

  redo(): void {
    if (!this.redoStack.length) return;
    const next = this.redoStack.pop()!;
    this.undoStack.push(this.layers().map((l) => ({ ...l })));
    this.layers.set(next);
    this.updateUndoRedoSignals();
    this.rebuildCanvasNodes();
  }

  private updateUndoRedoSignals(): void {
    this.canUndo.set(this.undoStack.length > 0);
    this.canRedo.set(this.redoStack.length > 0);
  }

  applyTemplateLayout(templateId: string): void {
    this.pushUndoSnapshot();
    const existingBg = this.layers().find((l) => l.type === 'ai_background');
    const existingSpeaker = this.layers().find((l) => l.type === 'speaker_cutout');
    const existingWhite = this.layers().find((l) => l.id === 'layer_headline_white' || l.id === 'txt_top');
    const existingYellow = this.layers().find((l) => l.id === 'layer_headline_yellow' || l.id === 'txt_mid');
    const existingBadge = this.layers().find((l) => l.id === 'layer_badge_text' || l.id === 'badge_txt');

    const fresh = buildSignatureTemplateLayers(
      templateId,
      this.deriveBadgeText(this.videoTitleInput || this.projectTitle || 'ÖZGÜR İRADE #3'),
      this.canvasWidth(),
      this.canvasHeight()
    );
    for (const item of fresh) {
      if (item.type === 'ai_background' && existingBg?.assetKey) {
        item.assetKey = existingBg.assetKey;
        item.blurRadius = existingBg.blurRadius;
        item.brightness = existingBg.brightness;
        item.contrast = existingBg.contrast;
      }
      if (item.type === 'speaker_cutout' && existingSpeaker?.assetKey) {
        item.assetKey = existingSpeaker.assetKey;
        item.baseAssetKey = existingSpeaker.baseAssetKey;
        item.width = existingSpeaker.width;
        item.height = existingSpeaker.height;
        item.y = this.canvasHeight() - 34 - item.height;
      }
      if (item.id === 'layer_headline_white' && existingWhite?.text) item.text = existingWhite.text;
      if (item.id === 'layer_headline_yellow' && existingYellow?.text) item.text = existingYellow.text;
      if (item.id === 'layer_badge_text' && existingBadge?.text) item.text = existingBadge.text;
    }

    this.currentTemplateId.set(templateId);
    this.layers.set(autoLayoutSignatureTypography(fresh));
    this.rebuildCanvasNodes();
  }

  realignSignatureLayers(): void {
    this.pushUndoSnapshot();
    this.layers.update((list) => autoLayoutSignatureTypography(list));
    this.rebuildCanvasNodes();
    this.banner.set({ type: 'success', message: 'Başlıklar kelime bölünmeden sığdırıldı ve rozet Beyaz Kutuda Kırmızı Yazı standardına çekildi.' });
  }

  autoFitSelectedText(): void {
    const sel = this.selectedLayer();
    if (!sel || sel.type !== 'text') return;
    this.pushUndoSnapshot();
    this.layers.update((list) => autoLayoutSignatureTypography(list));
    this.rebuildCanvasNodes();
  }

  // =========================================================================
  // KONVA DÜĞÜM OLUŞTURMA & YERİNDE GÜNCELLEME (IN-PLACE SYNC)
  // =========================================================================

  private rebuildCanvasNodes(): void {
    if (!this.mainLayer || !this.transformer) return;

    for (const node of this.nodeMap.values()) {
      node.destroy();
    }
    this.nodeMap.clear();

    const ordered = [...this.layers()].sort((a, b) => a.zIndex - b.zIndex);
    for (const item of ordered) {
      const created = this.createKonvaNode(item);
      if (created) {
        this.nodeMap.set(item.id, created);
        this.mainLayer.add(created as any);
      }
    }

    this.transformer.moveToTop();
    this.syncTransformer();
    this.mainLayer.batchDraw();
  }

  private createKonvaNode(layer: CoverLayer): Konva.Node | null {
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    const blend = (layer.blendMode || 'source-over') as GlobalCompositeOperation;

    if (layer.type === 'frame_border') {
      const inset = layer.inset || 0;
      const bw = layer.borderWidth || 20;
      const rect = new Konva.Rect({
        id: layer.id,
        x: inset + bw / 2,
        y: inset + bw / 2,
        width: cw - (inset * 2 + bw),
        height: ch - (inset * 2 + bw),
        stroke: layer.stroke || '#FFD400',
        strokeWidth: bw,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        listening: false,
        draggable: false
      });
      return rect;
    }

    if (layer.type === 'brush') {
      const ln = new Konva.Line({
        id: layer.id,
        x: layer.x,
        y: layer.y,
        points: layer.points || [],
        stroke: layer.stroke || '#FFD400',
        strokeWidth: layer.strokeWidth || 22,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        lineCap: 'round',
        lineJoin: 'round',
        globalCompositeOperation: blend,
        draggable: !layer.locked && this.activeTool() === 'move'
      });
      this.bindInteractiveEvents(ln, layer.id);
      return ln;
    }

    if (layer.type === 'shape_rect') {
      if (layer.shapeKind === 'gradient_vignette') {
        const vig = new Konva.Rect({
          id: layer.id,
          x: 0,
          y: 0,
          width: cw,
          height: ch,
          fillLinearGradientStartPoint: { x: 0, y: 0 },
          fillLinearGradientEndPoint: { x: cw * 0.72, y: ch * 0.4 },
          fillLinearGradientColorStops: [0, layer.gradientColor2 || 'rgba(4,7,14,0.82)', 0.55, 'rgba(4,7,14,0.22)', 1, 'rgba(4,7,14,0.0)'],
          opacity: layer.opacity ?? 0.5,
          visible: layer.visible,
          globalCompositeOperation: blend,
          listening: !layer.locked,
          draggable: false
        });
        if (!layer.locked) {
          vig.on('mousedown touchstart', (ev) => {
            ev.cancelBubble = true;
            this.selectLayer(layer.id);
          });
        }
        return vig;
      }

      if (layer.shapeKind === 'circle') {
        const rx = (layer.width || 240) / 2;
        const ry = (layer.height || 240) / 2;
        const ell = new Konva.Ellipse({
          id: layer.id,
          x: layer.x + rx,
          y: layer.y + ry,
          radiusX: rx,
          radiusY: ry,
          rotation: layer.rotation || 0,
          fill: layer.fill || '#FFD400',
          stroke: (layer.strokeWidth || 0) > 0 ? (layer.stroke || '#000000') : undefined,
          strokeWidth: layer.strokeWidth || 0,
          opacity: layer.opacity ?? 1,
          visible: layer.visible,
          globalCompositeOperation: blend,
          draggable: !layer.locked && this.activeTool() === 'move',
          shadowColor: layer.shadowColor || '#000000',
          shadowBlur: layer.shadowBlur || 0,
          shadowOpacity: layer.shadowOpacity ?? 0.4
        });
        this.bindInteractiveEvents(ell, layer.id, true);
        return ell;
      }

      if (layer.shapeKind === 'arrow') {
        const w = layer.width || 260;
        const arr = new Konva.Arrow({
          id: layer.id,
          x: layer.x,
          y: layer.y,
          points: layer.points || [0, 0, w, 0],
          pointerLength: 28,
          pointerWidth: 26,
          fill: layer.fill || '#FFD400',
          stroke: layer.fill || '#FFD400',
          strokeWidth: Math.max(8, layer.strokeWidth || 12),
          rotation: layer.rotation || 0,
          opacity: layer.opacity ?? 1,
          visible: layer.visible,
          globalCompositeOperation: blend,
          draggable: !layer.locked && this.activeTool() === 'move',
          shadowColor: layer.shadowColor || '#000000',
          shadowBlur: layer.shadowBlur || 12,
          shadowOpacity: layer.shadowOpacity ?? 0.5
        });
        this.bindInteractiveEvents(arr, layer.id);
        return arr;
      }

      const rect = new Konva.Rect({
        id: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        scaleX: layer.scaleX || 1,
        scaleY: layer.scaleY || 1,
        rotation: layer.rotation || 0,
        skewX: layer.skewX || 0,
        fill: layer.fill || '#FFFFFF',
        stroke: (layer.strokeWidth || 0) > 0 ? (layer.stroke || '#000000') : undefined,
        strokeWidth: layer.strokeWidth || 0,
        cornerRadius: layer.cornerRadius || 0,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        globalCompositeOperation: blend,
        draggable: !layer.locked && this.activeTool() === 'move',
        shadowColor: layer.shadowColor || '#000000',
        shadowBlur: layer.shadowBlur || 0,
        shadowOpacity: layer.shadowOpacity ?? 0.4,
        shadowOffsetY: layer.shadowOffsetY ?? 4
      });
      this.bindInteractiveEvents(rect, layer.id);
      return rect;
    }

    if (layer.type === 'text') {
      const fw = layer.fontWeight || '900';
      const txt = new Konva.Text({
        id: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width || 900,
        scaleX: layer.scaleX || 1,
        scaleY: layer.scaleY || 1,
        rotation: layer.rotation || 0,
        skewX: layer.skewX || 0,
        text: layer.text || '',
        fontFamily: layer.fontFamily || 'Public Sans',
        fontStyle: fw,
        fontSize: layer.fontSize || 88,
        lineHeight: layer.lineHeight || 1.0,
        letterSpacing: layer.letterSpacing || 0,
        align: layer.align || 'left',
        fill: layer.fill || '#FFFFFF',
        stroke: (layer.strokeWidth || 0) > 0 ? (layer.stroke || '#000000') : undefined,
        strokeWidth: layer.strokeWidth || 0,
        fillAfterStrokeEnabled: true,
        lineJoin: 'round',
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        globalCompositeOperation: blend,
        draggable: !layer.locked && this.activeTool() === 'move',
        shadowColor: layer.shadowColor || '#000000',
        shadowBlur: layer.shadowBlur || 0,
        shadowOffsetX: layer.shadowOffsetX || 0,
        shadowOffsetY: layer.shadowOffsetY || 0,
        shadowOpacity: layer.shadowOpacity ?? 0.75
      });
      this.bindInteractiveEvents(txt, layer.id);
      txt.on('dblclick dbltap', () => this.openInlineTextEditor(layer.id));
      return txt;
    }

    if (layer.type === 'ai_background' || layer.type === 'speaker_cutout' || layer.type === 'image') {
      if (!layer.assetKey) {
        if (layer.type === 'ai_background') {
          const placeholder = new Konva.Rect({
            id: layer.id,
            x: 0,
            y: 0,
            width: cw,
            height: ch,
            fillRadialGradientStartPoint: { x: cw * 0.35, y: ch * 0.45 },
            fillRadialGradientStartRadius: 80,
            fillRadialGradientEndPoint: { x: cw * 0.5, y: ch * 0.5 },
            fillRadialGradientEndRadius: Math.max(cw, ch) * 0.75,
            fillRadialGradientColorStops: [0, '#1e293b', 0.55, '#0f172a', 1, '#050811'],
            visible: layer.visible,
            listening: true
          });
          placeholder.on('mousedown touchstart', () => this.selectLayer(layer.id));
          return placeholder;
        }
        return null;
      }

      const kImg = new Konva.Image({
        id: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        scaleX: (layer.flipX ? -1 : 1) * (layer.scaleX || 1),
        scaleY: layer.scaleY || 1,
        offsetX: layer.flipX ? layer.width : 0,
        rotation: layer.rotation || 0,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        globalCompositeOperation: blend,
        draggable: !layer.locked && layer.type !== 'ai_background' && this.activeTool() === 'move',
        image: undefined,
        shadowColor: layer.type === 'speaker_cutout' ? (layer.shadowColor || '#000000') : (layer.shadowBlur ? (layer.shadowColor || '#000000') : undefined),
        shadowBlur: layer.type === 'speaker_cutout' ? (layer.shadowBlur ?? 28) : (layer.shadowBlur || 0),
        shadowOpacity: layer.type === 'speaker_cutout' ? (layer.shadowOpacity ?? 0.7) : (layer.shadowOpacity ?? 0.6)
      });

      this.bindInteractiveEvents(kImg, layer.id);
      this.loadImageIntoNode(layer, kImg);
      return kImg;
    }

    return null;
  }

  private loadImageIntoNode(layer: CoverLayer, kImg: Konva.Image): void {
    if (!layer.assetKey) return;
    const url = this.assetUrl(layer.assetKey);

    const applyLoaded = (htmlImg: HTMLImageElement) => {
      if (layer.type === 'ai_background') {
        kImg.width(this.canvasWidth());
        kImg.height(this.canvasHeight());
      }
      const processedCanvas = renderProcessedImageCanvas(htmlImg, layer);
      kImg.image(processedCanvas || htmlImg);
      this.applyImageFilters(layer, kImg);
      this.mainLayer?.batchDraw();
    };

    const cached = this.imageCache.get(layer.assetKey);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      applyLoaded(cached);
      return;
    }

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.imageCache.set(layer.assetKey!, img);
      applyLoaded(img);
    };
    img.src = url;
  }

  private applyImageFilters(layer: CoverLayer, kImg: Konva.Image): void {
    const blur = layer.blurRadius || 0;
    const bright = layer.brightness || 0;
    const cont = layer.contrast || 0;
    const sat = layer.saturation || 0;
    const hue = layer.hue || 0;
    const isCutout = layer.type === 'speaker_cutout' || layer.type === 'image';
    const hasFilter = blur > 0 || Math.abs(bright) > 0.005 || Math.abs(cont) > 0.5 || Math.abs(sat) > 0.01 || Math.abs(hue) > 1;

    if (hasFilter || isCutout) {
      try {
        kImg.clearCache();
        // YÜKSEK ÇÖZÜNÜRLÜK: stage scaleX (~0.42) kaybını telafi etmek için en az 2.4x pixelRatio kullan
        const crispRatio = Math.min(3.0, Math.max(2.0, 1 / Math.max(0.25, this.displayScale * this.zoomLevel())));
        kImg.cache({ pixelRatio: crispRatio });
        const activeFilters: any[] = [];
        if (blur > 0) {
          activeFilters.push(Konva.Filters.Blur);
          kImg.blurRadius(blur * 1.5);
        }
        if (Math.abs(bright) > 0.005) {
          activeFilters.push(Konva.Filters.Brighten);
          kImg.brightness(bright);
        }
        if (Math.abs(cont) > 0.5) {
          activeFilters.push(Konva.Filters.Contrast);
          kImg.contrast(cont);
        }
        if (Math.abs(sat) > 0.01 || Math.abs(hue) > 1) {
          activeFilters.push(Konva.Filters.HSL);
          kImg.saturation(sat);
          kImg.hue(hue);
        }
        kImg.filters(activeFilters);
        if (isCutout) {
          // Şeffaf PNG arka boşluğuna tıklamayı alttaki katmanlara geçir, yalnızca opak vücuda tıklamayı yakala!
          kImg.drawHitFromCache(15);
        }
      } catch {
        kImg.filters([]);
      }
    } else {
      kImg.clearCache();
      kImg.filters([]);
    }
  }

  private bindInteractiveEvents(node: Konva.Node, layerId: string, isEllipseCentered = false): void {
    node.on('mousedown touchstart', (ev) => {
      if (this.activeTool() !== 'move') return;
      ev.cancelBubble = true;
      this.selectLayer(layerId);
    });

    node.on('dragstart', () => {
      this.pushUndoSnapshot();
    });

    node.on('dragmove', () => {
      if (isEllipseCentered) return;
      this.applyMagneticSnap(node, layerId);
    });

    node.on('dragend', () => {
      this.clearGuideLines();
      const nx = isEllipseCentered ? node.x() - (node as Konva.Ellipse).radiusX() : node.x();
      const ny = isEllipseCentered ? node.y() - (node as Konva.Ellipse).radiusY() : node.y();
      this.layers.update((list) =>
        list.map((l) => (l.id === layerId ? { ...l, x: nx, y: ny } : l))
      );
    });

    node.on('transformend', () => {
      const cur = this.layers().find((l) => l.id === layerId);
      if (!cur) return;
      this.pushUndoSnapshot();

      if (cur.type === 'text') {
        const sx = Math.abs(node.scaleX());
        node.scaleX(1);
        node.scaleY(1);
        const newFontSize = Math.max(16, Math.round((cur.fontSize || 72) * sx));
        const newWidth = Math.max(100, Math.round(node.width() * sx));
        node.width(newWidth);
        (node as Konva.Text).fontSize(newFontSize);
        this.layers.update((list) =>
          list.map((l) =>
            l.id === layerId
              ? { ...l, x: node.x(), y: node.y(), rotation: node.rotation(), fontSize: newFontSize, width: newWidth }
              : l
          )
        );
      } else if (isEllipseCentered) {
        const ell = node as Konva.Ellipse;
        const sx = Math.abs(ell.scaleX());
        const sy = Math.abs(ell.scaleY());
        const rx = Math.max(15, Math.round(ell.radiusX() * sx));
        const ry = Math.max(15, Math.round(ell.radiusY() * sy));
        ell.radiusX(rx);
        ell.radiusY(ry);
        ell.scaleX(1);
        ell.scaleY(1);
        this.layers.update((list) =>
          list.map((l) =>
            l.id === layerId
              ? { ...l, x: ell.x() - rx, y: ell.y() - ry, width: rx * 2, height: ry * 2, rotation: ell.rotation() }
              : l
          )
        );
      } else {
        const sx = Math.abs(node.scaleX());
        const sy = Math.abs(node.scaleY());
        const newW = Math.max(30, Math.round(node.width() * sx));
        const newH = Math.max(20, Math.round(node.height() * sy));
        node.width(newW);
        node.height(newH);
        node.scaleX(cur.flipX ? -1 : 1);
        node.scaleY(1);
        if (cur.flipX) node.offsetX(newW);
        this.layers.update((list) =>
          list.map((l) =>
            l.id === layerId
              ? { ...l, x: node.x(), y: node.y(), width: newW, height: newH, rotation: node.rotation() }
              : l
          )
        );
        if (cur.type === 'speaker_cutout' || cur.type === 'image') {
          this.applyImageFilters({ ...cur, width: newW, height: newH }, node as Konva.Image);
        }
      }
      this.mainLayer?.batchDraw();
    });
  }

  private applyMagneticSnap(node: Konva.Node, layerId: string): void {
    if (!this.guideLayer) return;
    this.guideLayer.destroyChildren();
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    const snapDist = 12;

    const nw = node.width() * Math.abs(node.scaleX());
    const nh = node.height() * Math.abs(node.scaleY());
    const x = node.x();
    const y = node.y();
    const cx = x + nw / 2;
    const cy = y + nh / 2;

    const guideXs = [cw / 2, 96, cw - 96];
    const guideYs = [ch / 2, 96, ch - 96];

    for (const gx of guideXs) {
      if (Math.abs(cx - gx) < snapDist) {
        node.x(gx - nw / 2);
        this.drawGuideLine(gx, 0, gx, ch);
        break;
      }
      if (Math.abs(x - gx) < snapDist) {
        node.x(gx);
        this.drawGuideLine(gx, 0, gx, ch);
        break;
      }
    }
    for (const gy of guideYs) {
      if (Math.abs(cy - gy) < snapDist) {
        node.y(gy - nh / 2);
        this.drawGuideLine(0, gy, cw, gy);
        break;
      }
      if (Math.abs(y - gy) < snapDist) {
        node.y(gy);
        this.drawGuideLine(0, gy, cw, gy);
        break;
      }
    }
    void layerId;
    this.guideLayer.batchDraw();
  }

  private drawGuideLine(x1: number, y1: number, x2: number, y2: number): void {
    if (!this.guideLayer) return;
    this.guideLayer.add(
      new Konva.Line({
        points: [x1, y1, x2, y2],
        stroke: '#38bdf8',
        strokeWidth: 2,
        dash: [10, 6]
      })
    );
  }

  private clearGuideLines(): void {
    if (!this.guideLayer) return;
    this.guideLayer.destroyChildren();
    this.guideLayer.batchDraw();
  }

  private syncDraggableStates(): void {
    const canDragTool = this.activeTool() === 'move';
    for (const l of this.layers()) {
      const node = this.nodeMap.get(l.id);
      if (node) {
        node.draggable(canDragTool && !l.locked && l.type !== 'ai_background' && l.type !== 'frame_border' && l.shapeKind !== 'gradient_vignette');
      }
    }
  }

  selectLayer(layerId: string): void {
    this.selectedLayerId.set(layerId);
    this.syncTransformer();
  }

  private syncTransformer(): void {
    if (!this.transformer || !this.mainLayer) return;
    const id = this.selectedLayerId();
    const layer = this.layers().find((l) => l.id === id);
    const node = id ? this.nodeMap.get(id) : null;

    if (!layer || !node || layer.locked || !layer.visible || layer.type === 'frame_border' || layer.type === 'ai_background' || layer.shapeKind === 'gradient_vignette') {
      this.transformer.nodes([]);
    } else {
      this.transformer.nodes([node]);
      this.transformer.moveToTop();
    }
    this.mainLayer.batchDraw();
  }

  onHostBackgroundClick(event: MouseEvent): void {
    if (event.target === this.canvasHostRef.nativeElement) {
      this.selectedLayerId.set(null);
      this.syncTransformer();
    }
  }

  // =========================================================================
  // ÇİFT TIKLA INLINE METİN DÜZENLEYİCİ
  // =========================================================================

  openInlineTextEditor(layerId: string): void {
    const layer = this.layers().find((l) => l.id === layerId);
    if (!layer || layer.type !== 'text' || layer.locked) return;
    const s = this.displayScale * this.zoomLevel();
    this.inlineEditState.set({
      layerId,
      value: layer.text || '',
      left: Math.max(4, Math.round(layer.x * s + this.panOffset.x)),
      top: Math.max(4, Math.round(layer.y * s + this.panOffset.y)),
      width: Math.max(180, Math.round((layer.width || 600) * s)),
      height: Math.max(50, Math.round((layer.height || 100) * s)),
      fontSize: Math.max(14, Math.round((layer.fontSize || 72) * s * 0.85)),
      fontFamily: layer.fontFamily || 'Public Sans',
      color: layer.fill || '#FFFFFF'
    });
    setTimeout(() => this.inlineTextAreaRef?.nativeElement?.focus(), 20);
  }

  commitInlineTextEdit(): void {
    const ie = this.inlineEditState();
    if (!ie) return;
    this.inlineEditState.set(null);
    this.updateLayerProp(ie.layerId, 'text', ie.value, true);
  }

  cancelInlineTextEdit(): void {
    this.inlineEditState.set(null);
  }

  onInlineTextKeydown(e: Event): void {
    const ke = e as KeyboardEvent;
    if (!ke.shiftKey) {
      ke.preventDefault();
      this.commitInlineTextEdit();
    }
  }

  // =========================================================================
  // YERİNDE ÖZELLİK GÜNCELLEME (SÜRÜKLERKEN DÜĞÜM YOK EDİLMEZ!)
  // =========================================================================

  updateLayerProp(layerId: string, prop: keyof CoverLayer, value: any, saveHistory = false): void {
    if (saveHistory) this.pushUndoSnapshot();
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, [prop]: value } : l))
    );
    if (prop === 'warmth' || prop === 'rimGlowBlur' || prop === 'rimGlowOpacity' || prop === 'rimGlowColor' || prop === 'shapeKind') {
      this.rebuildCanvasNodes();
      return;
    }
    this.syncNodePropsInPlace(layerId);
  }

  private syncNodePropsInPlace(layerId: string): void {
    const layer = this.layers().find((l) => l.id === layerId);
    const node = this.nodeMap.get(layerId);
    if (!layer || !node || !this.mainLayer) {
      this.rebuildCanvasNodes();
      return;
    }

    node.opacity(layer.opacity ?? 1);
    node.visible(layer.visible);
    node.globalCompositeOperation((layer.blendMode || 'source-over') as GlobalCompositeOperation);

    if (layer.type === 'frame_border') {
      const cw = this.canvasWidth();
      const ch = this.canvasHeight();
      const inset = layer.inset || 0;
      const bw = layer.borderWidth || 20;
      (node as Konva.Rect).setAttrs({
        x: inset + bw / 2,
        y: inset + bw / 2,
        width: cw - (inset * 2 + bw),
        height: ch - (inset * 2 + bw),
        stroke: layer.stroke || '#FFD400',
        strokeWidth: bw
      });
      this.mainLayer.batchDraw();
      return;
    }

    if (layer.type !== 'ai_background' && layer.shapeKind !== 'gradient_vignette') {
      if (layer.shapeKind === 'circle') {
        const rx = (layer.width || 240) / 2;
        const ry = (layer.height || 240) / 2;
        (node as Konva.Ellipse).setAttrs({
          x: layer.x + rx,
          y: layer.y + ry,
          radiusX: rx,
          radiusY: ry,
          fill: layer.fill || '#FFD400',
          rotation: layer.rotation || 0
        });
      } else {
        node.x(layer.x);
        node.y(layer.y);
        node.rotation(layer.rotation || 0);
      }
      node.draggable(!layer.locked && this.activeTool() === 'move');
    }

    if (layer.type === 'text') {
      const txt = node as Konva.Text;
      txt.setAttrs({
        width: layer.width || 900,
        text: layer.text || '',
        fontFamily: layer.fontFamily || 'Public Sans',
        fontStyle: layer.fontWeight || '900',
        fontSize: layer.fontSize || 88,
        lineHeight: layer.lineHeight || 1.0,
        skewX: layer.skewX || 0,
        align: layer.align || 'left',
        fill: layer.fill || '#FFFFFF',
        stroke: (layer.strokeWidth || 0) > 0 ? (layer.stroke || '#000000') : undefined,
        strokeWidth: layer.strokeWidth || 0,
        shadowBlur: layer.shadowBlur || 0
      });
    } else if (layer.type === 'shape_rect' && layer.shapeKind !== 'circle' && layer.shapeKind !== 'gradient_vignette') {
      (node as Konva.Rect).setAttrs({
        width: layer.width,
        height: layer.height,
        skewX: layer.skewX || 0,
        fill: layer.fill || '#FFFFFF',
        cornerRadius: layer.cornerRadius || 0,
        shadowBlur: layer.shadowBlur || 0
      });
    } else if (layer.type === 'brush') {
      (node as Konva.Line).stroke(layer.stroke || '#FFD400');
    } else if (layer.type === 'speaker_cutout' || layer.type === 'ai_background' || layer.type === 'image') {
      const kImg = node as Konva.Image;
      kImg.scaleX((layer.flipX ? -1 : 1) * (layer.scaleX || 1));
      kImg.offsetX(layer.flipX ? layer.width : 0);
      kImg.shadowBlur(layer.shadowBlur || 0);
      this.applyImageFilters(layer, kImg);
    }

    this.syncTransformer();
    this.mainLayer.batchDraw();
  }

  resetImageAdjustments(layerId: string): void {
    this.pushUndoSnapshot();
    this.layers.update((list) =>
      list.map((l) =>
        l.id === layerId
          ? { ...l, brightness: 0, contrast: 0, saturation: 0, hue: 0, warmth: 0, blurRadius: 0, rimGlowOpacity: 0 }
          : l
      )
    );
    this.rebuildCanvasNodes();
  }

  clearEraseStrokes(layerId: string): void {
    this.pushUndoSnapshot();
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, eraseStrokes: [] } : l))
    );
    this.rebuildCanvasNodes();
  }

  alignSelectedLayer(dir: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom'): void {
    const sel = this.selectedLayer();
    if (!sel || sel.locked) return;
    this.pushUndoSnapshot();
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    const margin = 64;
    let nx = sel.x;
    let ny = sel.y;

    if (dir === 'left') nx = margin;
    else if (dir === 'centerX') nx = Math.round((cw - sel.width) / 2);
    else if (dir === 'right') nx = cw - margin - sel.width;
    else if (dir === 'top') ny = margin;
    else if (dir === 'centerY') ny = Math.round((ch - sel.height) / 2);
    else if (dir === 'bottom') ny = ch - 38 - sel.height;

    this.layers.update((list) =>
      list.map((l) => (l.id === sel.id ? { ...l, x: nx, y: ny } : l))
    );
    this.syncNodePropsInPlace(sel.id);
  }

  duplicateSelectedLayer(): void {
    const sel = this.selectedLayer();
    if (!sel || sel.type === 'ai_background') return;
    this.pushUndoSnapshot();
    const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
    const copyId = `layer_copy_${Date.now()}`;
    const copy: CoverLayer = {
      ...sel,
      id: copyId,
      name: `${sel.name} Kopya`,
      x: sel.x + 28,
      y: sel.y + 28,
      locked: false,
      zIndex: maxZ + 1
    };
    this.layers.update((list) => [...list, copy]);
    this.selectedLayerId.set(copyId);
    this.rebuildCanvasNodes();
  }

  moveLayerOrder(layerId: string, delta: number): void {
    this.pushUndoSnapshot();
    const ordered = [...this.layers()].sort((a, b) => a.zIndex - b.zIndex);
    const idx = ordered.findIndex((l) => l.id === layerId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ordered.length) return;

    const tmp = ordered[idx].zIndex;
    ordered[idx] = { ...ordered[idx], zIndex: ordered[targetIdx].zIndex };
    ordered[targetIdx] = { ...ordered[targetIdx], zIndex: tmp };
    this.layers.set(ordered);
    this.rebuildCanvasNodes();
  }

  toggleLayerVisible(layerId: string): void {
    this.pushUndoSnapshot();
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l))
    );
    this.rebuildCanvasNodes();
  }

  toggleLayerLock(layerId: string): void {
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, locked: !l.locked } : l))
    );
    this.rebuildCanvasNodes();
  }

  deleteLayer(layerId: string): void {
    this.pushUndoSnapshot();
    this.layers.update((list) => list.filter((l) => l.id !== layerId));
    if (this.selectedLayerId() === layerId) {
      this.selectedLayerId.set(null);
    }
    this.rebuildCanvasNodes();
  }

  addCustomTextLayer(atX?: number, atY?: number): void {
    this.pushUndoSnapshot();
    const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
    const id = `layer_text_${Date.now()}`;
    const newLayer: CoverLayer = {
      id,
      type: 'text',
      name: 'Yeni Başlık',
      x: atX !== undefined ? Math.max(40, Math.round(atX - 180)) : Math.round(this.canvasWidth() * 0.14),
      y: atY !== undefined ? Math.max(40, Math.round(atY - 40)) : Math.round(this.canvasHeight() * 0.2),
      width: Math.min(820, Math.round(this.canvasWidth() * 0.6)),
      height: 110,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      zIndex: maxZ + 1,
      text: 'YENİ BAŞLIK',
      fontFamily: 'Public Sans',
      fontWeight: '900 italic',
      fontSize: 84,
      lineHeight: 1.0,
      align: 'left',
      fill: '#FFFFFF',
      stroke: '#000000',
      strokeWidth: 10,
      shadowColor: '#000000',
      shadowBlur: 18,
      shadowOpacity: 0.8
    };
    this.layers.update((list) => [...list, newLayer]);
    this.selectedLayerId.set(id);
    this.rebuildCanvasNodes();
  }

  addCustomShapeLayer(kind: 'rect' | 'circle' | 'arrow' | 'gradient_vignette' = 'rect'): void {
    this.pushUndoSnapshot();
    const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
    const id = `layer_shape_${Date.now()}`;
    const cw = this.canvasWidth();
    const ch = this.canvasHeight();
    const labelMap: Record<string, string> = {
      rect: 'Dikdörtgen / Şerit',
      circle: 'Daire / Vurgu',
      arrow: 'Ok İşareti',
      gradient_vignette: 'Sinematik Vinyet'
    };
    const newLayer: CoverLayer = {
      id,
      type: 'shape_rect',
      shapeKind: kind,
      name: labelMap[kind] || 'Şekil',
      x: kind === 'gradient_vignette' ? 0 : Math.round(cw * 0.25),
      y: kind === 'gradient_vignette' ? 0 : Math.round(ch * 0.35),
      width: kind === 'gradient_vignette' ? cw : (kind === 'circle' ? 280 : 540),
      height: kind === 'gradient_vignette' ? ch : (kind === 'circle' ? 280 : 88),
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: kind === 'gradient_vignette' ? 0.55 : 1,
      visible: true,
      locked: false,
      zIndex: maxZ + 1,
      fill: '#FFD400',
      cornerRadius: kind === 'rect' ? 8 : 0,
      shadowColor: '#000000',
      shadowBlur: 16,
      shadowOpacity: 0.45
    };
    this.layers.update((list) => [...list, newLayer]);
    this.selectedLayerId.set(id);
    this.rebuildCanvasNodes();
  }

  // =========================================================================
  // YAPAY ZEKÂ & PORTRE UYUMLAMA AKSİYONLARI
  // =========================================================================

  autoBuildFullCover(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isAutoBuilding.set(true);
    this.banner.set(null);
    this.autoBuildStepText.set('1/4 Video inceleniyor & editoryal konsept üretiliyor...');

    this.youtubeService.generateCoverConcept(this.projectId, this.headlineHint || undefined, this.videoTitleInput || undefined).subscribe({
      next: (concept) => {
        this.headlineSuggestions.set(concept.headlines || []);
        const chosen = concept.headlines?.[0];
        this.aiPrompt = chosen?.backgroundPrompt || concept.backgroundPrompt || this.aiPrompt;
        if (chosen) {
          this.applyHeadlineSuggestion(chosen, false);
        }

        this.autoBuildStepText.set('2/4 Sinematik arka plan & net portre hazırlanıyor...');
        let bgAssetKey = '';
        let bestCutout: SpeakerCutoutResult | null = null;
        let bgDone = false;
        let poseDone = false;

        const maybeHarmonizeAndSave = () => {
          if (!bgDone || !poseDone) return;
          if (bgAssetKey && bestCutout?.assetKey) {
            this.autoBuildStepText.set('3/4 Portre arka planla AI ile uyumlanıyor...');
            const speakerSide: 'left' | 'right' = this.currentTemplateId() === 'arayis_reverse_v1' ? 'left' : 'right';
            this.youtubeService.aiCompositePortrait(this.projectId, {
              backgroundAssetKey: bgAssetKey,
              portraitAssetKey: bestCutout.assetKey,
              speakerSide,
              customInstruction: this.aiCompositeCustomNote?.trim() || undefined
            }).subscribe({
              next: (compRes) => {
                this.layers.update((list) =>
                  list.map((l) => {
                    if (l.type === 'ai_background') {
                      return { ...l, assetKey: compRes.assetKey, baseAssetKey: bgAssetKey };
                    }
                    if (l.type === 'speaker_cutout') {
                      return { ...l, baseAssetKey: bestCutout!.assetKey, visible: false, zIndex: 3 };
                    }
                    return l;
                  })
                );
                this.rebuildCanvasNodes();
                this.isAutoBuilding.set(false);
                this.saveDesign(true);
                this.banner.set({ type: 'success', message: 'Kapak oluşturuldu ve portre arka planla AI ile bütünleştirildi!' });
              },
              error: () => {
                // AI composite başarısız olursa klasik kenar ışığı + renk eşitlemeye düş
                this.youtubeService.harmonizePortrait(this.projectId, {
                  portraitAssetKey: bestCutout!.assetKey,
                  backgroundAssetKey: bgAssetKey,
                  rimSide: speakerSide === 'left' ? 'right' : 'left',
                  rimStrength: this.harmonizeRimStrength,
                  colorMatchStrength: Math.max(0.45, this.harmonizeColorMatch)
                }).subscribe({
                  next: (hRes) => {
                    this.applySpeakerCutout({ ...hRes, timestampSec: bestCutout!.timestampSec }, bestCutout!.assetKey);
                    this.isAutoBuilding.set(false);
                    this.saveDesign(true);
                    this.banner.set({ type: 'success', message: 'Kapak oluşturuldu, yazılar sığdırıldı ve portre arka planla uyumlandı!' });
                  },
                  error: () => {
                    this.isAutoBuilding.set(false);
                    this.saveDesign(true);
                  }
                });
              }
            });
          } else {
            this.isAutoBuilding.set(false);
            this.saveDesign(true);
          }
        };

        this.youtubeService.generateCoverBackground(this.projectId, this.aiPrompt).subscribe({
          next: (bgRes) => {
            bgAssetKey = bgRes.assetKey;
            this.applyBackgroundAssetKey(bgRes.assetKey);
            bgDone = true;
            maybeHarmonizeAndSave();
          },
          error: () => {
            bgDone = true;
            maybeHarmonizeAndSave();
          }
        });

        this.youtubeService.autoPickBestPoses(this.projectId).subscribe({
          next: (poseRes) => {
            this.poseCandidates.set(poseRes.candidates || []);
            if (poseRes.bestCutout?.assetKey) {
              bestCutout = poseRes.bestCutout;
              this.applySpeakerCutout(poseRes.bestCutout, poseRes.bestCutout.assetKey);
            }
            poseDone = true;
            maybeHarmonizeAndSave();
          },
          error: () => {
            poseDone = true;
            maybeHarmonizeAndSave();
          }
        });
      },
      error: (err) => {
        this.isAutoBuilding.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Otomatik kapak üretimi başarısız oldu.' });
      }
    });
  }

  generateConceptOnly(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isGeneratingConcept.set(true);
    this.banner.set(null);

    this.youtubeService.generateCoverConcept(this.projectId, this.headlineHint || undefined, this.videoTitleInput || undefined).subscribe({
      next: (res) => {
        this.isGeneratingConcept.set(false);
        this.headlineSuggestions.set(res.headlines || []);
        const first = res.headlines?.[0];
        if (first) {
          this.applyHeadlineSuggestion(first, true);
        } else if (res.backgroundPrompt) {
          this.aiPrompt = res.backgroundPrompt;
        }
        this.banner.set({ type: 'success', message: `${res.headlines.length} farklı editoryal kapak fikri ve arka plan konsepti üretildi (${res.providerUsed}).` });
      },
      error: (err) => {
        this.isGeneratingConcept.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Başlık üretilemedi.' });
      }
    });
  }

  generateFreeformOrBackground(target: 'background' | 'layer'): void {
    if (this.isBusy()) return;
    if (!this.aiPrompt.trim() && this.mode !== 'youtube_cover') {
      this.banner.set({ type: 'error', message: 'Lütfen üretmek istediğiniz görsel için bir istem (prompt) yazın.' });
      return;
    }

    this.isGeneratingBg.set(true);
    this.banner.set(null);

    // Eğer youtube_cover modunda yazısız standart arka plan istiyorsa veya serbest görsel üretiyorsa
    if (target === 'background' && this.mode === 'youtube_cover' && !this.aiIncludeText && this.aiAspectRatio === '16:9') {
      this.youtubeService.generateCoverBackground(this.projectId, this.aiPrompt).subscribe({
        next: (res) => {
          this.isGeneratingBg.set(false);
          this.aiPrompt = res.promptUsed || this.aiPrompt;
          this.applyBackgroundAssetKey(res.assetKey);
          this.banner.set({ type: 'success', message: `Arka plan üretildi (${res.providerUsed}).` });
        },
        error: (err) => {
          this.isGeneratingBg.set(false);
          this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Arka plan üretilemedi.' });
        }
      });
      return;
    }

    this.youtubeService.generateFreeformImage({
      prompt: this.aiPrompt || '35mm editorial conceptual documentary photograph with dramatic shadows',
      aspectRatio: this.aiAspectRatio,
      stylePreset: this.aiStylePreset,
      includeText: this.aiIncludeText,
      textOverlayInstruction: this.aiTextInstruction || undefined,
      projectId: this.projectId || 'photo-studio'
    }).subscribe({
      next: (res) => {
        this.isGeneratingBg.set(false);
        if (target === 'background') {
          this.applyBackgroundAssetKey(res.assetKey);
        } else {
          this.pushUndoSnapshot();
          const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
          const id = `layer_ai_img_${Date.now()}`;
          const scaleW = Math.min(this.canvasWidth() * 0.72, res.width || 900);
          const scaleH = Math.round(scaleW * ((res.height || 1080) / Math.max(1, res.width || 1920)));
          this.layers.update((list) => [
            ...list,
            {
              id,
              type: 'image',
              name: 'AI Üretilen Görsel',
              x: Math.round((this.canvasWidth() - scaleW) / 2),
              y: Math.round((this.canvasHeight() - scaleH) / 2),
              width: Math.round(scaleW),
              height: scaleH,
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              zIndex: maxZ + 1,
              assetKey: res.assetKey
            }
          ]);
          this.selectedLayerId.set(id);
          this.rebuildCanvasNodes();
        }
        this.banner.set({ type: 'success', message: `AI görseli üretildi (${res.providerUsed}).` });
      },
      error: (err) => {
        this.isGeneratingBg.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Görsel üretilemedi.' });
      }
    });
  }

  aiCompositeSpeakerWithBackground(): void {
    const bg = this.layers().find((l) => l.type === 'ai_background' && l.assetKey);
    const sel = this.selectedLayer();
    const targetPortrait =
      (sel && (sel.type === 'speaker_cutout' || sel.type === 'image') && sel.assetKey ? sel : null) ||
      this.layers().find((l) => l.type === 'speaker_cutout' && l.assetKey);

    if (!bg?.assetKey || !targetPortrait?.assetKey) {
      this.banner.set({ type: 'error', message: 'AI bütünleştirme için hem arka plan hem portre katmanı gereklidir.' });
      return;
    }

    const rawBgKey = bg.baseAssetKey || bg.assetKey;
    const rawPortraitKey = targetPortrait.baseAssetKey || targetPortrait.assetKey;
    const speakerSide: 'left' | 'right' = this.currentTemplateId() === 'arayis_reverse_v1' ? 'left' : 'right';

    this.isAiCompositing.set(true);
    this.banner.set(null);

    this.youtubeService.aiCompositePortrait(this.projectId || 'photo-studio', {
      backgroundAssetKey: rawBgKey,
      portraitAssetKey: rawPortraitKey,
      speakerSide,
      customInstruction: this.aiCompositeCustomNote?.trim() || undefined
    }).subscribe({
      next: (res) => {
        this.isAiCompositing.set(false);
        this.pushUndoSnapshot();
        this.layers.update((list) =>
          list.map((l) => {
            if (l.id === bg.id) {
              return { ...l, assetKey: res.assetKey, baseAssetKey: rawBgKey, blurRadius: 0, brightness: 0, contrast: 4 };
            }
            if (l.id === targetPortrait.id) {
              return { ...l, baseAssetKey: rawPortraitKey, visible: false, zIndex: 3 };
            }
            return l;
          })
        );
        this.rebuildCanvasNodes();
        this.banner.set({ type: 'success', message: `AI Sahne + Portre bütünleştirildi (${res.providerUsed})! Şerit, yazılar ve çerçeve üst katmanda korundu.` });
      },
      error: (err) => {
        this.isAiCompositing.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'AI bütünleştirme başarısız oldu.' });
      }
    });
  }

  revertAiComposite(): void {
    const bg = this.layers().find((l) => l.type === 'ai_background');
    if (!bg?.baseAssetKey) return;
    this.pushUndoSnapshot();
    this.layers.update((list) =>
      list.map((l) => {
        if (l.id === bg.id && l.baseAssetKey) {
          return { ...l, assetKey: l.baseAssetKey };
        }
        if (l.type === 'speaker_cutout') {
          return { ...l, visible: true, zIndex: 3 };
        }
        return l;
      })
    );
    this.rebuildCanvasNodes();
    this.banner.set({ type: 'success', message: 'Ayrı arka plan + konuşmacı katmanlarına geri dönüldü.' });
  }

  harmonizeSpeakerWithBackground(): void {
    const bg = this.layers().find((l) => l.type === 'ai_background' && l.assetKey);
    const sel = this.selectedLayer();
    const targetPortrait =
      (sel && (sel.type === 'speaker_cutout' || sel.type === 'image') && sel.assetKey ? sel : null) ||
      this.layers().find((l) => l.type === 'speaker_cutout' && l.assetKey);

    if (!bg?.assetKey || !targetPortrait?.assetKey) {
      this.banner.set({ type: 'error', message: 'Uyumlama için tuvalde hem arka plan hem de bir portre/görsel katmanı olmalıdır.' });
      return;
    }

    const basePortraitKey = targetPortrait.baseAssetKey || targetPortrait.assetKey;
    this.isHarmonizing.set(true);
    this.banner.set(null);

    this.youtubeService.harmonizePortrait(this.projectId || 'photo-studio', {
      portraitAssetKey: basePortraitKey,
      backgroundAssetKey: bg.assetKey,
      rimSide: this.harmonizeRimSide,
      rimColorHex: this.harmonizeAutoColor ? undefined : this.harmonizeRimColor,
      rimStrength: this.harmonizeRimStrength,
      colorMatchStrength: this.harmonizeColorMatch
    }).subscribe({
      next: (res) => {
        this.isHarmonizing.set(false);
        this.pushUndoSnapshot();
        this.layers.update((list) =>
          list.map((l) =>
            l.id === targetPortrait.id
              ? { ...l, assetKey: res.assetKey, baseAssetKey: basePortraitKey }
              : l
          )
        );
        this.rebuildCanvasNodes();
        this.banner.set({ type: 'success', message: 'Portre renk sıcaklığı, pozlama ve kenar ışığı arka planla uyumlandı!' });
      },
      error: (err) => {
        this.isHarmonizing.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || 'Portre uyumlanamadı.' });
      }
    });
  }

  regenerateLayerByType(layer: CoverLayer): void {
    if (this.isBusy()) return;
    if (layer.type === 'speaker_cutout') {
      this.regeneratePortraitOnly();
    } else if (layer.type === 'ai_background') {
      this.regenerateBackgroundOnly();
    } else if (layer.type === 'text') {
      this.regenerateHeadlineOnly();
    }
  }

  regeneratePortraitOnly(): void {
    if (!this.projectId || this.isBusy()) return;
    this.banner.set(null);

    const speaker = this.layers().find((l) => l.type === 'speaker_cutout');
    if (speaker?.sourceTimestampSec) {
      this.triedPoseTimestamps.add(Math.round(speaker.sourceTimestampSec * 10) / 10);
    }

    // AI bütünleştirilmiş arka plan varsa, önce temiz baseAssetKey arka plana geri dön
    if (this.hasAiCompositeBg()) {
      this.layers.update((list) =>
        list.map((l) => {
          if (l.type === 'ai_background' && l.baseAssetKey) {
            return { ...l, assetKey: l.baseAssetKey };
          }
          if (l.type === 'speaker_cutout') {
            return { ...l, visible: true, zIndex: 3 };
          }
          return l;
        })
      );
      this.rebuildCanvasNodes();
    }

    const candidates = this.poseCandidates();
    const nextCandidate = candidates.find(
      (c) => !this.triedPoseTimestamps.has(Math.round(c.timestampSec * 10) / 10)
    );

    const finishWithCutout = (cutoutRes: SpeakerCutoutResult) => {
      const cleanKey = cutoutRes.assetKey;
      this.triedPoseTimestamps.add(Math.round(cutoutRes.timestampSec * 10) / 10);
      this.applySpeakerCutout(cutoutRes, cleanKey);

      const bg = this.layers().find((l) => l.type === 'ai_background' && l.assetKey);
      if (!bg?.assetKey) {
        this.saveDesign(true);
        this.banner.set({ type: 'success', message: `Yeni portre pozu (${this.formatSec(cutoutRes.timestampSec)}) uygulandı!` });
        return;
      }

      const speakerSide: 'left' | 'right' = this.currentTemplateId() === 'arayis_reverse_v1' ? 'left' : 'right';
      const rawBgKey = bg.baseAssetKey || bg.assetKey;
      this.isAiCompositing.set(true);

      this.youtubeService.aiCompositePortrait(this.projectId, {
        backgroundAssetKey: rawBgKey,
        portraitAssetKey: cleanKey,
        speakerSide,
        customInstruction: this.aiCompositeCustomNote?.trim() || undefined
      }).subscribe({
        next: (compRes) => {
          this.isAiCompositing.set(false);
          this.layers.update((list) =>
            list.map((l) => {
              if (l.id === bg.id) {
                return { ...l, assetKey: compRes.assetKey, baseAssetKey: rawBgKey };
              }
              if (l.type === 'speaker_cutout') {
                return { ...l, assetKey: cleanKey, baseAssetKey: cleanKey, visible: false, zIndex: 3 };
              }
              return l;
            })
          );
          this.rebuildCanvasNodes();
          this.saveDesign(true);
          this.banner.set({
            type: 'success',
            message: `Yeni portre (${this.formatSec(cutoutRes.timestampSec)}) seçildi ve arka planla AI ile bütünleştirildi!`
          });
        },
        error: () => {
          this.isAiCompositing.set(false);
          this.harmonizeSpeakerWithBackground();
        }
      });
    };

    if (nextCandidate) {
      if (nextCandidate.cutoutAssetKey) {
        finishWithCutout({
          assetKey: nextCandidate.cutoutAssetKey,
          width: nextCandidate.cutoutWidth || 820,
          height: nextCandidate.cutoutHeight || 920,
          timestampSec: nextCandidate.timestampSec,
          engine: 'isnet-1024-studio'
        });
      } else {
        this.isCuttingOut.set(true);
        this.youtubeService.cutoutSpeakerAtTimestamp(this.projectId, nextCandidate.timestampSec, this.useNanoBananaPortraitEnhance).subscribe({
          next: (res) => {
            this.isCuttingOut.set(false);
            this.poseCandidates.update((list) =>
              list.map((item) =>
                Math.abs(item.timestampSec - nextCandidate.timestampSec) < 0.05
                  ? { ...item, cutoutAssetKey: res.assetKey, cutoutWidth: res.width, cutoutHeight: res.height }
                  : item
              )
            );
            finishWithCutout(res);
          },
          error: (err) => {
            this.isCuttingOut.set(false);
            this.banner.set({ type: 'error', message: err?.error?.detail || 'Portre karesi kesilemedi.' });
          }
        });
      }
      return;
    }

    // Tüm mevcut adaylar denendiyse videodan taze poz taraması başlat
    this.triedPoseTimestamps.clear();
    this.isPickingPoses.set(true);
    this.youtubeService.autoPickBestPoses(this.projectId).subscribe({
      next: (res) => {
        this.isPickingPoses.set(false);
        this.poseCandidates.set(res.candidates || []);
        if (res.bestCutout?.assetKey) {
          finishWithCutout(res.bestCutout);
        }
      },
      error: (err) => {
        this.isPickingPoses.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || 'Videodan yeni portre bulunamadı.' });
      }
    });
  }

  regenerateBackgroundOnly(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isGeneratingBg.set(true);
    this.banner.set(null);

    const promptToUse = (this.aiPrompt || '').trim() || 'Dramatic cinematic dark editorial documentary atmosphere with glowing golden-amber accents on the left side, empty clean composition, 8k photographic';
    this.youtubeService.generateCoverBackground(this.projectId, promptToUse).subscribe({
      next: (bgRes) => {
        this.isGeneratingBg.set(false);
        this.aiPrompt = bgRes.promptUsed || promptToUse;
        this.applyBackgroundAssetKey(bgRes.assetKey);

        const speaker = this.layers().find((l) => l.type === 'speaker_cutout' && (l.baseAssetKey || l.assetKey));
        const portraitKey = speaker?.baseAssetKey || speaker?.assetKey;
        if (portraitKey) {
          const speakerSide: 'left' | 'right' = this.currentTemplateId() === 'arayis_reverse_v1' ? 'left' : 'right';
          this.isAiCompositing.set(true);
          this.youtubeService.aiCompositePortrait(this.projectId, {
            backgroundAssetKey: bgRes.assetKey,
            portraitAssetKey: portraitKey,
            speakerSide,
            customInstruction: this.aiCompositeCustomNote?.trim() || undefined
          }).subscribe({
            next: (compRes) => {
              this.isAiCompositing.set(false);
              this.layers.update((list) =>
                list.map((l) => {
                  if (l.type === 'ai_background') {
                    return { ...l, assetKey: compRes.assetKey, baseAssetKey: bgRes.assetKey };
                  }
                  if (l.type === 'speaker_cutout') {
                    return { ...l, baseAssetKey: portraitKey, visible: false, zIndex: 3 };
                  }
                  return l;
                })
              );
              this.rebuildCanvasNodes();
              this.saveDesign(true);
              this.banner.set({ type: 'success', message: 'Sadece arka plan yenilendi ve mevcut portrenizle yeniden bütünleştirildi!' });
            },
            error: () => {
              this.isAiCompositing.set(false);
              this.harmonizeSpeakerWithBackground();
            }
          });
        } else {
          this.saveDesign(true);
          this.banner.set({ type: 'success', message: `Sadece arka plan yenilendi (${bgRes.providerUsed}).` });
        }
      },
      error: (err) => {
        this.isGeneratingBg.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Arka plan yenilenemedi.' });
      }
    });
  }

  regenerateHeadlineOnly(): void {
    if (!this.projectId || this.isBusy()) return;
    const list = this.headlineSuggestions();
    if (list.length > 1) {
      this.headlineCycleIdx = (this.headlineCycleIdx + 1) % list.length;
      const next = list[this.headlineCycleIdx];
      this.applyHeadlineSuggestion(next, true);
      this.saveDesign(true);
      this.banner.set({ type: 'success', message: `Yeni başlık fikri uygulandı (${this.headlineCycleIdx + 1}/${list.length}).` });
      return;
    }
    this.isGeneratingConcept.set(true);
    this.banner.set(null);
    this.youtubeService.generateCoverConcept(this.projectId, this.headlineHint || undefined, this.videoTitleInput || undefined).subscribe({
      next: (res) => {
        this.isGeneratingConcept.set(false);
        this.headlineSuggestions.set(res.headlines || []);
        this.headlineCycleIdx = 0;
        const first = res.headlines?.[0];
        if (first) {
          this.applyHeadlineSuggestion(first, true);
          this.saveDesign(true);
          this.banner.set({ type: 'success', message: 'Sadece kapak yazıları yeniden üretildi ve hizalandı!' });
        }
      },
      error: (err) => {
        this.isGeneratingConcept.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Başlık üretilemedi.' });
      }
    });
  }

  runAutoBestPoses(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isPickingPoses.set(true);
    this.banner.set(null);

    this.youtubeService.autoPickBestPoses(this.projectId).subscribe({
      next: (res) => {
        this.isPickingPoses.set(false);
        this.poseCandidates.set(res.candidates || []);
        if (res.bestCutout?.assetKey) {
          this.applySpeakerCutout(res.bestCutout, res.bestCutout.assetKey);
          this.banner.set({
            type: 'success',
            message: `En etkileyici poz (${this.formatSec(res.bestCutout.timestampSec)}) seçildi! Soldan "Arka Plana Otomatik Uyumla" ile ışığını eşitleyebilirsiniz.`
          });
        }
      },
      error: (err) => {
        this.isPickingPoses.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || 'Otomatik poz seçimi sırasında hata oluştu.' });
      }
    });
  }

  selectPoseCandidate(cand: PoseCandidate): void {
    if (cand.cutoutAssetKey) {
      this.applySpeakerCutout(
        {
          assetKey: cand.cutoutAssetKey,
          width: cand.cutoutWidth || 820,
          height: cand.cutoutHeight || 920,
          timestampSec: cand.timestampSec,
          engine: 'isnet-1024-studio'
        },
        cand.cutoutAssetKey
      );
      return;
    }
    this.manualTimestampSec = cand.timestampSec;
    this.cutoutManualTimestamp();
  }

  cutoutManualTimestamp(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isCuttingOut.set(true);
    this.banner.set(null);

    this.youtubeService
      .cutoutSpeakerAtTimestamp(this.projectId, this.manualTimestampSec, this.useNanoBananaPortraitEnhance)
      .subscribe({
        next: (res) => {
          this.isCuttingOut.set(false);
          this.applySpeakerCutout(res, res.assetKey);
          this.banner.set({
            type: 'success',
            message: `${this.formatSec(res.timestampSec)} karesi kesildi ve netleştirildi!`
          });
        },
        error: (err) => {
          this.isCuttingOut.set(false);
          this.banner.set({ type: 'error', message: err?.error?.detail || 'Kare dekupe edilemedi.' });
        }
      });
  }

  onSpeakerPhotoSelected(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file) return;
    this.isCuttingOut.set(true);
    this.youtubeService.uploadCoverImage(this.projectId || 'photo-studio', file, true).subscribe({
      next: (res) => {
        this.isCuttingOut.set(false);
        this.applySpeakerCutout(
          {
            assetKey: res.assetKey,
            width: res.width || 800,
            height: res.height || 920,
            timestampSec: 0,
            engine: 'isnet-1024-studio'
          },
          res.assetKey
        );
      },
      error: () => {
        this.isCuttingOut.set(false);
        this.banner.set({ type: 'error', message: 'Yüklenen fotoğraf dekupe edilemedi.' });
      }
    });
  }

  onCustomBgFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file) return;
    this.isGeneratingBg.set(true);
    this.youtubeService.uploadCoverImage(this.projectId || 'photo-studio', file, false).subscribe({
      next: (res) => {
        this.isGeneratingBg.set(false);
        this.applyBackgroundAssetKey(res.assetKey);
      },
      error: () => {
        this.isGeneratingBg.set(false);
      }
    });
  }

  onExtraLayerImageSelected(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file) return;
    this.uploadImageAsNewLayer(file, file.name.slice(0, 22));
  }

  private uploadImageAsNewLayer(file: File, label: string): void {
    this.youtubeService.uploadCoverImage(this.projectId || 'photo-studio', file, false).subscribe({
      next: (res) => {
        this.pushUndoSnapshot();
        const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
        const id = `layer_img_${Date.now()}`;
        this.layers.update((list) => [
          ...list,
          {
            id,
            type: 'image',
            name: label,
            x: Math.round(this.canvasWidth() * 0.28),
            y: Math.round(this.canvasHeight() * 0.2),
            width: 520,
            height: 520,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            zIndex: maxZ + 1,
            assetKey: res.assetKey,
            baseAssetKey: res.assetKey
          }
        ]);
        this.selectedLayerId.set(id);
        this.rebuildCanvasNodes();
      }
    });
  }

  applyHeadlineSuggestion(h: CoverHeadlineSuggestion, withUndo = true): void {
    if (withUndo) this.pushUndoSnapshot();
    if (h.backgroundPrompt) {
      this.aiPrompt = h.backgroundPrompt;
    }
    const badgeVal = h.bottomRedBadge || this.deriveBadgeText(this.videoTitleInput || this.projectTitle);
    this.layers.update((list) =>
      autoLayoutSignatureTypography(
        list.map((l) => {
          if (l.id === 'layer_headline_white' || l.id === 'txt_top') return { ...l, text: h.topWhiteLine };
          if (l.id === 'layer_headline_yellow' || l.id === 'txt_mid') return { ...l, text: h.middleYellowLine };
          if (l.id === 'layer_badge_text' || l.id === 'badge_txt') return { ...l, text: badgeVal };
          return l;
        })
      )
    );
    this.rebuildCanvasNodes();
  }

  private applyBackgroundAssetKey(assetKey: string): void {
    this.pushUndoSnapshot();
    const hasBg = this.layers().some((l) => l.type === 'ai_background');
    if (hasBg) {
      this.layers.update((list) =>
        list.map((l) => {
          if (l.type === 'ai_background') {
            return { ...l, assetKey, baseAssetKey: undefined };
          }
          if (l.type === 'speaker_cutout') {
            return { ...l, visible: true };
          }
          return l;
        })
      );
    } else {
      this.layers.update((list) => [
        {
          id: 'layer_bg',
          type: 'ai_background',
          name: 'AI Konsept Arka Plan',
          x: 0,
          y: 0,
          width: this.canvasWidth(),
          height: this.canvasHeight(),
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: 1,
          assetKey
        },
        ...list
      ]);
    }
    this.rebuildCanvasNodes();
  }

  private applySpeakerCutout(cut: SpeakerCutoutResult, baseAssetKey?: string): void {
    this.pushUndoSnapshot();
    const ch = this.canvasHeight();
    const cw = this.canvasWidth();
    const targetH = Math.round(ch * 0.92);
    const aspect = cut.width > 0 && cut.height > 0 ? cut.width / cut.height : 0.88;
    const scaledW = Math.min(Math.round(cw * 0.54), Math.max(360, Math.round(targetH * aspect)));
    const isLeftTemplate = this.currentTemplateId() === 'arayis_reverse_v1';
    const targetX = isLeftTemplate ? 62 : Math.max(Math.round(cw * 0.44), cw - 62 - scaledW);
    const targetY = ch - 34 - targetH;

    const hasSpeaker = this.layers().some((l) => l.type === 'speaker_cutout');
    if (hasSpeaker) {
      this.layers.update((list) =>
        list.map((l) =>
          l.type === 'speaker_cutout'
            ? {
                ...l,
                assetKey: cut.assetKey,
                baseAssetKey: baseAssetKey || l.baseAssetKey || cut.assetKey,
                x: targetX,
                y: targetY,
                width: scaledW,
                height: targetH,
                sourceTimestampSec: cut.timestampSec,
                visible: true,
                locked: false
              }
            : l
        )
      );
    } else {
      const maxZ = Math.max(2, ...this.layers().map((l) => l.zIndex));
      this.layers.update((list) => [
        ...list,
        {
          id: 'layer_speaker',
          type: 'speaker_cutout',
          name: 'Konuşmacı Portresi',
          x: targetX,
          y: targetY,
          width: scaledW,
          height: targetH,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: this.mode === 'youtube_cover' ? 3 : maxZ + 1,
          assetKey: cut.assetKey,
          baseAssetKey: baseAssetKey || cut.assetKey,
          sourceTimestampSec: cut.timestampSec,
          shadowColor: '#000000',
          shadowBlur: 34,
          shadowOpacity: 0.72
        }
      ]);
    }
    this.selectedLayerId.set(this.layers().find((l) => l.type === 'speaker_cutout')?.id || 'layer_speaker');
    this.rebuildCanvasNodes();
  }

  // =========================================================================
  // KAYDETME, JSON PROJE & DIŞA AKTARIM (YÜKSEK ÇÖZÜNÜRLÜKLÜ)
  // =========================================================================

  saveDesign(silent = false): void {
    if (!this.projectId || this.projectId === 'photo-studio') return;
    this.isSaving.set(true);

    const payload: CoverDesign = {
      templateId: this.currentTemplateId(),
      videoTitle: this.videoTitleInput || this.projectTitle,
      canvasWidth: this.canvasWidth(),
      canvasHeight: this.canvasHeight(),
      aiPrompt: this.aiPrompt,
      headlineSuggestions: this.headlineSuggestions(),
      poseCandidates: this.poseCandidates(),
      layers: this.layers()
    };

    this.youtubeService.saveCoverDesign(this.projectId, payload).subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.designSaved.emit(saved);
        if (!silent) {
          this.banner.set({ type: 'success', message: 'Katmanlı tasarım projeye kaydedildi!' });
        }
      },
      error: (err) => {
        this.isSaving.set(false);
        if (!silent) {
          this.banner.set({ type: 'error', message: err?.error?.detail || 'Tasarım kaydedilemedi.' });
        }
      }
    });
  }

  emitToVideoTimeline(): void {
    const dataUrl = this.renderStageDataUrl('png');
    if (!dataUrl) return;
    this.insertToVideo.emit({
      dataUrl,
      name: (this.videoTitleInput || 'AI Stüdyo Görseli').slice(0, 32)
    });
  }

  exportCover(format: 'png' | 'jpeg'): void {
    const dataUrl = this.renderStageDataUrl(format);
    if (!dataUrl) return;
    const link = document.createElement('a');
    const safeTitle = (this.videoTitleInput || this.projectTitle || 'tasarim').replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]/g, '_');
    link.download = `${safeTitle}_${this.canvasWidth()}x${this.canvasHeight()}.${format === 'png' ? 'png' : 'jpg'}`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  private renderStageDataUrl(format: 'png' | 'jpeg'): string {
    if (!this.stage || !this.transformer) return '';
    const prevNodes = this.transformer.nodes();
    const prevPos = this.stage.position();
    const prevScale = this.stage.scale();

    this.transformer.nodes([]);
    this.clearGuideLines();
    this.stage.position({ x: 0, y: 0 });
    this.stage.scale({ x: 1, y: 1 });
    this.stage.width(this.canvasWidth());
    this.stage.height(this.canvasHeight());
    this.mainLayer?.draw();

    try {
      if (format === 'png') {
        return this.stage.toDataURL({ pixelRatio: 1, mimeType: 'image/png' });
      }
      let quality = 0.94;
      let dataUrl = this.stage.toDataURL({ pixelRatio: 1, mimeType: 'image/jpeg', quality });
      while (this.estimateDataUrlBytes(dataUrl) > 1_950_000 && quality > 0.72) {
        quality -= 0.06;
        dataUrl = this.stage.toDataURL({ pixelRatio: 1, mimeType: 'image/jpeg', quality });
      }
      return dataUrl;
    } finally {
      this.stage.width(Math.round(this.canvasWidth() * this.displayScale));
      this.stage.height(Math.round(this.canvasHeight() * this.displayScale));
      this.stage.position(prevPos);
      this.stage.scale(prevScale);
      this.transformer.nodes(prevNodes);
      this.mainLayer?.batchDraw();
    }
  }

  exportJsonProject(): void {
    const payload: CoverDesign = {
      templateId: this.currentTemplateId(),
      videoTitle: this.videoTitleInput,
      canvasWidth: this.canvasWidth(),
      canvasHeight: this.canvasHeight(),
      aiPrompt: this.aiPrompt,
      layers: this.layers()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `otoedit_studio_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  importJsonProject(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as CoverDesign;
        if (parsed?.layers) {
          this.hydrateFromDesign(parsed);
          this.banner.set({ type: 'success', message: 'Stüdyo projesi başarıyla yüklendi.' });
        }
      } catch {
        this.banner.set({ type: 'error', message: 'Geçersiz proje JSON dosyası.' });
      }
    };
    reader.readAsText(file);
  }

  private estimateDataUrlBytes(dataUrl: string): number {
    const idx = dataUrl.indexOf(',');
    if (idx < 0) return 0;
    return Math.ceil((dataUrl.length - idx - 1) * 0.75);
  }

  private deriveBadgeText(title: string): string {
    const clean = (title || 'ÖZGÜR İRADE #3').trim();
    const short = clean.length > 26 ? clean.split(/[:\-—]/)[0].trim() : clean;
    return (short || 'ÖZGÜR İRADE #3').toLocaleUpperCase('tr-TR').slice(0, 26);
  }

  assetUrl(assetKey?: string | null): string {
    return this.youtubeService.buildCoverAssetUrl(this.projectId || 'photo-studio', assetKey);
  }

  layerIcon(layer: CoverLayer): string {
    if (layer.type === 'brush') return '🖌️';
    switch (layer.type) {
      case 'ai_background': return '🌌';
      case 'speaker_cutout': return '🧑';
      case 'text': return '🔤';
      case 'shape_rect': return layer.shapeKind === 'gradient_vignette' ? '🌗' : '▭';
      case 'frame_border': return '🖼️';
      default: return '📄';
    }
  }

  formatSec(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem.toString().padStart(2, '0')}`;
  }

  round1(val: number): number {
    return Math.round((val || 0) * 10) / 10;
  }
}
