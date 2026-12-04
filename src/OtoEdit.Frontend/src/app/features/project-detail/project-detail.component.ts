import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter, lastValueFrom, Subscription } from 'rxjs';
import { HttpEventType } from '@angular/common/http';

export interface StagedVideoPart {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  thumbnailUrl: string | null;
  uploadProgress: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  partKey?: string;
  errorMessage?: string;
}
import { ProjectService } from '../../core/services/project.service';
import { VideoService } from '../../core/services/video.service';
import { TemplateService } from '../../core/services/template.service';
import { SignalrService } from '../../core/services/signalr.service';
import { SettingsService } from '../../core/services/settings.service';
import { EdlService } from '../../core/services/edl.service';
import { ProjectDetailDto, ProjectDurumu, VideoFormati } from '../../core/models/project.model';
import { TemplateDto } from '../../core/models/template.model';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { ProgressBarComponent } from '../../shared/components/progress-bar/progress-bar.component';
import { NleIconComponent } from '../editor/components/nle-icon.component';

@Component({
  selector: 'app-project-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, NavbarComponent, StatusBadgeComponent, ProgressBarComponent, NleIconComponent],
  template: `
    <app-navbar [projectTitle]="project()?.ad"></app-navbar>

    <main class="max-w-7xl mx-auto px-5 py-5 space-y-4" *ngIf="project()">
      <!-- Üst Proje Başlık & Hızlı Aksiyon Şeridi -->
      <div class="bg-[#171717] border border-[#2B2B2B] rounded-[2px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-2.5">
            <a
              routerLink="/"
              class="h-6 px-2 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#CCCCCC] hover:text-white text-[11px] inline-flex items-center gap-1 transition-colors">
              <app-nle-icon name="arrow-left" [size]="11" />
              <span>Projeler</span>
            </a>
            <h1 class="text-base font-semibold text-white tracking-tight truncate">{{ project()?.ad }}</h1>
            <app-status-badge [status]="project()!.durum"></app-status-badge>
            <span class="px-1.5 py-0.5 rounded-[2px] text-[10px] nle-timecode bg-[#262626] text-[#B8B8B8] border border-[#333333]">
              {{ project()?.videoFormati === VideoFormati.Dikey_9_16 ? '9:16 Dikey' : (project()?.videoFormati === VideoFormati.Kare_1_1 ? '1:1 Kare' : '16:9 Yatay') }}
            </span>
          </div>
          <p *ngIf="project()?.aciklama?.trim()" class="text-[#8E8E8E] text-[11px] truncate">{{ project()?.aciklama }}</p>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <a
            *ngIf="project()?.hasRenderOutput && project()?.sonRender?.id"
            [routerLink]="['/project', project()!.id, 'render', project()!.sonRender.id]"
            class="h-8 px-3 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#CCCCCC] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors">
            <app-nle-icon name="download" [size]="12" />
            <span>Son Render</span>
          </a>

          <button
            *ngIf="canGoToEditor()"
            type="button"
            (click)="goToEditor()"
            class="h-8 px-4 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors">
            <app-nle-icon name="sliders" [size]="12" />
            <span>Editör &amp; Timeline'a Git</span>
            <app-nle-icon name="arrow-right" [size]="12" />
          </button>
        </div>
      </div>

      <!-- Canlı Analiz İlerleme Bandı (SignalR) -->
      <div *ngIf="isAnalyzing()" class="p-4 rounded-[2px] bg-[#1D1D1D] border border-[#4A88E5]/60 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-xs font-semibold text-white flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-[#4A88E5] animate-ping"></span>
              <span>Yapay Zeka Video Analiz Hattı Çalışıyor</span>
            </h3>
            <p class="text-[11px] text-[#8E8E8E] mt-0.5">
              Seçtiğiniz akıllı kurgu adımları aktif modelle yürütülüyor.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#141414] border border-[#333333] text-[#4A88E5] nle-timecode text-[11px]">
              <span>{{ formatElapsedTime(aiElapsedSeconds()) }}</span>
            </div>

            <button
              type="button"
              [disabled]="fallbackRequested()"
              (click)="requestFallbackToRules()"
              title="Yapay zeka yanıtını beklemek istemiyorsanız dahili hızlı kural motoruna geçebilirsiniz"
              class="text-[11px] px-2.5 py-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] disabled:opacity-50 text-[#E8C170] border border-[#5E4B28] font-medium transition-colors flex items-center gap-1.5 cursor-pointer">
              <app-nle-icon name="zap" [size]="11" />
              <span>{{ fallbackRequested() ? 'Kural Motoruna Geçiliyor...' : 'Hızlı Kural Motoruna Geç' }}</span>
            </button>

            <button
              type="button"
              (click)="goToEditor()"
              class="text-[11px] px-2.5 py-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] text-[#CCCCCC] hover:text-white border border-[#333333] font-medium cursor-pointer transition-colors">
              Editöre Geç →
            </button>
          </div>
        </div>

        <app-progress-bar
          [percentage]="analysisPercentage()"
          [label]="analysisStageMessage()">
        </app-progress-bar>
      </div>

      <!-- Otonom Kurgu Senaryosu Onay & Revizyon Paneli -->
      <div *ngIf="masterScript() && (showScenarioPanel() || project()?.durum === ProjectDurumu.SenaryoOnayiBekliyor || masterScript()?.requires_user_approval)" class="p-4 rounded-[2px] bg-[#1D1D1D] border border-[#5E4B28] space-y-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#2B2B2B] pb-3">
          <div>
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-[2px] text-[10px] font-medium bg-[#3D311A] text-[#E8C170] border border-[#5E4B28]">
                Kurgu Senaryosu ({{ masterScript()?.iteration_count || 1 }} Tur AI Denetimi)
              </span>
              <span class="text-[11px] text-[#8E8E8E]">
                Tema: <strong class="text-[#DCDCDC]">{{ masterScript()?.theme_display_name || masterScript()?.theme_profile_id }}</strong>
              </span>
            </div>
            <h3 class="text-sm font-semibold text-white mt-1.5">
              Kurgu Senaryosunu Uygula veya Revize Et
            </h3>
            <p class="text-[11px] text-[#E8C170] mt-1" *ngIf="masterScript()?.last_critic_message">
              <strong>Başeditör AI Notu:</strong> {{ masterScript()?.last_critic_message }}
            </p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              [disabled]="isScenarioBusy()"
              (click)="approveScenarioAndOpenEditor()"
              class="px-3.5 py-2 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] disabled:opacity-50 text-white font-medium text-xs cursor-pointer transition-colors flex items-center gap-1.5">
              <app-nle-icon name="check" [size]="12" />
              <span>Senaryoyu Onayla &amp; Editöre Geç</span>
            </button>
          </div>
        </div>

        <div class="space-y-2.5 max-h-80 overflow-y-auto pr-1">
          <ng-container *ngFor="let sc of masterScript()?.scenes; let last = last">
            <div class="p-3 rounded-[2px] bg-[#141414] border border-[#2C2C2C] space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#1E3557] text-[#8AB8F5] text-[10px] nle-timecode border border-[#2E4F80]">
                    Parça #{{ sc.scene_id }} ({{ sc.start_sec }}s - {{ sc.end_sec }}s)
                  </span>
                  <span class="text-xs font-medium text-white">{{ sc.title_tr }}</span>
                </div>
                <span class="text-[10px] px-1.5 py-0.5 rounded-[2px] bg-[#242424] text-[#9E9E9E] nle-timecode border border-[#303030]">
                  {{ sc.narrative_role }}
                </span>
              </div>

              <p class="text-[11px] text-[#B8B8B8] italic leading-relaxed bg-[#191919] p-2 rounded-[2px] border border-[#262626]">
                "{{ sc.transcript_text }}"
              </p>

              <div class="flex flex-wrap gap-1.5 pt-0.5" *ngIf="sc.items?.length; else emptySceneItems">
                <div *ngFor="let it of sc.items" class="px-2 py-1 rounded-[2px] bg-[#191919] border border-[#2E2E2E] text-[11px] flex items-center gap-2">
                  <span class="px-1 py-0.2 rounded-[2px] text-[9px] font-medium bg-[#342A4A] text-[#C5B3E6] border border-[#4E3F70]">
                    {{ it.action_type }}
                  </span>
                  <span class="font-medium text-white">{{ it.text_primary }}</span>
                  <span *ngIf="it.text_secondary" class="text-[#8E8E8E]">({{ it.text_secondary }})</span>
                  <span class="text-[10px] text-[#7A7A7A] nle-timecode">{{ it.start_sec }}s-{{ it.end_sec }}s</span>
                </div>
              </div>
              <ng-template #emptySceneItems>
                <p class="text-[10px] text-[#6E6E6E]">Bu parçada ek görsel/yazı katmanı bulunmuyor.</p>
              </ng-template>
            </div>

            <div *ngIf="sc.transition_after || !last" class="flex items-center justify-center gap-2 py-0.5">
              <div class="h-px bg-[#2C2C2C] flex-1"></div>
              <span class="px-2.5 py-0.5 rounded-[2px] bg-[#242424] border border-[#333333] text-[#E8C170] text-[10px] nle-timecode">
                GEÇİŞ {{ sc.transition_after?.timestamp ? ('@ ' + sc.transition_after.timestamp + 's') : '' }} · {{ sc.transition_after?.reason || 'Konu Geçişi' }}
              </span>
              <div class="h-px bg-[#2C2C2C] flex-1"></div>
            </div>
          </ng-container>
        </div>

        <div class="pt-3 border-t border-[#2B2B2B] space-y-1.5">
          <label class="block text-[11px] font-medium text-[#CCCCCC]">
            Senaryoda Değişiklik / Revize İste (Örn: "2. parçaya başlık ekle, ilk yazıyı kaldır")
          </label>
          <div class="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              [(ngModel)]="scenarioFeedbackText"
              (keydown.enter)="submitScenarioRevision()"
              placeholder="Revizyon talebinizi yazın..."
              class="flex-1 px-3 py-1.5 rounded-[2px] bg-[#141414] border border-[#333333] text-xs text-white placeholder-[#6E6E6E] focus:outline-none focus:border-[#4A88E5]" />
            <button
              type="button"
              [disabled]="isScenarioBusy() || !scenarioFeedbackText.trim()"
              (click)="submitScenarioRevision()"
              class="px-3.5 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#3A3A3A] disabled:opacity-50 text-white font-medium text-xs cursor-pointer transition-colors shrink-0">
              {{ isScenarioBusy() ? 'Revize Ediliyor...' : 'Senaryoyu Revize Et' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Analiz Hatası Banner -->
      <div *ngIf="!isAnalyzing() && (analysisError() || project()?.durum === ProjectDurumu.Hata)" class="p-4 rounded-[2px] bg-[#3A2226]/45 border border-[#5C343A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="space-y-0.5">
          <h3 class="text-xs font-semibold text-[#E6A1A8]">Analiz Sırasında Bir Sorun Oluştu</h3>
          <p class="text-[11px] text-[#DCDCDC]/85">
            {{ analysisError() || 'Video analizi tamamlanırken işlem hatası meydana geldi. Yeniden kurgulayabilir veya doğrudan editöre geçebilirsiniz.' }}
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            *ngIf="project()?.hasVideo && !isDirectEditorMode()"
            type="button"
            (click)="triggerReanalyzeWithSelectedFlags()"
            class="text-[11px] px-3 py-1.5 rounded-[2px] bg-[#8C333C] hover:bg-[#A63E48] text-white font-medium cursor-pointer transition-colors">
            Seçili Ayarlarla Yeniden Dene
          </button>
          <button
            *ngIf="canGoToEditor()"
            type="button"
            (click)="goToEditor()"
            class="text-[11px] px-3 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] text-white border border-[#333333] font-medium cursor-pointer transition-colors">
            Editöre Geç →
          </button>
        </div>
      </div>

      <!-- Ana 2 Sütunlu Çalışma Alanı -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

        <!-- SOL SÜTUN (8/12): 1. Kaynak Video Durumu / Yükleme + 2. Kurgu Senaryosu & Görevler -->
        <div class="lg:col-span-8 space-y-4">

          <!-- 1. KAYNAK VİDEO DURUMU / YÜKLEME PANELİ (En Üstte — Hemen Görünür) -->
          <div class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
            <div class="h-9 px-3.5 bg-[#171717] border-b border-[#2B2B2B] flex items-center justify-between">
              <div class="flex items-center gap-2">
                <app-nle-icon name="upload" [size]="12" class="text-[#4A88E5]" />
                <h2 class="text-xs font-semibold text-white uppercase tracking-wider">Kaynak Video</h2>
              </div>
              <span *ngIf="project()?.hasVideo" class="text-[10px] text-[#9ED4A5] nle-timecode">Medya Hazır</span>
            </div>

            <div class="p-3.5">
              <!-- Video Yüklü İse Kompakt Durum Şeridi -->
              <div *ngIf="project()?.hasVideo && !uploading() && stagedFiles().length === 0" class="p-3 rounded-[2px] bg-[#141414] border border-[#2C2C2C] flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <div class="w-8 h-8 rounded-[2px] bg-[#2E5233]/50 border border-[#3D6E44] flex items-center justify-center text-[#9ED4A5] shrink-0">
                    <app-nle-icon name="check" [size]="14" />
                  </div>
                  <div>
                    <h4 class="text-xs font-semibold text-white">Video Yüklendi ve Kurguya Hazır</h4>
                    <p class="text-[11px] text-[#8E8E8E]">Doğrudan editöre geçebilir veya aşağıdaki AI ayarlarıyla yeniden analiz başlatabilirsiniz.</p>
                  </div>
                </div>

                <div class="flex items-center gap-2">
                  <button
                    *ngIf="!isDirectEditorMode()"
                    type="button"
                    (click)="triggerReanalyzeWithSelectedFlags()"
                    class="px-3 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#3A3A3A] text-[#DCDCDC] hover:text-white text-[11px] font-medium cursor-pointer transition-colors flex items-center gap-1.5">
                    <app-nle-icon name="sparkles" [size]="11" class="text-[#4A88E5]" />
                    <span>Seçili Ayarlarla Yeniden Kurgula</span>
                  </button>
                  <button
                    type="button"
                    (click)="reUpload(replaceFileInput)"
                    class="px-3 py-1.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#9E9E9E] hover:text-white text-[11px] cursor-pointer transition-colors">
                    Videoyu Değiştir / Çoklu Yükle
                  </button>
                </div>
                <input type="file" #replaceFileInput multiple (change)="onFileSelected($event)" accept="video/mp4,video/quicktime,video/x-matroska,video/webm" class="hidden" />
              </div>

              <!-- Yükleme Alanı & Çoklu Sıralama Kuyruğu -->
              <ng-container *ngIf="(!project()?.hasVideo || stagedFiles().length > 0) && !uploading()">
                <input type="file" #fileInput multiple (change)="onFileSelected($event)" accept="video/mp4,video/quicktime,video/x-matroska,video/webm" class="hidden" />

                <div
                  *ngIf="stagedFiles().length === 0"
                  (dragover)="onDragOver($event)"
                  (dragleave)="onDragLeave($event)"
                  (drop)="onFileDrop($event)"
                  (click)="fileInput.click()"
                  [ngClass]="isDragging ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#383838] hover:border-[#4A88E5] bg-[#141414]'"
                  class="border border-dashed rounded-[2px] p-8 text-center cursor-pointer transition-colors">
                  <div class="w-11 h-11 rounded-[2px] bg-[#242424] border border-[#333333] flex items-center justify-center mx-auto mb-3 text-[#4A88E5]">
                    <app-nle-icon name="upload" [size]="18" />
                  </div>
                  <h3 class="text-xs font-semibold text-white mb-1">
                    {{ isDirectEditorMode() ? 'Tek veya Çoklu Videoyu Bırakın → Birleştir &amp; Editörde Aç' : 'Tek veya Çoklu Video Parçalarını Buraya Sürükleyin' }}
                  </h3>
                  <p class="text-[11px] text-[#7A7A7A] mb-3.5">MP4, MOV, WEBM, MKV · Çoklu parça seçip sıralayabilirsiniz (Azami 50 GB)</p>
                  <button
                    type="button"
                    (click)="$event.stopPropagation(); fileInput.click()"
                    class="px-4 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs cursor-pointer transition-colors">
                    Video Dosyası Seç
                  </button>
                </div>

                <div *ngIf="stagedFiles().length > 0"
                     (dragover)="onDragOver($event)"
                     (dragleave)="onDragLeave($event)"
                     (drop)="onFileDrop($event)"
                     class="space-y-2.5 rounded-[2px] p-3 bg-[#141414] border border-[#2C2C2C]">
                  <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#262626]">
                    <div class="flex items-center gap-2 text-[11px]">
                      <span class="px-2 py-0.5 rounded-[2px] bg-[#1E3557] text-[#8AB8F5] font-medium border border-[#2E4F80]">
                        {{ stagedFiles().length }} Parça Seçildi
                      </span>
                      <span class="text-[#CCCCCC] nle-timecode" *ngIf="totalStagedDurationSec() > 0">
                        {{ formatDurationReadable(totalStagedDurationSec()) }}
                      </span>
                      <span class="text-[#8E8E8E] nle-timecode">
                        {{ formatBytes(totalStagedSizeBytes()) }}
                      </span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button type="button" (click)="fileInput.click()" class="px-2.5 py-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] text-[#DCDCDC] text-[10px] font-medium border border-[#333333] cursor-pointer">
                        + Parça Ekle
                      </button>
                      <button type="button" (click)="clearStagedFiles()" class="px-2.5 py-1 rounded-[2px] bg-[#3A2226] hover:bg-[#4E2D32] text-[#E6A1A8] text-[10px] font-medium border border-[#5C343A] cursor-pointer">
                        Temizle
                      </button>
                    </div>
                  </div>

                  <div class="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    <div *ngFor="let part of stagedFiles(); let i = index"
                         draggable="true"
                         (dragstart)="onPartDragStart(i)"
                         (dragover)="onPartDragOver($event, i)"
                         (drop)="onPartDrop($event, i)"
                         (dragend)="dragPartIndex = null"
                         [ngClass]="part.status === 'error' ? 'border-[#5C343A] bg-[#3A2226]/30' : 'border-[#2C2C2C] bg-[#191919] hover:border-[#4A88E5]'"
                         class="flex items-center gap-2.5 p-2 rounded-[2px] border transition-colors cursor-grab active:cursor-grabbing">
                      <div class="w-5 h-5 rounded-[2px] bg-[#262626] border border-[#333333] text-[#4A88E5] text-[10px] nle-timecode flex items-center justify-center shrink-0">
                        {{ i + 1 }}
                      </div>
                      <div class="w-16 h-10 rounded-[1px] bg-black overflow-hidden shrink-0 border border-[#2C2C2C] flex items-center justify-center">
                        <img *ngIf="part.thumbnailUrl" [src]="part.thumbnailUrl" [alt]="part.name" class="w-full h-full object-cover" />
                        <app-nle-icon *ngIf="!part.thumbnailUrl" name="film" [size]="14" class="text-[#6E6E6E]" />
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="text-xs font-medium text-white truncate">{{ part.name }}</div>
                        <div class="flex items-center gap-2 text-[10px] text-[#8E8E8E] nle-timecode mt-0.5">
                          <span *ngIf="part.width && part.height">{{ part.width }}x{{ part.height }}</span>
                          <span *ngIf="part.durationSec">{{ formatDurationReadable(part.durationSec) }}</span>
                          <span>{{ formatBytes(part.sizeBytes) }}</span>
                          <span *ngIf="part.status === 'done'" class="text-[#9ED4A5]">Yüklendi</span>
                          <span *ngIf="part.status === 'error'" class="text-[#E6A1A8]">Hata: {{ part.errorMessage }}</span>
                        </div>
                        <div *ngIf="part.status === 'uploading'" class="mt-1 w-full h-1 rounded-[1px] bg-[#262626] overflow-hidden">
                          <div class="h-full bg-[#4A88E5] transition-all" [style.width.%]="part.uploadProgress"></div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <button type="button" (click)="movePart(i, -1)" [disabled]="i === 0" class="w-6 h-6 rounded-[2px] bg-[#242424] hover:bg-[#323232] border border-[#333333] disabled:opacity-30 text-[#CCCCCC] text-[10px] cursor-pointer" title="Yukarı Taşı">↑</button>
                        <button type="button" (click)="movePart(i, 1)" [disabled]="i === stagedFiles().length - 1" class="w-6 h-6 rounded-[2px] bg-[#242424] hover:bg-[#323232] border border-[#333333] disabled:opacity-30 text-[#CCCCCC] text-[10px] cursor-pointer" title="Aşağı Taşı">↓</button>
                        <button *ngIf="part.status === 'error'" type="button" (click)="retryPartUpload(part.id)" class="px-1.5 h-6 rounded-[2px] bg-[#3D311A] text-[#E8C170] border border-[#5E4B28] text-[10px] cursor-pointer">↻</button>
                        <button type="button" (click)="removePart(part.id)" class="w-6 h-6 rounded-[2px] bg-[#242424] hover:bg-[#3A2226] border border-[#333333] text-[#8E8E8E] hover:text-rose-400 text-[10px] cursor-pointer" title="Kaldır">×</button>
                      </div>
                    </div>
                  </div>

                  <div class="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#262626]">
                    <p class="text-[10px] text-[#7A7A7A]">
                      {{ stagedFiles().length >= 2 ? 'Parçaları sürükleyip sıralayın; başlatıldığında birleştirilip işlem başlar.' : 'İsterseniz + Parça Ekle ile ek video ekleyip birleştirebilirsiniz.' }}
                    </p>
                    <button
                      type="button"
                      (click)="startQueuedUploadAndProcess()"
                      class="px-4 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs cursor-pointer transition-colors">
                      <ng-container *ngIf="stagedFiles().length >= 2; else singleStartBtn">
                        {{ stagedFiles().length }} Videoyu Birleştir &amp; {{ isDirectEditorMode() ? 'Editöre Geç' : 'Oto-Editi Başlat' }}
                      </ng-container>
                      <ng-template #singleStartBtn>
                        Videoyu Yükle &amp; {{ isDirectEditorMode() ? 'Editöre Geç' : 'Oto-Editi Başlat' }}
                      </ng-template>
                    </button>
                  </div>
                </div>
              </ng-container>

              <!-- Yükleme Devam Ediyor -->
              <div *ngIf="uploading()" class="p-4 rounded-[2px] bg-[#141414] border border-[#2C2C2C] space-y-2.5">
                <h4 class="text-xs font-medium text-white">{{ uploadStageLabel() }}</h4>
                <app-progress-bar [percentage]="uploadPercentage()" label="Yükleme İlerlemesi"></app-progress-bar>
                <div *ngIf="stagedFiles().length >= 2" class="space-y-1 pt-1.5 max-h-40 overflow-y-auto">
                  <div *ngFor="let part of stagedFiles(); let i = index" class="flex items-center justify-between text-[10px] px-2 py-1 rounded-[2px] bg-[#191919] border border-[#262626]">
                    <span class="truncate text-[#CCCCCC]">#{{ i + 1 }} {{ part.name }}</span>
                    <span class="nle-timecode shrink-0 ml-2"
                          [ngClass]="part.status === 'done' ? 'text-[#9ED4A5]' : (part.status === 'error' ? 'text-[#E6A1A8]' : 'text-[#4A88E5]')">
                      {{ part.status === 'done' ? '%100' : (part.status === 'error' ? 'Hata' : ('%' + part.uploadProgress)) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. KURGU SENARYOSU & YAPAY ZEKA GÖREVLERİ PANELİ -->
          <div class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
            <div class="h-9 px-3.5 bg-[#171717] border-b border-[#2B2B2B] flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <app-nle-icon name="sparkles" [size]="12" class="text-[#4A88E5]" />
                <h3 class="text-xs font-semibold text-white uppercase tracking-wider">Kurgu Senaryosu &amp; AI Görevleri</h3>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  (click)="applyPresetMode('direct')"
                  class="text-[10px] px-2 py-0.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#CCCCCC] border border-[#333333] cursor-pointer transition-colors">
                  Direkt Editör (0sn)
                </button>
                <button
                  type="button"
                  (click)="applyPresetMode('full')"
                  class="text-[10px] px-2 py-0.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#4A88E5] border border-[#333333] cursor-pointer transition-colors">
                  Tümünü Seç
                </button>
              </div>
            </div>

            <div class="p-3.5 space-y-3.5">
              <!-- AI Motoru Hızlı Seçici -->
              <div class="p-3 rounded-[2px] bg-[#141414] border border-[#2A2A2A] space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-semibold text-[#B8B8B8] uppercase tracking-wider">Analiz &amp; Kurgu Yapay Zeka Motoru</span>
                  <button
                    type="button"
                    (click)="settingsService.openModal()"
                    class="text-[10px] text-[#4A88E5] hover:underline flex items-center gap-1 cursor-pointer">
                    <app-nle-icon name="settings" [size]="10" />
                    <span>API Ayarları</span>
                  </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    (click)="settingsService.quickSwitchProvider('antigravity')"
                    [ngClass]="settingsService.activeProvider() === 'antigravity' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#191919] hover:border-[#444444]'"
                    class="p-2.5 rounded-[2px] border flex items-center justify-between cursor-pointer transition-colors">
                    <div class="flex items-center gap-2 min-w-0">
                      <app-nle-icon name="cpu" [size]="14" [class.text-[#4A88E5]]="settingsService.activeProvider() === 'antigravity'" class="text-[#8E8E8E] shrink-0" />
                      <div class="min-w-0">
                        <div class="text-xs font-medium text-white truncate">Antigravity AI</div>
                        <div class="text-[10px] text-[#7A7A7A] nle-timecode truncate">Gemini 3.8 Flash · localhost:8045</div>
                      </div>
                    </div>
                    <span class="text-[9px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
                      [ngClass]="settingsService.activeProvider() === 'antigravity' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#333333]'">
                      {{ settingsService.activeProvider() === 'antigravity' ? 'Aktif' : 'Seç' }}
                    </span>
                  </div>

                  <div
                    (click)="settingsService.quickSwitchProvider('openrouter')"
                    [ngClass]="settingsService.activeProvider() === 'openrouter' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#191919] hover:border-[#444444]'"
                    class="p-2.5 rounded-[2px] border flex items-center justify-between cursor-pointer transition-colors">
                    <div class="flex items-center gap-2 min-w-0">
                      <app-nle-icon name="globe" [size]="14" [class.text-[#4A88E5]]="settingsService.activeProvider() === 'openrouter'" class="text-[#8E8E8E] shrink-0" />
                      <div class="min-w-0">
                        <div class="text-xs font-medium text-white truncate">OpenRouter API</div>
                        <div class="text-[10px] text-[#7A7A7A] nle-timecode truncate" [title]="settingsService.activeModel()">
                          {{ settingsService.activeModelShortName() }}
                        </div>
                      </div>
                    </div>
                    <span class="text-[9px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
                      [ngClass]="settingsService.activeProvider() === 'openrouter' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#333333]'">
                      {{ settingsService.activeProvider() === 'openrouter' ? 'Aktif' : 'Seç' }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- 4 Hazır Senaryo Kartı -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  (click)="applyPresetMode('direct')"
                  [ngClass]="activePresetMode() === 'direct' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                  class="p-3 rounded-[2px] border text-left transition-colors flex items-start gap-2.5 cursor-pointer">
                  <app-nle-icon name="zap" [size]="15" [class.text-[#4A88E5]]="activePresetMode() === 'direct'" class="text-[#8E8E8E] mt-0.5 shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span>Direkt Editöre Geç</span>
                      <span class="text-[9px] px-1 py-0.2 rounded-[2px] bg-[#242424] border border-[#333333] text-[#9ED4A5] nle-timecode">0sn</span>
                    </div>
                    <div class="text-[11px] text-[#8E8E8E] mt-0.5">Otomatik kesim yapmadan videoyu anında Timeline'da açar.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="applyPresetMode('enrich')"
                  [ngClass]="activePresetMode() === 'enrich' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                  class="p-3 rounded-[2px] border text-left transition-colors flex items-start gap-2.5 cursor-pointer">
                  <app-nle-icon name="sparkles" [size]="15" [class.text-[#4A88E5]]="activePresetMode() === 'enrich'" class="text-[#8E8E8E] mt-0.5 shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span>Kesilmiş Videoyu Kurgula</span>
                      <span class="text-[9px] px-1 py-0.2 rounded-[2px] bg-[#242424] border border-[#333333] text-[#8AB8F5]">Zenginleştir</span>
                    </div>
                    <div class="text-[11px] text-[#8E8E8E] mt-0.5">Videoyu kesmez; başlık, vurgu, emoji, geçiş, SFX ve B-Roll ekler.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="applyPresetMode('cut_sub')"
                  [ngClass]="activePresetMode() === 'cut_sub' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                  class="p-3 rounded-[2px] border text-left transition-colors flex items-start gap-2.5 cursor-pointer">
                  <app-nle-icon name="scissors" [size]="15" [class.text-[#4A88E5]]="activePresetMode() === 'cut_sub'" class="text-[#8E8E8E] mt-0.5 shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-white">Sadece Kes &amp; Altyazı Ekle</div>
                    <div class="text-[11px] text-[#8E8E8E] mt-0.5">Sessizlikleri/tekrarları temizler ve dinamik kelime altyazısı üretir.</div>
                  </div>
                </button>

                <button
                  type="button"
                  (click)="applyPresetMode('full')"
                  [ngClass]="activePresetMode() === 'full' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                  class="p-3 rounded-[2px] border text-left transition-colors flex items-start gap-2.5 cursor-pointer">
                  <app-nle-icon name="film" [size]="15" [class.text-[#4A88E5]]="activePresetMode() === 'full'" class="text-[#8E8E8E] mt-0.5 shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-white">Tam Otonom Yönetmen (Tümü)</div>
                    <div class="text-[11px] text-[#8E8E8E] mt-0.5">Jump-cut, Retake, Altyazı, B-Roll, Otonom Kurgu ve Ses temizliği.</div>
                  </div>
                </button>
              </div>

              <!-- Direkt Editör Modu Bilgi Bandı -->
              <div *ngIf="isDirectEditorMode()" class="p-2.5 rounded-[2px] bg-[#141414] border border-[#3D6E44] text-[11px] text-[#9ED4A5] flex items-center gap-2">
                <app-nle-icon name="zap" [size]="13" class="shrink-0" />
                <span><strong>Direkt Editör Modu:</strong> Video yüklendiği anda beklenmeden doğrudan Editör açılır. AI araçlarını editör içinden de çalıştırabilirsiniz.</span>
              </div>

              <!-- 7 Birleştirilmiş Pipeline Kutucuğu -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#262626]">
                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="autoJumpcut" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Otomatik Jump-Cut</div>
                    <div class="text-[10px] text-[#7A7A7A]">Sessiz duraksamaları ve nefes boşluklarını keser</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="autoRetake" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Akıllı Hatalı Tekrar (Retake)</div>
                    <div class="text-[10px] text-[#7A7A7A]">Takılmaları ve tekrar edilen cümleleri temizler</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="autoSubtitles" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Dinamik Kelime Altyazısı</div>
                    <div class="text-[10px] text-[#7A7A7A]">Whisper AI ile kelime bazlı senkron altyazı üretir</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="autoDirectorEnabled" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Otonom Yönetmen Kurgusu</div>
                    <div class="text-[10px] text-[#7A7A7A]">Başlık, vurgu yazıları, hareketli emoji, geçiş ve SFX ekler</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="autoBroll" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Oto Görsel / B-Roll Yerleştir</div>
                    <div class="text-[10px] text-[#7A7A7A]">Önemli cümlelere telifsiz stok görsel/video ekler</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors">
                  <input type="checkbox" [(ngModel)]="audioEnhancementEnabled" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">Stüdyo Ses İyileştirme</div>
                    <div class="text-[10px] text-[#7A7A7A]">Dip gürültüsünü temizler ve ses seviyesini dengeler</div>
                  </div>
                </label>

                <label class="flex items-start gap-2.5 p-2.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] cursor-pointer hover:border-[#444444] transition-colors sm:col-span-2">
                  <input type="checkbox" [(ngModel)]="gestureCommandsEnabled" class="mt-0.5 w-3.5 h-3.5 accent-[#4A88E5]" />
                  <div>
                    <div class="text-xs font-medium text-white">El Hareketi Komutları (MediaPipe Gesture)</div>
                    <div class="text-[10px] text-[#7A7A7A]">Kameraya başparmak aşağı (Thumbs Down) yaptığınız hatalı kısımları otomatik keser</div>
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- SAĞ SÜTUN (4/12): Seçili Kurgu Özeti, Çıktı Formatı & (Varsa) Şablonlar -->
        <div class="lg:col-span-4 space-y-4">
          <!-- 1. Seçili Kurgu Özeti -->
          <div class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
            <div class="h-9 px-3.5 bg-[#171717] border-b border-[#2B2B2B] flex items-center justify-between">
              <span class="text-xs font-semibold text-white uppercase tracking-wider">Seçili Kurgu Özeti</span>
              <span class="text-[10px] nle-timecode text-[#4A88E5]">
                {{ activePresetMode() === 'direct' ? 'Direkt Editör' :
                   activePresetMode() === 'enrich' ? 'Oto-Zenginleştir' :
                   activePresetMode() === 'cut_sub' ? 'Kes & Altyazı' :
                   activePresetMode() === 'full' ? 'Tam Otonom' : 'Özel' }}
              </span>
            </div>

            <div class="divide-y divide-[#262626] px-3.5 py-1 text-[11px]">
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Otomatik Jump-Cut</span>
                <span [ngClass]="autoJumpcut ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ autoJumpcut ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Hatalı Tekrar (Retake)</span>
                <span [ngClass]="autoRetake ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ autoRetake ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Dinamik Altyazı</span>
                <span [ngClass]="autoSubtitles ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ autoSubtitles ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Otonom Yönetmen</span>
                <span [ngClass]="autoDirectorEnabled ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ autoDirectorEnabled ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Stok Görsel (B-Roll)</span>
                <span [ngClass]="autoBroll ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ autoBroll ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Ses İyileştirme</span>
                <span [ngClass]="audioEnhancementEnabled ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ audioEnhancementEnabled ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>El Hareketi Komutu</span>
                <span [ngClass]="gestureCommandsEnabled ? 'text-[#4A88E5] font-medium' : 'text-[#666666]'">{{ gestureCommandsEnabled ? 'Aktif' : 'Kapalı' }}</span>
              </div>
              <div *ngIf="templates().length === 0" class="py-1.5 flex justify-between items-center text-[#B8B8B8]">
                <span>Kurgu Şablonu</span>
                <span class="text-[#7A7A7A]">Varsayılan Stüdyo</span>
              </div>
            </div>

            <div *ngIf="canGoToEditor()" class="p-3 bg-[#171717] border-t border-[#2B2B2B] flex flex-col gap-1.5">
              <button
                type="button"
                (click)="goToEditor()"
                class="w-full py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                <app-nle-icon name="sliders" [size]="12" />
                <span>Editör &amp; Timeline'da Aç</span>
              </button>
            </div>
          </div>

          <!-- 2. Çıktı Formatı Seçimi -->
          <div class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
            <div class="h-9 px-3.5 bg-[#171717] border-b border-[#2B2B2B] flex items-center">
              <h2 class="text-xs font-semibold text-white uppercase tracking-wider">Çıktı Formatı</h2>
            </div>
            <div class="p-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                (click)="updateFormat(VideoFormati.Yatay_16_9)"
                [ngClass]="project()?.videoFormati === VideoFormati.Yatay_16_9 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2C2C2C] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 cursor-pointer transition-colors">
                <div class="w-8 h-5 border border-current rounded-[1px]"></div>
                <span class="text-[11px] font-medium">16:9</span>
                <span class="text-[9px] text-[#6E6E6E]">YouTube</span>
              </button>

              <button
                type="button"
                (click)="updateFormat(VideoFormati.Dikey_9_16)"
                [ngClass]="project()?.videoFormati === VideoFormati.Dikey_9_16 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2C2C2C] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 cursor-pointer transition-colors">
                <div class="w-4 h-7 border border-current rounded-[1px]"></div>
                <span class="text-[11px] font-medium">9:16</span>
                <span class="text-[9px] text-[#6E6E6E]">Reels/Shorts</span>
              </button>

              <button
                type="button"
                (click)="updateFormat(VideoFormati.Kare_1_1)"
                [ngClass]="project()?.videoFormati === VideoFormati.Kare_1_1 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2C2C2C] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 cursor-pointer transition-colors">
                <div class="w-6 h-6 border border-current rounded-[1px]"></div>
                <span class="text-[11px] font-medium">1:1</span>
                <span class="text-[9px] text-[#6E6E6E]">Kare</span>
              </button>
            </div>
          </div>

          <!-- 3. Kurgu Şablonu (Yalnızca kayıtlı şablon varsa gösterilir) -->
          <div *ngIf="templates().length > 0" class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
            <div class="h-9 px-3.5 bg-[#171717] border-b border-[#2B2B2B] flex items-center">
              <h2 class="text-xs font-semibold text-white uppercase tracking-wider">Kurgu Şablonu</h2>
            </div>
            <div class="p-3 space-y-2">
              <div
                *ngFor="let tpl of templates()"
                (click)="selectTemplate(tpl.id)"
                [ngClass]="project()?.templateId === tpl.id ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                class="p-2.5 rounded-[2px] border cursor-pointer transition-colors flex items-start justify-between gap-2">
                <div>
                  <h4 class="text-xs font-medium text-white">{{ tpl.ad }}</h4>
                  <p class="text-[10px] text-[#7A7A7A] mt-0.5">{{ tpl.aciklama || 'Standart kurumsal şablon.' }}</p>
                </div>
                <span *ngIf="project()?.templateId === tpl.id" class="w-2 h-2 rounded-full bg-[#4A88E5] mt-1 shrink-0"></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  `
})
export class ProjectDetailComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private projectService = inject(ProjectService);
  private videoService = inject(VideoService);
  private templateService = inject(TemplateService);
  private signalr = inject(SignalrService);
  private edlService = inject(EdlService);
  readonly settingsService = inject(SettingsService);

  readonly project = signal<ProjectDetailDto | null>(null);
  readonly templates = signal<TemplateDto[]>([]);
  readonly uploading = signal<boolean>(false);
  readonly uploadPercentage = signal<number>(0);
  readonly uploadStageLabel = signal<string>('Video Yükleniyor...');
  readonly stagedFiles = signal<StagedVideoPart[]>([]);
  readonly totalStagedSizeBytes = computed(() => this.stagedFiles().reduce((s, p) => s + (p.sizeBytes || 0), 0));
  readonly totalStagedDurationSec = computed(() => this.stagedFiles().reduce((s, p) => s + (p.durationSec || 0), 0));
  dragPartIndex: number | null = null;
  private pendingDirectNavigateToEditor = false;
  readonly analysisPercentage = signal<number>(0);
  readonly analysisStageMessage = signal<string>('Analiz başlıyor...');
  readonly isAnalyzing = signal<boolean>(false);
  readonly aiElapsedSeconds = signal<number>(0);
  readonly fallbackRequested = signal<boolean>(false);
  private aiTimerSub?: any;
  readonly analysisError = signal<string | null>(null);
  readonly masterScript = signal<any | null>(null);
  readonly showScenarioPanel = signal<boolean>(false);
  readonly isScenarioBusy = signal<boolean>(false);
  scenarioFeedbackText = '';
  readonly VideoFormati = VideoFormati;
  readonly ProjectDurumu = ProjectDurumu;

  // Birleştirilmiş 7 Akıllı Yönetmen Tercihi
  autoJumpcut = true;
  autoRetake = true;
  autoBroll = true;
  autoSubtitles = true;
  autoDirectorEnabled = true;
  audioEnhancementEnabled = false;
  gestureCommandsEnabled = false;

  isDragging = false;
  private sub = new Subscription();

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadProject(id);
      this.loadTemplates();
      this.setupSignalR(id);
    }
  }

  ngOnDestroy(): void {
    const id = this.project()?.id;
    if (id) {
      this.signalr.leaveProjectGroup(id);
    }
    this.stopAiTimer();
    this.sub.unsubscribe();
  }

  formatElapsedTime(totalSec: number): string {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const mm = mins < 10 ? '0' + mins : String(mins);
    const ss = secs < 10 ? '0' + secs : String(secs);
    return `${mm}:${ss}`;
  }

  requestFallbackToRules(): void {
    const id = this.project()?.id;
    if (!id) return;
    this.fallbackRequested.set(true);
    this.videoService.fallbackToRules(id).subscribe({
      next: () => {
        this.analysisStageMessage.set('⚡ Kullanıcı isteğiyle yedek kural motoruna geçiliyor...');
      },
      error: (err) => {
        console.error('Yedek kural motoruna geçilemedi:', err);
        this.fallbackRequested.set(false);
        alert('Geçiş isteği iletilemedi: ' + (err.error?.detail || err.message));
      }
    });
  }

  private startAiTimer(): void {
    if (this.aiTimerSub) return;
    this.aiElapsedSeconds.set(0);
    this.fallbackRequested.set(false);
    this.aiTimerSub = setInterval(() => {
      this.aiElapsedSeconds.update(s => s + 1);
    }, 1000);
  }

  private stopAiTimer(): void {
    if (this.aiTimerSub) {
      clearInterval(this.aiTimerSub);
      this.aiTimerSub = undefined;
    }
  }

  isDirectEditorMode(): boolean {
    return !this.autoJumpcut &&
           !this.autoRetake &&
           !this.autoBroll &&
           !this.autoSubtitles &&
           !this.autoDirectorEnabled &&
           !this.audioEnhancementEnabled &&
           !this.gestureCommandsEnabled;
  }

  activePresetMode(): 'direct' | 'enrich' | 'cut_sub' | 'full' | 'custom' {
    if (this.isDirectEditorMode()) return 'direct';
    if (!this.autoJumpcut && !this.autoRetake && this.autoSubtitles && this.autoDirectorEnabled && this.autoBroll) return 'enrich';
    if (this.autoJumpcut && this.autoRetake && this.autoSubtitles && !this.autoBroll && !this.autoDirectorEnabled) return 'cut_sub';
    if (this.autoJumpcut && this.autoRetake && this.autoSubtitles && this.autoBroll && this.autoDirectorEnabled) return 'full';
    return 'custom';
  }

  applyPresetMode(mode: 'direct' | 'enrich' | 'cut_sub' | 'full'): void {
    if (mode === 'direct') {
      this.autoJumpcut = false;
      this.autoRetake = false;
      this.autoBroll = false;
      this.autoSubtitles = false;
      this.autoDirectorEnabled = false;
      this.audioEnhancementEnabled = false;
      this.gestureCommandsEnabled = false;
    } else if (mode === 'enrich') {
      // Kesilmiş hazır videoyu bozmadan (kesmeden) üstüne yazı, hareketli emoji, geçiş, SFX ve B-Roll ekler
      this.autoJumpcut = false;
      this.autoRetake = false;
      this.autoSubtitles = true;
      this.autoDirectorEnabled = true;
      this.autoBroll = true;
      this.audioEnhancementEnabled = false;
      this.gestureCommandsEnabled = false;
    } else if (mode === 'cut_sub') {
      this.autoJumpcut = true;
      this.autoRetake = true;
      this.autoSubtitles = true;
      this.autoDirectorEnabled = false;
      this.autoBroll = false;
      this.audioEnhancementEnabled = true;
      this.gestureCommandsEnabled = false;
    } else if (mode === 'full') {
      this.autoJumpcut = true;
      this.autoRetake = true;
      this.autoSubtitles = true;
      this.autoDirectorEnabled = true;
      this.autoBroll = true;
      this.audioEnhancementEnabled = true;
      this.gestureCommandsEnabled = true;
    }
  }

  private normalizeProject(p: ProjectDetailDto): ProjectDetailDto {
    return {
      ...p,
      hasVideo: Boolean(p.hasVideo || p.video),
      hasEdl: Boolean(p.hasEdl || (p.edlVersiyon != null && p.edlVersiyon > 0)),
      hasRenderOutput: Boolean(p.hasRenderOutput || (p.sonRender && (p.sonRender.ciktiYolu || p.sonRender.indirmeUrl)))
    };
  }

  private loadProject(id: string): void {
    if (id === 'demo-scenario' || id === 'demo') {
      const demoProject: ProjectDetailDto = {
        id: 'demo-scenario',
        ad: 'Adalet ve Hürriyet Nazariyesi — Otonom Kurgu Testi',
        aciklama: 'Örnek metin transkripti üzerinden 5 Aşamalı Otonom Yönetmen kurgu senaryosu onay & revizyon döngüsü testi.',
        durum: ProjectDurumu.SenaryoOnayiBekliyor,
        videoFormati: VideoFormati.Yatay_16_9,
        gestureCommandsEnabled: true,
        audioEnhancementEnabled: true,
        hasVideo: true,
        hasEdl: true,
        hasRenderOutput: false,
        olusturulmaTarihi: new Date().toISOString(),
        guncellenmeTarihi: new Date().toISOString()
      };
      this.project.set(demoProject);
      this.masterScript.set({
        iteration_count: 3,
        requires_user_approval: true,
        theme_profile_id: 'academic_lecture',
        theme_display_name: 'Akademik / Felsefi Ders (CapCut & YouTube Stili)',
        last_critic_message: '3 tur AI başeditör denetimi tamamlandı. Sahne 1-2 retorik geçişi ve düşünür listesi (Hobbes, Topçu) eklendi; son onay ve kullanıcı revizyonu bekleniyor.',
        scenes: [
          {
            scene_id: 1,
            start_sec: 0.0,
            end_sec: 29.25,
            title_tr: 'Giriş: Adalet Nazariyesi ve Mizan',
            narrative_role: 'Tez Kapanışı & Kozmik Denge',
            transcript_text: 'Değerli izleyenler, önceki dersimizde adalet nazariyesinin köklerine inmiş; efradını câmi, ağyarını mâni tarifiyle adaletin ne olduğunu, kâinattaki kozmik mizanı ve adalet-i mahza ilkesini incelemiştik...',
            items: [
              { action_type: 'TEXT_ACCENT', text_primary: 'Efrâdını Câmi, Ağyârını Mâni', text_secondary: 'Klasik Mantık Tanımı', start_sec: 2.5, end_sec: 8.0 },
              { action_type: 'LOWER_THIRD', text_primary: 'Adalet-i Mahza İlkesi', text_secondary: 'Temel Aksiyom', start_sec: 14.0, end_sec: 21.0 },
              { action_type: 'SOUND_FX', text_primary: 'Whoosh Deep Transition', text_secondary: 'Geçiş Efekti', start_sec: 28.5, end_sec: 29.25 }
            ],
            transition_after: {
              transition_type: 'thesis_closure -> philosophical_foundation'
            }
          },
          {
            scene_id: 2,
            start_sec: 29.25,
            end_sec: 65.25,
            title_tr: 'Temel Alıntı & Felsefi Yol Haritası',
            narrative_role: 'Alıntı Tanımı & Düşünür Listesi',
            transcript_text: 'Bediüzzaman Said Nursi’nin o çarpıcı tespitiyle söylersek: "Hürriyet, imanın bir hassasıdır." ... Thomas Hobbes’un korku felsefesinden Nurettin Topçu’nun isyan ahlakına kadar hakiki hürriyetin mimarisini inşa edeceğiz.',
            items: [
              { action_type: 'QUOTE_CARD', text_primary: 'Bediüzzaman Said Nursi', text_secondary: '"Hürriyet, imanın bir hassasıdır."', start_sec: 29.5, end_sec: 42.0 },
              { action_type: 'PROGRESSIVE_LIST', text_primary: 'Thomas Hobbes', text_secondary: 'Korku Felsefesi', start_sec: 50.0, end_sec: 54.0 },
              { action_type: 'PROGRESSIVE_LIST', text_primary: 'Nurettin Topçu', text_secondary: 'İsyan Ahlakı', start_sec: 54.0, end_sec: 58.0 },
              { action_type: 'LOWER_THIRD', text_primary: 'Kolektif Aklın 111 Sırrı', text_secondary: 'Meşveret Nizamı', start_sec: 59.0, end_sec: 64.0 }
            ],
            transition_after: {
              transition_type: 'roadmap_promise -> modern_critique'
            }
          },
          {
            scene_id: 3,
            start_sec: 65.25,
            end_sec: 85.0,
            title_tr: 'Modern Beşerî Hukuk ve Pragmatizm Eleştirisi',
            narrative_role: 'Pragmatik Sınır Tanımı',
            transcript_text: 'Modern dünyanın beşerî hukuk sistemlerine baktığımızda, hürriyetin sınırını son derece pragmatik bir tarifle çizerler: "Başkalarının hak ve hürriyetine zarar vermediğin sürece dilediğini yapabilirsin."',
            items: [
              { action_type: 'DEFINITION_CARD', text_primary: 'Pragmatik Hukuk Sınırı', text_secondary: 'Zarar Vermeme Prensibi', start_sec: 67.0, end_sec: 78.0 },
              { action_type: 'TEXT_ACCENT', text_primary: 'Negatif vs Pozitif Hürriyet', text_secondary: 'Felsefi Karşılaştırma', start_sec: 79.0, end_sec: 84.5 }
            ]
          }
        ]
      });
      this.showScenarioPanel.set(true);
      return;
    }

    this.projectService.getById(id).subscribe({
      next: (raw) => {
        const p = this.normalizeProject(raw);
        this.project.set(p);
        if (p.durum === ProjectDurumu.AnalizEdiliyor || p.durum === ProjectDurumu.VideolarBirlestiriliyor) {
          this.isAnalyzing.set(true);
          this.startAiTimer();
        } else {
          this.stopAiTimer();
          if (p.durum === ProjectDurumu.SenaryoOnayiBekliyor || p.hasEdl) {
            this.loadScenarioFromEdl(id);
          }
        }
      },
      error: (err) => console.error('Proje detayı yüklenemedi:', err)
    });
  }

  private loadScenarioFromEdl(projectId: string): void {
    this.edlService.getEdl(projectId).subscribe({
      next: (dto: any) => {
        const ms = dto?.edl?.masterScript;
        if (ms) {
          this.masterScript.set(ms);
          if (ms.requires_user_approval || this.project()?.durum === ProjectDurumu.SenaryoOnayiBekliyor) {
            this.showScenarioPanel.set(true);
          }
        }
      },
      error: () => {}
    });
  }

  approveScenarioAndOpenEditor(): void {
    const id = this.project()?.id;
    if (!id) return;
    this.isScenarioBusy.set(true);
    this.edlService.approveScenario(id).subscribe({
      next: (dto: any) => {
        this.isScenarioBusy.set(false);
        this.showScenarioPanel.set(false);
        if (dto?.edl?.masterScript) {
          this.masterScript.set(dto.edl.masterScript);
        }
        this.goToEditor();
      },
      error: () => {
        this.isScenarioBusy.set(false);
        this.goToEditor();
      }
    });
  }

  submitScenarioRevision(): void {
    const id = this.project()?.id;
    const fb = this.scenarioFeedbackText.trim();
    if (!id || !fb) return;
    this.isScenarioBusy.set(true);
    this.edlService.reviseScenario(id, fb).subscribe({
      next: (dto: any) => {
        this.isScenarioBusy.set(false);
        this.scenarioFeedbackText = '';
        if (dto?.edl?.masterScript) {
          this.masterScript.set(dto.edl.masterScript);
          this.showScenarioPanel.set(true);
        }
      },
      error: (err) => {
        this.isScenarioBusy.set(false);
        console.error('Senaryo revizyonu uygulanamadı:', err);
      }
    });
  }

  private loadTemplates(): void {
    this.templateService.getAll().subscribe({
      next: (list) => this.templates.set(list),
      error: (err) => console.error('Şablonlar yüklenemedi:', err)
    });
  }

  private setupSignalR(projectId: string): void {
    this.signalr.joinProjectGroup(projectId);

    this.sub.add(
      this.signalr.analysisCompleted$
        .pipe(filter(e => String(e.projectId).toLowerCase() === String(projectId).toLowerCase()))
        .subscribe(() => {
          this.isAnalyzing.set(false);
          this.stopAiTimer();
          this.analysisError.set(null);
          this.analysisPercentage.set(100);
          if (this.pendingDirectNavigateToEditor) {
            this.pendingDirectNavigateToEditor = false;
            this.router.navigate(['/project', projectId, 'editor']);
            return;
          }
          this.loadProject(projectId);
        })
    );

    this.sub.add(
      this.signalr.analysisProgress$
        .pipe(filter(e => String(e.projectId).toLowerCase() === String(projectId).toLowerCase()))
        .subscribe((e: any) => {
          if (e.durum === 'Failed') {
            this.pendingDirectNavigateToEditor = false;
            this.isAnalyzing.set(false);
            this.stopAiTimer();
            this.analysisError.set(e.mesaj || 'Analiz sırasında bir hata oluştu.');
            this.loadProject(projectId);
            return;
          }
          this.isAnalyzing.set(true);
          this.startAiTimer();
          this.analysisError.set(null);
          const cur = this.project();
          const targetStatus = e.asama === 'VideoBirlestirme'
            ? ProjectDurumu.VideolarBirlestiriliyor
            : ProjectDurumu.AnalizEdiliyor;
          if (cur && cur.durum !== targetStatus) {
            this.project.set({ ...cur, durum: targetStatus });
          }
          if (typeof e.yuzde === 'number') {
            this.analysisPercentage.set(e.yuzde);
          }
          if (e.mesaj) {
            this.analysisStageMessage.set(e.mesaj);
          } else if (e.asama) {
            this.analysisStageMessage.set(`${e.asama} aşaması yürütülüyor...`);
          }
        })
    );

    this.sub.add(
      this.signalr.pipelineError$
        .pipe(filter(e => String(e.projectId).toLowerCase() === String(projectId).toLowerCase()))
        .subscribe((err) => {
          this.isAnalyzing.set(false);
          this.stopAiTimer();
          this.analysisError.set(err.hataMesaji || 'Analiz sırasında beklenmeyen bir hata oluştu.');
          this.analysisStageMessage.set(`Hata oluştu: ${err.hataMesaji}`);
          this.loadProject(projectId);
        })
    );

    this.sub.add(
      this.signalr.scenarioApprovalRequired$
        .pipe(filter(e => String(e.projectId).toLowerCase() === String(projectId).toLowerCase()))
        .subscribe((evt: any) => {
          this.isAnalyzing.set(false);
          this.stopAiTimer();
          if (evt?.masterScript) {
            this.masterScript.set(evt.masterScript);
          }
          this.showScenarioPanel.set(true);
          this.loadProject(projectId);
        })
    );
  }

  canGoToEditor(): boolean {
    const p = this.project();
    if (!p) return false;
    return p.hasEdl || p.hasVideo || p.durum === ProjectDurumu.AnalizTamamlandi || p.durum === ProjectDurumu.SenaryoOnayiBekliyor || p.durum === ProjectDurumu.RenderEdiliyor || p.durum === ProjectDurumu.Tamamlandi;
  }

  goToEditor(): void {
    const id = this.project()?.id;
    if (id) {
      this.router.navigate(['/project', id, 'editor']);
    }
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.isDragging = true;
  }

  onDragLeave(e: DragEvent): void {
    e.preventDefault();
    this.isDragging = false;
  }

  onFileDrop(e: DragEvent): void {
    e.preventDefault();
    this.isDragging = false;
    if (this.dragPartIndex !== null) return;
    if (e.dataTransfer?.files.length) {
      this.stageVideoFiles(Array.from(e.dataTransfer.files));
    }
  }

  onFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files?.length) {
      this.stageVideoFiles(Array.from(input.files));
      input.value = '';
    }
  }

  private stageVideoFiles(files: File[]): void {
    const valid = files.filter(f =>
      f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(f.name)
    );
    if (!valid.length) return;

    const newParts: StagedVideoPart[] = valid.map(f => ({
      id: `part_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file: f,
      name: f.name,
      sizeBytes: f.size,
      durationSec: null,
      width: null,
      height: null,
      thumbnailUrl: null,
      uploadProgress: 0,
      status: 'pending'
    }));

    this.stagedFiles.update(list => [...list, ...newParts]);
    for (const part of newParts) {
      this.probeStagedPartMetadata(part.id, part.file);
    }
  }

  private probeStagedPartMetadata(partId: string, file: File): void {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    let settled = false;

    const finish = (dur: number | null, w: number | null, h: number | null, thumb: string | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      this.stagedFiles.update(list =>
        list.map(p => (p.id === partId ? { ...p, durationSec: dur, width: w, height: h, thumbnailUrl: thumb } : p))
      );
    };

    const timer = setTimeout(() => finish(null, null, null, null), 4500);

    video.onloadedmetadata = () => {
      const dur = isFinite(video.duration) && video.duration > 0 ? parseFloat(video.duration.toFixed(1)) : null;
      const w = video.videoWidth || null;
      const h = video.videoHeight || null;
      try {
        video.currentTime = Math.min(0.5, (video.duration || 1) * 0.15);
      } catch {
        clearTimeout(timer);
        finish(dur, w, h, null);
      }
    };

    video.onseeked = () => {
      clearTimeout(timer);
      const dur = isFinite(video.duration) && video.duration > 0 ? parseFloat(video.duration.toFixed(1)) : null;
      const w = video.videoWidth || null;
      const h = video.videoHeight || null;
      let thumb: string | null = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, 160, 90);
          thumb = canvas.toDataURL('image/jpeg', 0.7);
        }
      } catch {}
      finish(dur, w, h, thumb);
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish(null, null, null, null);
    };
    video.src = url;
  }

  movePart(index: number, delta: -1 | 1): void {
    const list = [...this.stagedFiles()];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(target, 0, moved);
    this.stagedFiles.set(list);
  }

  removePart(partId: string): void {
    this.stagedFiles.update(list => list.filter(p => p.id !== partId));
  }

  clearStagedFiles(): void {
    this.stagedFiles.set([]);
  }

  onPartDragStart(index: number): void {
    this.dragPartIndex = index;
  }

  onPartDragOver(event: DragEvent, index: number): void {
    if (this.dragPartIndex === null) return;
    event.preventDefault();
  }

  onPartDrop(event: DragEvent, dropIndex: number): void {
    if (this.dragPartIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    const from = this.dragPartIndex;
    this.dragPartIndex = null;
    if (from === dropIndex) return;
    const list = [...this.stagedFiles()];
    const [moved] = list.splice(from, 1);
    list.splice(dropIndex, 0, moved);
    this.stagedFiles.set(list);
  }

  formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 MB';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  formatDurationReadable(totalSec: number): string {
    const s = Math.max(0, Math.round(totalSec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  }

  async startQueuedUploadAndProcess(): Promise<void> {
    const parts = this.stagedFiles();
    if (!parts.length) return;
    if (parts.length === 1) {
      const f = parts[0].file;
      this.stagedFiles.set([]);
      this.uploadFile(f);
      return;
    }

    const p = this.project();
    if (!p) return;

    this.analysisError.set(null);
    this.uploading.set(true);
    this.uploadPercentage.set(0);
    this.uploadStageLabel.set(`Çoklu Video Yükleniyor (0/${parts.length})...`);

    const totalAllBytes = Math.max(1, parts.reduce((sum, item) => sum + item.sizeBytes, 0));

    for (let idx = 0; idx < parts.length; idx++) {
      const curPart = this.stagedFiles()[idx];
      if (!curPart) continue;
      if (curPart.status === 'done' && curPart.partKey) {
        continue;
      }

      this.uploadStageLabel.set(`Parça ${idx + 1}/${parts.length} yükleniyor: ${curPart.name}`);
      const ok = await this.uploadSinglePartAsync(p.id, curPart.id, curPart.file, totalAllBytes);
      if (!ok) {
        this.uploading.set(false);
        return;
      }
    }

    const finalParts = this.stagedFiles();
    const orderedKeys = finalParts.map(item => item.partKey).filter((k): k is string => Boolean(k));
    if (orderedKeys.length < 2) {
      this.uploading.set(false);
      return;
    }

    const directMode = this.isDirectEditorMode();
    this.uploadStageLabel.set('Birleştirme ve Oto-Edit komutu gönderiliyor...');
    this.uploadPercentage.set(100);

    try {
      await lastValueFrom(
        this.videoService.mergeAndStart(p.id, {
          orderedPartKeys: orderedKeys,
          fileName: `${p.ad || 'merged'}.mp4`,
          totalSizeBytes: totalAllBytes,
          autoJumpcut: this.autoJumpcut,
          autoRetake: this.autoRetake,
          autoBroll: this.autoBroll,
          autoSubtitles: this.autoSubtitles,
          audioEnhancementEnabled: this.audioEnhancementEnabled,
          gestureCommandsEnabled: this.gestureCommandsEnabled,
          autoDirectorEnabled: this.autoDirectorEnabled,
          directToEditor: directMode
        })
      );
      this.stagedFiles.set([]);
      this.uploading.set(false);
      this.pendingDirectNavigateToEditor = directMode;
      this.isAnalyzing.set(true);
      this.analysisPercentage.set(2);
      this.analysisStageMessage.set('Video parçaları sunucuda birleştiriliyor...');
      this.startAiTimer();
      this.loadProject(p.id);
    } catch (err: any) {
      this.uploading.set(false);
      alert('Birleştirme başlatılamadı: ' + (err?.error?.detail || err?.message || 'Bilinmeyen hata'));
    }
  }

  async retryPartUpload(partId: string): Promise<void> {
    const p = this.project();
    const part = this.stagedFiles().find(item => item.id === partId);
    if (!p || !part) return;
    const totalAllBytes = Math.max(1, this.totalStagedSizeBytes());
    await this.uploadSinglePartAsync(p.id, part.id, part.file, totalAllBytes);
  }

  private async uploadSinglePartAsync(
    projectId: string,
    partId: string,
    file: File,
    totalAllBytes: number
  ): Promise<boolean> {
    this.stagedFiles.update(list =>
      list.map(p => (p.id === partId ? { ...p, status: 'uploading', uploadProgress: 0, errorMessage: undefined } : p))
    );

    return await new Promise<boolean>((resolve) => {
      this.videoService.uploadVideoPart(projectId, file).subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            const pct = Math.round((100 * event.loaded) / event.total);
            this.stagedFiles.update(list =>
              list.map(p => (p.id === partId ? { ...p, uploadProgress: pct } : p))
            );
            const uploadedSoFar = this.stagedFiles().reduce(
              (acc, item) => acc + (item.status === 'done' ? item.sizeBytes : (item.sizeBytes * item.uploadProgress) / 100),
              0
            );
            this.uploadPercentage.set(Math.min(99, Math.round((uploadedSoFar / totalAllBytes) * 100)));
          } else if (event.type === HttpEventType.Response && event.body) {
            this.stagedFiles.update(list =>
              list.map(p =>
                p.id === partId
                  ? { ...p, status: 'done', uploadProgress: 100, partKey: event.body!.partKey }
                  : p
              )
            );
            resolve(true);
          }
        },
        error: (err) => {
          const msg = err?.error?.detail || err?.error?.message || err?.message || 'Yükleme başarısız';
          this.stagedFiles.update(list =>
            list.map(p => (p.id === partId ? { ...p, status: 'error', errorMessage: msg } : p))
          );
          resolve(false);
        }
      });
    });
  }

  reUpload(input: HTMLInputElement): void {
    input.click();
  }

  triggerReanalyzeWithSelectedFlags(): void {
    const p = this.project();
    if (!p) return;
    this.analysisError.set(null);
    this.isAnalyzing.set(true);
    this.startAiTimer();
    this.analysisPercentage.set(5);
    this.analysisStageMessage.set('Seçili AI kurgu adımları başlatılıyor...');
    this.videoService.reanalyzeProject(p.id, {
      autoJumpcut: this.autoJumpcut,
      autoRetake: this.autoRetake,
      autoBroll: this.autoBroll,
      autoSubtitles: this.autoSubtitles,
      audioEnhancementEnabled: this.audioEnhancementEnabled,
      gestureCommandsEnabled: this.gestureCommandsEnabled,
      autoDirectorEnabled: this.autoDirectorEnabled
    }).subscribe({
      next: () => {
        this.loadProject(p.id);
      },
      error: (err) => {
        this.isAnalyzing.set(false);
        this.stopAiTimer();
        alert('Yeniden analiz başlatılamadı: ' + (err.error?.detail || err.message));
      }
    });
  }

  private uploadFile(file: File): void {
    const p = this.project();
    if (!p) return;

    const directMode = this.isDirectEditorMode();
    this.analysisError.set(null);
    this.uploading.set(true);
    this.uploadPercentage.set(0);

    this.videoService.uploadVideo(p.id, file, {
      autoJumpcut: this.autoJumpcut,
      autoRetake: this.autoRetake,
      autoBroll: this.autoBroll,
      autoSubtitles: this.autoSubtitles,
      audioEnhancementEnabled: this.audioEnhancementEnabled,
      gestureCommandsEnabled: this.gestureCommandsEnabled,
      autoDirectorEnabled: this.autoDirectorEnabled,
      directToEditor: directMode
    }).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.uploadPercentage.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response) {
          this.uploading.set(false);
          if (directMode) {
            // Hiçbir kutucuk seçili değilse 0 saniye bekleme ile doğrudan Editöre geç!
            this.router.navigate(['/project', p.id, 'editor']);
            return;
          }
          this.isAnalyzing.set(true);
          this.startAiTimer();
          this.loadProject(p.id);
        }
      },
      error: (err) => {
        this.uploading.set(false);
        alert('Video yüklenirken hata oluştu: ' + (err.error?.detail || err.message));
      }
    });
  }

  updateFormat(format: VideoFormati): void {
    const p = this.project();
    if (!p) return;

    this.projectService.update(p.id, {
      ad: p.ad,
      videoFormati: format
    }).subscribe({
      next: (updated) => this.project.set(this.normalizeProject(updated)),
      error: (err) => alert('Format güncellenemedi: ' + err.message)
    });
  }

  selectTemplate(templateId: string): void {
    const p = this.project();
    if (!p) return;

    this.projectService.update(p.id, {
      ad: p.ad,
      templateId
    }).subscribe({
      next: (updated) => this.project.set(this.normalizeProject(updated)),
      error: (err) => alert('Şablon güncellenemedi: ' + err.message)
    });
  }
}
