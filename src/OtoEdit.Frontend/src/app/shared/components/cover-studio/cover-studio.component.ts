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

@Component({
  selector: 'app-cover-studio',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="h-full flex flex-col bg-dark-950 text-slate-100 select-none overflow-hidden">

      <!-- ÜST ARAÇ ÇUBUĞU: Tek Tıkla Otomatik Üret, Şablonlar, Katman Ekle, Kaydet & İndir -->
      <div class="px-4 py-2.5 border-b border-slate-800 bg-dark-900/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div class="flex flex-wrap items-center gap-2">
          <!-- Sihirli Tek Tıkla Otomatik Kapak Oluştur -->
          <button
            type="button"
            [disabled]="isBusy()"
            (click)="autoBuildFullCover()"
            class="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-rose-500 to-purple-600 hover:from-amber-300 hover:to-purple-500 text-slate-950 font-extrabold text-xs shadow-glow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <span *ngIf="!isAutoBuilding()">🪄</span>
            <span *ngIf="isAutoBuilding()" class="animate-spin">⏳</span>
            <span>{{ isAutoBuilding() ? autoBuildStepText() : 'Tek Tıkla Otomatik Kapak Oluştur' }}</span>
          </button>

          <div class="h-4 w-px bg-slate-800 hidden sm:block"></div>

          <!-- Şablon Seçici -->
          <select
            [ngModel]="currentTemplateId()"
            (ngModelChange)="applyTemplateLayout($event)"
            class="px-2.5 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-slate-200 font-semibold focus:border-brand-cyan focus:outline-none cursor-pointer">
            <option value="arayis_signature_v1">📐 Arayış İmza Şablonu (Sol Eğik Yazı + Sağ Portre)</option>
            <option value="arayis_reverse_v1">📐 Ters Arayış (Sol Portre + Sağ Eğik Yazı)</option>
            <option value="arayis_centered_v1">📐 Sinematik Merkez Başlık + Sağ Portre</option>
          </select>

          <!-- Yeni Katman Ekleme Butonları -->
          <button
            type="button"
            (click)="addCustomTextLayer()"
            class="px-2.5 py-1.5 rounded-lg bg-dark-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
            + Yazı
          </button>
          <button
            type="button"
            (click)="addCustomShapeLayer()"
            class="px-2.5 py-1.5 rounded-lg bg-dark-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
            + Şerit/Kutu
          </button>
          <button
            type="button"
            (click)="extraLayerFileInput.click()"
            class="px-2.5 py-1.5 rounded-lg bg-dark-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
            + Görsel
          </button>
          <input
            #extraLayerFileInput
            type="file"
            accept="image/*"
            class="hidden"
            (change)="onExtraLayerImageSelected($event)" />
        </div>

        <!-- Sağ Aksiyonlar: Kaydet & İndir -->
        <div class="flex items-center gap-2">
          <button
            type="button"
            [disabled]="isSaving()"
            (click)="saveDesign()"
            class="px-3 py-1.5 rounded-xl bg-dark-800 hover:bg-slate-700 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <span>💾</span>
            <span>{{ isSaving() ? 'Kaydediliyor...' : 'Projeye Kaydet' }}</span>
          </button>

          <button
            type="button"
            (click)="exportCover('jpeg')"
            class="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
            title="YouTube 2 MB kapak sınırına %100 uyumlu 1920x1080 JPG indir">
            <span>⬇️</span>
            <span>YouTube JPG İndir (&lt;2MB)</span>
          </button>

          <button
            type="button"
            (click)="exportCover('png')"
            class="px-3 py-1.5 rounded-xl bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-slate-950 border border-brand-cyan/40 font-extrabold text-xs flex items-center gap-1 cursor-pointer">
            <span>PNG (1080p)</span>
          </button>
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

      <!-- ANA 3 SÜTUNLU ÇALIŞMA ALANI -->
      <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">

        <!-- 1. SOL PANEL (3 Sütun): AI Başlık, Konuşmacı Dekupesi (Manuel / Sen Belirle) & Nano Banana 2 Arka Plan -->
        <div class="lg:col-span-3 border-r border-slate-800 bg-dark-900/70 flex flex-col min-h-0 overflow-hidden">
          <!-- Sol Alt Sekmeler -->
          <div class="grid grid-cols-3 border-b border-slate-800 bg-dark-950/80 text-[11px] font-bold shrink-0">
            <button
              type="button"
              (click)="leftTab.set('speaker')"
              [ngClass]="leftTab() === 'speaker' ? 'text-brand-cyan border-b-2 border-brand-cyan bg-dark-900' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              🧑 Konuşmacı
            </button>
            <button
              type="button"
              (click)="leftTab.set('background')"
              [ngClass]="leftTab() === 'background' ? 'text-amber-300 border-b-2 border-amber-400 bg-dark-900' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              🎨 Arka Plan
            </button>
            <button
              type="button"
              (click)="leftTab.set('headlines')"
              [ngClass]="leftTab() === 'headlines' ? 'text-purple-300 border-b-2 border-purple-400 bg-dark-900' : 'text-slate-400 hover:text-white'"
              class="py-2.5 text-center cursor-pointer">
              ✍️ Başlıklar
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-3.5 space-y-4">

            <!-- SOL SEKME A: KONUŞMACI POZU & BiRefNet-Portrait DEKUPE -->
            <ng-container *ngIf="leftTab() === 'speaker'">
              <!-- Mod 1: Sen Belirle (Otomatik En İyi 5 Poz) -->
              <div class="p-3 rounded-xl bg-dark-950/90 border border-brand-cyan/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-brand-cyan flex items-center gap-1">
                    <span>✨</span> Otomatik En İyi Poz ("Sen Belirle")
                  </span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">BiRefNet</span>
                </div>
                <p class="text-[11px] text-slate-400 leading-relaxed">
                  Videodaki kesilmemiş sahneleri tarar; netlik, açık göz ve <strong>el jestlerine</strong> (işaret parmağı / düşünme pozu) göre en etkileyici 5 kareyi bulup arka planını siler.
                </p>
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="runAutoBestPoses()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-brand-cyan to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5">
                  <span *ngIf="!isPickingPoses()">✨</span>
                  <span *ngIf="isPickingPoses()" class="animate-spin">⏳</span>
                  <span>{{ isPickingPoses() ? 'Videodaki Pozlar Puanlanıyor...' : '✨ Sen Belirle (En İyi 5 Pozu Bul)' }}</span>
                </button>

                <!-- Bulunan 5 Aday Poz Galerisi -->
                <div *ngIf="poseCandidates().length > 0" class="space-y-2 pt-2 border-t border-slate-800">
                  <div class="text-[10px] font-bold text-slate-300">Önerilen Pozlar (Tıkla → Dekupe Et & Kapağa Koy):</div>
                  <div class="grid grid-cols-2 gap-2">
                    <div
                      *ngFor="let cand of poseCandidates()"
                      (click)="selectPoseCandidate(cand)"
                      class="group rounded-lg overflow-hidden border border-slate-700 hover:border-brand-cyan bg-dark-900 cursor-pointer transition-all relative">
                      <img
                        [src]="assetUrl(cand.previewAssetKey)"
                        class="w-full h-20 object-cover"
                        alt="Aday poz" />
                      <div class="p-1.5 space-y-0.5">
                        <div class="flex items-center justify-between text-[10px] font-mono">
                          <span class="text-amber-300 font-bold">⭐ {{ cand.score }}p</span>
                          <span class="text-slate-400">{{ formatSec(cand.timestampSec) }}</span>
                        </div>
                        <div class="text-[9px] text-slate-300 truncate" [title]="cand.reason">{{ cand.reason }}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Mod 2: Videodan Manuel Sahne / Saniye Seçimi -->
              <div class="p-3 rounded-xl bg-dark-950/90 border border-slate-800 space-y-2.5">
                <span class="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <span>📸</span> Videodan Manuel Sahne Seç
                </span>

                <div class="space-y-1.5">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="text-slate-400">Kaynak Video Saniyesi:</span>
                    <span class="font-mono font-bold text-brand-cyan">{{ formatSec(manualTimestampSec) }} ({{ manualTimestampSec | number:'1.1-1' }}s)</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    [max]="maxVideoSec()"
                    step="0.2"
                    [(ngModel)]="manualTimestampSec"
                    class="w-full accent-cyan-400 cursor-pointer" />
                  <div class="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      [(ngModel)]="manualTimestampSec"
                      class="w-24 px-2 py-1 rounded bg-dark-900 border border-slate-700 text-xs font-mono text-white" />
                    <button
                      *ngIf="currentEditorTime > 0"
                      type="button"
                      (click)="manualTimestampSec = round1(currentEditorTime)"
                      class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer">
                      Editördeki Anı Al ({{ formatSec(currentEditorTime) }})
                    </button>
                  </div>
                </div>

                <label class="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                  <input type="checkbox" [(ngModel)]="useNanoBananaPortraitEnhance" class="rounded accent-purple-500" />
                  <span>Nano Banana 2 stüdyo ışığı ekle (AI Rötuş)</span>
                </label>

                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="cutoutManualTimestamp()"
                  class="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5">
                  <span *ngIf="!isCuttingOut()">✂️</span>
                  <span *ngIf="isCuttingOut()" class="animate-spin">⏳</span>
                  <span>{{ isCuttingOut() ? 'BiRefNet ile Arka Plan Siliniyor...' : '✂️ Bu Kareyi Kes & Kapağa Koy' }}</span>
                </button>
              </div>

              <!-- Mod 3: Bilgisayardan Portre Yükle & Arka Planı Sil -->
              <div class="p-3 rounded-xl bg-dark-950/90 border border-slate-800 space-y-2">
                <span class="text-xs font-bold text-slate-200 block">📁 Harici Fotoğraf Yükle (Oto-Dekupe)</span>
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="speakerFileInput.click()"
                  class="w-full py-1.5 px-3 rounded-lg bg-dark-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer">
                  Fotoğraf Seç → BiRefNet ile Arka Planı Sil
                </button>
                <input
                  #speakerFileInput
                  type="file"
                  accept="image/*"
                  class="hidden"
                  (change)="onSpeakerPhotoSelected($event)" />
              </div>
            </ng-container>

            <!-- SOL SEKME B: NANO BANANA 2 (gemini-3.1-flash-image) ARKA PLAN STÜDYOSU -->
            <ng-container *ngIf="leftTab() === 'background'">
              <div class="p-3 rounded-xl bg-dark-950/90 border border-amber-500/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-extrabold text-amber-300">🎨 Nano Banana 2 Arka Plan</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono">gemini-3.1-flash-image</span>
                </div>

                <div>
                  <div class="flex items-center justify-between mb-1">
                    <label class="text-[10px] font-semibold text-slate-400">Sahne İstemi (Prompt)</label>
                    <button
                      type="button"
                      [disabled]="isBusy()"
                      (click)="generateConceptOnly()"
                      class="text-[10px] text-brand-cyan hover:underline cursor-pointer">
                      ✨ Videodan Otomatik Yaz
                    </button>
                  </div>
                  <textarea
                    rows="4"
                    [(ngModel)]="aiPrompt"
                    placeholder="Videonun konusuna uygun sinematik, yazısız arka plan sahnesi (boş bırakırsanız Gemini 3.8 videoya göre otomatik yazar)..."
                    class="w-full p-2.5 rounded-lg bg-dark-900 border border-slate-700 text-xs text-slate-200 focus:border-amber-400 focus:outline-none resize-none"></textarea>
                </div>

                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="generateBackground()"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5">
                  <span *ngIf="!isGeneratingBg()">🎨</span>
                  <span *ngIf="isGeneratingBg()" class="animate-spin">⏳</span>
                  <span>{{ isGeneratingBg() ? 'Nano Banana 2 Görsel Üretiyor...' : '🎨 AI Konsept Arka Plan Üret' }}</span>
                </button>
              </div>

              <!-- Hızlı Arka Plan Bulanıklık (Blur) ve Karartma Kontrolleri -->
              <div *ngIf="backgroundLayer() as bg" class="p-3 rounded-xl bg-dark-950/90 border border-slate-800 space-y-3">
                <span class="text-xs font-extrabold text-white block">🌫️ Arka Plan Bulanıklık & Işık</span>

                <div>
                  <div class="flex justify-between text-[11px] mb-1">
                    <span class="text-slate-400">Bulanıklık (Blur):</span>
                    <span class="font-mono text-amber-300 font-bold">{{ bg.blurRadius || 0 }} px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="35"
                    step="1"
                    [ngModel]="bg.blurRadius || 0"
                    (ngModelChange)="updateLayerProp(bg.id, 'blurRadius', +$event)"
                    class="w-full accent-amber-400 cursor-pointer" />
                </div>

                <div>
                  <div class="flex justify-between text-[11px] mb-1">
                    <span class="text-slate-400">Karartma / Parlaklık:</span>
                    <span class="font-mono text-slate-200">{{ ((bg.brightness || 0) * 100) | number:'1.0-0' }}%</span>
                  </div>
                  <input
                    type="range"
                    min="-0.65"
                    max="0.35"
                    step="0.02"
                    [ngModel]="bg.brightness || 0"
                    (ngModelChange)="updateLayerProp(bg.id, 'brightness', +$event)"
                    class="w-full accent-amber-400 cursor-pointer" />
                </div>

                <div>
                  <div class="flex justify-between text-[11px] mb-1">
                    <span class="text-slate-400">Kontrast:</span>
                    <span class="font-mono text-slate-200">{{ bg.contrast || 0 }}</span>
                  </div>
                  <input
                    type="range"
                    min="-30"
                    max="40"
                    step="2"
                    [ngModel]="bg.contrast || 0"
                    (ngModelChange)="updateLayerProp(bg.id, 'contrast', +$event)"
                    class="w-full accent-amber-400 cursor-pointer" />
                </div>

                <button
                  type="button"
                  (click)="bgFileInput.click()"
                  class="w-full py-1.5 px-3 rounded-lg bg-dark-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer">
                  📁 Bilgisayardan Arka Plan Görseli Seç
                </button>
                <input
                  #bgFileInput
                  type="file"
                  accept="image/*"
                  class="hidden"
                  (change)="onCustomBgFileSelected($event)" />
              </div>
            </ng-container>

            <!-- SOL SEKME C: GEMINI 3.8 KAPAK BAŞLIĞI ÖNERİLERİ -->
            <ng-container *ngIf="leftTab() === 'headlines'">
              <div class="p-3 rounded-xl bg-dark-950/90 border border-purple-500/30 space-y-2.5">
                <span class="text-xs font-extrabold text-purple-300 block">✍️ AI Vurucu Kapak Başlıkları</span>
                <input
                  type="text"
                  [(ngModel)]="headlineHint"
                  placeholder="İsteğe bağlı odak (örn: İmam Gazzali vurgusu)..."
                  class="w-full px-2.5 py-1.5 rounded-lg bg-dark-900 border border-slate-700 text-xs text-white" />
                <button
                  type="button"
                  [disabled]="isBusy()"
                  (click)="generateConceptOnly()"
                  class="w-full py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs cursor-pointer disabled:opacity-50">
                  {{ isGeneratingConcept() ? 'Gemini 3.8 Başlık Üretiyor...' : '✨ 5 Kapak Başlığı Önerisi Üret' }}
                </button>
              </div>

              <div *ngIf="headlineSuggestions().length > 0" class="space-y-2">
                <div class="text-[10px] font-bold text-slate-400">Tıkla → Kapaktaki 3 Metin Katmanına Uygula:</div>
                <div
                  *ngFor="let h of headlineSuggestions()"
                  (click)="applyHeadlineSuggestion(h)"
                  class="p-2.5 rounded-xl bg-dark-950 hover:bg-dark-800 border border-slate-800 hover:border-purple-400/60 cursor-pointer space-y-1 transition-all">
                  <div class="text-xs font-black text-white tracking-wide">{{ h.topWhiteLine }}</div>
                  <div class="text-sm font-black text-amber-300 whitespace-pre-line leading-tight">{{ h.middleYellowLine }}</div>
                  <div class="inline-block px-2 py-0.5 rounded bg-white text-[#8B1111] text-[10px] font-black">
                    {{ h.bottomRedBadge }}
                  </div>
                </div>
              </div>
            </ng-container>

          </div>
        </div>

        <!-- 2. ORTA PANEL (6 Sütun): KONVA.JS 16:9 ETKİLEŞİMLİ KATMANLI TUVAL -->
        <div
          #canvasHost
          class="lg:col-span-6 bg-[#07090e] flex flex-col items-center justify-center p-4 relative overflow-hidden"
          (mousedown)="onHostBackgroundClick($event)">

          <div class="mb-2 flex items-center justify-between w-full max-w-[820px] text-[11px] text-slate-400 px-1">
            <span>Tuval: <strong class="text-slate-200 font-mono">1920 × 1080 px (16:9)</strong> — Katmanları sürükleyin, döndürün veya ölçekleyin</span>
            <span *ngIf="selectedLayer() as sel" class="text-brand-cyan font-semibold">
              Seçili: {{ sel.name }}
            </span>
          </div>

          <div class="rounded-lg shadow-2xl ring-1 ring-slate-700/80 overflow-hidden bg-black">
            <div #konvaContainer></div>
          </div>

          <div class="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[10px] text-slate-500">
            <span>💡 İpucu: Çerçeveler yanlışlıkla kaymaması için varsayılan kilitlidir (sağdaki 🔒 ikonuyla açabilirsiniz).</span>
          </div>
        </div>

        <!-- 3. SAĞ PANEL (3 Sütun): CANVA TİPİ KATMAN LİSTESİ & SEÇİLİ KATMAN ÖZELLİKLERİ -->
        <div class="lg:col-span-3 border-l border-slate-800 bg-dark-900/70 flex flex-col min-h-0 overflow-hidden">

          <!-- Üst Yarı: Katmanlar Listesi (Üstten Alta Z-Sırası) -->
          <div class="p-3 border-b border-slate-800 flex flex-col max-h-[44%]">
            <div class="flex items-center justify-between mb-2 shrink-0">
              <span class="text-xs font-extrabold text-white uppercase tracking-wider">📚 Katmanlar ({{ sortedLayersDesc().length }})</span>
              <span class="text-[10px] text-slate-400">Üstten alta sıra</span>
            </div>

            <div class="overflow-y-auto space-y-1 pr-1">
              <div
                *ngFor="let layer of sortedLayersDesc()"
                (click)="selectLayer(layer.id)"
                [ngClass]="selectedLayerId() === layer.id ? 'border-brand-cyan bg-brand-cyan/10 text-white' : 'border-slate-800 bg-dark-950/80 text-slate-300 hover:bg-dark-800'"
                class="px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 text-xs cursor-pointer transition-colors">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-xs shrink-0">{{ layerIcon(layer.type) }}</span>
                  <span class="truncate font-semibold text-[11px]" [class.line-through]="!layer.visible">{{ layer.name }}</span>
                </div>

                <div class="flex items-center gap-1 shrink-0" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    (click)="moveLayerOrder(layer.id, 1)"
                    class="px-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
                    title="Bir Üste Taşı">▲</button>
                  <button
                    type="button"
                    (click)="moveLayerOrder(layer.id, -1)"
                    class="px-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
                    title="Bir Alta Taşı">▼</button>
                  <button
                    type="button"
                    (click)="toggleLayerVisible(layer.id)"
                    class="px-1 text-[11px] cursor-pointer"
                    [ngClass]="layer.visible ? 'text-slate-300' : 'text-slate-600'"
                    title="Gizle / Göster">
                    {{ layer.visible ? '👁️' : '🚫' }}
                  </button>
                  <button
                    type="button"
                    (click)="toggleLayerLock(layer.id)"
                    class="px-1 text-[11px] cursor-pointer"
                    [ngClass]="layer.locked ? 'text-amber-400' : 'text-slate-500'"
                    title="Kilitle / Kilidi Aç">
                    {{ layer.locked ? '🔒' : '🔓' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Alt Yarı: Seçili Katman Denetçisi (Inspector) -->
          <div class="flex-1 overflow-y-auto p-3.5 space-y-3">
            <ng-container *ngIf="selectedLayer() as sel; else noSelectionTpl">
              <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                <span class="text-xs font-extrabold text-brand-cyan truncate">{{ sel.name }} Ayarları</span>
                <button
                  *ngIf="sel.type !== 'ai_background'"
                  type="button"
                  (click)="deleteLayer(sel.id)"
                  class="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer">
                  🗑️ Sil
                </button>
              </div>

              <!-- METİN KATMANI AYARLARI -->
              <ng-container *ngIf="sel.type === 'text'">
                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Metin İçeriği</label>
                  <textarea
                    rows="2"
                    [ngModel]="sel.text"
                    (ngModelChange)="updateLayerProp(sel.id, 'text', $event)"
                    class="w-full p-2 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white font-bold focus:border-brand-cyan focus:outline-none resize-none"></textarea>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-400 mb-1">Yazı Tipi (Font)</label>
                    <select
                      [ngModel]="sel.fontFamily || 'Public Sans'"
                      (ngModelChange)="updateLayerProp(sel.id, 'fontFamily', $event)"
                      class="w-full px-2 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white">
                      <option value="Public Sans">Public Sans (Canva İmza)</option>
                      <option value="Montserrat">Montserrat Black</option>
                      <option value="Anton">Anton (Sıkışık Kalın)</option>
                      <option value="Archivo Black">Archivo Black</option>
                      <option value="Bebas Neue">Bebas Neue</option>
                      <option value="Oswald">Oswald Bold</option>
                      <option value="Inter">Inter Black</option>
                      <option value="Poppins">Poppins Black</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-400 mb-1">Stil & Kalınlık</label>
                    <select
                      [ngModel]="sel.fontWeight || '900 italic'"
                      (ngModelChange)="updateLayerProp(sel.id, 'fontWeight', $event)"
                      class="w-full px-2 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white">
                      <option value="900 italic">Black İtalik (900)</option>
                      <option value="900">Black Düz (900)</option>
                      <option value="800">ExtraBold (800)</option>
                      <option value="700">Bold (700)</option>
                    </select>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-400 mb-1">Boyut ({{ sel.fontSize }}px)</label>
                    <input
                      type="range"
                      min="28"
                      max="210"
                      [ngModel]="sel.fontSize || 96"
                      (ngModelChange)="updateLayerProp(sel.id, 'fontSize', +$event)"
                      class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-400 mb-1">Dış Kontur ({{ sel.strokeWidth || 0 }}px)</label>
                    <input
                      type="range"
                      min="0"
                      max="28"
                      [ngModel]="sel.strokeWidth || 0"
                      (ngModelChange)="updateLayerProp(sel.id, 'strokeWidth', +$event)"
                      class="w-full accent-cyan-400" />
                  </div>
                </div>

                <!-- Hızlı Arayış Renk Paleti + Seçici -->
                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Yazı Rengi & Kontur Rengi</label>
                  <div class="flex items-center gap-2">
                    <input
                      type="color"
                      [ngModel]="sel.fill || '#FFFFFF'"
                      (ngModelChange)="updateLayerProp(sel.id, 'fill', $event)"
                      class="w-8 h-7 rounded bg-transparent border border-slate-700 cursor-pointer" />
                    <div class="flex items-center gap-1">
                      <button
                        *ngFor="let c of quickPalette"
                        type="button"
                        (click)="updateLayerProp(sel.id, 'fill', c)"
                        [style.backgroundColor]="c"
                        class="w-5 h-5 rounded-full border border-slate-600 cursor-pointer"></button>
                    </div>
                    <div class="ml-auto flex items-center gap-1 text-[10px] text-slate-400">
                      <span>Kontur:</span>
                      <input
                        type="color"
                        [ngModel]="sel.stroke || '#000000'"
                        (ngModelChange)="updateLayerProp(sel.id, 'stroke', $event)"
                        class="w-6 h-6 rounded bg-transparent border border-slate-700 cursor-pointer" />
                    </div>
                  </div>
                </div>
              </ng-container>

              <!-- ŞERİT / DİKDÖRTGEN KATMANI AYARLARI -->
              <ng-container *ngIf="sel.type === 'shape_rect'">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] text-slate-400">Dolgu Rengi:</span>
                  <div class="flex items-center gap-1.5">
                    <button
                      *ngFor="let c of quickPalette"
                      type="button"
                      (click)="updateLayerProp(sel.id, 'fill', c)"
                      [style.backgroundColor]="c"
                      class="w-5 h-5 rounded-full border border-slate-600 cursor-pointer"></button>
                    <input
                      type="color"
                      [ngModel]="sel.fill || '#FFFFFF'"
                      (ngModelChange)="updateLayerProp(sel.id, 'fill', $event)"
                      class="w-7 h-7 rounded cursor-pointer" />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Genişlik ({{ sel.width | number:'1.0-0' }})</label>
                    <input type="range" min="150" max="1800" [ngModel]="sel.width" (ngModelChange)="updateLayerProp(sel.id, 'width', +$event)" class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Yükseklik ({{ sel.height | number:'1.0-0' }})</label>
                    <input type="range" min="30" max="600" [ngModel]="sel.height" (ngModelChange)="updateLayerProp(sel.id, 'height', +$event)" class="w-full accent-cyan-400" />
                  </div>
                </div>
              </ng-container>

              <!-- ÇERÇEVE KATMANI AYARLARI -->
              <ng-container *ngIf="sel.type === 'frame_border'">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] text-slate-400">Çerçeve Rengi:</span>
                  <div class="flex items-center gap-1.5">
                    <button
                      *ngFor="let c of quickPalette"
                      type="button"
                      (click)="updateLayerProp(sel.id, 'stroke', c)"
                      [style.backgroundColor]="c"
                      class="w-5 h-5 rounded-full border border-slate-600 cursor-pointer"></button>
                    <input
                      type="color"
                      [ngModel]="sel.stroke || '#FFD400'"
                      (ngModelChange)="updateLayerProp(sel.id, 'stroke', $event)"
                      class="w-7 h-7 rounded cursor-pointer" />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Kalınlık ({{ sel.borderWidth || 20 }}px)</label>
                    <input type="range" min="4" max="64" [ngModel]="sel.borderWidth || 20" (ngModelChange)="updateLayerProp(sel.id, 'borderWidth', +$event)" class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">İç Boşluk ({{ sel.inset || 0 }}px)</label>
                    <input type="range" min="0" max="90" [ngModel]="sel.inset || 0" (ngModelChange)="updateLayerProp(sel.id, 'inset', +$event)" class="w-full accent-cyan-400" />
                  </div>
                </div>
              </ng-container>

              <!-- KONUŞMACI / GÖRSEL / ARKA PLAN FİLTRE AYARLARI -->
              <ng-container *ngIf="sel.type === 'speaker_cutout' || sel.type === 'ai_background' || sel.type === 'image'">
                <div *ngIf="sel.type === 'speaker_cutout' || sel.type === 'image'" class="flex items-center justify-between">
                  <span class="text-[11px] text-slate-400">Yön / Aynalama:</span>
                  <button
                    type="button"
                    (click)="updateLayerProp(sel.id, 'flipX', !sel.flipX)"
                    class="px-2.5 py-1 rounded-lg bg-dark-950 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                    ↔ Yatay Çevir
                  </button>
                </div>

                <div>
                  <div class="flex justify-between text-[10px] text-slate-400 mb-1">
                    <span>Bulanıklık (Blur):</span>
                    <span class="font-mono text-white">{{ sel.blurRadius || 0 }}px</span>
                  </div>
                  <input type="range" min="0" max="35" step="1" [ngModel]="sel.blurRadius || 0" (ngModelChange)="updateLayerProp(sel.id, 'blurRadius', +$event)" class="w-full accent-cyan-400" />
                </div>

                <div>
                  <div class="flex justify-between text-[10px] text-slate-400 mb-1">
                    <span>Parlaklık:</span>
                    <span class="font-mono text-white">{{ ((sel.brightness || 0) * 100) | number:'1.0-0' }}%</span>
                  </div>
                  <input type="range" min="-0.6" max="0.4" step="0.02" [ngModel]="sel.brightness || 0" (ngModelChange)="updateLayerProp(sel.id, 'brightness', +$event)" class="w-full accent-cyan-400" />
                </div>
              </ng-container>

              <!-- ORTAK KONUM, DÖNDÜRME VE SAYDAMLIK -->
              <div *ngIf="sel.type !== 'frame_border'" class="pt-2 border-t border-slate-800 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Eğim / Açı ({{ sel.rotation | number:'1.1-1' }}°)</label>
                    <input
                      type="range"
                      min="-30"
                      max="30"
                      step="0.2"
                      [ngModel]="sel.rotation"
                      (ngModelChange)="updateLayerProp(sel.id, 'rotation', +$event)"
                      class="w-full accent-cyan-400" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-1">Saydamlık ({{ (sel.opacity * 100) | number:'1.0-0' }}%)</label>
                    <input
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      [ngModel]="sel.opacity"
                      (ngModelChange)="updateLayerProp(sel.id, 'opacity', +$event)"
                      class="w-full accent-cyan-400" />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-0.5">Konum X</label>
                    <input
                      type="number"
                      [ngModel]="Math.round(sel.x)"
                      (ngModelChange)="updateLayerProp(sel.id, 'x', +$event)"
                      class="w-full px-2 py-1 rounded bg-dark-950 border border-slate-800 text-xs font-mono text-white" />
                  </div>
                  <div>
                    <label class="block text-[10px] text-slate-400 mb-0.5">Konum Y</label>
                    <input
                      type="number"
                      [ngModel]="Math.round(sel.y)"
                      (ngModelChange)="updateLayerProp(sel.id, 'y', +$event)"
                      class="w-full px-2 py-1 rounded bg-dark-950 border border-slate-800 text-xs font-mono text-white" />
                  </div>
                </div>
              </div>
            </ng-container>

            <ng-template #noSelectionTpl>
              <div class="text-center py-8 text-xs text-slate-500">
                Düzenlemek için tuvalden veya yukarıdaki katman listesinden bir katmana tıklayın.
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
  @Input() currentEditorTime = 0;
  @Input() videoDuration = 1200;
  @Input() initialDesign: CoverDesign | null = null;

  @Output() designSaved = new EventEmitter<CoverDesign>();

  @ViewChild('konvaContainer', { static: true }) konvaContainerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('canvasHost', { static: true }) canvasHostRef!: ElementRef<HTMLDivElement>;

  private stage: Konva.Stage | null = null;
  private mainLayer: Konva.Layer | null = null;
  private transformer: Konva.Transformer | null = null;
  private nodeMap = new Map<string, Konva.Node>();
  private imageCache = new Map<string, HTMLImageElement>();
  private displayScale = 0.42;

  readonly quickPalette = ['#FFFFFF', '#FFD400', '#8B1111', '#234E8E', '#000000', '#06B6D4', '#EF4444'];

  readonly leftTab = signal<'speaker' | 'background' | 'headlines'>('speaker');
  readonly currentTemplateId = signal<string>('arayis_signature_v1');
  readonly layers = signal<CoverLayer[]>([]);
  readonly selectedLayerId = signal<string | null>('layer_headline_yellow');
  readonly headlineSuggestions = signal<CoverHeadlineSuggestion[]>([]);
  readonly poseCandidates = signal<PoseCandidate[]>([]);
  readonly banner = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  readonly isGeneratingConcept = signal(false);
  readonly isGeneratingBg = signal(false);
  readonly isPickingPoses = signal(false);
  readonly isCuttingOut = signal(false);
  readonly isSaving = signal(false);
  readonly isAutoBuilding = signal(false);
  readonly autoBuildStepText = signal('Hazırlanıyor...');

  aiPrompt = '';
  headlineHint = '';
  manualTimestampSec = 10;
  useNanoBananaPortraitEnhance = false;

  readonly isBusy = computed(
    () =>
      this.isGeneratingConcept() ||
      this.isGeneratingBg() ||
      this.isPickingPoses() ||
      this.isCuttingOut() ||
      this.isAutoBuilding()
  );

  readonly maxVideoSec = computed(() => Math.max(30, Math.floor(this.videoDuration || 1200)));

  readonly sortedLayersDesc = computed(() =>
    [...this.layers()].sort((a, b) => b.zIndex - a.zIndex)
  );

  readonly selectedLayer = computed(() => {
    const id = this.selectedLayerId();
    return this.layers().find((l) => l.id === id) || null;
  });

  readonly backgroundLayer = computed(() =>
    this.layers().find((l) => l.type === 'ai_background') || null
  );

  ngAfterViewInit(): void {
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

  private initKonvaStage(): void {
    this.stage = new Konva.Stage({
      container: this.konvaContainerRef.nativeElement,
      width: 1920 * this.displayScale,
      height: 1080 * this.displayScale,
      scaleX: this.displayScale,
      scaleY: this.displayScale
    });

    this.mainLayer = new Konva.Layer();
    this.stage.add(this.mainLayer);

    this.transformer = new Konva.Transformer({
      rotateEnabled: true,
      enabledAnchors: [
        'top-left',
        'top-right',
        'bottom-left',
        'bottom-right',
        'middle-left',
        'middle-right'
      ],
      borderStroke: '#38bdf8',
      borderStrokeWidth: 2,
      anchorFill: '#ffffff',
      anchorStroke: '#0284c7',
      anchorSize: 10,
      anchorCornerRadius: 5,
      padding: 6
    });
    this.mainLayer.add(this.transformer);

    this.stage.on('click tap', (e) => {
      if (e.target === this.stage) {
        this.selectedLayerId.set(null);
        this.syncTransformer();
      }
    });
  }

  private fitStageToHost(): void {
    if (!this.stage || !this.canvasHostRef?.nativeElement) return;
    const host = this.canvasHostRef.nativeElement;
    const availW = Math.max(360, host.clientWidth - 40);
    const availH = Math.max(220, host.clientHeight - 85);
    const scale = Math.min(availW / 1920, availH / 1080, 0.56);
    this.displayScale = scale;
    this.stage.width(Math.round(1920 * scale));
    this.stage.height(Math.round(1080 * scale));
    this.stage.scale({ x: scale, y: scale });
    this.stage.batchDraw();
  }

  private loadOrCreateDefaultDesign(): void {
    if (this.initialDesign?.layers?.length) {
      this.hydrateFromDesign(this.initialDesign);
      return;
    }
    this.layers.set(this.buildTemplateLayers('arayis_signature_v1'));
    this.rebuildCanvasNodes();
  }

  private hydrateFromDesign(design: CoverDesign): void {
    this.currentTemplateId.set(design.templateId || 'arayis_signature_v1');
    this.aiPrompt = design.aiPrompt || this.aiPrompt;
    if (design.headlineSuggestions?.length) {
      this.headlineSuggestions.set(design.headlineSuggestions);
    }
    if (design.poseCandidates?.length) {
      this.poseCandidates.set(design.poseCandidates);
    }
    this.layers.set(design.layers.map((l) => ({ ...l })));
    this.rebuildCanvasNodes();
  }

  applyTemplateLayout(templateId: string): void {
    const existingBg = this.layers().find((l) => l.type === 'ai_background');
    const existingSpeaker = this.layers().find((l) => l.type === 'speaker_cutout');
    const existingWhite = this.layers().find((l) => l.id === 'layer_headline_white');
    const existingYellow = this.layers().find((l) => l.id === 'layer_headline_yellow');
    const existingBadge = this.layers().find((l) => l.id === 'layer_badge_text');

    const fresh = this.buildTemplateLayers(templateId);
    for (const item of fresh) {
      if (item.type === 'ai_background' && existingBg?.assetKey) {
        item.assetKey = existingBg.assetKey;
        item.blurRadius = existingBg.blurRadius;
        item.brightness = existingBg.brightness;
        item.contrast = existingBg.contrast;
      }
      if (item.type === 'speaker_cutout' && existingSpeaker?.assetKey) {
        item.assetKey = existingSpeaker.assetKey;
        item.width = existingSpeaker.width;
        item.height = existingSpeaker.height;
        item.y = 1080 - 42 - item.height;
      }
      if (item.id === 'layer_headline_white' && existingWhite?.text) item.text = existingWhite.text;
      if (item.id === 'layer_headline_yellow' && existingYellow?.text) item.text = existingYellow.text;
      if (item.id === 'layer_badge_text' && existingBadge?.text) item.text = existingBadge.text;
    }

    this.currentTemplateId.set(templateId);
    this.layers.set(fresh);
    this.rebuildCanvasNodes();
  }

  private buildTemplateLayers(templateId: string): CoverLayer[] {
    const badgeDefault = (this.projectTitle || 'ÖZGÜR İRADE #3').toLocaleUpperCase('tr-TR');

    if (templateId === 'arayis_reverse_v1') {
      return [
        {
          id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 6, brightness: -0.14, contrast: 8
        },
        {
          id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sol Portre)',
          x: 65, y: 120, width: 820, height: 918, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 2, shadowColor: '#000000', shadowBlur: 32, shadowOpacity: 0.75
        },
        {
          id: 'layer_banner_rect', type: 'shape_rect', name: 'Eğik Beyaz Alt Şerit',
          x: 880, y: 735, width: 920, height: 94, scaleX: 1, scaleY: 1, rotation: -4.5,
          opacity: 1, visible: true, locked: false, zIndex: 3, fill: '#FFFFFF', cornerRadius: 4, shadowColor: '#000000', shadowBlur: 18, shadowOpacity: 0.45
        },
        {
          id: 'layer_badge_text', type: 'text', name: 'Kırmızı Alt Başlık',
          x: 905, y: 752, width: 880, height: 70, scaleX: 1, scaleY: 1, rotation: -4.5,
          opacity: 1, visible: true, locked: false, zIndex: 4,
          text: badgeDefault, fontFamily: 'Public Sans', fontWeight: '900', fontSize: 54, lineHeight: 1.0, align: 'center', fill: '#8B1111', stroke: '#000000', strokeWidth: 0
        },
        {
          id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
          x: 875, y: 430, width: 960, height: 260, scaleX: 1, scaleY: 1, rotation: -4.5,
          opacity: 1, visible: true, locked: false, zIndex: 5,
          text: 'ALGORİTMALAR MI\nYÖNETİYOR?', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 108, lineHeight: 0.98, align: 'left',
          fill: '#FFD400', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 22, shadowOffsetY: 8, shadowOpacity: 0.85
        },
        {
          id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
          x: 870, y: 295, width: 960, height: 120, scaleX: 1, scaleY: 1, rotation: -4.5,
          opacity: 1, visible: true, locked: false, zIndex: 6,
          text: 'KARARLARIMIZI', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 106, lineHeight: 1.0, align: 'left',
          fill: '#FFFFFF', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 22, shadowOffsetY: 8, shadowOpacity: 0.85
        },
        {
          id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: true, zIndex: 7, inset: 24, borderWidth: 18, stroke: '#234E8E'
        },
        {
          id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: true, zIndex: 8, inset: 0, borderWidth: 24, stroke: '#FFD400'
        }
      ];
    }

    if (templateId === 'arayis_centered_v1') {
      return [
        {
          id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 8, brightness: -0.18, contrast: 10
        },
        {
          id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sağ Portre)',
          x: 1060, y: 120, width: 800, height: 918, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 2, shadowColor: '#000000', shadowBlur: 32, shadowOpacity: 0.75
        },
        {
          id: 'layer_banner_rect', type: 'shape_rect', name: 'Beyaz Alt Şerit',
          x: 110, y: 770, width: 860, height: 92, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 3, fill: '#FFFFFF', cornerRadius: 8, shadowColor: '#000000', shadowBlur: 18, shadowOpacity: 0.45
        },
        {
          id: 'layer_badge_text', type: 'text', name: 'Kırmızı Alt Başlık',
          x: 130, y: 788, width: 820, height: 70, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 4,
          text: badgeDefault, fontFamily: 'Montserrat', fontWeight: '900', fontSize: 52, lineHeight: 1.0, align: 'center', fill: '#8B1111', stroke: '#000000', strokeWidth: 0
        },
        {
          id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
          x: 110, y: 440, width: 960, height: 280, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 5,
          text: 'ALGORİTMALAR MI\nYÖNETİYOR?', fontFamily: 'Montserrat', fontWeight: '900', fontSize: 112, lineHeight: 1.0, align: 'left',
          fill: '#FFD400', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 24, shadowOffsetY: 8, shadowOpacity: 0.85
        },
        {
          id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
          x: 110, y: 295, width: 960, height: 120, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: false, zIndex: 6,
          text: 'KARARLARIMIZI', fontFamily: 'Montserrat', fontWeight: '900', fontSize: 108, lineHeight: 1.0, align: 'left',
          fill: '#FFFFFF', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 24, shadowOffsetY: 8, shadowOpacity: 0.85
        },
        {
          id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: true, zIndex: 7, inset: 24, borderWidth: 18, stroke: '#234E8E'
        },
        {
          id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
          x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
          opacity: 1, visible: true, locked: true, zIndex: 8, inset: 0, borderWidth: 24, stroke: '#FFD400'
        }
      ];
    }

    // Varsayılan: Arayış İmza Kapak Şablonu (Canva 8-Katman Birebir Modeli)
    return [
      {
        id: 'layer_bg', type: 'ai_background', name: 'AI Konsept Arka Plan',
        x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 1, blurRadius: 6, brightness: -0.14, contrast: 8
      },
      {
        id: 'layer_speaker', type: 'speaker_cutout', name: 'Konuşmacı (Sağ Portre)',
        x: 995, y: 120, width: 850, height: 918, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: false, zIndex: 2, shadowColor: '#000000', shadowBlur: 32, shadowOpacity: 0.75
      },
      {
        id: 'layer_banner_rect', type: 'shape_rect', name: 'Eğik Beyaz Alt Şerit',
        x: 112, y: 735, width: 925, height: 94, scaleX: 1, scaleY: 1, rotation: -4.8,
        opacity: 1, visible: true, locked: false, zIndex: 3, fill: '#FFFFFF', cornerRadius: 4, shadowColor: '#000000', shadowBlur: 18, shadowOpacity: 0.45
      },
      {
        id: 'layer_badge_text', type: 'text', name: 'Kırmızı Alt Başlık',
        x: 138, y: 753, width: 880, height: 70, scaleX: 1, scaleY: 1, rotation: -4.8,
        opacity: 1, visible: true, locked: false, zIndex: 4,
        text: badgeDefault, fontFamily: 'Public Sans', fontWeight: '900', fontSize: 55, lineHeight: 1.0, align: 'center', fill: '#8B1111', stroke: '#000000', strokeWidth: 0
      },
      {
        id: 'layer_headline_yellow', type: 'text', name: 'Sarı Vurgulu Ana Başlık',
        x: 115, y: 425, width: 990, height: 265, scaleX: 1, scaleY: 1, rotation: -4.8,
        opacity: 1, visible: true, locked: false, zIndex: 5,
        text: 'ÖNCE Mİ KARAR\nVERİYOR?', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 114, lineHeight: 0.98, align: 'left',
        fill: '#FFD400', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 22, shadowOffsetY: 8, shadowOpacity: 0.85
      },
      {
        id: 'layer_headline_white', type: 'text', name: 'Beyaz Üst Başlık',
        x: 108, y: 292, width: 990, height: 120, scaleX: 1, scaleY: 1, rotation: -4.8,
        opacity: 1, visible: true, locked: false, zIndex: 6,
        text: 'BEYNİMİZ BİZDEN', fontFamily: 'Public Sans', fontWeight: '900 italic', fontSize: 108, lineHeight: 1.0, align: 'left',
        fill: '#FFFFFF', stroke: '#000000', strokeWidth: 14, shadowColor: '#000000', shadowBlur: 22, shadowOffsetY: 8, shadowOpacity: 0.85
      },
      {
        id: 'layer_frame_inner', type: 'frame_border', name: 'İç Lacivert Çerçeve',
        x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 7, inset: 24, borderWidth: 18, stroke: '#234E8E'
      },
      {
        id: 'layer_frame_outer', type: 'frame_border', name: 'Dış Sarı İmza Çerçevesi',
        x: 0, y: 0, width: 1920, height: 1080, scaleX: 1, scaleY: 1, rotation: 0,
        opacity: 1, visible: true, locked: true, zIndex: 8, inset: 0, borderWidth: 24, stroke: '#FFD400'
      }
    ];
  }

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

    // Seçim tutamacını (Transformer) her zaman en üstte tut
    this.transformer.moveToTop();
    this.syncTransformer();
    this.mainLayer.batchDraw();
  }

  private createKonvaNode(layer: CoverLayer): Konva.Node | null {
    if (layer.type === 'frame_border') {
      const inset = layer.inset || 0;
      const bw = layer.borderWidth || 20;
      const rect = new Konva.Rect({
        id: layer.id,
        x: inset + bw / 2,
        y: inset + bw / 2,
        width: 1920 - (inset * 2 + bw),
        height: 1080 - (inset * 2 + bw),
        stroke: layer.stroke || '#FFD400',
        strokeWidth: bw,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        listening: !layer.locked,
        draggable: false
      });
      rect.on('click tap', () => this.selectLayer(layer.id));
      return rect;
    }

    if (layer.type === 'shape_rect') {
      const rect = new Konva.Rect({
        id: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        scaleX: layer.scaleX || 1,
        scaleY: layer.scaleY || 1,
        rotation: layer.rotation || 0,
        fill: layer.fill || '#FFFFFF',
        cornerRadius: layer.cornerRadius || 0,
        opacity: layer.opacity ?? 1,
        visible: layer.visible,
        draggable: !layer.locked,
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
        draggable: !layer.locked,
        shadowColor: layer.shadowColor || '#000000',
        shadowBlur: layer.shadowBlur || 0,
        shadowOffsetX: layer.shadowOffsetX || 0,
        shadowOffsetY: layer.shadowOffsetY || 0,
        shadowOpacity: layer.shadowOpacity ?? 0.75
      });
      this.bindInteractiveEvents(txt, layer.id);
      return txt;
    }

    if (layer.type === 'ai_background' || layer.type === 'speaker_cutout' || layer.type === 'image') {
      if (!layer.assetKey) {
        if (layer.type === 'ai_background') {
          // Henüz görsel üretilmemişken şık koyu stüdyo gradyanı göster
          const placeholder = new Konva.Rect({
            id: layer.id,
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            fillRadialGradientStartPoint: { x: 620, y: 500 },
            fillRadialGradientStartRadius: 80,
            fillRadialGradientEndPoint: { x: 960, y: 540 },
            fillRadialGradientEndRadius: 1200,
            fillRadialGradientColorStops: [0, '#1e293b', 0.55, '#0f172a', 1, '#050811'],
            visible: layer.visible,
            listening: true
          });
          placeholder.on('click tap', () => this.selectLayer(layer.id));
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
        draggable: !layer.locked && layer.type !== 'ai_background',
        image: undefined,
        shadowColor: layer.type === 'speaker_cutout' ? (layer.shadowColor || '#000000') : undefined,
        shadowBlur: layer.type === 'speaker_cutout' ? (layer.shadowBlur ?? 28) : 0,
        shadowOpacity: layer.type === 'speaker_cutout' ? (layer.shadowOpacity ?? 0.7) : 0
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
        // 1920x1080 cover-crop hizalaması
        kImg.width(1920);
        kImg.height(1080);
      }
      kImg.image(htmlImg);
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

    if (blur > 0 || Math.abs(bright) > 0.005 || Math.abs(cont) > 0.5) {
      try {
        kImg.clearCache();
        kImg.cache({ pixelRatio: 0.5 });
        const activeFilters: any[] = [];
        if (blur > 0) {
          activeFilters.push(Konva.Filters.Blur);
          kImg.blurRadius(blur * 2);
        }
        if (Math.abs(bright) > 0.005) {
          activeFilters.push(Konva.Filters.Brighten);
          kImg.brightness(bright);
        }
        if (Math.abs(cont) > 0.5) {
          activeFilters.push(Konva.Filters.Contrast);
          kImg.contrast(cont);
        }
        kImg.filters(activeFilters);
      } catch {
        kImg.filters([]);
      }
    } else {
      kImg.clearCache();
      kImg.filters([]);
    }
  }

  private bindInteractiveEvents(node: Konva.Node, layerId: string): void {
    node.on('click tap mousedown', () => {
      this.selectLayer(layerId);
    });

    node.on('dragend', () => {
      this.layers.update((list) =>
        list.map((l) => (l.id === layerId ? { ...l, x: node.x(), y: node.y() } : l))
      );
    });

    node.on('transformend', () => {
      const cur = this.layers().find((l) => l.id === layerId);
      if (!cur) return;

      if (cur.type === 'text') {
        const sx = Math.abs(node.scaleX());
        node.scaleX(1);
        node.scaleY(1);
        const newFontSize = Math.max(20, Math.round((cur.fontSize || 72) * sx));
        const newWidth = Math.max(120, Math.round(node.width() * sx));
        node.width(newWidth);
        (node as Konva.Text).fontSize(newFontSize);
        this.layers.update((list) =>
          list.map((l) =>
            l.id === layerId
              ? { ...l, x: node.x(), y: node.y(), rotation: node.rotation(), fontSize: newFontSize, width: newWidth }
              : l
          )
        );
      } else {
        const sx = Math.abs(node.scaleX());
        const sy = Math.abs(node.scaleY());
        const newW = Math.max(40, Math.round(node.width() * sx));
        const newH = Math.max(30, Math.round(node.height() * sy));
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
      }
      this.mainLayer?.batchDraw();
    });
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

    if (!layer || !node || layer.locked || !layer.visible || layer.type === 'frame_border' || layer.type === 'ai_background') {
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

  updateLayerProp(layerId: string, prop: keyof CoverLayer, value: any): void {
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? { ...l, [prop]: value } : l))
    );
    this.rebuildCanvasNodes();
  }

  moveLayerOrder(layerId: string, delta: number): void {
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
    this.layers.update((list) => list.filter((l) => l.id !== layerId));
    if (this.selectedLayerId() === layerId) {
      this.selectedLayerId.set(null);
    }
    this.rebuildCanvasNodes();
  }

  addCustomTextLayer(): void {
    const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
    const id = `layer_text_${Date.now()}`;
    const newLayer: CoverLayer = {
      id,
      type: 'text',
      name: 'Ek Yazı Katmanı',
      x: 220,
      y: 180,
      width: 720,
      height: 110,
      scaleX: 1,
      scaleY: 1,
      rotation: -4.8,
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

  addCustomShapeLayer(): void {
    const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
    const id = `layer_rect_${Date.now()}`;
    const newLayer: CoverLayer = {
      id,
      type: 'shape_rect',
      name: 'Ek Şerit / Kutu',
      x: 180,
      y: 820,
      width: 650,
      height: 84,
      scaleX: 1,
      scaleY: 1,
      rotation: -4.8,
      opacity: 1,
      visible: true,
      locked: false,
      zIndex: maxZ + 1,
      fill: '#FFD400',
      cornerRadius: 6,
      shadowColor: '#000000',
      shadowBlur: 14,
      shadowOpacity: 0.4
    };
    this.layers.update((list) => [...list, newLayer]);
    this.selectedLayerId.set(id);
    this.rebuildCanvasNodes();
  }

  // =========================================================================
  // YAPAY ZEKÂ AKSİYONLARI (Gemini 3.8 + Nano Banana 2 + BiRefNet-Portrait)
  // =========================================================================

  autoBuildFullCover(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isAutoBuilding.set(true);
    this.banner.set(null);
    this.autoBuildStepText.set('1/3 Gemini 3.8 başlık & konsept hazırlıyor...');

    this.youtubeService.generateCoverConcept(this.projectId, this.headlineHint || undefined).subscribe({
      next: (concept) => {
        this.headlineSuggestions.set(concept.headlines || []);
        this.aiPrompt = concept.backgroundPrompt || this.aiPrompt;
        if (concept.headlines?.length) {
          this.applyHeadlineSuggestion(concept.headlines[0]);
        }

        this.autoBuildStepText.set('2/3 Nano Banana 2 arka plan & BiRefNet en iyi poz üretiliyor...');
        let bgDone = false;
        let poseDone = false;

        const checkFinish = () => {
          if (bgDone && poseDone) {
            this.isAutoBuilding.set(false);
            this.saveDesign(true);
            this.banner.set({
              type: 'success',
              message: '8 katmanlı kapak otomatik oluşturuldu! İstediğiniz katmana tıklayıp yerini, yazısını veya bulanıklığını düzenleyebilirsiniz.'
            });
          }
        };

        this.youtubeService.generateCoverBackground(this.projectId, this.aiPrompt).subscribe({
          next: (bgRes) => {
            this.applyBackgroundAssetKey(bgRes.assetKey);
            bgDone = true;
            checkFinish();
          },
          error: () => {
            bgDone = true;
            checkFinish();
          }
        });

        this.youtubeService.autoPickBestPoses(this.projectId).subscribe({
          next: (poseRes) => {
            this.poseCandidates.set(poseRes.candidates || []);
            if (poseRes.bestCutout?.assetKey) {
              this.applySpeakerCutout(poseRes.bestCutout);
            }
            poseDone = true;
            checkFinish();
          },
          error: () => {
            poseDone = true;
            checkFinish();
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

    this.youtubeService.generateCoverConcept(this.projectId, this.headlineHint || undefined).subscribe({
      next: (res) => {
        this.isGeneratingConcept.set(false);
        this.headlineSuggestions.set(res.headlines || []);
        if (res.backgroundPrompt) {
          this.aiPrompt = res.backgroundPrompt;
        }
        if (res.headlines?.length) {
          this.applyHeadlineSuggestion(res.headlines[0]);
        }
        this.banner.set({ type: 'success', message: `${res.headlines.length} kapak başlığı ve sahne istemi üretildi (${res.providerUsed}).` });
      },
      error: (err) => {
        this.isGeneratingConcept.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Başlık üretilemedi.' });
      }
    });
  }

  generateBackground(): void {
    if (!this.projectId || this.isBusy()) return;
    this.isGeneratingBg.set(true);
    this.banner.set(null);

    this.youtubeService.generateCoverBackground(this.projectId, this.aiPrompt).subscribe({
      next: (res) => {
        this.isGeneratingBg.set(false);
        this.aiPrompt = res.promptUsed || this.aiPrompt;
        this.applyBackgroundAssetKey(res.assetKey);
        this.banner.set({ type: 'success', message: `Arka plan katmanı üretildi (${res.providerUsed}). Bulanıklığı soldan ayarlayabilirsiniz.` });
      },
      error: (err) => {
        this.isGeneratingBg.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Arka plan görseli üretilemedi.' });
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
          this.applySpeakerCutout(res.bestCutout);
          this.banner.set({
            type: 'success',
            message: `En etkileyici poz (${this.formatSec(res.bestCutout.timestampSec)} • ${res.bestCutout.reason || 'Net Portre'}) BiRefNet-Portrait ile dekupe edilip kapağa yerleştirildi!`
          });
        }
      },
      error: (err) => {
        this.isPickingPoses.set(false);
        this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Otomatik poz seçimi sırasında hata oluştu.' });
      }
    });
  }

  selectPoseCandidate(cand: PoseCandidate): void {
    if (cand.cutoutAssetKey) {
      this.applySpeakerCutout({
        assetKey: cand.cutoutAssetKey,
        width: cand.cutoutWidth || 820,
        height: cand.cutoutHeight || 920,
        timestampSec: cand.timestampSec,
        engine: 'birefnet-portrait'
      });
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
          this.applySpeakerCutout(res);
          this.banner.set({
            type: 'success',
            message: `${this.formatSec(res.timestampSec)} karesi ${res.engine} ile temizlenip sağ katmana yerleştirildi.`
          });
        },
        error: (err) => {
          this.isCuttingOut.set(false);
          this.banner.set({ type: 'error', message: err?.error?.detail || err?.message || 'Kare dekupe edilemedi.' });
        }
      });
  }

  onSpeakerPhotoSelected(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file || !this.projectId) return;
    this.isCuttingOut.set(true);
    this.youtubeService.uploadCoverImage(this.projectId, file, true).subscribe({
      next: (res) => {
        this.isCuttingOut.set(false);
        this.applySpeakerCutout({
          assetKey: res.assetKey,
          width: res.width || 800,
          height: res.height || 920,
          timestampSec: 0,
          engine: 'birefnet-portrait'
        });
      },
      error: () => {
        this.isCuttingOut.set(false);
        this.banner.set({ type: 'error', message: 'Yüklenen fotoğraf dekupe edilemedi.' });
      }
    });
  }

  onCustomBgFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement)?.files?.[0];
    if (!file || !this.projectId) return;
    this.isGeneratingBg.set(true);
    this.youtubeService.uploadCoverImage(this.projectId, file, false).subscribe({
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
    if (!file || !this.projectId) return;
    this.youtubeService.uploadCoverImage(this.projectId, file, false).subscribe({
      next: (res) => {
        const maxZ = Math.max(1, ...this.layers().map((l) => l.zIndex));
        const id = `layer_img_${Date.now()}`;
        this.layers.update((list) => [
          ...list,
          {
            id,
            type: 'image',
            name: file.name.slice(0, 22),
            x: 680,
            y: 260,
            width: 480,
            height: 480,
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
    });
  }

  applyHeadlineSuggestion(h: CoverHeadlineSuggestion): void {
    this.layers.update((list) =>
      list.map((l) => {
        if (l.id === 'layer_headline_white') return { ...l, text: h.topWhiteLine };
        if (l.id === 'layer_headline_yellow') return { ...l, text: h.middleYellowLine };
        if (l.id === 'layer_badge_text') return { ...l, text: h.bottomRedBadge };
        return l;
      })
    );
    this.rebuildCanvasNodes();
  }

  private applyBackgroundAssetKey(assetKey: string): void {
    this.layers.update((list) =>
      list.map((l) => (l.type === 'ai_background' ? { ...l, assetKey } : l))
    );
    this.rebuildCanvasNodes();
  }

  private applySpeakerCutout(cut: SpeakerCutoutResult): void {
    const targetH = 925;
    const aspect = cut.width > 0 && cut.height > 0 ? cut.width / cut.height : 0.88;
    const scaledW = Math.min(980, Math.max(480, Math.round(targetH * aspect)));
    const isLeftTemplate = this.currentTemplateId() === 'arayis_reverse_v1';
    const targetX = isLeftTemplate ? 55 : Math.max(880, 1920 - 46 - scaledW);
    const targetY = 1080 - 42 - targetH;

    const hasSpeaker = this.layers().some((l) => l.type === 'speaker_cutout');
    if (hasSpeaker) {
      this.layers.update((list) =>
        list.map((l) =>
          l.type === 'speaker_cutout'
            ? {
                ...l,
                assetKey: cut.assetKey,
                x: targetX,
                y: targetY,
                width: scaledW,
                height: targetH,
                sourceTimestampSec: cut.timestampSec,
                visible: true
              }
            : l
        )
      );
    } else {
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
          zIndex: 2,
          assetKey: cut.assetKey,
          sourceTimestampSec: cut.timestampSec,
          shadowColor: '#000000',
          shadowBlur: 32,
          shadowOpacity: 0.75
        }
      ]);
    }
    this.selectedLayerId.set('layer_speaker');
    this.rebuildCanvasNodes();
  }

  saveDesign(silent = false): void {
    if (!this.projectId) return;
    this.isSaving.set(true);

    const payload: CoverDesign = {
      templateId: this.currentTemplateId(),
      canvasWidth: 1920,
      canvasHeight: 1080,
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
          this.banner.set({ type: 'success', message: 'Katmanlı kapak tasarımı projeye kaydedildi!' });
        }
      },
      error: (err) => {
        this.isSaving.set(false);
        if (!silent) {
          this.banner.set({ type: 'error', message: err?.error?.detail || 'Kapak kaydedilemedi.' });
        }
      }
    });
  }

  exportCover(format: 'png' | 'jpeg'): void {
    if (!this.stage || !this.transformer) return;

    const prevNodes = this.transformer.nodes();
    this.transformer.nodes([]);
    this.mainLayer?.draw();

    try {
      const pixelRatio = 1 / this.displayScale;
      let dataUrl = '';

      if (format === 'png') {
        dataUrl = this.stage.toDataURL({
          pixelRatio,
          mimeType: 'image/png'
        });
      } else {
        // YouTube < 2 MB sınırı için akıllı kalite kontrolü
        let quality = 0.94;
        dataUrl = this.stage.toDataURL({
          pixelRatio,
          mimeType: 'image/jpeg',
          quality
        });
        while (this.estimateDataUrlBytes(dataUrl) > 1_950_000 && quality > 0.72) {
          quality -= 0.06;
          dataUrl = this.stage.toDataURL({
            pixelRatio,
            mimeType: 'image/jpeg',
            quality
          });
        }
      }

      const link = document.createElement('a');
      const safeTitle = (this.projectTitle || 'kapak').replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]/g, '_');
      link.download = `${safeTitle}_1920x1080.${format === 'png' ? 'png' : 'jpg'}`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      this.transformer.nodes(prevNodes);
      this.mainLayer?.batchDraw();
    }
  }

  private estimateDataUrlBytes(dataUrl: string): number {
    const idx = dataUrl.indexOf(',');
    if (idx < 0) return 0;
    return Math.ceil((dataUrl.length - idx - 1) * 0.75);
  }

  assetUrl(assetKey?: string | null): string {
    return this.youtubeService.buildCoverAssetUrl(this.projectId, assetKey);
  }

  layerIcon(type: string): string {
    switch (type) {
      case 'ai_background': return '🌌';
      case 'speaker_cutout': return '🧑';
      case 'text': return '🔤';
      case 'shape_rect': return '▭';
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
