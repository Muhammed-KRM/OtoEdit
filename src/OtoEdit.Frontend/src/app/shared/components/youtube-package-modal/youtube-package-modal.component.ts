import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { YoutubePackageService } from '../../../core/services/youtube-package.service';
import { CoverStudioComponent } from '../cover-studio/cover-studio.component';
import {
  ChannelYoutubePreset,
  CoverDesign,
  YoutubeChapterItem,
  YoutubeDescriptionData,
  YoutubeReferenceLink
} from '../../../core/models/youtube-package.model';

@Component({
  selector: 'app-youtube-package-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, CoverStudioComponent],
  template: `
    <div
      *ngIf="isOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 animate-in fade-in duration-150"
      (click)="close()">
      <div
        class="bg-dark-900 border border-slate-700/90 rounded-2xl w-full max-w-7xl shadow-2xl overflow-hidden flex flex-col h-[93vh]"
        (click)="$event.stopPropagation()">

        <!-- Üst Başlık & Sekmeler -->
        <div class="px-6 py-3.5 border-b border-slate-800 flex items-center justify-between bg-dark-950/80 shrink-0">
          <div class="flex items-center gap-3">
            <span class="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-600 via-amber-500 to-brand-purple text-white flex items-center justify-center text-lg shadow-md">
              📦
            </span>
            <div>
              <div class="flex items-center gap-2">
                <h3 class="text-sm sm:text-base font-extrabold text-white tracking-wide">YouTube Yayın Paketi Stüdyosu</h3>
                <span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono font-bold">
                  Max 5.000 Karakter Kalkanı
                </span>
              </div>
              <p class="text-[11px] text-slate-400">
                {{ projectTitle || 'Video Projesi' }} — Kesim sonrası gerçek render dakikalarına göre SEO açıklaması, etiketler ve bölümler
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <!-- Sekme Geçişi -->
            <div class="hidden sm:flex items-center bg-dark-900 border border-slate-800 rounded-xl p-1 text-xs font-bold">
              <button
                type="button"
                (click)="activeTab.set('description')"
                [ngClass]="activeTab() === 'description' ? 'bg-brand-cyan text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'"
                class="px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5">
                <span>📝</span>
                <span>Açıklama & Bölümler</span>
              </button>
              <button
                type="button"
                (click)="activeTab.set('cover')"
                [ngClass]="activeTab() === 'cover' ? 'bg-purple-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'"
                class="px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5">
                <span>🎨</span>
                <span>Kapak Stüdyosu</span>
                <span class="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">8 Katman AI</span>
              </button>
            </div>

            <button
              type="button"
              (click)="close()"
              class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors text-sm cursor-pointer">
              ✕
            </button>
          </div>
        </div>

        <!-- SEKME 1: AÇIKLAMA, ETİKET & SANİYELİ BÖLÜM ÜRETİCİSİ (AŞAMA 1) -->
        <div *ngIf="activeTab() === 'description'" class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">

          <!-- SOL PANEL (5 Sütun): Üretim Kontrolleri, Kanal Sabit Linkleri & Saniyeli Bölüm Listesi -->
          <div class="lg:col-span-5 border-r border-slate-800 bg-dark-950/60 p-4 overflow-y-auto space-y-4">

            <!-- 1. AI Üretim Kartı -->
            <div class="p-3.5 rounded-xl bg-dark-900/90 border border-slate-800 space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <span>✨</span> Videoya Özel Açıklama Üret
                </span>
                <span *ngIf="descriptionData()?.totalRenderDurationSec" class="text-[10px] font-mono px-2 py-0.5 rounded bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/30">
                  Render Süresi: {{ formatDuration(descriptionData()!.totalRenderDurationSec) }}
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Üst Ana Etiket Sayısı</label>
                  <input
                    type="number"
                    min="3"
                    max="5"
                    [(ngModel)]="topHashtagCount"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white focus:border-brand-cyan focus:outline-none font-mono" />
                </div>
                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Alt Keşfet Etiket Sayısı</label>
                  <input
                    type="number"
                    min="6"
                    max="25"
                    [(ngModel)]="bottomHashtagCount"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white focus:border-brand-cyan focus:outline-none font-mono" />
                </div>
              </div>

              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-1">
                  Ekstra Yönerge <span class="text-slate-500 font-normal">(İsteğe bağlı — örn: "Gelecek bölümde şu konuyu işleyeceğimizi ekle")</span>
                </label>
                <textarea
                  rows="2"
                  [(ngModel)]="customInstruction"
                  placeholder="Videoya özel vurgulamak istediğiniz ek bir not varsa yazın..."
                  class="w-full px-3 py-2 rounded-lg bg-dark-950 border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:border-brand-cyan focus:outline-none resize-none"></textarea>
              </div>

              <button
                type="button"
                [disabled]="isGenerating() || isLoading()"
                (click)="generateDescription()"
                class="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-brand-cyan via-blue-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white font-extrabold text-xs shadow-glow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50">
                <span *ngIf="!isGenerating()">🚀</span>
                <svg *ngIf="isGenerating()" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                <span>{{ isGenerating() ? 'Kesim Sonrası Dakikalar & Açıklama Üretiliyor...' : (editableText() ? '✨ Açıklamayı Yeniden Üret' : '✨ Videoya Özel Açıklama Üret') }}</span>
              </button>
            </div>

            <!-- 2. Kanal & Referans Bağlantıları Şablonu -->
            <div class="p-3.5 rounded-xl bg-dark-900/90 border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  (click)="showPresetEditor.set(!showPresetEditor())"
                  class="text-xs font-bold text-slate-200 hover:text-brand-cyan flex items-center gap-1.5 cursor-pointer">
                  <span>🔗</span>
                  <span>Kanal & Referans Bağlantıları ({{ presetLinks().length }})</span>
                  <span class="text-[10px] text-slate-500">{{ showPresetEditor() ? '▲' : '▼' }}</span>
                </button>
                <button
                  *ngIf="showPresetEditor()"
                  type="button"
                  [disabled]="isSavingPreset()"
                  (click)="saveChannelPreset()"
                  class="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold cursor-pointer">
                  {{ isSavingPreset() ? 'Kaydediliyor...' : '✓ Varsayılan Kaydet' }}
                </button>
              </div>

              <div *ngIf="!showPresetEditor()" class="text-[11px] text-slate-400 space-y-0.5">
                <div>Kanal: <strong class="text-slate-200">{{ channelName() }}</strong></div>
                <div *ngFor="let link of presetLinks()" class="truncate font-mono text-[10px] text-slate-400">
                  👉 {{ link.label }}: <span class="text-brand-cyan">{{ link.url }}</span>
                </div>
              </div>

              <div *ngIf="showPresetEditor()" class="space-y-2.5 pt-1 border-t border-slate-800/80">
                <div>
                  <label class="block text-[10px] font-semibold text-slate-400 mb-1">Kanal Adı (CTA içinde kullanılır)</label>
                  <input
                    type="text"
                    [ngModel]="channelName()"
                    (ngModelChange)="channelName.set($event)"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-dark-950 border border-slate-700 text-xs text-white focus:border-brand-cyan focus:outline-none" />
                </div>

                <div class="space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-semibold text-slate-400">Sabit Bağlantılar</span>
                    <button
                      type="button"
                      (click)="addPresetLink()"
                      class="text-[10px] text-brand-cyan hover:underline font-bold cursor-pointer">
                      + Bağlantı Ekle
                    </button>
                  </div>

                  <div *ngFor="let item of presetLinks(); let i = index" class="p-2 rounded-lg bg-dark-950 border border-slate-800 space-y-1.5">
                    <div class="flex items-center gap-1.5">
                      <input
                        type="text"
                        [(ngModel)]="item.label"
                        placeholder="Başlık (örn: Referans Eğitim Platformu)"
                        class="flex-1 px-2 py-1 rounded bg-dark-900 border border-slate-700 text-[11px] text-white" />
                      <button
                        type="button"
                        (click)="removePresetLink(i)"
                        class="px-2 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-[11px] cursor-pointer"
                        title="Bağlantıyı Kaldır">
                        ✕
                      </button>
                    </div>
                    <input
                      type="text"
                      [(ngModel)]="item.url"
                      placeholder="https://..."
                      class="w-full px-2 py-1 rounded bg-dark-900 border border-slate-700 text-[11px] text-brand-cyan font-mono" />
                  </div>
                </div>
              </div>
            </div>

            <!-- 3. 📌 Videonun Bölümleri (Kesim Sonrası Dakikalar) -->
            <div class="p-3.5 rounded-xl bg-dark-900/90 border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <span>📌</span>
                  <span>Videonun Bölümleri ({{ chapters().length }})</span>
                </span>
                <span *ngIf="canSeekInEditor && chapters().length > 0" class="text-[10px] text-slate-400">
                  Dakikaya tıkla → sahneye git
                </span>
              </div>

              <div *ngIf="chapters().length === 0" class="text-center py-6 text-xs text-slate-500">
                Henüz bölüm listesi oluşturulmadı. Yukarıdaki butona basarak kesim sonrası dakikaları otomatik çıkarabilirsiniz.
              </div>

              <div *ngIf="chapters().length > 0" class="space-y-1.5 max-h-[290px] overflow-y-auto pr-1">
                <div
                  *ngFor="let ch of chapters()"
                  (click)="onChapterClick(ch)"
                  [ngClass]="canSeekInEditor ? 'hover:border-brand-cyan/50 hover:bg-dark-800 cursor-pointer' : ''"
                  class="p-2 rounded-lg bg-dark-950/90 border border-slate-800/90 flex items-start gap-2.5 transition-colors">
                  <span class="px-2 py-0.5 rounded bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 font-mono text-[11px] font-bold shrink-0">
                    {{ ch.formattedTime }}
                  </span>
                  <span class="text-xs text-slate-200 leading-snug">{{ ch.title }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- SAĞ PANEL (7 Sütun): Canlı Açıklama Editörü, 5000 Karakter Sayacı & Kopyala/Kaydet -->
          <div class="lg:col-span-7 flex flex-col min-h-0 bg-dark-900 p-4 space-y-3">

            <!-- Üst Bilgi, Karakter Sayacı & Aksiyonlar -->
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
              <div class="flex items-center gap-2.5">
                <div
                  class="px-3 py-1 rounded-lg border font-mono text-xs font-extrabold flex items-center gap-1.5"
                  [ngClass]="charBadgeClass()">
                  <span>{{ charCount() | number }} / 5.000 karakter</span>
                  <span *ngIf="charCount() <= 5000" class="text-[10px]">✓ Uygun</span>
                  <span *ngIf="charCount() > 5000" class="text-[10px]">⚠️ Sınır Aşıldı!</span>
                </div>

                <span *ngIf="descriptionData()?.providerUsed" class="text-[10px] px-2 py-0.5 rounded bg-dark-950 border border-slate-800 text-slate-400 font-mono hidden sm:inline-block">
                  Motor: {{ descriptionData()?.providerUsed }}
                </span>
              </div>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  [disabled]="!editableText().trim()"
                  (click)="copyToClipboard()"
                  class="px-3.5 py-1.5 rounded-xl bg-dark-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40">
                  <span>{{ copied() ? '✓' : '📋' }}</span>
                  <span [ngClass]="copied() ? 'text-emerald-400' : ''">{{ copied() ? 'Panoya Kopyalandı!' : 'Tek Tıkla Kopyala' }}</span>
                </button>

                <button
                  type="button"
                  [disabled]="isSaving() || !editableText().trim() || charCount() > 5000"
                  (click)="saveDescription()"
                  class="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40">
                  <span>💾</span>
                  <span>{{ isSaving() ? 'Kaydediliyor...' : 'Projeye Kaydet' }}</span>
                </button>
              </div>
            </div>

            <!-- Karakter Doluluk Çubuğu -->
            <div class="w-full h-1.5 rounded-full bg-dark-950 overflow-hidden shrink-0 border border-slate-800/80">
              <div
                class="h-full transition-all duration-200"
                [ngClass]="charCount() > 5000 ? 'bg-rose-500' : (charCount() > 4500 ? 'bg-amber-400' : 'bg-emerald-400')"
                [style.width.%]="charProgressPercent()"></div>
            </div>

            <!-- Bildirim / Hata Kutusu -->
            <div
              *ngIf="statusBanner() as banner"
              class="px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between shrink-0"
              [ngClass]="banner.type === 'error' ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'">
              <span>{{ banner.message }}</span>
              <button type="button" (click)="statusBanner.set(null)" class="text-slate-400 hover:text-white ml-2 cursor-pointer">✕</button>
            </div>

            <!-- Tam Metin Editörü -->
            <div class="flex-1 min-h-0 relative flex flex-col">
              <textarea
                [ngModel]="editableText()"
                (ngModelChange)="editableText.set($event)"
                placeholder="Üst etiketler, 2 paragraflık derin video özeti, yorum çağrısı, Referans Eğitim bağlantıları, kesim sonrası 📌 Videonun Bölümleri (0:00...) ve alt keşfet etiketleri burada üretilecektir..."
                class="flex-1 w-full p-4 rounded-xl bg-dark-950 border border-slate-800 focus:border-brand-cyan focus:outline-none text-slate-100 text-[13px] leading-relaxed font-sans resize-none overflow-y-auto"></textarea>
            </div>

            <!-- Format Kontrol Alt Bilgisi -->
            <div class="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1 shrink-0">
              <div class="flex items-center gap-3">
                <span [ngClass]="hasZeroStartChapter() ? 'text-emerald-400' : 'text-slate-500'">
                  {{ hasZeroStartChapter() ? '✓ 0:00 Bölüm Başlangıcı Aktif' : '○ 0:00 Başlangıcı Bekleniyor' }}
                </span>
                <span [ngClass]="hasReferenceSection() ? 'text-emerald-400' : 'text-slate-500'">
                  {{ hasReferenceSection() ? '✓ Referans Bağlantıları Eklendi' : '○ Referans Bağlantıları' }}
                </span>
              </div>
              <span class="font-mono text-[10px] text-slate-500">
                Üst Etiket → Özet → Yorum Çağrısı → Bağlantılar → 📌 Bölümler → Alt Etiket
              </span>
            </div>
          </div>
        </div>

        <!-- SEKME 2: 8 KATMANLI YAPAY ZEKÂ KAPAK STÜDYOSU (AŞAMA 2) -->
        <div *ngIf="activeTab() === 'cover'" class="flex-1 min-h-0 overflow-hidden">
          <app-cover-studio
            [projectId]="projectId"
            [projectTitle]="projectTitle"
            [videoTitleInput]="selectedVideoTitle || coverDesignData()?.videoTitle || projectTitle"
            [currentEditorTime]="currentEditorTime"
            [videoDuration]="videoDuration"
            [initialDesign]="coverDesignData()"
            (designSaved)="coverDesignData.set($event)">
          </app-cover-studio>
        </div>

      </div>
    </div>
  `
})
export class YoutubePackageModalComponent implements OnChanges {
  private youtubeService = inject(YoutubePackageService);

  @Input() isOpen = false;
  @Input() projectId = '';
  @Input() projectTitle = '';
  @Input() canSeekInEditor = false;
  @Input() currentEditorTime = 0;
  @Input() videoDuration = 1200;
  @Input() initialTab: 'description' | 'cover' = 'description';
  @Input() selectedVideoTitle = '';

  @Output() closed = new EventEmitter<void>();
  @Output() seekToSourceTime = new EventEmitter<number>();
  @Output() descriptionUpdated = new EventEmitter<YoutubeDescriptionData>();

  readonly activeTab = signal<'description' | 'cover'>('description');
  readonly isLoading = signal(false);
  readonly isGenerating = signal(false);
  readonly isSaving = signal(false);
  readonly isSavingPreset = signal(false);
  readonly showPresetEditor = signal(false);
  readonly copied = signal(false);

  readonly descriptionData = signal<YoutubeDescriptionData | null>(null);
  readonly coverDesignData = signal<CoverDesign | null>(null);
  readonly editableText = signal<string>('');
  readonly channelName = signal<string>('Arayış');
  readonly presetLinks = signal<YoutubeReferenceLink[]>([
    { label: 'Referans Eğitim YouTube Kanalı', url: 'https://www.youtube.com/@rfrnscom' },
    { label: 'Referans Eğitim Platformu', url: 'https://rfrns.com/' }
  ]);
  readonly statusBanner = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  topHashtagCount = 4;
  bottomHashtagCount = 16;
  customInstruction = '';

  private presetHeaders = {
    referenceSectionHeader: '🔗 Referans ve Kaynak Bağlantıları:',
    chaptersSectionHeader: '📌 Videonun Bölümleri:'
  };

  readonly charCount = computed(() => this.editableText().replace(/\r\n/g, '\n').length);

  readonly charProgressPercent = computed(() =>
    Math.min(100, Math.round((this.charCount() / 5000) * 100))
  );

  readonly charBadgeClass = computed(() => {
    const c = this.charCount();
    if (c > 5000) return 'bg-rose-500/20 text-rose-300 border-rose-500/50';
    if (c > 4500) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  });

  readonly chapters = computed<YoutubeChapterItem[]>(() => this.descriptionData()?.chapters ?? []);

  readonly hasZeroStartChapter = computed(() => /(?:^|\n)0?0:00\s+\S/.test(this.editableText()));

  readonly hasReferenceSection = computed(() => this.editableText().includes('http'));

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialTab'] && this.initialTab) {
      this.activeTab.set(this.initialTab);
    }
    if (changes['isOpen'] && this.isOpen && this.projectId) {
      if (this.initialTab) {
        this.activeTab.set(this.initialTab);
      }
      this.loadInitialData();
    }
  }

  close(): void {
    this.closed.emit();
  }

  private loadInitialData(): void {
    this.isLoading.set(true);
    this.statusBanner.set(null);

    this.youtubeService.getChannelPreset().subscribe({
      next: (preset) => {
        this.channelName.set(preset.channelName || 'Arayış');
        this.presetHeaders = {
          referenceSectionHeader: preset.referenceSectionHeader || '🔗 Referans ve Kaynak Bağlantıları:',
          chaptersSectionHeader: preset.chaptersSectionHeader || '📌 Videonun Bölümleri:'
        };
        if (preset.referenceLinks?.length) {
          this.presetLinks.set(preset.referenceLinks.map((l) => ({ ...l })));
        }
      },
      error: () => {}
    });

    this.youtubeService.getPackage(this.projectId).subscribe({
      next: (pkg) => {
        this.isLoading.set(false);
        if (pkg?.description) {
          this.applyDescriptionData(pkg.description);
        }
        if (pkg?.coverDesign) {
          this.coverDesignData.set(pkg.coverDesign);
        }
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  generateDescription(): void {
    if (!this.projectId || this.isGenerating()) return;
    this.isGenerating.set(true);
    this.statusBanner.set(null);

    const validLinks = this.presetLinks()
      .filter((l) => l.label.trim() && l.url.trim())
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }));

    this.youtubeService
      .generateDescription(this.projectId, {
        customInstruction: this.customInstruction.trim() || undefined,
        topHashtagCount: this.topHashtagCount,
        bottomHashtagCount: this.bottomHashtagCount,
        referenceLinksOverride: validLinks,
        videoTitleOverride: this.selectedVideoTitle?.trim() || this.coverDesignData()?.videoTitle || undefined
      })
      .subscribe({
        next: (desc) => {
          this.isGenerating.set(false);
          this.applyDescriptionData(desc);
          this.descriptionUpdated.emit(desc);
          this.statusBanner.set({
            type: 'success',
            message: `Açıklama ve ${desc.chapters?.length || 0} kesim sonrası bölüm üretilip projeye kaydedildi (${desc.charCount} / 5000 karakter).`
          });
        },
        error: (err) => {
          this.isGenerating.set(false);
          const msg = err?.error?.detail || err?.error?.error || err?.message || 'Açıklama üretilirken bir hata oluştu.';
          this.statusBanner.set({ type: 'error', message: msg });
        }
      });
  }

  saveDescription(): void {
    const text = this.editableText().replace(/\r\n/g, '\n').trim();
    if (!this.projectId || !text || this.isSaving()) return;

    if (text.length > 5000) {
      this.statusBanner.set({
        type: 'error',
        message: `YouTube açıklaması 5.000 karakteri geçemez! Lütfen ${text.length - 5000} karakter kısaltın.`
      });
      return;
    }

    this.isSaving.set(true);
    this.statusBanner.set(null);

    const cur = this.descriptionData();
    this.youtubeService
      .saveDescription(this.projectId, {
        renderedText: text,
        topHashtags: cur?.topHashtags,
        summaryParagraphs: cur?.summaryParagraphs,
        ctaText: cur?.ctaText,
        referenceLinks: this.presetLinks(),
        chapters: cur?.chapters,
        bottomHashtags: cur?.bottomHashtags,
        customInstruction: this.customInstruction.trim() || undefined
      })
      .subscribe({
        next: (saved) => {
          this.isSaving.set(false);
          this.applyDescriptionData(saved);
          this.descriptionUpdated.emit(saved);
          this.statusBanner.set({
            type: 'success',
            message: 'Açıklama başarıyla projeye kaydedildi.'
          });
        },
        error: (err) => {
          this.isSaving.set(false);
          const msg = err?.error?.detail || err?.error?.error || err?.message || 'Kayıt sırasında hata oluştu.';
          this.statusBanner.set({ type: 'error', message: msg });
        }
      });
  }

  saveChannelPreset(): void {
    this.isSavingPreset.set(true);
    const payload: ChannelYoutubePreset = {
      channelName: this.channelName().trim() || 'Arayış',
      referenceSectionHeader: this.presetHeaders.referenceSectionHeader,
      chaptersSectionHeader: this.presetHeaders.chaptersSectionHeader,
      referenceLinks: this.presetLinks()
        .filter((l) => l.label.trim() && l.url.trim())
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
    };

    this.youtubeService.updateChannelPreset(payload).subscribe({
      next: (saved) => {
        this.isSavingPreset.set(false);
        this.channelName.set(saved.channelName);
        this.presetLinks.set(saved.referenceLinks.map((l) => ({ ...l })));
        this.showPresetEditor.set(false);
        this.statusBanner.set({
          type: 'success',
          message: 'Kanal adı ve referans bağlantıları varsayılan şablon olarak kaydedildi.'
        });
      },
      error: () => {
        this.isSavingPreset.set(false);
        this.statusBanner.set({
          type: 'error',
          message: 'Kanal şablonu kaydedilemedi.'
        });
      }
    });
  }

  addPresetLink(): void {
    this.presetLinks.update((list) => [...list, { label: '', url: '' }]);
  }

  removePresetLink(index: number): void {
    this.presetLinks.update((list) => list.filter((_, idx) => idx !== index));
  }

  copyToClipboard(): void {
    const text = this.editableText();
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2200);
    });
  }

  onChapterClick(ch: YoutubeChapterItem): void {
    if (!this.canSeekInEditor) return;
    this.seekToSourceTime.emit(ch.sourceTimeSec);
    this.close();
  }

  formatDuration(sec: number): string {
    const total = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0
      ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
      : `${m}:${s.toString().padStart(2, '0')}`;
  }

  private applyDescriptionData(desc: YoutubeDescriptionData): void {
    this.descriptionData.set(desc);
    this.editableText.set(desc.renderedText || '');
    if (desc.customInstruction) {
      this.customInstruction = desc.customInstruction;
    }
    if (desc.referenceLinks?.length) {
      this.presetLinks.set(desc.referenceLinks.map((l) => ({ ...l })));
    }
  }
}
