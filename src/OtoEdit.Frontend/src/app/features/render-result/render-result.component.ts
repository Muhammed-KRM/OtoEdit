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
import { NleIconComponent } from '../editor/components/nle-icon.component';

@Component({
  selector: 'app-render-result',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarComponent, YoutubePackageModalComponent, StatusBadgeComponent, ProgressBarComponent, NleIconComponent],
  template: `
    <app-navbar></app-navbar>

    <main class="max-w-5xl mx-auto px-5 py-6 space-y-4">
      <!-- Üst Başlık & Geri Dönüş -->
      <div class="bg-[#171717] border border-[#2B2B2B] rounded-[2px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-base font-semibold text-white tracking-tight">Video Dışa Aktarma (Render)</h1>
          <p class="text-[11px] text-[#8E8E8E] mt-0.5">FFmpeg donanım hızlandırmalı motor ile kurgulanmış nihai video çıktısı.</p>
        </div>
        <div class="flex items-center gap-2">
          <a [routerLink]="['/project', projectId, 'editor']" class="h-7 px-2.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#CCCCCC] hover:text-white text-[11px] inline-flex items-center gap-1 transition-colors">
            <app-nle-icon name="arrow-left" [size]="11" />
            <span>Editöre Dön</span>
          </a>
          <a [routerLink]="['/']" class="h-7 px-2.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#CCCCCC] hover:text-white text-[11px] inline-flex items-center transition-colors">
            Projeler
          </a>
        </div>
      </div>

      <!-- Render Devam Ediyor -->
      <div *ngIf="isRendering()" class="bg-[#1D1D1D] rounded-[2px] p-5 border border-[#4A88E5]/60 space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-[2px] bg-[#262626] border border-[#333333] flex items-center justify-center text-[#4A88E5] shrink-0">
            <app-nle-icon name="film" [size]="16" />
          </div>
          <div>
            <h3 class="text-sm font-semibold text-white">Videonuz İşleniyor...</h3>
            <p class="text-[11px] text-[#8E8E8E]">{{ currentStageMessage() }}</p>
          </div>
        </div>

        <app-progress-bar [percentage]="renderPercentage()" label="Render İlerlemesi"></app-progress-bar>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div class="rounded-[2px] bg-[#141414] border border-[#2C2C2C] px-3 py-2.5">
            <div class="text-[10px] uppercase tracking-wider text-[#7A7A7A] mb-0.5">Geçen Süre</div>
            <div class="text-xs nle-timecode font-medium text-white">{{ formattedElapsed() }}</div>
          </div>

          <div class="rounded-[2px] bg-[#141414] border border-[#2C2C2C] px-3 py-2.5">
            <div class="text-[10px] uppercase tracking-wider text-[#7A7A7A] mb-0.5">Tahmini Kalan Süre</div>
            <div class="text-xs nle-timecode font-medium text-[#4A88E5]">{{ formattedEta() }}</div>
          </div>

          <div class="rounded-[2px] bg-[#141414] border border-[#2C2C2C] px-3 py-2.5">
            <div class="text-[10px] uppercase tracking-wider text-[#7A7A7A] mb-0.5">İşlenen Aşama</div>
            <div class="text-xs nle-timecode font-medium text-[#9ED4A5]">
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

      <!-- Render Tamamlandı -->
      <div *ngIf="isCompleted()" class="space-y-4">
        <div class="p-3.5 rounded-[2px] bg-[#1D1D1D] border border-[#3D6E44] flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-[2px] bg-[#2E5233]/60 border border-[#3D6E44] text-[#9ED4A5] flex items-center justify-center">
              <app-nle-icon name="check" [size]="14" />
            </div>
            <div>
              <h4 class="text-xs font-semibold text-white">Render Başarıyla Tamamlandı</h4>
              <p class="text-[11px] text-[#8E8E8E]">Videonuz indirilmeye ve yayınlanmaya hazır.</p>
            </div>
          </div>

          <a
            *ngIf="downloadUrl()"
            [href]="downloadUrl()"
            download="otoedit_render.mp4"
            target="_blank"
            class="px-4 py-2 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs transition-colors flex items-center gap-1.5">
            <app-nle-icon name="download" [size]="12" />
            <span>Nihai Videoyu İndir</span>
          </a>
        </div>

        <!-- Video Player Önizleme -->
        <div class="relative bg-black rounded-[2px] overflow-hidden border border-[#2C2C2C] flex items-center justify-center min-h-[360px] max-h-[520px]">
          <video
            *ngIf="downloadUrl()"
            [src]="downloadUrl()"
            class="w-full h-full object-contain max-h-[520px]"
            controls
            autoplay>
          </video>
        </div>

        <!-- YouTube Yayın Paketi Kartı -->
        <div class="p-4 rounded-[2px] bg-[#1D1D1D] border border-[#2C2C2C] space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-[2px] bg-[#262626] border border-[#333333] text-[#4A88E5] flex items-center justify-center">
                <app-nle-icon name="youtube" [size]="14" />
              </div>
              <div>
                <h4 class="text-xs font-semibold text-white">YouTube Açıklaması, Etiketler &amp; Bölümler</h4>
                <p class="text-[11px] text-[#8E8E8E]">
                  <ng-container *ngIf="youtubeDescription() as desc; else noDescSub">
                    {{ desc.charCount }} / 5.000 karakter · {{ desc.chapters.length || 0 }} kesim sonrası bölüm hazır
                  </ng-container>
                  <ng-template #noDescSub>
                    Videonuza özel SEO açıklaması, etiketler ve 0:00 başlangıçlı bölüm dakikalarını üretin.
                  </ng-template>
                </p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                *ngIf="youtubeDescription()?.renderedText"
                type="button"
                (click)="copyYoutubeDescription()"
                class="px-3 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] text-[#DCDCDC] border border-[#333333] text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                <app-nle-icon [name]="copiedDesc() ? 'check' : 'copy'" [size]="11" [class.text-[#9ED4A5]]="copiedDesc()" />
                <span>{{ copiedDesc() ? 'Kopyalandı' : 'Kopyala' }}</span>
              </button>

              <button
                type="button"
                (click)="openYoutubeStudio('description')"
                class="px-3 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-white text-xs font-medium cursor-pointer flex items-center gap-1.5">
                <app-nle-icon name="file-text" [size]="11" class="text-[#4A88E5]" />
                <span>{{ youtubeDescription()?.renderedText ? 'Açıklamayı Düzenle' : 'Açıklama Üret' }}</span>
              </button>

              <button
                type="button"
                (click)="openYoutubeStudio('cover')"
                class="px-3.5 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-xs font-medium cursor-pointer flex items-center gap-1.5 transition-colors">
                <app-nle-icon name="wand" [size]="11" />
                <span>Kapak (Thumbnail) Tasarla</span>
              </button>
            </div>
          </div>

          <pre
            *ngIf="youtubeDescription()?.renderedText as txt"
            class="max-h-52 overflow-y-auto p-3 rounded-[2px] bg-[#141414] border border-[#2C2C2C] text-[11px] text-[#DCDCDC] whitespace-pre-wrap font-sans leading-relaxed">{{ txt }}</pre>
        </div>
      </div>

      <!-- Hata Durumu -->
      <div *ngIf="isFailed()" class="bg-[#1D1D1D] rounded-[2px] p-6 border border-[#5C343A] text-center space-y-3">
        <div class="w-10 h-10 rounded-[2px] bg-[#3A2226] border border-[#5C343A] flex items-center justify-center mx-auto text-[#E6A1A8]">
          <app-nle-icon name="x" [size]="16" />
        </div>
        <h3 class="text-sm font-semibold text-white">Render Sırasında Hata Oluştu</h3>
        <p class="text-xs text-[#E6A1A8] max-w-md mx-auto">{{ renderStatus()?.hataMesaji || 'Bilinmeyen bir hata nedeniyle işlem tamamlanamadı.' }}</p>
        <button (click)="retryRender()" class="px-4 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-white text-xs font-medium cursor-pointer">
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
