import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { RenderService } from '../../core/services/render.service';
import { SignalrService } from '../../core/services/signalr.service';
import { YoutubePackageService } from '../../core/services/youtube-package.service';
import { YoutubeDescriptionData } from '../../core/models/youtube-package.model';
import { RenderDurumu, RenderStatusDto } from '../../core/models/render.model';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { YoutubePackageModalComponent } from '../../shared/components/youtube-package-modal/youtube-package-modal.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { ProgressBarComponent } from '../../shared/components/progress-bar/progress-bar.component';

@Component({
  selector: 'app-render-result',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarComponent, YoutubePackageModalComponent, StatusBadgeComponent, ProgressBarComponent],
  template: `
    <app-navbar></app-navbar>

    <main class="max-w-4xl mx-auto px-6 py-12">
      <!-- Durum Başlığı -->
      <div class="text-center mb-8">
        <h1 class="text-3xl font-display font-extrabold text-white tracking-tight mb-2">Video Dışa Aktarma (Render)</h1>
        <p class="text-slate-400 text-sm">FFmpeg donanım hızlandırmalı motor ile kurgulanmış nihai videonuz hazırlanıyor.</p>
      </div>

      <!-- Render Devam Ediyor Durumu -->
      <div *ngIf="isRendering()" class="glass-panel rounded-2xl p-8 border border-brand-cyan/40 shadow-glow-md text-center space-y-6 animate-fade-in">
        <div class="w-16 h-16 rounded-2xl bg-brand-blue/10 border border-brand-blue/30 flex items-center justify-center mx-auto text-brand-cyan">
          <svg class="w-8 h-8 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>

        <div class="space-y-2">
          <h3 class="text-lg font-bold text-white">Videonuz İşleniyor...</h3>
          <p class="text-xs text-slate-300 font-medium">{{ currentStageMessage() }}</p>
        </div>

        <app-progress-bar [percentage]="renderPercentage()" label="Render İlerlemesi"></app-progress-bar>

        <!-- Canlı Segment Sayacı, Geçen Süre ve Tahmini Kalan Süre (ETA) -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-left">
          <div class="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-3">
            <div class="text-[11px] uppercase tracking-wider text-slate-400 mb-0.5">Geçen Süre</div>
            <div class="text-sm font-mono font-bold text-white">{{ formattedElapsed() }}</div>
          </div>

          <div class="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-3">
            <div class="text-[11px] uppercase tracking-wider text-slate-400 mb-0.5">Tahmini Kalan Süre</div>
            <div class="text-sm font-mono font-bold text-brand-cyan">{{ formattedEta() }}</div>
          </div>

          <div class="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-3">
            <div class="text-[11px] uppercase tracking-wider text-slate-400 mb-0.5">İşlenen Aşama / Parça</div>
            <div class="text-sm font-mono font-bold text-emerald-400">
              <ng-container *ngIf="totalSteps() > 0; else stageBadgeTpl">
                Segment {{ completedSteps() }} / {{ totalSteps() }}
              </ng-container>
              <ng-template #stageBadgeTpl>
                %{{ renderPercentage() }} tamamlandı
              </ng-template>
            </div>
          </div>
        </div>
      </div>

      <!-- Render Tamamlandı Durumu -->
      <div *ngIf="isCompleted()" class="space-y-6 animate-fade-in">
        <!-- Başarı Banner -->
        <div class="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              ✓
            </div>
            <div>
              <h4 class="text-sm font-bold text-white">Render Başarıyla Tamamlandı!</h4>
              <p class="text-xs text-slate-400">Videonuz indirilmeye ve paylaşılmaya hazır.</p>
            </div>
          </div>

          <a
            *ngIf="downloadUrl()"
            [href]="downloadUrl()"
            download="otoedit_render.mp4"
            target="_blank"
            class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-xs shadow-glow-sm hover:shadow-glow-md transition-all active:scale-95 flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Nihai Videoyu İndir
          </a>
        </div>

        <!-- Video Player Önizleme -->
        <div class="relative bg-black rounded-2xl overflow-hidden shadow-2xl border border-slate-800 flex items-center justify-center min-h-[380px] max-h-[540px]">
          <video
            *ngIf="downloadUrl()"
            [src]="downloadUrl()"
            class="w-full h-full object-contain max-h-[520px]"
            controls
            autoplay>
          </video>
        </div>

        <!-- YouTube Yayın Paketi Kartı (Açıklama, Etiketler & Kesim Sonrası Bölümler) -->
        <div class="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-600 via-amber-500 to-purple-600 text-white flex items-center justify-center text-base">
                📦
              </span>
              <div>
                <h4 class="text-sm font-extrabold text-white">YouTube Açıklaması, Etiketler & Bölümler</h4>
                <p class="text-xs text-slate-400">
                  <ng-container *ngIf="youtubeDescription() as desc; else noDescSub">
                    {{ desc.charCount }} / 5.000 karakter • {{ desc.chapters.length || 0 }} kesim sonrası bölüm hazır
                  </ng-container>
                  <ng-template #noDescSub>
                    Videonuza özel (&lt;= 5.000 karakter) SEO açıklaması ve 0:00 başlangıçlı bölüm dakikalarını üretin.
                  </ng-template>
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                *ngIf="youtubeDescription()?.renderedText"
                type="button"
                (click)="copyYoutubeDescription()"
                class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <span>{{ copiedDesc() ? '✓' : '📋' }}</span>
                <span [ngClass]="copiedDesc() ? 'text-emerald-400' : ''">{{ copiedDesc() ? 'Kopyalandı!' : 'Açıklamayı Kopyala' }}</span>
              </button>

              <button
                type="button"
                (click)="openYoutubeStudio('description')"
                class="px-4 py-2 rounded-xl bg-gradient-to-r from-brand-cyan to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer flex items-center gap-1.5">
                <span>📝</span>
                <span>{{ youtubeDescription()?.renderedText ? 'Açıklamayı Düzenle' : 'Açıklama Üret' }}</span>
              </button>

              <button
                type="button"
                (click)="openYoutubeStudio('cover')"
                class="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-rose-500 hover:from-purple-400 hover:to-rose-400 text-white font-extrabold text-xs shadow-sm cursor-pointer flex items-center gap-1.5">
                <span>🎨</span>
                <span>Kapak (Thumbnail) Tasarla</span>
              </button>
            </div>
          </div>

          <pre
            *ngIf="youtubeDescription()?.renderedText as txt"
            class="max-h-56 overflow-y-auto p-3.5 rounded-xl bg-dark-950 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">{{ txt }}</pre>
        </div>

        <!-- Eylemler -->
        <div class="flex items-center justify-between pt-4">
          <a [routerLink]="['/project', projectId, 'editor']" class="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors">
            ← Editöre Geri Dön
          </a>

          <a [routerLink]="['/']" class="text-xs text-brand-cyan hover:underline">
            Tüm Projelerime Git →
          </a>
        </div>
      </div>

      <!-- Hata Durumu -->
      <div *ngIf="isFailed()" class="glass-panel rounded-2xl p-8 border border-rose-500/40 text-center space-y-4">
        <div class="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400 text-2xl font-bold">
          ✕
        </div>
        <h3 class="text-lg font-bold text-white">Render Sırasında Hata Oluştu</h3>
        <p class="text-xs text-rose-300 max-w-md mx-auto">{{ renderStatus()?.hataMesaji || 'Bilinmeyen bir hata nedeniyle işlem tamamlanamadı.' }}</p>
        <button (click)="retryRender()" class="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold">
          Yeniden Dene
        </button>
      </div>

      <app-youtube-package-modal
        [isOpen]="showYoutubeModal()"
        [projectId]="projectId"
        [initialTab]="youtubeModalTab()"
        [canSeekInEditor]="false"
        (closed)="showYoutubeModal.set(false)"
        (descriptionUpdated)="youtubeDescription.set($event)">
      </app-youtube-package-modal>
    </main>
  `
})
export class RenderResultComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private renderService = inject(RenderService);
  private signalr = inject(SignalrService);
  private youtubePackageService = inject(YoutubePackageService);

  projectId = '';
  renderJobId = '';

  readonly showYoutubeModal = signal(false);
  readonly youtubeModalTab = signal<'description' | 'cover'>('description');
  readonly youtubeDescription = signal<YoutubeDescriptionData | null>(null);
  readonly copiedDesc = signal(false);

  openYoutubeStudio(tab: 'description' | 'cover'): void {
    this.youtubeModalTab.set(tab);
    this.showYoutubeModal.set(true);
  }

  readonly renderStatus = signal<RenderStatusDto | null>(null);
  readonly renderPercentage = signal<number>(5);
  readonly currentStageMessage = signal<string>('Render kuyruğuna alındı, işlem başlatılıyor...');
  readonly completedSteps = signal<number>(0);
  readonly totalSteps = signal<number>(0);
  readonly remainingSeconds = signal<number | null>(null);
  readonly elapsedSeconds = signal<number>(0);
  readonly downloadUrl = signal<string>('');

  readonly formattedElapsed = computed(() => this.formatDuration(this.elapsedSeconds()));
  readonly formattedEta = computed(() => {
    const eta = this.remainingSeconds();
    if (eta === null || eta === undefined || eta <= 0) {
      return this.renderPercentage() >= 96 ? 'Sonlandırılıyor...' : 'Hesaplanıyor...';
    }
    return `~${this.formatDuration(eta)}`;
  });

  private sub = new Subscription();
  private pollTimer: any = null;
  private clockTimer: any = null;
  private startedAtMs = Date.now();

  ngOnInit(): void {
    this.projectId = this.route.snapshot.paramMap.get('id') || '';
    this.renderJobId = this.route.snapshot.paramMap.get('renderJobId') || '';

    if (this.projectId && this.renderJobId) {
      this.checkStatus();
      this.setupSignalR();
      this.startPolling();
      this.startClockTicker();
    }
  }

  ngOnDestroy(): void {
    if (this.projectId) {
      this.signalr.leaveProjectGroup(this.projectId);
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
    }
    this.sub.unsubscribe();
  }

  private startClockTicker(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.clockTimer = setInterval(() => {
      if (!this.isRendering()) return;
      const elapsed = Math.max(0, Math.floor((Date.now() - this.startedAtMs) / 1000));
      this.elapsedSeconds.set(elapsed);
      const curEta = this.remainingSeconds();
      if (curEta !== null && curEta > 1) {
        this.remainingSeconds.set(curEta - 1);
      }
    }, 1000);
  }

  private startPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      const s = this.renderStatus()?.durum;
      if (s === RenderDurumu.Tamamlandi || s === RenderDurumu.Hata) {
        clearInterval(this.pollTimer);
        return;
      }
      this.checkStatus();
    }, 3000);
  }

  private applyLiveTelemetry(
    yuzde?: number,
    mesaj?: string,
    kalanSaniye?: number,
    tamamlananAdim?: number,
    toplamAdim?: number
  ): void {
    if (typeof yuzde === 'number' && yuzde > this.renderPercentage()) {
      this.renderPercentage.set(Math.min(100, Math.max(0, Math.round(yuzde))));
    }
    if (mesaj && mesaj.trim().length > 0) {
      this.currentStageMessage.set(mesaj.trim());
    }
    if (typeof kalanSaniye === 'number' && kalanSaniye >= 0) {
      this.remainingSeconds.set(Math.round(kalanSaniye));
    }
    if (typeof tamamlananAdim === 'number' && tamamlananAdim >= 0) {
      this.completedSteps.set(tamamlananAdim);
    }
    if (typeof toplamAdim === 'number' && toplamAdim > 0) {
      this.totalSteps.set(toplamAdim);
    }
  }

  private checkStatus(): void {
    this.renderService.getRenderStatus(this.projectId, this.renderJobId).subscribe({
      next: (status) => {
        this.renderStatus.set(status);
        if (status.baslangicZamani) {
          const parsedStart = Date.parse(status.baslangicZamani);
          if (!Number.isNaN(parsedStart) && parsedStart > 0) {
            this.startedAtMs = parsedStart;
            this.elapsedSeconds.set(Math.max(0, Math.floor((Date.now() - parsedStart) / 1000)));
          }
        }
        this.applyLiveTelemetry(
          status.yuzde,
          status.asamaMesaji,
          status.kalanSaniye,
          status.tamamlananAdim,
          status.toplamAdim
        );
        if (status.durum === RenderDurumu.Tamamlandi) {
          this.renderPercentage.set(100);
          this.remainingSeconds.set(0);
          if (this.pollTimer) clearInterval(this.pollTimer);
          this.fetchDownloadUrl();
        }
      },
      error: (err) => console.error('Render durumu okunamadı:', err)
    });
  }

  private fetchDownloadUrl(): void {
    this.renderService.getDownloadUrl(this.projectId, this.renderJobId).subscribe({
      next: (res) => this.downloadUrl.set(res.downloadUrl),
      error: (err) => console.error('İndirme bağlantısı alınamadı:', err)
    });

    this.youtubePackageService.getPackage(this.projectId).subscribe({
      next: (pkg) => {
        if (pkg?.description) {
          this.youtubeDescription.set(pkg.description);
        }
      },
      error: () => {}
    });
  }

  copyYoutubeDescription(): void {
    const txt = this.youtubeDescription()?.renderedText;
    if (!txt) return;
    navigator.clipboard.writeText(txt).then(() => {
      this.copiedDesc.set(true);
      setTimeout(() => this.copiedDesc.set(false), 2000);
    });
  }

  private setupSignalR(): void {
    this.signalr.joinProjectGroup(this.projectId);

    // Canlı render tamamlanma bildirimi
    this.sub.add(
      this.signalr.renderCompleted$
        .pipe(filter(e => e.renderJobId === this.renderJobId))
        .subscribe(() => {
          this.renderPercentage.set(100);
          this.remainingSeconds.set(0);
          this.checkStatus();
        })
    );

    // Canlı ilerleme (progress) bildirimi
    this.sub.add(
      this.signalr.renderProgress$
        .pipe(filter(e => !e.renderJobId || e.renderJobId === this.renderJobId))
        .subscribe((prog) => {
          this.applyLiveTelemetry(
            prog.yuzde,
            prog.mesaj,
            prog.kalanSaniye,
            prog.tamamlananAdim,
            prog.toplamAdim
          );
        })
    );

    // Hata bildirimi
    this.sub.add(
      this.signalr.pipelineError$
        .pipe(filter(e => e.projectId === this.projectId))
        .subscribe(() => {
          this.checkStatus();
        })
    );
  }

  private formatDuration(totalSec: number): string {
    const s = Math.max(0, Math.floor(totalSec));
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hours > 0) {
      return `${hours} sa ${mins.toString().padStart(2, '0')} dk`;
    }
    if (mins > 0) {
      return `${mins} dk ${secs.toString().padStart(2, '0')} sn`;
    }
    return `${secs} sn`;
  }

  isRendering(): boolean {
    const s = this.renderStatus()?.durum;
    return !s || s === RenderDurumu.Kuyrukta || s === RenderDurumu.RenderEdiliyor;
  }

  isCompleted(): boolean {
    return this.renderStatus()?.durum === RenderDurumu.Tamamlandi;
  }

  isFailed(): boolean {
    return this.renderStatus()?.durum === RenderDurumu.Hata;
  }

  retryRender(): void {
    this.renderService.requestRender(this.projectId).subscribe({
      next: (res) => {
        this.renderJobId = res.renderJobId;
        this.startedAtMs = Date.now();
        this.renderStatus.set(res);
        this.renderPercentage.set(5);
        this.currentStageMessage.set('Render kuyruğuna alındı, işlem başlatılıyor...');
        this.completedSteps.set(0);
        this.totalSteps.set(0);
        this.remainingSeconds.set(null);
        this.elapsedSeconds.set(0);
        this.startPolling();
        this.startClockTicker();
      }
    });
  }
}
