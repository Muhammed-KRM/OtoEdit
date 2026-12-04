import { Component, OnInit, OnDestroy, inject, signal, computed, ViewChild, ElementRef, HostListener, TemplateRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ProjectService } from '../../core/services/project.service';
import { VideoService } from '../../core/services/video.service';
import { EdlService } from '../../core/services/edl.service';
import { ChatService } from '../../core/services/chat.service';
import { RenderService } from '../../core/services/render.service';
import { RenderDurumu, RenderStatusDto } from '../../core/models/render.model';
import { AssetService } from '../../core/services/asset.service';
import { SignalrService } from '../../core/services/signalr.service';
import { ProjectDetailDto } from '../../core/models/project.model';
import { DiagnosticsService } from '../../core/services/diagnostics.service';
import { SettingsService } from '../../core/services/settings.service';
import { VideoDetailDto } from '../../core/models/video.model';
import { CutItem, EdlContent, EdlDto, EdlPatchDto, OverlayItem, OverlayKeyframe, EdlTransition, EdlSfxClip, VideoClipItem, SubtitleStyleConfig, BackgroundMusicConfig, ColorGradingConfig, SuggestionItem, TranscriptSegment, TranscriptWord } from '../../core/models/edl.model';
import { ChatMessageDto, FormFieldDto } from '../../core/models/chat.model';
import { ProjectAssetDto } from '../../core/models/asset.model';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { SettingsModalComponent } from '../../shared/components/settings-modal/settings-modal.component';
import { NleIconComponent } from './components/nle-icon.component';
import { ColorGradingPanelComponent } from './components/color-grading-panel.component';
import { YoutubePackageModalComponent } from '../../shared/components/youtube-package-modal/youtube-package-modal.component';
import { CoverStudioComponent } from '../../shared/components/cover-studio/cover-studio.component';
import { autoLayoutSignatureTypography } from '../../shared/components/cover-studio/cover-studio.utils';
import { YoutubePackageService } from '../../core/services/youtube-package.service';
import { CoverDesign, CoverHeadlineSuggestion } from '../../core/models/youtube-package.model';
import { DurationPipe } from '../../shared/pipes/duration.pipe';
import { ClipWaveformDirective } from './clip-waveform.directive';
import { StudioEngineService, StudioFontOption, FontOption, TextTemplatePreset, SfxLibraryItem, StickerLibraryItem, TransitionLibraryItem } from './studio-engine.service';
import { environment } from '../../../environments/environment';

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  type: 'clip' | 'overlay' | 'timeline' | 'sfx' | 'subtitle' | 'bgm';
  targetClip?: any;
  targetOverlay?: OverlayItem;
  targetSfx?: EdlSfxClip;
  targetSubtitle?: any;
  seekTime?: number;
}

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, NavbarComponent, SettingsModalComponent, NleIconComponent, ColorGradingPanelComponent, YoutubePackageModalComponent, CoverStudioComponent, DurationPipe, ClipWaveformDirective],
  template: `
    <main class="h-screen w-screen flex flex-col nle-shell bg-[#000000] text-[#F1F5F9] overflow-hidden select-none" (click)="closeContextMenu()">
      <!-- Global Gizli Medya Yükleme Inputu (Her Sekmeden ve Sağ Panelden Tetiklenebilir) -->
      <input
        #assetFileInput
        type="file"
        (change)="onAssetFileSelected($event)"
        accept="image/*,video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.png,.jpg,.jpeg,.gif,.webp,.mp3,.wav,.aac,.m4a,.ogg"
        class="hidden" />

      <!-- 1. ÜST NLE MENÜ & WORKSPACE ÇUBUĞU (FilmCraft / Premiere Pro 32px) -->
      <header class="h-[32px] px-2 bg-[#171717] border-b-2 border-black flex items-center justify-between gap-2 shrink-0 z-30">
        <!-- Sol: Home, Klasik Menüler & Import/Edit/Export -->
        <div class="flex items-center gap-1 min-w-0">
          <a routerLink="/" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] flex items-center justify-center text-[#B8B8B8] hover:text-white shrink-0 transition-colors" title="OtoEdit Projelerim">
            <app-nle-icon name="home" [size]="13" />
          </a>

          <div class="flex items-center gap-0.5 text-[11px]" (click)="$event.stopPropagation()">
            <!-- Dosya ▾ -->
            <div class="relative">
              <button type="button" (click)="toggleTopMenu('file')" [class.bg-[#2A2A2A]]="activeTopMenu() === 'file'" class="px-2 py-0.5 rounded-[2px] text-[#CCCCCC] hover:text-white hover:bg-[#262626] flex items-center gap-1 cursor-pointer">
                <span>Dosya</span>
                <app-nle-icon name="chevron-down" [size]="10" />
              </button>
              <div *ngIf="activeTopMenu() === 'file'" class="absolute left-0 top-full mt-1 w-52 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl z-50 py-1 text-[11px]">
                <button type="button" (click)="openPreRenderModal(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#4A88E5] text-[#E6E6E6] hover:text-white flex items-center justify-between cursor-pointer">
                  <span>Nihai Videoyu Render Et</span>
                  <span class="text-[10px] opacity-75">Export</span>
                </button>
                <button type="button" (click)="openRenderHistoryModal(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex items-center justify-between cursor-pointer">
                  <span>Eski Renderlar</span>
                  <span class="nle-timecode text-[10px] text-[#4A88E5]">{{ renderHistory().length }}</span>
                </button>
                <a routerLink="/photo-studio" (click)="activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex items-center justify-between">
                  <span>Foto Stüdyo</span>
                  <span class="text-[10px] text-[#7A7A7A]">AI</span>
                </a>
                <a [routerLink]="['/project', projectId]" (click)="activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] block">Proje Detayı</a>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <a routerLink="/" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#8E8E8E] block">Projelerim</a>
              </div>
            </div>

            <!-- Düzen ▾ -->
            <div class="relative">
              <button type="button" (click)="toggleTopMenu('edit')" [class.bg-[#2A2A2A]]="activeTopMenu() === 'edit'" class="px-2 py-0.5 rounded-[2px] text-[#CCCCCC] hover:text-white hover:bg-[#262626] flex items-center gap-1 cursor-pointer">
                <span>Düzen</span>
                <app-nle-icon name="chevron-down" [size]="10" />
              </button>
              <div *ngIf="activeTopMenu() === 'edit'" class="absolute left-0 top-full mt-1 w-56 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl z-50 py-1 text-[11px]">
                <button type="button" (click)="undo(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Geri Al</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+Z</span>
                </button>
                <button type="button" (click)="redo(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>İleri Al</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+Y</span>
                </button>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <button type="button" (click)="cutSelectedItem(); activeTopMenu.set(null)" [disabled]="!canCopySelected()" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] disabled:opacity-40 text-[#CCCCCC] flex justify-between cursor-pointer disabled:cursor-not-allowed">
                  <span>Kes</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+X</span>
                </button>
                <button type="button" (click)="copySelectedItem(); activeTopMenu.set(null)" [disabled]="!canCopySelected()" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] disabled:opacity-40 text-[#CCCCCC] flex justify-between cursor-pointer disabled:cursor-not-allowed">
                  <span>Kopyala</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+C</span>
                </button>
                <button type="button" (click)="pasteCopiedItem(); activeTopMenu.set(null)" [disabled]="!clipboardItem" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] disabled:opacity-40 text-[#CCCCCC] flex justify-between cursor-pointer disabled:cursor-not-allowed">
                  <span>Yapıştır</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+V</span>
                </button>
                <button type="button" (click)="duplicateSelectedItems(); activeTopMenu.set(null)" [disabled]="!canCopySelected()" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] disabled:opacity-40 text-[#CCCCCC] flex justify-between cursor-pointer disabled:cursor-not-allowed">
                  <span>Çoğalt</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Ctrl+D</span>
                </button>
                <button type="button" (click)="deleteSelectedItems(); activeTopMenu.set(null)" [disabled]="!canCopySelected()" class="w-full px-3 py-1.5 text-left hover:bg-[#3A2226] disabled:opacity-40 text-rose-300 flex justify-between cursor-pointer disabled:cursor-not-allowed">
                  <span>Sil</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Del</span>
                </button>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <button type="button" (click)="addSplitMarker(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>İmleçten Böl</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">B</span>
                </button>
                <button type="button" (click)="rippleDeleteLeft(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Soldakini Kırp &amp; Birleştir</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">X</span>
                </button>
                <button type="button" (click)="rippleDeleteRight(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Sağdakini Kırp &amp; Birleştir</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">N</span>
                </button>
                <div *ngIf="autoCuts().length > 0" class="h-px bg-[#2C2C2C] my-1"></div>
                <button *ngIf="autoCuts().length > 0" type="button" (click)="openCutAdjustModal(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Kesim Payı Ayarla...</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">ms</span>
                </button>
                <button *ngIf="autoCuts().length > 0" type="button" (click)="restoreCutsByScope('all'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#3A2226] text-rose-300 flex justify-between cursor-pointer">
                  <span>Tüm Kesimleri Geri Al</span><span class="nle-timecode text-[10px]">{{ autoCuts().length }}</span>
                </button>
              </div>
            </div>

            <!-- Görünüm ▾ -->
            <div class="relative">
              <button type="button" (click)="toggleTopMenu('view')" [class.bg-[#2A2A2A]]="activeTopMenu() === 'view'" class="px-2 py-0.5 rounded-[2px] text-[#CCCCCC] hover:text-white hover:bg-[#262626] flex items-center gap-1 cursor-pointer">
                <span>Görünüm &amp; Paneller</span>
                <app-nle-icon name="chevron-down" [size]="10" />
              </button>
              <div *ngIf="activeTopMenu() === 'view'" class="absolute left-0 top-full mt-1 w-60 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl z-50 py-1 text-[11px]">
                <button type="button" (click)="showVerticalGuide916.set(!showVerticalGuide916()); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>9:16 Dikey Kadraj Rehberi</span><span class="text-[10px] text-[#4A88E5]">{{ showVerticalGuide916() ? 'Açık' : 'Kapalı' }}</span>
                </button>
                <button type="button" (click)="toggleSubtitles(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Altyazılar (C)</span><span class="text-[10px] text-[#4A88E5]">{{ showSubtitles() ? 'Açık' : 'Kapalı' }}</span>
                </button>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <button type="button" (click)="focusDockPanel('inspector'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] cursor-pointer">Özellikler Panelini Göster</button>
                <button type="button" (click)="focusDockPanel('color'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] cursor-pointer">Lumetri Renk Panelini Göster</button>
                <button type="button" (click)="focusDockPanel('ai'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] cursor-pointer">AI Yönetmen Panelini Göster</button>
                <button type="button" (click)="focusDockPanel('media'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] cursor-pointer">Medya &amp; SFX Kütüphanesi</button>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <button type="button" (click)="resetNleLayout(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#4A88E5] font-medium cursor-pointer">
                  Panel Düzenini Sıfırla (FilmCraft)
                </button>
              </div>
            </div>

            <!-- AI Yönetmen ▾ -->
            <div class="relative">
              <button type="button" (click)="toggleTopMenu('ai')" [class.bg-[#2A2A2A]]="activeTopMenu() === 'ai'" class="px-2 py-0.5 rounded-[2px] text-[#CCCCCC] hover:text-white hover:bg-[#262626] flex items-center gap-1 cursor-pointer">
                <span>AI</span>
                <app-nle-icon name="chevron-down" [size]="10" />
              </button>
              <div *ngIf="activeTopMenu() === 'ai'" class="absolute left-0 top-full mt-1 w-64 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl z-50 py-1 text-[11px]">
                <button type="button" (click)="openScenarioInspectorModal(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Senaryo &amp; Revize</span><span class="nle-timecode text-[10px] text-[#4A88E5]">{{ masterScriptScenes().length }} sahne</span>
                </button>
                <button type="button" (click)="runScenarioComplianceAudit(true); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] flex justify-between cursor-pointer">
                  <span>Edit-Senaryo Uyum Kontrolü</span>
                </button>
                <button type="button" [disabled]="isScenarioBusy() || onDemandAiLoading()" (click)="reapplyScenarioAndRefreshEdit(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] disabled:opacity-50 cursor-pointer">
                  <span>{{ isScenarioBusy() ? 'Uygulanıyor...' : 'Senaryoyu Tekrar Uygula / Yenile' }}</span>
                </button>
                <div class="h-px bg-[#2C2C2C] my-1"></div>
                <button type="button" (click)="applyAutoDirectorCompose(); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#4A88E5] text-[#E6E6E6] hover:text-white cursor-pointer">
                  <span>Tek Tıkla Oto-Zenginleştir</span>
                </button>
                <button type="button" (click)="focusDockPanel('ai'); activeTopMenu.set(null)" class="w-full px-3 py-1.5 text-left hover:bg-[#2A2A2A] text-[#CCCCCC] cursor-pointer">
                  <span>AI Yönetmen Sekmesini Aç</span>
                </button>
              </div>
            </div>
          </div>

          <span class="text-[#303030] hidden lg:inline">|</span>
          <div class="hidden lg:flex items-center gap-0.5 text-[11px]">
            <button type="button" (click)="triggerAssetUpload('default')" class="px-2 py-0.5 rounded-[2px] text-[#8E8E8E] hover:text-white hover:bg-[#262626] cursor-pointer">İçe Aktar</button>
            <button type="button" (click)="applyWorkspacePreset('edit')" [class.text-white]="activeWorkspace() === 'edit'" [class.font-semibold]="activeWorkspace() === 'edit'" class="px-2 py-0.5 rounded-[2px] text-[#8E8E8E] hover:text-white cursor-pointer">Kurgu</button>
            <button type="button" (click)="openPreRenderModal()" class="px-2 py-0.5 rounded-[2px] text-[#8E8E8E] hover:text-white hover:bg-[#262626] cursor-pointer">Dışa Aktar</button>
          </div>
        </div>

        <!-- Orta: Proje Adı (FilmCraft Center Title) -->
        <div class="hidden md:flex items-center gap-2 min-w-0 max-w-[260px] xl:max-w-[360px]">
          <span class="text-[11px] font-medium text-[#DCDCDC] truncate">{{ project()?.ad || 'Kurgu Projesi' }}</span>
          <span class="text-[10px] text-[#6E6E6E]">— Düzenleniyor</span>
        </div>

        <!-- Sağ: Workspace Seçici, Yardımcılar & Dışa Aktar -->
        <div class="flex items-center gap-1 shrink-0 text-[11px]">
          <div class="hidden xl:flex items-center bg-[#121212] border border-[#2C2C2C] rounded-[2px] p-0.5 mr-1">
            <button type="button" (click)="applyWorkspacePreset('edit')" [ngClass]="activeWorkspace() === 'edit' ? 'bg-[#2C2C2C] text-white font-semibold' : 'text-[#8E8E8E] hover:text-white'" class="px-2 py-0.5 rounded-[1px] cursor-pointer">Kurgu</button>
            <button type="button" (click)="applyWorkspacePreset('color')" [ngClass]="activeWorkspace() === 'color' ? 'bg-[#2C2C2C] text-white font-semibold' : 'text-[#8E8E8E] hover:text-white'" class="px-2 py-0.5 rounded-[1px] cursor-pointer">Renk</button>
            <button type="button" (click)="applyWorkspacePreset('captions')" [ngClass]="activeWorkspace() === 'captions' ? 'bg-[#2C2C2C] text-white font-semibold' : 'text-[#8E8E8E] hover:text-white'" class="px-2 py-0.5 rounded-[1px] cursor-pointer">Altyazı</button>
            <button type="button" (click)="applyWorkspacePreset('audio')" [ngClass]="activeWorkspace() === 'audio' ? 'bg-[#2C2C2C] text-white font-semibold' : 'text-[#8E8E8E] hover:text-white'" class="px-2 py-0.5 rounded-[1px] cursor-pointer">Ses</button>
          </div>

          <button type="button" (click)="openRenderHistoryModal()" class="px-2 py-0.5 rounded-[2px] hover:bg-[#262626] text-[#9E9E9E] hover:text-white flex items-center gap-1 cursor-pointer" title="Geçmiş Renderlar">
            <app-nle-icon name="history" [size]="12" />
            <span *ngIf="renderHistory().length > 0" class="nle-timecode text-[10px] text-[#4A88E5]">{{ renderHistory().length }}</span>
          </button>

          <button type="button" (click)="youtubePackageInitialTab.set('description'); showYoutubePackageModal.set(true)" class="px-2 py-0.5 rounded-[2px] hover:bg-[#262626] text-[#B8B8B8] hover:text-white flex items-center gap-1 cursor-pointer" title="YouTube Paketi ve Kapak Stüdyosu">
            <app-nle-icon name="youtube" [size]="12" />
            <span class="hidden 2xl:inline">YouTube</span>
          </button>

          <button type="button" (click)="openSettingsModal('api')" class="px-2 py-0.5 rounded-[2px] hover:bg-[#262626] text-[#9E9E9E] hover:text-white flex items-center gap-1 cursor-pointer" [title]="'AI Ayarları: ' + settingsService.activeModel()">
            <app-nle-icon name="settings" [size]="12" />
          </button>

          <div class="relative group">
            <button type="button" class="px-1.5 py-0.5 rounded-[2px] hover:bg-[#262626] text-[#9E9E9E] hover:text-white flex items-center cursor-pointer" title="Klavye Kısayolları">
              <app-nle-icon name="keyboard" [size]="12" />
            </button>
            <div class="absolute right-0 top-full mt-1 w-72 p-3 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-50 text-[11px] space-y-1">
              <div class="font-semibold text-white border-b border-[#2C2C2C] pb-1 flex items-center justify-between">
                <span>Pro NLE Kısayolları</span>
                <span class="text-[9px] text-[#7A7A7A]">Sekmeleri sürükleyip taşıyın</span>
              </div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">Oynat / Duraklat:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">Space</kbd></div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">1 / 5 Kare Adım:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">← / → (Shift)</kbd></div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">Baş / Son:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">Home / End</kbd></div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">Böl / Sol Kırp / Sağ Kırp:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">B / X / N</kbd></div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">Mıknatıs / Sığdır / Zoom:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">S / F / +-</kbd></div>
              <div class="flex justify-between"><span class="text-[#9E9E9E]">Hız Mekiği:</span> <kbd class="px-1 bg-[#262626] border border-[#333333] nle-timecode">J / K / L</kbd></div>
            </div>
          </div>

          <button
            type="button"
            (click)="openPreRenderModal()"
            [disabled]="rendering()"
            class="px-2.5 py-0.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] disabled:opacity-50 text-white font-medium text-[11px] flex items-center gap-1 cursor-pointer ml-1 transition-colors">
            <app-nle-icon name="download" [size]="11" />
            <span>{{ rendering() ? 'Kuyrukta...' : 'Dışa Aktar' }}</span>
          </button>
        </div>
      </header>

      <!-- Üst Alan: Taşınabilir Dock Panelleri (topLeft + Monitor + topRight) -->
      <div [style.height.%]="topAreaPercent()" class="min-h-[200px] flex flex-row overflow-hidden shrink-0">

        <!-- 1. SOL ÜST DOCK BÖLGESİ (Varsayılan: Özellikler | AI Yönetmen | Transkript — Sürükle-Bırak Taşınabilir) -->
        <aside
          (mousedown)="activePanel.set('topLeft')"
          (dragover)="onDockZoneDragOver($event, 'topLeft')"
          (dragleave)="onDockZoneDragLeave('topLeft')"
          (drop)="onDockZoneDrop($event, 'topLeft')"
          [style.width.px]="leftPanelCollapsed() ? 30 : leftPanelWidth()"
          [class.nle-dock-active]="activePanel() === 'topLeft'"
          [class.nle-drop-target]="dragOverZone() === 'topLeft'"
          class="nle-dock shrink-0 flex flex-col overflow-hidden bg-[#1D1D1D]">

          <!-- Daraltılmış Dikey Şerit -->
          <div *ngIf="leftPanelCollapsed()" class="flex-1 flex flex-col items-center py-2 gap-1.5 bg-[#171717]">
            <button type="button" (click)="leftPanelCollapsed.set(false); saveNleLayoutPrefs()" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#9E9E9E] hover:text-white flex items-center justify-center cursor-pointer" title="Paneli Genişlet">
              <app-nle-icon name="panel-left" [size]="13" />
            </button>
            <div class="w-4 h-px bg-[#2C2C2C]"></div>
            <button *ngFor="let pid of dockZones().topLeft" type="button" (click)="selectZoneTab('topLeft', pid); leftPanelCollapsed.set(false); saveNleLayoutPrefs()" [class.text-[#4A88E5]]="zoneActivePanel().topLeft === pid" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#8E8E8E] flex items-center justify-center cursor-pointer" [title]="panelMeta[pid].label">
              <app-nle-icon [name]="panelMeta[pid].icon" [size]="13" />
            </button>
          </div>

          <!-- Sürükle-Bırak Sekme Başlığı -->
          <div *ngIf="!leftPanelCollapsed()" class="h-7 flex items-center justify-between border-b border-[#2B2B2B] bg-[#171717] shrink-0">
            <div class="flex items-stretch h-full overflow-x-auto no-scrollbar flex-1">
              <button
                *ngFor="let pid of dockZones().topLeft"
                type="button"
                draggable="true"
                (dragstart)="onPanelTabDragStart($event, pid)"
                (dragend)="onPanelTabDragEnd()"
                (dragover)="onDockZoneDragOver($event, 'topLeft')"
                (drop)="onDockZoneDrop($event, 'topLeft', pid)"
                (click)="selectZoneTab('topLeft', pid)"
                [ngClass]="zoneActivePanel().topLeft === pid ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="px-2.5 h-full text-[11px] flex items-center gap-1.5 whitespace-nowrap cursor-grab active:cursor-grabbing border-r border-[#262626] transition-colors"
                [title]="panelMeta[pid].label + ' (Taşımak için başka panele sürükleyin)'">
                <span class="truncate">{{ panelMeta[pid].label }}</span>
              </button>
            </div>
            <div class="flex items-center px-1 gap-0.5 shrink-0">
              <button *ngIf="dockZones().topLeft.length > 0" type="button" (click)="floatPanel(zoneActivePanel().topLeft)" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Bu paneli serbest pencere yap">
                <app-nle-icon name="external-link" [size]="11" />
              </button>
              <button type="button" (click)="leftPanelCollapsed.set(true); saveNleLayoutPrefs()" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Paneli Daralt">
                <app-nle-icon name="panel-left" [size]="11" />
              </button>
            </div>
          </div>

          <!-- Aktif Sekme Çıkışı (Outlet) -->
          <div [class.hidden]="leftPanelCollapsed()" class="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#1D1D1D]">
            <div *ngIf="dockZones().topLeft.length === 0" class="flex-1 flex flex-col items-center justify-center p-4 text-center text-[11px] text-[#7A7A7A] space-y-2">
              <p>Buradaki tüm paneller taşındı. Herhangi bir sekmeyi buraya sürükleyebilirsiniz.</p>
            </div>
            <ng-container *ngIf="dockZones().topLeft.length > 0">
              <ng-container [ngTemplateOutlet]="getPanelTemplate(zoneActivePanel().topLeft)"></ng-container>
            </ng-container>
          </div>

          <!-- Sol Alt Modül Şablonları (Kalıcı @ViewChild — Yalnızca NgTemplateOutlet ile çizilir) -->
          <ng-template #panelMediaTpl>
          <div
            (dragover)="onAssetDragOver($event)"
            (dragleave)="onAssetDragLeave($event)"
            (drop)="onAssetDrop($event)"
            [class.ring-1]="isDragOver()"
            [class.ring-[#4A88E5]]="isDragOver()"
            class="flex-1 flex flex-col h-full overflow-hidden bg-[#1D1D1D]">
            <!-- İç Alt Sekmeler: Varlıklar | Çıkartma & GIF | Stok Görsel -->
            <div class="h-[26px] flex items-stretch border-b border-[#2A2A2A] bg-[#181818] shrink-0 text-[10px]">
              <button
                type="button"
                (click)="mediaSubTab.set('assets')"
                [ngClass]="mediaSubTab() === 'assets' ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="flex-1 px-2 flex items-center justify-center gap-1 cursor-pointer transition-colors">
                <span>Varlıklar</span>
                <span class="nle-timecode text-[9px] text-[#7A7A7A]">({{ assets().length }})</span>
              </button>
              <button
                type="button"
                (click)="mediaSubTab.set('stickers')"
                [ngClass]="mediaSubTab() === 'stickers' ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="flex-1 px-2 flex items-center justify-center cursor-pointer transition-colors">
                <span>Çıkartma &amp; GIF</span>
              </button>
              <button
                type="button"
                (click)="mediaSubTab.set('stock')"
                [ngClass]="mediaSubTab() === 'stock' ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="flex-1 px-2 flex items-center justify-center cursor-pointer transition-colors">
                <span>Stok Görsel</span>
              </button>
            </div>

            <!-- Alt Sekme 1: Proje Varlıkları -->
            <ng-container *ngIf="mediaSubTab() === 'assets'">
              <!-- Kompakt 1 Satır Monokrom Aksiyon Çubuğu -->
              <div class="grid grid-cols-4 gap-1 p-1.5 border-b border-[#262626] bg-[#191919] shrink-0">
                <button
                  type="button"
                  (click)="triggerAssetUpload('default')"
                  class="py-1 px-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#DCDCDC] hover:text-white text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  title="MP4, MOV, MKV, PNG, JPG, GIF, MP3, WAV yükle">
                  <app-nle-icon name="plus" [size]="10" class="text-[#4A88E5]" />
                  <span>Yükle</span>
                </button>
                <button
                  type="button"
                  (click)="triggerAssetUpload('broll')"
                  class="py-1 px-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#DCDCDC] hover:text-white text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  title="İmlecin olduğu saniyeye Tam Ekran B-Roll video katmanı ekler">
                  <app-nle-icon name="film" [size]="10" />
                  <span>B-Roll</span>
                </button>
                <button
                  type="button"
                  (click)="triggerAssetUpload('pip')"
                  class="py-1 px-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#DCDCDC] hover:text-white text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  title="İmlecin olduğu saniyeye PiP katmanı ekler">
                  <app-nle-icon name="image" [size]="10" />
                  <span>PiP</span>
                </button>
                <button
                  type="button"
                  (click)="showPhotoStudioModal.set(true)"
                  class="py-1 px-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#DCDCDC] hover:text-white text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  title="AI Görsel Tasarla / Foto Stüdyo">
                  <app-nle-icon name="wand" [size]="10" class="text-[#4A88E5]" />
                  <span>Stüdyo</span>
                </button>
              </div>

              <!-- Yükleniyor Şeridi -->
              <div *ngIf="isUploadingAsset()" class="px-2.5 py-1.5 bg-[#161616] border-b border-[#2C2C2C] flex items-center gap-2 shrink-0">
                <div class="w-3.5 h-3.5 border-2 border-[#4A88E5] border-t-transparent rounded-full animate-spin shrink-0"></div>
                <span class="text-[10px] text-[#4A88E5] font-medium">Medya yükleniyor...</span>
              </div>

              <!-- Varlık Yokken Temiz Sürükle-Bırak Kutusu -->
              <div
                *ngIf="assets().length === 0 && !isUploadingAsset()"
                (click)="triggerAssetUpload('default')"
                [ngClass]="isDragOver() ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#333333] hover:border-[#4E4E4E] bg-[#161616]'"
                class="m-2 flex-1 rounded-[2px] border border-dashed flex flex-col items-center justify-center text-center p-3 cursor-pointer transition-colors">
                <app-nle-icon name="folder" [size]="20" class="text-[#6E6E6E] mb-1.5" />
                <p class="text-[11px] text-[#CCCCCC] font-medium">Dosya sürükleyin veya + Yükle'ye tıklayın</p>
                <p class="text-[9px] text-[#7A7A7A] mt-0.5">MP4, MOV, MKV, PNG, JPG, GIF, MP3, WAV</p>
              </div>

              <!-- Yüklenen Dosyalar Izgarası -->
              <div *ngIf="assets().length > 0" class="flex-1 min-h-0 overflow-y-auto p-2">
                <div class="grid grid-cols-2 gap-1.5">
                  <div
                    *ngFor="let asset of assets()"
                    class="bg-[#161616] border border-[#2C2C2C] rounded-[2px] overflow-hidden flex flex-col hover:border-[#4A88E5] transition-colors">
                    <div class="aspect-video relative bg-[#0E0E0E] overflow-hidden">
                      <img *ngIf="isImageAsset(asset)" [src]="asset.url" [alt]="asset.dosyaAdi" class="w-full h-full object-cover" />
                      <video *ngIf="isVideoAsset(asset)" [src]="asset.url" muted preload="metadata" (loadedmetadata)="onMediaAssetMetadataLoaded(asset, $event)" class="w-full h-full object-cover"></video>
                      <div *ngIf="!isImageAsset(asset) && !isVideoAsset(asset)" class="w-full h-full flex flex-col items-center justify-center bg-[#181818] p-1 text-center">
                        <app-nle-icon name="music" [size]="16" class="text-[#8E8E8E]" />
                      </div>
                      <span *ngIf="isVideoAsset(asset) && getAssetDurationSec(asset) as durSec"
                            class="absolute top-1 left-1 px-1 py-0.5 rounded-[1px] bg-black/80 text-[#DCDCDC] nle-timecode text-[8px] border border-[#333333] pointer-events-none">
                        {{ formatAssetDuration(durSec) }}
                      </span>
                      <button
                        type="button"
                        (click)="$event.stopPropagation(); deleteAsset(asset.id)"
                        class="absolute top-1 right-1 w-4 h-4 rounded-[1px] bg-black/80 hover:bg-rose-600 text-[#B8B8B8] hover:text-white text-[9px] flex items-center justify-center cursor-pointer"
                        title="Medyayı Sil">
                        ×
                      </button>
                      <div class="absolute bottom-0 inset-x-0 bg-black/75 px-1.5 py-0.5 truncate text-[9px] text-[#E0E0E0]">
                        {{ asset.dosyaAdi }}
                      </div>
                    </div>

                    <div class="p-1 bg-[#181818] border-t border-[#262626] flex flex-col gap-1">
                      <ng-container *ngIf="isVideoAsset(asset)">
                        <div class="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            (click)="$event.stopPropagation(); addAssetOverlay(asset, getAssetDurationSec(asset) ?? undefined, true)"
                            class="py-0.5 px-1 bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] text-[9px] font-medium rounded-[2px] cursor-pointer truncate"
                            title="İmlecin olduğu saniyeye Tam Ekran B-Roll video katmanı olarak ekle">
                            B-Roll
                          </button>
                          <button
                            type="button"
                            (click)="$event.stopPropagation(); addAssetOverlay(asset, getAssetDurationSec(asset) ?? undefined, false)"
                            class="py-0.5 px-1 bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] text-[9px] font-medium rounded-[2px] cursor-pointer truncate"
                            title="İmlecin olduğu saniyeye PiP video katmanı olarak ekle">
                            PiP
                          </button>
                        </div>
                        <button
                          type="button"
                          (click)="$event.stopPropagation(); appendAssetVideoToMainTrack(asset, 'end', getAssetDurationSec(asset) ?? undefined)"
                          class="py-0.5 px-1 bg-[#222222] hover:bg-[#2F6BDF] text-[#B8B8B8] hover:text-white border border-[#303030] text-[9px] rounded-[2px] w-full cursor-pointer truncate"
                          title="Videoyu ana kanala (V1) ayrı klip olarak birleştir">
                          + Ana Kanala (V1)
                        </button>
                      </ng-container>
                      <button
                        *ngIf="isImageAsset(asset)"
                        type="button"
                        (click)="$event.stopPropagation(); addAssetOverlay(asset)"
                        class="py-0.5 px-1 bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] font-medium text-[9px] rounded-[2px] w-full cursor-pointer">
                        + Katmana Ekle
                      </button>
                      <button
                        *ngIf="isAudioAsset(asset)"
                        type="button"
                        (click)="$event.stopPropagation(); addAssetAudioToSfxTrack(asset)"
                        class="py-0.5 px-1 bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] font-medium text-[9px] rounded-[2px] w-full cursor-pointer">
                        + SFX (A2) Ekle
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </ng-container>

            <!-- Alt Sekme 2: GIPHY + Noto + Iconify Çıkartma & GIF -->
            <div *ngIf="mediaSubTab() === 'stickers'" class="flex-1 flex flex-col overflow-hidden p-2 space-y-1.5">
              <div class="flex gap-1 shrink-0">
                <input
                  type="text"
                  [ngModel]="stickerSearchQuery()"
                  (ngModelChange)="onStickerSearchInput($event)"
                  placeholder="GIF & çıkartma ara (ok, abone ol, ateş, kalp)..."
                  class="flex-1 bg-[#141414] border border-[#303030] rounded-[2px] px-2 py-1 text-[10px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] outline-none" />
                <button
                  *ngIf="stickerSearchQuery()"
                  type="button"
                  (click)="onStickerSearchInput('')"
                  class="px-2 py-1 bg-[#262626] text-[#9E9E9E] hover:text-white border border-[#333333] rounded-[2px] text-[10px] cursor-pointer">
                  ×
                </button>
              </div>

              <!-- Kaynak Seçici -->
              <div class="grid grid-cols-5 gap-1 text-[9px] shrink-0">
                <button type="button" (click)="setStickerSource('all')" [ngClass]="selectedStickerSource() === 'all' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="py-0.5 rounded-[2px] border cursor-pointer">Tümü</button>
                <button type="button" (click)="setStickerSource('giphy_stickers')" [ngClass]="selectedStickerSource() === 'giphy_stickers' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="py-0.5 rounded-[2px] border cursor-pointer">Sticker</button>
                <button type="button" (click)="setStickerSource('giphy_gifs')" [ngClass]="selectedStickerSource() === 'giphy_gifs' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="py-0.5 rounded-[2px] border cursor-pointer">GIF</button>
                <button type="button" (click)="setStickerSource('noto_animated')" [ngClass]="selectedStickerSource() === 'noto_animated' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="py-0.5 rounded-[2px] border cursor-pointer">Noto</button>
                <button type="button" (click)="setStickerSource('iconify')" [ngClass]="selectedStickerSource() === 'iconify' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="py-0.5 rounded-[2px] border cursor-pointer">Vektör</button>
              </div>

              <!-- Kategori Çipleri -->
              <div class="flex items-center gap-1 overflow-x-auto pb-0.5 text-[9px] no-scrollbar shrink-0">
                <button type="button" (click)="selectedStickerCategory.set('all')" [ngClass]="selectedStickerCategory() === 'all' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Tümü ({{ studio.stickerLibrary.length }})</button>
                <button type="button" (click)="selectedStickerCategory.set('animated')" [ngClass]="selectedStickerCategory() === 'animated' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Hareketli GIF</button>
                <button type="button" (click)="selectedStickerCategory.set('emoji')" [ngClass]="selectedStickerCategory() === 'emoji' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Emoji</button>
                <button type="button" (click)="selectedStickerCategory.set('social')" [ngClass]="selectedStickerCategory() === 'social' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Sosyal</button>
                <button type="button" (click)="selectedStickerCategory.set('badge')" [ngClass]="selectedStickerCategory() === 'badge' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Rozet</button>
                <button type="button" (click)="selectedStickerCategory.set('arrow')" [ngClass]="selectedStickerCategory() === 'arrow' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Oklar</button>
                <button type="button" (click)="selectedStickerCategory.set('fx')" [ngClass]="selectedStickerCategory() === 'fx' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Efekt</button>
              </div>

              <!-- Çıkartma Izgarası -->
              <div class="flex-1 min-h-0 overflow-y-auto grid grid-cols-3 gap-1.5 content-start pr-0.5">
                <button
                  type="button"
                  *ngFor="let stk of filteredStickers()"
                  (click)="addStickerOverlay(stk)"
                  class="p-1.5 rounded-[2px] bg-[#161616] border border-[#2C2C2C] hover:border-[#4A88E5] hover:bg-[#242424] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer group relative"
                  [title]="stk.name + ' Ekle'">
                  <span *ngIf="stk.isAnimated" class="absolute top-0.5 right-0.5 px-1 rounded-[1px] bg-[#3A2226] text-[#E6A1A8] text-[7px] font-medium">GIF</span>
                  <img [src]="stk.dataUrl" [alt]="stk.name" loading="lazy" class="h-7 object-contain" />
                  <span class="text-[8px] text-[#CCCCCC] truncate w-full text-center">{{ stk.name }}</span>
                </button>
              </div>

              <!-- Özel GIF URL -->
              <div class="flex gap-1 pt-1 border-t border-[#262626] shrink-0">
                <input
                  type="text"
                  #gifUrlInput
                  placeholder="GIF / WebP / PNG URL yapıştır..."
                  class="flex-1 bg-[#141414] border border-[#303030] rounded-[2px] px-2 py-1 text-[10px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] outline-none" />
                <button
                  type="button"
                  (click)="gifUrlInput.value && addImageOverlayFromUrl(gifUrlInput.value, 'Hareketli GIF'); gifUrlInput.value = ''"
                  class="px-2 py-1 bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] rounded-[2px] text-[10px] font-medium cursor-pointer shrink-0">
                  + Ekle
                </button>
              </div>
            </div>

            <!-- Alt Sekme 3: B-Roll & Stok Görsel Arama -->
            <div *ngIf="mediaSubTab() === 'stock'" class="flex-1 flex flex-col overflow-hidden p-2 space-y-1.5">
              <div class="flex gap-1 shrink-0">
                <input
                  type="text"
                  [ngModel]="stockSearchQuery()"
                  (ngModelChange)="onStockSearchInput($event)"
                  placeholder="Ücretsiz görsel ara (mahkeme, kitap, uzay)..."
                  class="flex-1 bg-[#141414] border border-[#303030] rounded-[2px] px-2 py-1 text-[10px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] outline-none" />
                <button
                  *ngIf="stockSearchQuery()"
                  type="button"
                  (click)="onStockSearchInput('')"
                  class="px-2 py-1 bg-[#262626] text-[#9E9E9E] hover:text-white border border-[#333333] rounded-[2px] text-[10px] cursor-pointer">
                  ×
                </button>
              </div>

              <div class="flex items-center gap-1 overflow-x-auto pb-0.5 text-[9px] no-scrollbar shrink-0">
                <button
                  type="button"
                  *ngFor="let cat of stockCategories"
                  (click)="selectedStockCategory.set(cat.id); onStockSearchInput('')"
                  [ngClass]="selectedStockCategory() === cat.id && !stockSearchQuery() ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
                  class="px-2 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
                  {{ cat.name }}
                </button>
              </div>

              <div class="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 gap-1.5 content-start pr-0.5">
                <div *ngFor="let img of currentCategoryImages()" class="aspect-video bg-[#161616] border border-[#2C2C2C] rounded-[2px] overflow-hidden relative group hover:border-[#4A88E5]">
                  <img [src]="img.thumb" [alt]="img.title" loading="lazy" class="w-full h-full object-cover" />
                  <div class="absolute inset-0 bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 p-1">
                    <span class="text-[9px] text-white font-medium truncate max-w-full text-center">{{ img.title }}</span>
                    <button (click)="$event.stopPropagation(); addImageOverlayFromUrl(img.url, img.title)" class="px-2 py-0.5 bg-[#2F6BDF] text-white text-[9px] rounded-[2px] font-medium w-full cursor-pointer hover:bg-[#4A88E5]">+ Katmana Ekle</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </ng-template>

          <ng-template #panelSfxTpl>
          <div class="flex-1 flex flex-col h-full overflow-hidden bg-[#1D1D1D]">
            <div class="flex-1 p-2 overflow-y-auto space-y-2">
              <!-- Stüdyo Ses Master (-14 LUFS & Genel SFX Ses Kontrolü) -->
              <div class="p-2 rounded-[2px] bg-[#171717] border border-[#2B2B2B] space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-semibold text-[#DCDCDC] uppercase tracking-wider">Ses Master &amp; Normalizasyon</span>
                  <span class="text-[9px] text-[#7A7A7A] nle-timecode">-14 LUFS</span>
                </div>
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-[#CCCCCC]">YouTube / Reels Otomatik Denge</span>
                  <input type="checkbox" [checked]="normalizeAudio()" (change)="toggleNormalizeAudio($any($event.target).checked)" class="rounded-[2px] accent-[#4A88E5] cursor-pointer w-3.5 h-3.5" />
                </div>

                <!-- Genel SFX Seviyesi -->
                <div class="pt-1.5 border-t border-[#2A2A2A] space-y-1">
                  <div class="flex items-center justify-between text-[10px]">
                    <span class="text-[#B8B8B8] font-medium">Genel SFX Çıkışı</span>
                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        (click)="toggleSfxMute($event)"
                        [ngClass]="sfxMuted() ? 'bg-[#3A2226] text-rose-300 border-rose-500/40' : 'bg-[#262626] text-[#CCCCCC] border-[#333333] hover:text-white'"
                        class="px-1.5 py-0.5 rounded-[2px] border text-[9px] cursor-pointer">
                        {{ sfxMuted() ? 'Sessizde' : 'Açık' }}
                      </button>
                      <span class="nle-timecode text-[#4A88E5] font-medium min-w-[30px] text-right">
                        %{{ sfxMuted() ? 0 : (sfxMasterVolume() * 100).toFixed(0) }}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="200"
                    step="5"
                    [value]="sfxMuted() ? 0 : (sfxMasterVolume() * 100)"
                    (input)="onSfxMasterVolumePercentInput($any($event.target).value)"
                    (change)="persistSfxMasterSettings()"
                    class="w-full cursor-pointer" />
                  <div class="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      *ngFor="let p of [0, 35, 70, 100, 150]"
                      (click)="onSfxMasterVolumePercentInput(p); persistSfxMasterSettings()"
                      [ngClass]="!sfxMuted() && Math.round(sfxMasterVolume() * 100) === p ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#303030] hover:text-white'"
                      class="flex-1 py-0.5 rounded-[2px] border text-[9px] nle-timecode cursor-pointer transition-colors">
                      %{{ p }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Ses Efektleri Arama ve Liste -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-semibold text-[#B8B8B8] uppercase tracking-wider">Ses Efektleri ({{ filteredSfxLibrary().length }})</span>
                  <div class="flex items-center gap-1.5">
                    <button type="button" (click)="triggerAssetUpload()" class="px-1.5 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[9px] text-[#DCDCDC] cursor-pointer">+ Ses Yükle</button>
                    <button type="button" (click)="isBgmSelectorOpen.set(true)" class="px-1.5 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[9px] text-[#DCDCDC] cursor-pointer">BGM</button>
                  </div>
                </div>

                <div class="flex gap-1">
                  <input
                    type="text"
                    [ngModel]="sfxSearchQuery()"
                    (ngModelChange)="onSfxSearchInput($event)"
                    placeholder="SFX ara: typing, whoosh, pop, gong..."
                    class="flex-1 bg-[#141414] border border-[#303030] rounded-[2px] px-2 py-1 text-[10px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] outline-none" />
                  <button
                    *ngIf="sfxSearchQuery()"
                    type="button"
                    (click)="onSfxSearchInput('')"
                    class="px-2 py-1 bg-[#262626] text-[#9E9E9E] hover:text-white border border-[#333333] rounded-[2px] text-[10px] cursor-pointer">
                    ×
                  </button>
                </div>

                <div class="flex items-center gap-1 overflow-x-auto pb-0.5 text-[9px] no-scrollbar">
                  <button type="button" (click)="selectedSfxCategory.set('all')" [ngClass]="selectedSfxCategory() === 'all' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Tümü ({{ studio.sfxLibrary.length }})</button>
                  <button type="button" (click)="selectedSfxCategory.set('whoosh')" [ngClass]="selectedSfxCategory() === 'whoosh' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Whoosh</button>
                  <button type="button" (click)="selectedSfxCategory.set('pop')" [ngClass]="selectedSfxCategory() === 'pop' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Pop &amp; Vlog</button>
                  <button type="button" (click)="selectedSfxCategory.set('foley')" [ngClass]="selectedSfxCategory() === 'foley' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Foley</button>
                  <button type="button" (click)="selectedSfxCategory.set('funny')" [ngClass]="selectedSfxCategory() === 'funny' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Komik</button>
                  <button type="button" (click)="selectedSfxCategory.set('ui')" [ngClass]="selectedSfxCategory() === 'ui' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Bildirim</button>
                  <button type="button" (click)="selectedSfxCategory.set('cinematic')" [ngClass]="selectedSfxCategory() === 'cinematic' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Sinematik</button>
                  <button type="button" (click)="selectedSfxCategory.set('impact')" [ngClass]="selectedSfxCategory() === 'impact' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Darbe</button>
                  <button type="button" (click)="selectedSfxCategory.set('riser')" [ngClass]="selectedSfxCategory() === 'riser' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Riser</button>
                  <button type="button" (click)="selectedSfxCategory.set('ambience')" [ngClass]="selectedSfxCategory() === 'ambience' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Atmosfer</button>
                  <button type="button" (click)="selectedSfxCategory.set('musical')" [ngClass]="selectedSfxCategory() === 'musical' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'" class="px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer">Müzikal</button>
                </div>
              </div>

              <!-- SFX Kartları -->
              <div class="space-y-1">
                <div
                  *ngFor="let sfx of filteredSfxLibrary()"
                  [ngClass]="activePreviewSfx()?.id === sfx.id ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2C2C2C] bg-[#161616] hover:border-[#444444]'"
                  class="p-1.5 rounded-[2px] border flex items-center justify-between gap-2 transition-colors">
                  <div class="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      (click)="previewSfxItem(sfx)"
                      class="w-6 h-6 rounded-[2px] bg-[#262626] hover:bg-[#2F6BDF] text-[#CCCCCC] hover:text-white border border-[#333333] flex items-center justify-center text-[10px] shrink-0 transition-colors cursor-pointer"
                      title="Sesi Dinle">
                      ▶
                    </button>
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="text-[11px] font-medium text-[#E0E0E0] truncate">{{ sfx.name }}</span>
                        <span class="text-[9px] nle-timecode text-[#4A88E5]">{{ sfx.duration }}s</span>
                      </div>
                      <p class="text-[9px] text-[#7A7A7A] truncate">{{ sfx.description }}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    (click)="addSfxToTimeline(sfx)"
                    class="px-2 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#2F6BDF] text-[#DCDCDC] hover:text-white border border-[#333333] text-[10px] font-medium shrink-0 cursor-pointer transition-colors"
                    title="İmlecin olduğu saniyeye (A2 Kanalına) ekle">
                    +
                  </button>
                </div>
              </div>
            </div>

            <!-- Aktif Dinlenen SFX Alt Çubuğu -->
            <div *ngIf="activePreviewSfx() as curSfx" class="px-2.5 py-1.5 bg-[#141414] border-t border-[#2B2B2B] flex items-center justify-between gap-2 shrink-0">
              <div class="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  (click)="previewSfxItem(curSfx)"
                  class="w-6 h-6 rounded-[2px] bg-[#2F6BDF] text-white flex items-center justify-center text-[10px] shrink-0 cursor-pointer">
                  ▶
                </button>
                <div class="min-w-0">
                  <div class="text-[10px] font-medium text-white truncate">{{ curSfx.name }}</div>
                  <div class="text-[9px] nle-timecode text-[#8E8E8E]">{{ curSfx.duration.toFixed(1) }}s</div>
                </div>
              </div>
              <button
                type="button"
                (click)="addSfxToTimeline(curSfx)"
                class="px-2 py-0.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[10px] font-medium shrink-0 cursor-pointer">
                + Ekle
              </button>
            </div>
          </div>
          </ng-template>

          <ng-template #panelAiTpl>
          <div class="flex-1 flex flex-col h-full overflow-hidden bg-[#1D1D1D]">
            <div #chatMessagesContainer class="flex-1 p-2.5 overflow-y-auto space-y-2.5">

              <!-- OTONOM VİDEO YÖNETMENİ (FilmCraft Nötr Grafit Tasarım) -->
              <div class="p-2.5 rounded-[2px] bg-[#141414] border border-[#2C2C2C] space-y-2">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-1.5">
                    <app-nle-icon name="sparkles" [size]="12" class="text-[#4A88E5]" />
                    <span class="text-[11px] font-semibold text-[#DCDCDC]">Otonom Video Yönetmeni</span>
                  </div>
                  <button
                    type="button"
                    (click)="generateAiDirectorSuggestions()"
                    class="px-2 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] text-[#4A88E5] border border-[#333333] text-[10px] font-medium transition-colors cursor-pointer">
                    Analiz Et ({{ pendingSuggestions().length }})
                  </button>
                </div>

                <!-- Tek Ana Aksiyon -->
                <button
                  type="button"
                  (click)="applyAutoDirectorCompose()"
                  class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                  <app-nle-icon name="wand" [size]="12" />
                  <span>Videoyu Otomatik Kurgula</span>
                </button>

                <!-- Senaryo Kontrol, Uyum Denetimi & Yeniden Uygulama -->
                <div class="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    (click)="openScenarioInspectorModal()"
                    class="py-1 px-1.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#333333] text-[10px] font-medium text-[#CCCCCC] cursor-pointer text-center"
                    title="Kurgu senaryosunu aç, kontrol et ve revize et">
                    Senaryo
                  </button>
                  <button
                    type="button"
                    (click)="runScenarioComplianceAudit(true)"
                    class="py-1 px-1.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#333333] text-[10px] font-medium text-[#CCCCCC] cursor-pointer text-center"
                    title="Edit senaryoya uyuyor mu kontrol et">
                    Uyum Kontrol
                  </button>
                  <button
                    type="button"
                    [disabled]="isScenarioBusy()"
                    (click)="reapplyScenarioAndRefreshEdit()"
                    class="py-1 px-1.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#333333] text-[10px] font-medium text-[#CCCCCC] cursor-pointer text-center disabled:opacity-50"
                    title="Senaryodaki kurguyu ve revizyonları timeline'a tekrar uygula">
                    Yenile
                  </button>
                </div>

                <!-- İhtiyaç Anında AI İşlemleri -->
                <div class="pt-1.5 border-t border-[#262626] space-y-1">
                  <span class="text-[9px] font-semibold text-[#8E8E8E] uppercase tracking-wider block">İhtiyaç Anında AI</span>
                  <div class="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      [disabled]="onDemandAiLoading()"
                      (click)="triggerOnDemandAi({ autoSubtitles: true })"
                      class="py-1 px-1.5 rounded-[2px] bg-[#222222] hover:bg-[#2E2E2E] border border-[#303030] text-[10px] text-[#B8B8B8] hover:text-white cursor-pointer disabled:opacity-50">
                      Altyazı
                    </button>
                    <button
                      type="button"
                      [disabled]="onDemandAiLoading()"
                      (click)="triggerOnDemandAi({ autoJumpcut: true, autoSubtitles: true })"
                      class="py-1 px-1.5 rounded-[2px] bg-[#222222] hover:bg-[#2E2E2E] border border-[#303030] text-[10px] text-[#B8B8B8] hover:text-white cursor-pointer disabled:opacity-50">
                      Oto-Kesim
                    </button>
                    <button
                      type="button"
                      [disabled]="onDemandAiLoading()"
                      (click)="triggerOnDemandAi({ autoBroll: true, autoSubtitles: true, autoDirector: true })"
                      class="py-1 px-1.5 rounded-[2px] bg-[#222222] hover:bg-[#2E2E2E] border border-[#303030] text-[10px] text-[#B8B8B8] hover:text-white cursor-pointer disabled:opacity-50">
                      AI B-Roll
                    </button>
                  </div>
                  <div *ngIf="onDemandAiStatus()" class="text-[10px] text-[#4A88E5] nle-timecode flex items-center gap-1 pt-0.5">
                    <span class="w-1.5 h-1.5 rounded-full bg-[#4A88E5] animate-ping"></span>
                    <span>{{ onDemandAiStatus() }}</span>
                  </div>
                </div>

                <div *ngIf="pendingSuggestions().length === 0" class="p-2 rounded-[2px] bg-[#1D1D1D] border border-[#2A2A2A] text-center space-y-1.5">
                  <p class="text-[10px] text-[#8E8E8E]">Bu proje için henüz aktif yönetmen önerisi yok.</p>
                  <button
                    type="button"
                    (click)="generateAiDirectorSuggestions()"
                    class="px-2.5 py-1 rounded-[2px] bg-[#262626] hover:bg-[#303030] text-[#4A88E5] border border-[#333333] font-medium text-[10px] cursor-pointer">
                    5 Kurgu Önerisi Üret
                  </button>
                </div>

                <!-- Proaktif Öneri Kartları -->
                <div *ngIf="pendingSuggestions().length > 0" class="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  <div
                    *ngFor="let sug of pendingSuggestions()"
                    class="p-2 rounded-[2px] bg-[#1D1D1D] border border-[#2C2C2C] hover:border-[#4A88E5] space-y-1 transition-colors">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-[9px] px-1.5 py-0.5 rounded-[2px] bg-[#262626] text-[#B8B8B8]">{{ sug.category || 'AI Önerisi' }}</span>
                      <span class="text-[10px] nle-timecode text-[#4A88E5] cursor-pointer hover:underline" (click)="seekToTranscript(sug.timestamp)">
                        {{ sug.timestamp }}s ({{ sug.duration }}s)
                      </span>
                    </div>
                    <p class="text-[11px] font-medium text-[#E6E6E6]">{{ sug.title }}</p>
                    <p class="text-[10px] text-[#8E8E8E] leading-snug">{{ sug.reason }}</p>
                    <div class="flex items-center gap-1 pt-1">
                      <button
                        type="button"
                        (click)="seekToTranscript(sug.timestamp)"
                        class="px-2 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#333333] text-[#CCCCCC] text-[10px] cursor-pointer">
                        Git
                      </button>
                      <button
                        type="button"
                        (click)="acceptSuggestion(sug)"
                        class="flex-1 py-0.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[10px] font-medium cursor-pointer">
                        Uygula
                      </button>
                      <button
                        type="button"
                        (click)="rejectSuggestion(sug)"
                        class="px-2 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#3A2226] text-[#9E9E9E] hover:text-rose-300 text-[10px] cursor-pointer">
                        ×
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div *ngIf="chatMessages().length === 0" class="text-center py-3 text-slate-500 text-xs">
                <p class="mb-2 font-medium">💡 Doğal dille kurgu komutu verin:</p>
                <div class="space-y-1.5 text-slate-300 text-[11px]">
                  <p class="p-2 rounded-lg bg-dark-900 border border-slate-800 cursor-pointer hover:border-brand-cyan/60 transition-colors" (click)="setPrompt('Girişteki sessizlikleri kes')">"Girişteki sessizlikleri kes"</p>
                  <p class="p-2 rounded-lg bg-dark-900 border border-slate-800 cursor-pointer hover:border-brand-cyan/60 transition-colors" (click)="setPrompt('10. saniyeye Kanala Abone Ol yazısı koy')">"10. saniyeye Kanala Abone Ol yazısı koy"</p>
                </div>
              </div>

              <div *ngFor="let msg of chatMessages()" [ngClass]="msg.rol === 'user' ? 'flex justify-end' : 'flex justify-start'">
                <div 
                  [ngClass]="msg.rol === 'user' ? 'bg-gradient-to-r from-brand-blue to-brand-indigo text-white rounded-2xl rounded-tr-none' : 'bg-dark-900 border border-slate-700/60 text-slate-200 rounded-2xl rounded-tl-none'"
                  class="max-w-[90%] p-3 text-xs shadow-md space-y-1.5">
                  <p class="leading-relaxed">{{ msg.mesaj }}</p>
                  
                  <div *ngIf="msg.patchDurumu === 'pending'" class="mt-2 flex gap-1.5">
                    <button (click)="previewPatch(msg)" [ngClass]="previewMessageId() === msg.id ? 'bg-sky-500/40 text-sky-300' : 'bg-sky-500/20 text-sky-400'" class="flex-1 py-1 text-[10px] hover:bg-sky-500/40 border border-sky-500/50 rounded font-bold">
                      {{ previewMessageId() === msg.id ? '👀 İzleniyor' : '🔍 Önizle' }}
                    </button>
                    <button (click)="applyPatch(msg)" class="flex-1 py-1 text-[10px] bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 border border-emerald-500/50 rounded font-bold">Onayla</button>
                    <button (click)="cancelPatch(msg)" class="flex-1 py-1 text-[10px] bg-rose-500/20 hover:bg-rose-500/40 text-rose-400 border border-rose-500/50 rounded font-bold">İptal</button>
                  </div>

                  <!-- Dinamik Clarification Formu -->
                  <div *ngIf="msg.patchDurumu === 'clarification' && msg.formFields" class="mt-2 p-2.5 bg-dark-950 border border-brand-cyan/40 rounded-xl space-y-2.5 shadow-lg">
                     <span class="text-[10px] text-brand-cyan font-bold uppercase tracking-wider block border-b border-slate-800 pb-1">
                       ⚙️ Katman Özelliklerini Belirleyin
                     </span>
                     <div *ngFor="let field of msg.formFields" class="space-y-1">
                        <label class="text-[10px] text-slate-300 font-medium flex justify-between">
                          <span>{{ field.label }}</span>
                          <span *ngIf="field.required" class="text-rose-400 text-[9px]">*Zorunlu</span>
                        </label>
                        <input *ngIf="field.type === 'text'" type="text" [ngModel]="msg.formData?.[field.id] || field.defaultValue" (ngModelChange)="updateFormData(msg, field.id, $event)" placeholder="Metin giriniz..." class="w-full bg-dark-900 border border-slate-700 rounded p-1.5 text-xs text-white outline-none" />
                        <input *ngIf="field.type === 'number'" type="number" [ngModel]="msg.formData?.[field.id] || field.defaultValue" (ngModelChange)="updateFormData(msg, field.id, $event)" class="w-full bg-dark-900 border border-slate-700 rounded p-1.5 text-xs text-white outline-none" />
                        
                        <!-- Renk Seçici -->
                        <div *ngIf="field.type === 'color'" class="space-y-1.5">
                          <div class="flex flex-wrap gap-1 items-center">
                            <button *ngFor="let c of colorPalette" type="button" (click)="updateFormData(msg, field.id, c)" [style.backgroundColor]="c" [ngClass]="(msg.formData?.[field.id] || field.defaultValue) === c ? 'ring-2 ring-brand-cyan scale-110' : 'opacity-80 hover:opacity-100'" class="w-5 h-5 rounded-full border border-white/20 transition-all"></button>
                          </div>
                          <div class="flex items-center gap-2 bg-dark-900 p-1 rounded border border-slate-700">
                            <input type="color" [ngModel]="msg.formData?.[field.id] || field.defaultValue || '#FACC15'" (ngModelChange)="updateFormData(msg, field.id, $event)" class="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0" />
                            <input type="text" [ngModel]="msg.formData?.[field.id] || field.defaultValue || '#FACC15'" (ngModelChange)="updateFormData(msg, field.id, $event)" class="bg-transparent text-[11px] font-mono text-slate-200 outline-none w-16 uppercase font-semibold" maxlength="7" />
                          </div>
                        </div>

                        <!-- 16:9 Mini Stage Konum Seçici -->
                        <div *ngIf="field.type === 'position'" class="space-y-1">
                          <div (click)="onMiniStageClick($event, msg, field.id)" class="w-full aspect-video bg-black border border-slate-700 rounded relative overflow-hidden cursor-crosshair select-none">
                            <div class="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-20">
                              <div class="border-r border-b border-slate-400"></div><div class="border-r border-b border-slate-400"></div><div class="border-b border-slate-400"></div>
                              <div class="border-r border-b border-slate-400"></div><div class="border-r border-b border-slate-400"></div><div class="border-b border-slate-400"></div>
                            </div>
                            <div class="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center" [style.left.%]="getMarkerPosition(msg, field).x" [style.top.%]="getMarkerPosition(msg, field).y">
                              <div class="w-3 h-3 rounded-full bg-brand-cyan border-2 border-white animate-pulse"></div>
                            </div>
                          </div>
                        </div>

                        <select *ngIf="field.type === 'select'" [ngModel]="msg.formData?.[field.id] || field.defaultValue" (ngModelChange)="updateFormData(msg, field.id, $event)" class="w-full bg-dark-900 border border-slate-700 rounded p-1.5 text-xs text-white outline-none">
                          <option *ngFor="let opt of field.options" [value]="getOptValue(opt)">{{ getOptLabel(opt) }}</option>
                        </select>
                     </div>
                     <button (click)="submitForm(msg)" class="w-full py-1.5 bg-brand-cyan hover:bg-cyan-400 text-slate-950 font-bold rounded text-xs transition-all flex items-center justify-center gap-1">
                       <span>✨</span>
                       <span>Onayla ve Ekle</span>
                     </button>
                  </div>

                  <span class="text-[9px] opacity-60 block text-right">{{ msg.olusturulmaZamani | date:'HH:mm' }}</span>
                </div>
              </div>

              <div *ngIf="chatLoading()" class="flex items-center gap-2 text-slate-400 text-xs p-2">
                <span class="w-2 h-2 rounded-full bg-brand-cyan animate-ping"></span>
                <span>AI kararları işliyor...</span>
              </div>
            </div>

            <!-- Chat Gönderme Kutusu -->
            <div class="p-2.5 bg-dark-900 border-t border-slate-800">
              <form (ngSubmit)="sendChatMessage()" class="flex items-center gap-1.5">
                <input 
                  type="text" 
                  [(ngModel)]="userPrompt" 
                  name="prompt"
                  placeholder="Komut yazın (Enter)..."
                  [disabled]="chatLoading()"
                  class="flex-1 px-3 py-2 rounded-lg bg-dark-950 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-brand-cyan text-xs transition-all" />
                <button 
                  type="submit"
                  [disabled]="!userPrompt.trim() || chatLoading()"
                  class="px-3.5 py-2 rounded-lg bg-brand-blue hover:bg-blue-600 text-white text-xs font-bold disabled:opacity-40 transition-all shadow-glow-sm">
                  Gönder
                </button>
              </form>
            </div>
          </div>
          </ng-template>

          <ng-template #panelTranscriptTpl>
          <div class="flex-1 p-2.5 overflow-y-auto space-y-2 h-full bg-[#1D1D1D]">
            <!-- Arama Kutusu -->
            <div class="sticky top-0 bg-[#1D1D1D] pb-1 z-10">
              <input 
                type="text" 
                [ngModel]="transcriptSearchQuery()" 
                (ngModelChange)="transcriptSearchQuery.set($event)"
                placeholder="Transkriptte kelime ara..."
                class="w-full bg-[#141414] border border-[#2E2E2E] rounded-[2px] px-2.5 py-1.5 text-xs text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] outline-none" />
            </div>

            <div *ngIf="!filteredTranscriptSegments()?.length" class="text-center py-8 px-3 text-[#8E8E8E] text-xs space-y-2.5 bg-[#141414] rounded-[2px] border border-[#2C2C2C]">
              <p>Transkript verisi bulunamadı.</p>
              <button
                type="button"
                [disabled]="onDemandAiLoading()"
                (click)="triggerOnDemandAi({ autoSubtitles: true })"
                class="px-3 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-[11px] cursor-pointer disabled:opacity-50">
                Yapay Zeka ile Altyazı Çıkar
              </button>
            </div>

            <div 
              *ngFor="let seg of filteredTranscriptSegments()"
              (click)="selectSubtitle(seg)"
              class="p-2 rounded-[2px] border cursor-pointer transition-colors space-y-1 group"
              [ngClass]="isSelectedSubtitle(seg) ? 'border-[#4A88E5] bg-[#262626]' : 'border-[#2B2B2B] bg-[#171717] hover:bg-[#222222]'">
              <div class="flex items-center justify-between text-[10px] nle-timecode text-[#8E8E8E]">
                <span class="text-[#4A88E5] font-medium group-hover:underline">{{ seg.start | duration }}</span>
                <span>{{ (seg.end - seg.start).toFixed(1) }}s</span>
              </div>
              <p class="text-[11px] text-[#DCDCDC] leading-relaxed">{{ seg.text }}</p>
            </div>
          </div>
          </ng-template>

          <ng-template #panelLayersTpl>
          <div class="flex-1 p-2.5 overflow-y-auto space-y-1.5 h-full bg-[#1D1D1D]">
            <div *ngIf="!activeEdl()?.overlays?.length" class="text-center py-10 text-[#6E6E6E] text-xs">
              Henüz eklenmiş katman bulunmuyor.
            </div>

            <div 
              *ngFor="let ov of activeEdl()?.overlays"
              (click)="selectOverlay(ov.id)"
              class="p-2 rounded-[2px] border flex items-start justify-between gap-2 cursor-pointer transition-colors"
              [ngClass]="selectedOverlayId() === ov.id ? 'bg-[#262626] border-[#4A88E5]' : 'bg-[#171717] border-[#2B2B2B] hover:bg-[#222222]'">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-1.5 mb-1">
                  <span [ngClass]="ov.type === 'text' ? 'bg-[#732741]/60 text-[#F2B3C8]' : 'bg-[#37416B]/60 text-[#B8C7F0]'" class="px-1.5 py-0.5 rounded-[2px] text-[9px] font-semibold uppercase">
                    {{ ov.type }}
                  </span>
                  <span class="px-1.5 py-0.5 rounded-[2px] text-[9px] nle-timecode bg-[#262626] text-[#4A88E5]">
                    T{{ ov.trackId || 1 }}
                  </span>
                  <span class="text-[10px] nle-timecode text-[#8E8E8E]">{{ ov.timestamp | number:'1.1-1' }}s</span>
                </div>
                <p class="text-[11px] font-medium text-[#DCDCDC] truncate">{{ ov.content || ov.source || ov.id }}</p>
              </div>

              <div class="flex items-center gap-0.5 shrink-0">
                <button (click)="$event.stopPropagation(); bringOverlayForward(ov.id)" title="Öne Getir" class="text-[#8E8E8E] hover:text-white p-1 rounded-[2px] hover:bg-[#2E2E2E] text-[10px] cursor-pointer">▲</button>
                <button (click)="$event.stopPropagation(); sendOverlayBackward(ov.id)" title="Arkaya Gönder" class="text-[#8E8E8E] hover:text-white p-1 rounded-[2px] hover:bg-[#2E2E2E] text-[10px] cursor-pointer">▼</button>
                <button (click)="$event.stopPropagation(); removeOverlay(ov.id)" title="Sil" class="text-[#7A7A7A] hover:text-rose-400 p-1 rounded-[2px] hover:bg-[#2E2E2E] text-[11px] cursor-pointer">×</button>
              </div>
            </div>
          </div>
          </ng-template>
        </aside>

        <!-- Sol Dikey Ayraç (Splitter) -->
        <div (mousedown)="startLayoutResize($event, 'left')" class="nle-splitter-v shrink-0" title="Genişliği ayarlamak için sürükleyin"></div>

        <!-- 2. ORTA ÜST DOCK: Program Monitörü + NLE Transport Barı -->
        <section
          (mousedown)="activePanel.set('monitor')"
          [class.nle-dock-active]="activePanel() === 'monitor'"
          class="nle-dock flex-1 flex flex-col bg-[#000000] relative items-stretch justify-between min-w-0 overflow-hidden">
          <!-- FilmCraft Program Monitör Sekme Barı (h-7) -->
          <div class="h-7 px-2 bg-[#171717] border-b border-[#2B2B2B] flex items-center justify-between shrink-0">
            <div class="flex items-stretch h-full">
              <div class="px-2.5 h-full flex items-center gap-1.5 text-[11px] font-medium text-white bg-[#1D1D1D] border-b-2 border-b-[#4A88E5] border-r border-[#262626]">
                <span>Program</span>
              </div>
            </div>
            <div class="flex items-center gap-2 text-[10px] text-[#8E8E8E]">
              <span *ngIf="showVerticalGuide916()" class="text-[#4A88E5] font-medium">9:16 Rehber</span>
              <span *ngIf="isColorGraded()" class="text-[#4A88E5] font-medium">Lumetri Aktif</span>
            </div>
          </div>

          <!-- Monitör Sahnesi Dış Çerçevesi (Tam Alanı Doldurur) -->
          <div style="container-type: size;" class="relative w-full flex-1 bg-[#000000] overflow-hidden flex items-center justify-center p-1.5 min-h-0">
            <!-- Canlı BGM Oynatıcı (E2: Auto-Ducking Destekli) -->
            <audio #bgmAudioPlayer *ngIf="bgmUrl()" [src]="bgmUrl()" loop preload="auto" class="hidden"></audio>

            <!-- Gerçek Silüet Sticker Konturu için SVG Morpholojik Filtre Tanımları -->
            <svg width="0" height="0" class="absolute pointer-events-none overflow-hidden" aria-hidden="true">
              <defs>
                <filter *ngFor="let ov of activeOverlays(); trackBy: trackByOverlayId" [attr.id]="'sticker-outline-' + ov.id" x="-30%" y="-30%" width="160%" height="160%">
                  <feMorphology in="SourceAlpha" operator="dilate" [attr.radius]="((ov.stickerBorderWidth || 6) * 0.45).toFixed(1)" result="dilated" />
                  <feFlood [attr.flood-color]="ov.stickerBorderColor || '#FFFFFF'" result="floodColor" />
                  <feComposite in="floodColor" in2="dilated" operator="in" result="outline" />
                  <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="rgba(0,0,0,0.55)" result="shadowedOutline" />
                  <feMerge>
                    <feMergeNode in="shadowedOutline" />
                    <feMergeNode in="outline" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
            </svg>

            <!-- Video En-Boy Oranına Kilitli Responsive Sahne (Tam Ekran #playerStage Hedefi) -->
            <div 
              #playerStage
              style="container-type: inline-size; container-name: player;"
              class="relative flex items-center justify-center bg-black shadow-2xl overflow-hidden"
              [style.aspectRatio]="videoAspectRatio()"
              [style.width]="'min(100cqw, calc(100cqh * (' + videoAspectRatio() + ')))'"
              [style.height]="'min(100cqh, calc(100cqw / (' + videoAspectRatio() + ')))'">
              
              <video 
                #videoPlayerA
                [src]="videoUrl()"
                preload="auto"
                playsinline
                (timeupdate)="onSlotTimeUpdate('A')"
                (seeked)="onSlotVideoSeeked('A')"
                (loadedmetadata)="onSlotMetadataLoaded('A')"
                (play)="onSlotVideoPlay('A')"
                (pause)="onSlotVideoPause('A')"
                [style.filter]="videoPreviewCombinedFilter()"
                [style.clipPath]="videoPreviewClipPath()"
                [style.transform]="videoPreviewTransform()"
                [style.opacity]="activeVideoSlot() === 'A' ? videoPreviewOpacity() : 0"
                [style.zIndex]="activeVideoSlot() === 'A' ? 10 : 1"
                [ngClass]="activeVideoSlot() === 'A' ? 'pointer-events-auto relative' : 'pointer-events-none absolute inset-0'"
                class="w-full h-full object-contain rounded transition-none">
              </video>

              <video 
                #videoPlayerB
                [src]="videoUrl()"
                preload="auto"
                playsinline
                muted
                (timeupdate)="onSlotTimeUpdate('B')"
                (seeked)="onSlotVideoSeeked('B')"
                (loadedmetadata)="onSlotMetadataLoaded('B')"
                (play)="onSlotVideoPlay('B')"
                (pause)="onSlotVideoPause('B')"
                [style.filter]="videoPreviewCombinedFilter()"
                [style.clipPath]="videoPreviewClipPath()"
                [style.transform]="videoPreviewTransform()"
                [style.opacity]="activeVideoSlot() === 'B' ? videoPreviewOpacity() : 0"
                [style.zIndex]="activeVideoSlot() === 'B' ? 10 : 1"
                [ngClass]="activeVideoSlot() === 'B' ? 'pointer-events-auto relative' : 'pointer-events-none absolute inset-0'"
                class="w-full h-full object-contain rounded transition-none">
              </video>

              <!-- V1'e Eklenen Harici Video Klibi Canlı Oynatıcısı (External V1 Clip Monitor) -->
              <video
                #extV1Player
                *ngIf="activeExternalV1Clip() as extClip"
                [src]="extClip.sourceUrl"
                playsinline
                [muted]="false"
                (loadedmetadata)="onExternalV1LoadedMetadata($event)"
                (timeupdate)="onExternalV1TimeUpdate()"
                [style.filter]="videoPreviewCombinedFilter()"
                [style.clipPath]="videoPreviewClipPath()"
                [style.transform]="videoPreviewTransform()"
                [style.opacity]="videoPreviewOpacity()"
                class="absolute inset-0 w-full h-full object-contain bg-black rounded pointer-events-none z-15">
              </video>

              <!-- A->B Sahne Geçişi Çıkış Karesi Yakalayıcısı (Dual-Layer Outgoing Frame A Snapshot Canvas) -->
              <canvas
                #transitionSnapshotCanvas
                [class.hidden]="!activeTransitionEffect() || !hasTransitionSnapshot()"
                [ngStyle]="activeTransitionEffect()?.outgoingCanvasStyle || {}"
                class="absolute inset-0 w-full h-full object-contain rounded pointer-events-none z-18 transition-none">
              </canvas>

              <!-- Canlı Sahne Geçiş Efekti (Transition Overlay) -->
              <div 
                *ngIf="activeTransitionEffect() as trEffect"
                class="absolute inset-0 pointer-events-none z-20 flex items-center justify-center overflow-hidden"
                [ngStyle]="trEffect.overlayStyle">
                <span *ngIf="trEffect.badge" class="px-2.5 py-1 rounded-full bg-black/80 border border-brand-cyan/50 text-[10px] font-bold text-brand-cyan shadow-lg backdrop-blur-xs">
                  ⚡ {{ trEffect.badge }}
                </span>
              </div>

              <!-- Dinamik Aktif Metin & Görsel & Video Overlay Önizlemesi (Photoshop & CapCut Studio) -->
              <div 
                *ngFor="let ov of activeOverlays(); trackBy: trackByOverlayId" 
                (mousedown)="onCanvasDragStart($event, ov.id)"
                (click)="$event.stopPropagation(); selectOverlay(ov.id)"
                (contextmenu)="openOverlayContextMenu($event, ov)"
                [style.top]="(ov.type === 'video' && ov.fullScreen) ? '0%' : getOverlayTop(ov)"
                [style.left]="(ov.type === 'video' && ov.fullScreen) ? '0%' : getOverlayLeft(ov)"
                [style.width]="(ov.type === 'video' && ov.fullScreen) ? '100%' : 'auto'"
                [style.height]="(ov.type === 'video' && ov.fullScreen) ? '100%' : 'auto'"
                [style.zIndex]="getOverlayZIndex(ov)"
                [style.mixBlendMode]="ov.blendMode || 'normal'"
                class="absolute transition-none hover:ring-2 hover:ring-brand-cyan rounded select-none"
                [ngClass]="[
                   (ov.type === 'video' && ov.fullScreen) ? 'inset-0 p-0 translate-x-0 translate-y-0 cursor-move' : 'p-1 -translate-x-1/2 -translate-y-1/2 cursor-move',
                   selectedOverlayId() === ov.id ? 'ring-2 ring-brand-cyan shadow-glow-sm' : ''
                ]"
                [style.color]="ov.color || '#FFFFFF'"
                [style.backgroundColor]="getOverlayBackgroundColor(ov)"
                [style.fontFamily]="ov.font || 'Inter, sans-serif'">
                
                <div [ngClass]="[getOverlayAnimationClass(ov), (ov.type === 'video' && ov.fullScreen) ? 'w-full h-full' : '']" [style.transform]="getOverlay3DTransform(ov)">
                
                <!-- 1A. Yay / Kavisli (Curved SVG TextPath) Metin Kaplaması -->
                <svg 
                  *ngIf="ov.type === 'text' && ov.curveBend && (ov.curveBend > 1 || ov.curveBend < -1)"
                  viewBox="0 0 560 220"
                  class="overflow-visible pointer-events-none block"
                  [style.width]="((ov.fontSize || 48) * 7.2 / 19.2) + 'cqi'"
                  [style.filter]="getTextOverlayFilter(ov)">
                  <defs>
                    <path [attr.id]="'curve-path-' + ov.id" [attr.d]="getCurvedTextPath(ov.curveBend)" fill="none" />
                    <linearGradient *ngIf="ov.fillType === 'gradient' || ov.fillType === 'radial'" [attr.id]="'grad-' + ov.id" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" [attr.stop-color]="ov.gradientStart || ov.color || '#FACC15'" />
                      <stop offset="100%" [attr.stop-color]="ov.gradientEnd || '#EF4444'" />
                    </linearGradient>
                  </defs>
                  <!-- Outer Stroke (Double Stroke) -->
                  <text 
                    *ngIf="ov.outerStrokeWidth && ov.outerStrokeWidth > 0"
                    [style.fontFamily]="ov.font || 'Montserrat'"
                    [attr.font-size]="ov.fontSize || 48"
                    font-weight="800"
                    [attr.letter-spacing]="ov.letterSpacing || 0"
                    fill="none"
                    [attr.stroke]="ov.outerStrokeColor || '#000000'"
                    [attr.stroke-width]="((ov.strokeWidth || 0) + (ov.outerStrokeWidth || 0)) * 1.6"
                    stroke-linejoin="round"
                    stroke-linecap="round">
                    <textPath [attr.href]="'#curve-path-' + ov.id" startOffset="50%" text-anchor="middle">
                      {{ ov.allCaps ? (ov.content || '').toUpperCase() : ov.content }}
                    </textPath>
                  </text>
                  <!-- Main Text + Primary Stroke -->
                  <text 
                    [style.fontFamily]="ov.font || 'Montserrat'"
                    [attr.font-size]="ov.fontSize || 48"
                    font-weight="800"
                    [attr.letter-spacing]="ov.letterSpacing || 0"
                    [attr.fill]="(ov.fillType === 'gradient' || ov.fillType === 'radial') ? 'url(#grad-' + ov.id + ')' : (ov.color || '#FFFFFF')"
                    [attr.stroke]="ov.strokeWidth ? (ov.strokeColor || '#000000') : 'none'"
                    [attr.stroke-width]="(ov.strokeWidth || 0) * 1.2"
                    stroke-linejoin="round"
                    paint-order="stroke fill">
                    <textPath [attr.href]="'#curve-path-' + ov.id" startOffset="50%" text-anchor="middle">
                      {{ ov.allCaps ? (ov.content || '').toUpperCase() : ov.content }}
                    </textPath>
                  </text>
                </svg>

                <!-- 1B. Normal & Photoshop Stil Metin Kaplaması (Gradient, Çift Kontur, Neon Glow, Pill/Marker, Typewriter) -->
                <span 
                  *ngIf="ov.type === 'text' && (!ov.curveBend || (ov.curveBend >= -1 && ov.curveBend <= 1))" 
                  class="font-bold inline-block transition-all"
                  [ngStyle]="getTextOverlayStyle(ov)">{{ getRenderedOverlayText(ov) }}</span>

                <!-- 2. Görsel / B-Roll / Sticker / GIF / PiP Video Kaplaması -->
                <div 
                  *ngIf="ov.type === 'image' || ov.type === 'sticker' || ov.type === 'gif' || ov.type === 'video'" 
                  class="relative group transition-transform duration-75"
                  [ngClass]="(ov.type === 'video' && ov.fullScreen) ? 'w-full h-full' : ''"
                  [style.opacity]="(ov.opacity ?? 100) / 100">
                  <video
                    *ngIf="ov.type === 'video' && ov.source"
                    [attr.data-overlay-id]="ov.id"
                    [src]="ov.source"
                    playsinline
                    preload="auto"
                    (loadedmetadata)="syncOverlayVideos(true)"
                    class="overlay-video-el pointer-events-none"
                    [ngClass]="ov.fullScreen ? 'w-full h-full object-contain bg-black rounded' : 'object-contain rounded-lg border border-brand-cyan/40 shadow-xl'"
                    [style.width]="ov.fullScreen ? '100%' : ((220 * (ov.scale || 0.75) / 8.6) + 'cqi')"
                    [style.height]="ov.fullScreen ? '100%' : 'auto'"
                    [style.filter]="getImageOverlayFilter(ov)"
                    [style.clipPath]="getImageClipPath(ov)"
                    style="max-width: none;">
                  </video>
                  <img 
                    *ngIf="ov.type !== 'video' && ov.source" 
                    [src]="ov.source" 
                    [alt]="ov.content || 'Görsel'" 
                    class="pointer-events-none object-contain transition-all"
                    [ngClass]="[
                      ov.maskShape === 'circle' ? 'rounded-full aspect-square object-cover' : (ov.maskShape === 'rounded' ? 'rounded-2xl' : 'rounded-lg'),
                      (!ov.removeBg && !ov.stickerBorder && (!ov.maskShape || ov.maskShape === 'rect')) ? 'border border-brand-cyan/40 shadow-xl' : ''
                    ]"
                    [style.width]="(160 * (ov.scale || 1.0) / 8.6) + 'cqi'"
                    [style.filter]="getImageOverlayFilter(ov)"
                    [style.clipPath]="getImageClipPath(ov)"
                    style="height: auto; max-width: none;" />
                  
                  <div *ngIf="!ov.source" class="px-3 py-2 rounded-lg bg-dark-800/90 border border-brand-cyan/40 text-brand-cyan text-xs font-bold flex items-center gap-1.5">
                    <span>🖼️</span>
                    <span>{{ ov.content || 'B-Roll Görseli' }}</span>
                  </div>
                </div>
                </div>

                <!-- Keyframe Rozeti -->
                <span *ngIf="ov.keyframes && ov.keyframes.length > 0 && selectedOverlayId() === ov.id"
                      class="absolute -top-2.5 -left-2.5 px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-black text-[8px] shadow z-30">
                  ◆ {{ ov.keyframes.length }} KF
                </span>

                <!-- Canvas 4 İç Köşe Boyutlandırma Tutamaçları (Stage overflow-hidden tarafından kesilmez!) -->
                <ng-container *ngIf="selectedOverlayId() === ov.id">
                  <div (mousedown)="onCanvasResizeStart($event, ov.id, 'nw')"
                       class="absolute top-1.5 left-1.5 w-3.5 h-3.5 bg-white border-2 border-brand-cyan rounded-full cursor-nwse-resize z-40 shadow-md hover:scale-125 transition-transform"></div>
                  <div (mousedown)="onCanvasResizeStart($event, ov.id, 'ne')"
                       class="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-white border-2 border-brand-cyan rounded-full cursor-nesw-resize z-40 shadow-md hover:scale-125 transition-transform"></div>
                  <div (mousedown)="onCanvasResizeStart($event, ov.id, 'sw')"
                       class="absolute bottom-1.5 left-1.5 w-3.5 h-3.5 bg-white border-2 border-brand-cyan rounded-full cursor-nesw-resize z-40 shadow-md hover:scale-125 transition-transform"></div>
                  <div (mousedown)="onCanvasResizeStart($event, ov.id, 'se')"
                       class="absolute bottom-1.5 right-1.5 w-4 h-4 bg-white border-2 border-brand-cyan rounded-full cursor-nwse-resize z-40 shadow-md hover:scale-125 transition-transform flex items-center justify-center">
                    <span class="text-[7px] text-brand-cyan font-black leading-none">⤡</span>
                  </div>
                </ng-container>
              </div>

              <!-- Canlı Taslak (Ghost Layer) -->
              <div 
                *ngIf="ghostPreview() as ghost" 
                class="absolute pointer-events-none z-30 -translate-x-1/2 -translate-y-1/2 select-none border-2 border-dashed border-brand-cyan bg-black/70 backdrop-blur-xs px-3 py-1.5 rounded-lg shadow-glow-sm"
                [style.left.%]="ghost.posX"
                [style.top.%]="ghost.posY"
                [style.color]="ghost.color"
                [style.fontFamily]="ghost.font">
                <span class="font-bold whitespace-nowrap block drop-shadow text-base">{{ ghost.text }}</span>
                <span class="absolute -top-3 -right-3 text-[8px] bg-brand-cyan text-slate-900 font-extrabold px-1 rounded">📍 Taslak</span>
              </div>

              <!-- TikTok / Reels / CapCut Karaoke Altyazı -->
              <div 
                *ngIf="showSubtitles() && currentSubtitleSegment() as seg" 
                (click)="$event.stopPropagation(); selectSubtitle(seg)"
                class="absolute left-1/2 -translate-x-1/2 z-25 max-w-[85%] text-center cursor-pointer select-none transition-all group"
                [style.bottom.%]="100 - subtitlePositionY()"
                [style.backgroundColor]="subtitlePreset() === 'opaque_banner' ? subtitleBgColor() : (subtitlePreset() === 'neon_glow' ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.65)')"
                [style.padding.px]="(subtitlePreset() === 'opaque_banner' ? subtitleBgPadding() : 10) * subtitleScaleFactor()"
                [style.borderRadius.px]="subtitleBorderRadius() * subtitleScaleFactor()"
                [style.letterSpacing.px]="subtitleLetterSpacing() * subtitleScaleFactor()"
                [style.textTransform]="subtitleAllCaps() ? 'uppercase' : 'none'"
                [style.backdropFilter]="subtitlePreset() === 'opaque_banner' ? 'none' : 'blur(8px)'"
                [style.border]="subtitlePreset() === 'opaque_banner' ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(255,255,255,0.08)'"
                [style.boxShadow]="subtitlePreset() === 'neon_glow' ? '0 0 25px ' + subtitleHighlightColor() + '40' : '0 10px 25px rgba(0,0,0,0.5)'"
                title="Altyazıyı Düzenlemek İçin Tıklayın">
                <div 
                  class="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 leading-snug" 
                  [style.fontFamily]="subtitleFont()" 
                  [style.fontSize.px]="subtitleFontSize() * subtitleScaleFactor()"
                  [style.color]="subtitleColor()">
                  <ng-container *ngIf="seg.words && seg.words.length > 0; else plainText">
                    <span 
                      *ngFor="let w of seg.words"
                      class="transition-all duration-100 inline-block px-0.5 rounded"
                      [style.color]="isWordActive(w) ? subtitleHighlightColor() : subtitleColor()"
                      [style.textShadow]="subtitlePreset() === 'neon_glow' && isWordActive(w) ? '0 0 10px ' + subtitleHighlightColor() + ', 0 0 20px ' + subtitleStrokeColor() : (subtitlePreset() === 'cinematic_shadow' ? '0 2px 8px rgba(0,0,0,0.9)' : '0 2px 4px rgba(0,0,0,0.8)')"
                      [style.webkitTextStroke]="(subtitleStrokeWidth() > 0 ? (subtitleStrokeWidth() * subtitleScaleFactor() * 0.55).toFixed(2) + 'px ' + subtitleStrokeColor() : 'none')"
                      [ngClass]="isWordActive(w) ? 'font-black scale-105 shadow-glow-sm' : 'font-semibold opacity-95'">
                      {{ subtitleAllCaps() ? w.word.toUpperCase() : w.word }}
                    </span>
                  </ng-container>
                  <ng-template #plainText>
                    <span 
                      class="font-bold drop-shadow" 
                      [style.color]="subtitleColor()"
                      [style.webkitTextStroke]="(subtitleStrokeWidth() > 0 ? (subtitleStrokeWidth() * subtitleScaleFactor() * 0.55).toFixed(2) + 'px ' + subtitleStrokeColor() : 'none')">
                      {{ subtitleAllCaps() ? seg.text.toUpperCase() : seg.text }}
                    </span>
                  </ng-template>
                </div>
              </div>

              <!-- Canlı 9:16 Dikey Kadraj Güvenli Alan Rehberi -->
              <div
                *ngIf="showVerticalGuide916()"
                class="absolute inset-0 pointer-events-none z-25 flex items-center justify-center">
                <div class="flex-1 h-full bg-black/45"></div>
                <div class="h-full aspect-[9/16] border-x-2 border-dashed border-[#3B82F6]/85 relative flex items-start justify-center">
                  <span class="mt-2 px-1.5 py-0.5 rounded-[2px] bg-[#2F6BDF]/90 text-white text-[9px] font-semibold nle-timecode">9:16 REELS / SHORTS</span>
                </div>
                <div class="flex-1 h-full bg-black/45"></div>
              </div>

              <!-- Sağ Üst Önizleme Hızı Rozeti (Yalnızca 1x dışındayken görünür — Render'a yansımadığını net gösterir) -->
              <div
                *ngIf="playbackSpeed() !== 1.0"
                (click)="setPlaybackSpeed(1.0, true); $event.stopPropagation()"
                class="absolute top-2.5 right-2.5 z-30 px-2 py-0.5 rounded-[2px] bg-[#15171D]/90 border border-emerald-500/60 text-emerald-300 text-[10px] nle-timecode font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer hover:bg-emerald-500/20"
                title="Sadece editör önizleme hızıdır, kurguya veya MP4 çıktısına yansımaz. 1x normal hıza dönmek için tıklayın.">
                <span>{{ playbackSpeed() }}x Önizleme</span>
                <span class="text-[9px] text-[#94A3B8]">Sıfırla ×</span>
              </div>
            </div>
          </div>

          <!-- FilmCraft / Premiere Pro Transport Barı -->
          <div class="w-full bg-[#171717] border-t border-[#2B2B2B] select-none shrink-0 flex flex-col">
            <!-- İnce Tam Genişlik Scrub Çubuğu -->
            <div class="px-2.5 pt-1 flex items-center">
              <input
                type="range"
                min="0"
                [max]="Math.max(0.1, isAnyRippleActive() ? visibleDuration() : totalDuration())"
                step="0.03"
                [value]="isAnyRippleActive() ? getVisTimeFromRawTime(currentTime()) : currentTime()"
                (input)="onMonitorScrubInput($any($event.target).valueAsNumber)"
                class="w-full cursor-pointer"
                title="Video İlerleme Çubuğu" />
            </div>

            <div class="h-8 px-2.5 flex items-center justify-between">
              <!-- Sol: Mavi Timecode (Premiere Standardı) -->
              <div class="flex items-center gap-2 nle-timecode text-[11px] min-w-0">
                <span class="text-[#4A88E5] font-medium" title="Zaman Çizelgesi Konumu">
                  {{ (isAnyRippleActive() ? getVisTimeFromRawTime(currentTime()) : currentTime()) | duration }}
                </span>
                <span class="text-[#6E6E6E]">{{ (isAnyRippleActive() ? visibleDuration() : totalDuration()) | duration }}</span>
              </div>

              <!-- Orta: Monokrom Transport Kontrolleri (|< < ▶ > >|) -->
              <div class="flex items-center gap-0.5">
                <button type="button" (click)="seekToBoundary('start')" class="w-6 h-6 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Başa Git (Home)">
                  <app-nle-icon name="skip-start" [size]="12" />
                </button>
                <button type="button" (click)="stepFrames(-1)" class="w-6 h-6 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="1 Kare Geri (←)">
                  <app-nle-icon name="step-back" [size]="12" />
                </button>
                <button
                  type="button"
                  (click)="togglePlayPause()"
                  class="w-7 h-6 rounded-[2px] bg-[#2C2C2C] hover:bg-[#4A88E5] text-white flex items-center justify-center cursor-pointer transition-colors mx-0.5 border border-[#3A3A3A]"
                  title="Oynat / Duraklat (Space)">
                  <app-nle-icon [name]="isPlaying() ? 'pause' : 'play'" [size]="12" />
                </button>
                <button type="button" (click)="stepFrames(1)" class="w-6 h-6 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="1 Kare İleri (→)">
                  <app-nle-icon name="step-fwd" [size]="12" />
                </button>
                <button type="button" (click)="seekToBoundary('end')" class="w-6 h-6 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Sona Git (End)">
                  <app-nle-icon name="skip-end" [size]="12" />
                </button>
              </div>

              <!-- Sağ: Hız, 9:16 Rehber, Lumetri Renk, Altyazı & Tam Ekran -->
              <div class="flex items-center gap-1">
                <div class="relative flex items-center">
                  <div
                    class="flex items-center rounded-[2px] border overflow-hidden"
                    [ngClass]="playbackSpeed() !== 1.0 ? 'border-[#4A88E5] bg-[#4A88E5]/15 text-[#8AB8F5]' : 'border-[#303030] bg-[#242424] text-[#B8B8B8]'">
                    <button type="button" (click)="stepPlaybackSpeed(-1); $event.stopPropagation()" class="px-1 py-0.5 hover:bg-[#333333] text-[10px] nle-timecode cursor-pointer" title="Hızı Azalt ([)">−</button>
                    <button type="button" (click)="showSpeedMenu.set(!showSpeedMenu()); $event.stopPropagation()" class="px-1.5 py-0.5 hover:bg-[#333333] text-[10px] nle-timecode border-x border-[#303030] cursor-pointer" title="Önizleme Hızı (J/K/L)">{{ playbackSpeed() }}x</button>
                    <button type="button" (click)="stepPlaybackSpeed(1); $event.stopPropagation()" class="px-1 py-0.5 hover:bg-[#333333] text-[10px] nle-timecode cursor-pointer" title="Hızı Artır (] / L)">+</button>
                  </div>

                  <div
                    *ngIf="showSpeedMenu()"
                    (click)="$event.stopPropagation()"
                    class="absolute bottom-full right-0 mb-1.5 w-56 p-2 rounded-[2px] bg-[#1D1D1D] border border-[#303030] shadow-2xl z-50 space-y-1.5">
                    <div class="flex items-center justify-between border-b border-[#2C2C2C] pb-1 text-[10px]">
                      <span class="font-medium text-white">Önizleme Hızı</span>
                      <span class="text-[#8E8E8E]">Render 1x</span>
                    </div>
                    <div class="grid grid-cols-3 gap-1">
                      <button
                        *ngFor="let spd of previewSpeedOptions"
                        type="button"
                        (click)="setPlaybackSpeed(spd, true); showSpeedMenu.set(false)"
                        [ngClass]="playbackSpeed() === spd ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-medium' : 'bg-[#262626] text-[#CCCCCC] border-[#333333] hover:text-white'"
                        class="py-1 rounded-[2px] text-[10px] nle-timecode border cursor-pointer">
                        {{ spd }}x
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  (click)="showVerticalGuide916.set(!showVerticalGuide916())"
                  [ngClass]="showVerticalGuide916() ? 'bg-[#4A88E5]/20 text-[#4A88E5] border-[#4A88E5]' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
                  class="px-1.5 py-0.5 rounded-[2px] border flex items-center gap-1 text-[10px] cursor-pointer"
                  title="9:16 Dikey Shorts/Reels Rehberi">
                  <app-nle-icon name="smartphone" [size]="11" />
                  <span class="hidden sm:inline">9:16</span>
                </button>

                <button
                  type="button"
                  (click)="focusDockPanel('color')"
                  [ngClass]="isColorGraded() ? 'text-[#4A88E5] bg-[#4A88E5]/15 border-[#4A88E5]' : 'text-[#9E9E9E] border-[#303030] bg-[#242424] hover:text-white'"
                  class="px-1.5 py-0.5 rounded-[2px] border flex items-center gap-1 text-[10px] cursor-pointer"
                  title="Lumetri Renk Panelini Aç">
                  <app-nle-icon name="palette" [size]="11" />
                </button>

                <button
                  type="button"
                  (click)="toggleSubtitles()"
                  [ngClass]="showSubtitles() ? 'text-[#4A88E5] bg-[#4A88E5]/20 border-[#4A88E5]' : 'text-[#9E9E9E] border-[#303030] bg-[#242424] hover:text-white'"
                  class="px-1.5 py-0.5 rounded-[2px] border flex items-center gap-1 text-[10px] cursor-pointer"
                  title="Altyazıyı Aç/Kapat (C)">
                  <app-nle-icon name="subtitles" [size]="11" />
                </button>

                <button
                  type="button"
                  (click)="toggleFullscreen()"
                  class="p-1 rounded-[2px] text-[#9E9E9E] hover:text-white bg-[#242424] hover:bg-[#303030] border border-[#303030] cursor-pointer"
                  title="Sahneyi Tam Ekran Yap">
                  <app-nle-icon name="fullscreen" [size]="11" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Sağ Dikey Ayraç (Splitter) -->
        <div (mousedown)="startLayoutResize($event, 'right')" class="nle-splitter-v shrink-0" title="Genişliği ayarlamak için sürükleyin"></div>

        <!-- 3. SAĞ ÜST DOCK BÖLGESİ (Varsayılan: Lumetri Renk | Katmanlar — Sürükle-Bırak Taşınabilir) -->
        <aside
          (mousedown)="activePanel.set('topRight')"
          (dragover)="onDockZoneDragOver($event, 'topRight')"
          (dragleave)="onDockZoneDragLeave('topRight')"
          (drop)="onDockZoneDrop($event, 'topRight')"
          [style.width.px]="rightPanelCollapsed() ? 30 : rightPanelWidth()"
          [class.nle-dock-active]="activePanel() === 'topRight'"
          [class.nle-drop-target]="dragOverZone() === 'topRight'"
          class="nle-dock shrink-0 flex flex-col overflow-hidden bg-[#1D1D1D]">

          <!-- Daraltılmış Sağ Şerit -->
          <div *ngIf="rightPanelCollapsed()" class="flex-1 flex flex-col items-center py-2 gap-1.5 bg-[#171717]">
            <button type="button" (click)="rightPanelCollapsed.set(false); saveNleLayoutPrefs()" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#9E9E9E] hover:text-white flex items-center justify-center cursor-pointer" title="Sağ Paneli Aç">
              <app-nle-icon name="panel-right" [size]="13" />
            </button>
            <div class="w-4 h-px bg-[#2C2C2C]"></div>
            <button *ngFor="let pid of dockZones().topRight" type="button" (click)="selectZoneTab('topRight', pid); rightPanelCollapsed.set(false); saveNleLayoutPrefs()" [class.text-[#4A88E5]]="zoneActivePanel().topRight === pid" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#8E8E8E] flex items-center justify-center cursor-pointer" [title]="panelMeta[pid].label">
              <app-nle-icon [name]="panelMeta[pid].icon" [size]="13" />
            </button>
          </div>

          <!-- Sürükle-Bırak Sekme Başlığı -->
          <div *ngIf="!rightPanelCollapsed()" class="h-7 flex items-center justify-between border-b border-[#2B2B2B] bg-[#171717] shrink-0">
            <div class="flex items-stretch h-full overflow-x-auto no-scrollbar flex-1">
              <button
                *ngFor="let pid of dockZones().topRight"
                type="button"
                draggable="true"
                (dragstart)="onPanelTabDragStart($event, pid)"
                (dragend)="onPanelTabDragEnd()"
                (dragover)="onDockZoneDragOver($event, 'topRight')"
                (drop)="onDockZoneDrop($event, 'topRight', pid)"
                (click)="selectZoneTab('topRight', pid)"
                [ngClass]="zoneActivePanel().topRight === pid ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="px-2.5 h-full text-[11px] flex items-center gap-1.5 whitespace-nowrap cursor-grab active:cursor-grabbing border-r border-[#262626] transition-colors"
                [title]="panelMeta[pid].label + ' (Taşımak için sürükleyin)'">
                <span class="truncate">{{ panelMeta[pid].label }}</span>
              </button>
            </div>
            <div class="flex items-center px-1 gap-0.5 shrink-0">
              <span *ngIf="inspectorSaveState() === 'saving'" class="text-[9px] text-[#4A88E5] mr-1">...</span>
              <span *ngIf="inspectorSaveState() === 'saved'" class="text-[9px] text-emerald-400 mr-1">✓</span>
              <button *ngIf="dockZones().topRight.length > 0" type="button" (click)="floatPanel(zoneActivePanel().topRight)" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Bu paneli serbest pencere yap">
                <app-nle-icon name="external-link" [size]="11" />
              </button>
              <button type="button" (click)="rightPanelCollapsed.set(true); saveNleLayoutPrefs()" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Paneli Daralt">
                <app-nle-icon name="panel-right" [size]="11" />
              </button>
            </div>
          </div>

          <!-- Aktif Sekme Çıkışı (Outlet) -->
          <div [class.hidden]="rightPanelCollapsed()" class="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#1D1D1D]">
            <div *ngIf="dockZones().topRight.length === 0" class="flex-1 flex flex-col items-center justify-center p-4 text-center text-[11px] text-[#7A7A7A]">
              <p>Buradaki tüm paneller taşındı. Sekmeleri buraya sürükleyebilirsiniz.</p>
            </div>
            <ng-container *ngIf="dockZones().topRight.length > 0">
              <ng-container [ngTemplateOutlet]="getPanelTemplate(zoneActivePanel().topRight)"></ng-container>
            </ng-container>
          </div>

          <!-- Lumetri Renk Şablonu -->
          <ng-template #panelColorTpl>
            <app-color-grading-panel
              [docked]="true"
              [brightness]="videoBrightness()"
              [contrast]="videoContrast()"
              [saturation]="videoSaturation()"
              [temperature]="videoTemperature()"
              [isColorGraded]="isColorGraded()"
              [bypassPreview]="colorBypassPreview()"
              (brightnessChange)="videoBrightness.set($event)"
              (contrastChange)="videoContrast.set($event)"
              (saturationChange)="videoSaturation.set($event)"
              (temperatureChange)="videoTemperature.set($event)"
              (bypassPreviewChange)="colorBypassPreview.set($event)"
              (presetSelected)="applyColorPreset($event)"
              (resetClicked)="resetColorGrading()"
              (saveClicked)="saveColorGrading()">
            </app-color-grading-panel>
          </ng-template>

          <!-- Özellikler (Denetçi) Şablonu -->
          <ng-template #panelInspectorTpl>
          <div class="flex-1 overflow-y-auto p-2.5 space-y-2.5 h-full bg-[#1D1D1D]">
          <!-- 1. Durum: Katman Seçili -->
          <div *ngIf="selectedOverlay()" class="space-y-3">
            <div class="flex items-center justify-between border-b border-slate-800 pb-2">
              <div class="flex items-center gap-1.5">
                <h3 class="text-xs font-bold text-slate-200 uppercase tracking-wider">Stüdyo Özellikleri</h3>
                <span [ngClass]="inspectorData.type === 'text' ? 'bg-sky-500/20 text-sky-400 border-sky-500/30' : (inspectorData.type === 'video' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-purple-500/20 text-purple-400 border-purple-500/30')" class="px-2 py-0.5 rounded text-[9px] font-bold uppercase border">
                  {{ inspectorData.type === 'text' ? 'T Tipografi' : (inspectorData.type === 'video' ? '🎬 Video Klip' : '🖼️ Photoshop & AI') }}
                </span>
              </div>
              <button type="button" (click)="selectedOverlayId.set(null)" class="text-slate-500 hover:text-white text-xs px-1.5 py-0.5 rounded hover:bg-dark-800 cursor-pointer" title="Seçimi Kapat">✕</button>
            </div>

            <!-- Ortak: İçerik & Zamanlama (Timeline Cetveli İle 1:1 Senkron Saniye) -->
            <div class="space-y-2 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
              <div class="space-y-1">
                <label class="text-[10px] text-slate-400 uppercase font-semibold">
                  {{ inspectorData.type === 'video' ? 'Video Klip Başlığı' : (inspectorData.type === 'image' ? 'Görsel / Çıkartma Başlığı' : 'Metin İçeriği') }}
                </label>
                <textarea 
                  [(ngModel)]="inspectorData.content" 
                  (ngModelChange)="onInspectorChange()"
                  class="w-full bg-dark-900 border border-slate-700 rounded-lg p-2 text-xs text-white focus:border-brand-cyan focus:outline-none"
                  rows="2"></textarea>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-0.5">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">Başlangıç (sn)</label>
                  <input type="number" step="0.1" [(ngModel)]="inspectorData.seqTimestamp" (ngModelChange)="onInspectorSeqStartChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white focus:border-brand-cyan font-mono" />
                </div>
                <div class="space-y-0.5">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">Süre (sn)</label>
                  <input type="number" step="0.1" min="0.2" [(ngModel)]="inspectorData.seqDuration" (ngModelChange)="onInspectorSeqDurationChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white focus:border-brand-cyan font-mono" />
                </div>
              </div>
            </div>

            <!-- Özel: Video Katmanı Kontrolleri (Tam Ekran B-Roll vs PiP, Ses Seviyesi, Başlangıç Kırpma) -->
            <div *ngIf="inspectorData.type === 'video'" class="p-2.5 bg-gradient-to-br from-emerald-950/50 to-dark-950 rounded-xl border border-emerald-500/35 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold text-emerald-300 uppercase">🎬 Video Görünüm Modu</span>
                <span class="text-[9px] font-mono text-slate-400">{{ inspectorData.fullScreen ? 'Tam Ekran B-Roll' : 'PiP Katman' }}</span>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  (click)="inspectorData.fullScreen = false; onInspectorChange(); saveInspector()"
                  [ngClass]="!inspectorData.fullScreen ? 'bg-brand-cyan text-slate-950 font-extrabold border-brand-cyan' : 'bg-dark-900 text-slate-300 border-slate-700'"
                  class="py-1.5 px-2 rounded-lg border text-[10px] cursor-pointer transition-all">
                  🖼️ PiP (Serbest Kutu)
                </button>
                <button
                  type="button"
                  (click)="inspectorData.fullScreen = true; onInspectorChange(); saveInspector()"
                  [ngClass]="inspectorData.fullScreen ? 'bg-emerald-400 text-slate-950 font-extrabold border-emerald-400' : 'bg-dark-900 text-slate-300 border-slate-700'"
                  class="py-1.5 px-2 rounded-lg border text-[10px] cursor-pointer transition-all">
                  📺 Tam Ekran B-Roll
                </button>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/70 text-[9px] text-slate-300">
                <div>
                  <div class="flex justify-between">
                    <span>🔊 Klip Sesi</span>
                    <span class="text-emerald-300 font-mono font-bold">%{{ inspectorData.volume ?? 100 }}</span>
                  </div>
                  <input type="range" min="0" max="100" step="5" [(ngModel)]="inspectorData.volume" (ngModelChange)="onInspectorChange()" class="w-full accent-emerald-400 cursor-pointer" />
                </div>
                <div>
                  <div class="flex justify-between">
                    <span>✂️ İç Başlangıç (Trim)</span>
                    <span class="text-amber-300 font-mono font-bold">{{ inspectorData.trimStart || 0 }}sn</span>
                  </div>
                  <input type="number" min="0" step="0.5" [(ngModel)]="inspectorData.trimStart" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded p-1 text-[10px] text-white font-mono" />
                </div>
              </div>
            </div>

            <!-- ========================================================================= -->
            <!-- A. METİN STÜDYOSU (5 SEKMELİ CAPCUT / PHOTOSHOP TİPOGRAFİ MOTORU)         -->
            <!-- ========================================================================= -->
            <ng-container *ngIf="inspectorData.type === 'text'">
              <!-- 5 Sekmeli Bar -->
              <div class="grid grid-cols-5 gap-1 p-1 bg-dark-950 rounded-xl border border-slate-800 text-[9px] font-bold">
                <button type="button" (click)="textInspectorTab.set('style')" [ngClass]="textInspectorTab() === 'style' ? 'bg-brand-cyan text-slate-950 shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">T Stil</button>
                <button type="button" (click)="textInspectorTab.set('presets')" [ngClass]="textInspectorTab() === 'presets' ? 'bg-brand-cyan text-slate-950 shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">✨ Şablon</button>
                <button type="button" (click)="textInspectorTab.set('effects')" [ngClass]="textInspectorTab() === 'effects' ? 'bg-brand-cyan text-slate-950 shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">🔥 Efekt</button>
                <button type="button" (click)="textInspectorTab.set('anim')" [ngClass]="textInspectorTab() === 'anim' ? 'bg-brand-cyan text-slate-950 shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">🎬 Hareket</button>
                <button type="button" (click)="textInspectorTab.set('transform')" [ngClass]="textInspectorTab() === 'transform' ? 'bg-brand-cyan text-slate-950 shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">📐 3D & Yay</button>
              </div>

              <!-- 1. T STİL SEKMESİ (125+ Google Font, Canlı 1600+ Font Yükleyici, Renk, Degrade, Kutu Rozet) -->
              <div *ngIf="textInspectorTab() === 'style'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <!-- Kategorili 125+ Google Font Seçici + 1600+ Canlı Google Font Yükleme -->
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between">
                    <label class="text-[10px] text-slate-400 uppercase font-semibold">Yazı Tipi ({{ studio.fonts.length }}+ Google Font)</label>
                    <span class="text-[9px] text-brand-cyan font-mono">{{ inspectorData.font }}</span>
                  </div>
                  <select [(ngModel)]="inspectorData.font" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white focus:border-brand-cyan outline-none">
                    <optgroup *ngFor="let cat of studio.fontCategories" [label]="cat.label">
                      <option *ngFor="let f of getFontsByCategory(cat.id)" [value]="f.family" [style.fontFamily]="f.family">
                        {{ f.name }}
                      </option>
                    </optgroup>
                  </select>
                  <!-- 1600+ Google Font Dinamik Yükleme Kutusu -->
                  <div class="flex gap-1 pt-0.5">
                    <input
                      type="text"
                      #customFontInput
                      placeholder="+ Google Font adı yaz (ör: Kalnia, Nabla,Pixelify Sans)..."
                      class="flex-1 bg-dark-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-white placeholder-slate-500 focus:border-brand-cyan outline-none" />
                    <button
                      type="button"
                      (click)="loadCustomGoogleFont(customFontInput.value); customFontInput.value = ''"
                      class="px-2 py-1 bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-slate-950 border border-brand-cyan/40 rounded-lg text-[9px] font-bold cursor-pointer shrink-0">
                      + Font Yükle
                    </button>
                  </div>
                </div>

                <!-- Boyut & Harf Aralığı -->
                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-1">
                    <div class="flex justify-between text-[9px] text-slate-400 font-semibold">
                      <span>Boyut</span>
                      <span class="text-brand-cyan font-mono">{{ inspectorData.fontSize || 48 }}px</span>
                    </div>
                    <input type="range" min="18" max="140" step="2" [(ngModel)]="inspectorData.fontSize" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan cursor-pointer" />
                  </div>
                  <div class="space-y-1">
                    <div class="flex justify-between text-[9px] text-slate-400 font-semibold">
                      <span>Harf Aralığı</span>
                      <span class="text-brand-cyan font-mono">{{ inspectorData.letterSpacing || 0 }}px</span>
                    </div>
                    <input type="range" min="-3" max="20" step="1" [(ngModel)]="inspectorData.letterSpacing" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan cursor-pointer" />
                  </div>
                </div>

                <!-- Dolgu Tipi: Düz Renk vs Degrade (Gradient) -->
                <div class="space-y-2 pt-1 border-t border-slate-800/70">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] text-slate-400 uppercase font-semibold">Renk & Degrade Dolgu</span>
                    <div class="flex gap-1">
                      <button type="button" (click)="inspectorData.fillType = 'solid'; onInspectorChange()" [ngClass]="(!inspectorData.fillType || inspectorData.fillType === 'solid') ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-900 text-slate-400'" class="px-2 py-0.5 rounded text-[9px] border border-slate-700 cursor-pointer">Düz</button>
                      <button type="button" (click)="inspectorData.fillType = 'gradient'; onInspectorChange()" [ngClass]="inspectorData.fillType === 'gradient' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-900 text-slate-400'" class="px-2 py-0.5 rounded text-[9px] border border-slate-700 cursor-pointer">🌈 Degrade</button>
                    </div>
                  </div>

                  <div *ngIf="!inspectorData.fillType || inspectorData.fillType === 'solid'" class="flex items-center gap-2">
                    <input type="color" [(ngModel)]="inspectorData.color" (ngModelChange)="onInspectorChange()" class="w-8 h-7 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                    <input type="text" [(ngModel)]="inspectorData.color" (ngModelChange)="onInspectorChange()" class="flex-1 bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white font-mono" />
                    <label class="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                      <input type="checkbox" [(ngModel)]="inspectorData.allCaps" (ngModelChange)="onInspectorChange()" class="rounded accent-brand-cyan" />
                      <span>BÜYÜK</span>
                    </label>
                  </div>

                  <div *ngIf="inspectorData.fillType === 'gradient'" class="space-y-2 bg-dark-900/80 p-2 rounded-lg border border-slate-800">
                    <div class="grid grid-cols-2 gap-2">
                      <div class="space-y-0.5">
                        <span class="text-[9px] text-slate-400">Başlangıç Rengi</span>
                        <div class="flex items-center gap-1">
                          <input type="color" [(ngModel)]="inspectorData.gradientStart" (ngModelChange)="onInspectorChange()" class="w-6 h-6 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                          <input type="text" [(ngModel)]="inspectorData.gradientStart" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-950 border border-slate-700 rounded p-1 text-[10px] text-white font-mono" />
                        </div>
                      </div>
                      <div class="space-y-0.5">
                        <span class="text-[9px] text-slate-400">Bitiş Rengi</span>
                        <div class="flex items-center gap-1">
                          <input type="color" [(ngModel)]="inspectorData.gradientEnd" (ngModelChange)="onInspectorChange()" class="w-6 h-6 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                          <input type="text" [(ngModel)]="inspectorData.gradientEnd" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-950 border border-slate-700 rounded p-1 text-[10px] text-white font-mono" />
                        </div>
                      </div>
                    </div>
                    <div class="space-y-0.5">
                      <div class="flex justify-between text-[9px] text-slate-400">
                        <span>Degrade Açısı</span>
                        <span class="text-brand-cyan font-mono">{{ inspectorData.gradientAngle ?? 90 }}°</span>
                      </div>
                      <input type="range" min="0" max="360" step="15" [(ngModel)]="inspectorData.gradientAngle" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan cursor-pointer" />
                    </div>
                  </div>
                </div>

                <!-- Kutu / Banner / Fosforlu Kalem Rozet Stili -->
                <div class="space-y-2 pt-2 border-t border-slate-800/70">
                  <span class="text-[10px] text-slate-400 uppercase font-semibold block">🏷️ Arka Plan Kutu / Rozet</span>
                  <div class="grid grid-cols-5 gap-1">
                    <button type="button" (click)="inspectorData.boxStyle = 'none'; onInspectorChange()" [ngClass]="(!inspectorData.boxStyle || inspectorData.boxStyle === 'none') ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Yok</button>
                    <button type="button" (click)="inspectorData.boxStyle = 'pill'; onInspectorChange()" [ngClass]="inspectorData.boxStyle === 'pill' ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Pill</button>
                    <button type="button" (click)="inspectorData.boxStyle = 'rounded'; onInspectorChange()" [ngClass]="inspectorData.boxStyle === 'rounded' ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Kutu</button>
                    <button type="button" (click)="inspectorData.boxStyle = 'badge'; onInspectorChange()" [ngClass]="inspectorData.boxStyle === 'badge' ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Rozet</button>
                    <button type="button" (click)="inspectorData.boxStyle = 'highlight-marker'; onInspectorChange()" [ngClass]="inspectorData.boxStyle === 'highlight-marker' ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Marker</button>
                  </div>
                  <div *ngIf="inspectorData.boxStyle && inspectorData.boxStyle !== 'none'" class="grid grid-cols-2 gap-2 pt-1">
                    <div class="space-y-0.5">
                      <label class="text-[9px] text-slate-400">Kutu Rengi</label>
                      <input type="color" [(ngModel)]="inspectorData.boxBgColor" (ngModelChange)="onInspectorChange()" class="w-full h-6 rounded bg-transparent border border-slate-700 p-0 cursor-pointer" />
                    </div>
                    <div class="space-y-0.5">
                      <label class="text-[9px] text-slate-400">Dolgu ({{ inspectorData.boxPadding || 14 }}px)</label>
                      <input type="range" min="4" max="36" step="2" [(ngModel)]="inspectorData.boxPadding" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 2. ✨ ŞABLON SEKMESİ (30 Viral CapCut / Premiere Hazır Şablonu + Arama) -->
              <div *ngIf="textInspectorTab() === 'presets'" class="space-y-2 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800 max-h-[380px] overflow-y-auto">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-bold text-slate-300 uppercase">🔥 CapCut Metin Şablonları ({{ filteredTextPresets().length }})</span>
                  <span class="text-[9px] text-emerald-400 font-mono">30 Preset</span>
                </div>
                <div class="flex gap-1">
                  <input
                    type="text"
                    [ngModel]="textPresetSearchQuery()"
                    (ngModelChange)="textPresetSearchQuery.set($event)"
                    placeholder="🔍 Şablon ara (subscribe, haber, neon, daktilo, konum)..."
                    class="flex-1 bg-dark-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-white placeholder-slate-500 focus:border-brand-cyan outline-none" />
                  <button
                    *ngIf="textPresetSearchQuery()"
                    type="button"
                    (click)="textPresetSearchQuery.set('')"
                    class="px-2 py-1 bg-dark-800 text-slate-400 hover:text-white rounded-lg text-[10px] cursor-pointer">
                    ✕
                  </button>
                </div>
                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    *ngFor="let preset of filteredTextPresets()"
                    type="button"
                    (click)="applyTextPreset(preset)"
                    class="p-2 rounded-xl border border-slate-800 hover:border-brand-cyan/60 text-left flex flex-col justify-between gap-1 transition-all cursor-pointer group overflow-hidden"
                    [style.background]="preset.previewBg">
                    <span class="text-[11px] font-black truncate drop-shadow" [style.color]="preset.props.color" [style.fontFamily]="preset.props.font">
                      {{ preset.name }}
                    </span>
                    <span class="text-[8px] px-1.5 py-0.5 rounded bg-black/50 text-slate-200 w-fit uppercase font-mono">
                      {{ preset.badge }}
                    </span>
                  </button>
                </div>
              </div>

              <!-- 3. 🔥 EFEKT SEKMESİ (Çift Kontur, Neon Glow, Yönlü Gölge) -->
              <div *ngIf="textInspectorTab() === 'effects'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <!-- 1. Ana Kontur (Inner Stroke) -->
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[10px]">
                    <span class="text-slate-300 font-bold">1. Ana Dış Kontur (Stroke)</span>
                    <span class="text-brand-cyan font-mono">{{ inspectorData.strokeWidth || 0 }}px</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <input type="color" [(ngModel)]="inspectorData.strokeColor" (ngModelChange)="onInspectorChange()" class="w-7 h-6 rounded border border-slate-700 bg-transparent p-0 cursor-pointer shrink-0" />
                    <input type="range" min="0" max="12" step="1" [(ngModel)]="inspectorData.strokeWidth" (ngModelChange)="onInspectorChange()" class="flex-1 accent-brand-cyan cursor-pointer" />
                  </div>
                </div>

                <!-- 2. İkinci Kontur (Double Stroke) -->
                <div class="space-y-1 pt-2 border-t border-slate-800/70">
                  <div class="flex items-center justify-between text-[10px]">
                    <span class="text-slate-300 font-bold">2. Çift Kontur (Outer Stroke)</span>
                    <span class="text-amber-300 font-mono">{{ inspectorData.outerStrokeWidth || 0 }}px</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <input type="color" [(ngModel)]="inspectorData.outerStrokeColor" (ngModelChange)="onInspectorChange()" class="w-7 h-6 rounded border border-slate-700 bg-transparent p-0 cursor-pointer shrink-0" />
                    <input type="range" min="0" max="14" step="1" [(ngModel)]="inspectorData.outerStrokeWidth" (ngModelChange)="onInspectorChange()" class="flex-1 accent-amber-400 cursor-pointer" />
                  </div>
                </div>

                <!-- 3. Neon Parıltı (Outer Glow) -->
                <div class="space-y-1.5 pt-2 border-t border-slate-800/70">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] text-slate-300 font-bold">🔮 Neon Dış Parıltı (Glow)</span>
                    <input type="checkbox" [(ngModel)]="inspectorData.glowEnabled" (ngModelChange)="onInspectorChange()" class="rounded accent-fuchsia-500 cursor-pointer" />
                  </div>
                  <div *ngIf="inspectorData.glowEnabled" class="flex items-center gap-2">
                    <input type="color" [(ngModel)]="inspectorData.glowColor" (ngModelChange)="onInspectorChange()" class="w-7 h-6 rounded border border-slate-700 bg-transparent p-0 cursor-pointer shrink-0" />
                    <input type="range" min="4" max="40" step="2" [(ngModel)]="inspectorData.glowRadius" (ngModelChange)="onInspectorChange()" class="flex-1 accent-fuchsia-400 cursor-pointer" />
                    <span class="text-[9px] font-mono text-fuchsia-300 w-7">{{ inspectorData.glowRadius || 16 }}px</span>
                  </div>
                </div>

                <!-- 4. Yönlü Gölge (Directional Drop Shadow) -->
                <div class="space-y-1.5 pt-2 border-t border-slate-800/70">
                  <div class="flex items-center justify-between text-[10px]">
                    <span class="text-slate-300 font-bold">🌑 Yönlü Gölge (Drop Shadow)</span>
                    <input type="color" [(ngModel)]="inspectorData.shadowColor" (ngModelChange)="onInspectorChange()" class="w-6 h-5 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                  </div>
                  <div class="grid grid-cols-3 gap-1.5 text-[9px] text-slate-400">
                    <div>
                      <span>Mesafe ({{ inspectorData.shadowDistance ?? 4 }})</span>
                      <input type="range" min="0" max="24" step="1" [(ngModel)]="inspectorData.shadowDistance" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                    </div>
                    <div>
                      <span>Açı ({{ inspectorData.shadowAngle ?? 45 }}°)</span>
                      <input type="range" min="0" max="360" step="15" [(ngModel)]="inspectorData.shadowAngle" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                    </div>
                    <div>
                      <span>Bulanık ({{ inspectorData.shadowBlur ?? 4 }})</span>
                      <input type="range" min="0" max="24" step="1" [(ngModel)]="inspectorData.shadowBlur" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 4. 🎬 HAREKET & KEYFRAME SEKMESİ -->
              <div *ngIf="textInspectorTab() === 'anim'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-1">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Giriş Animasyonu</label>
                    <select [(ngModel)]="inspectorData.animation" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                      <option value="none">Yok</option>
                      <option value="pop-up">💥 Pop-Up (Sıçrama)</option>
                      <option value="bounce">🏀 Elastic Bounce</option>
                      <option value="fade">✨ Yumuşak Belirme</option>
                      <option value="slide-up">⬆️ Aşağıdan Kayma</option>
                      <option value="slide-down">⬇️ Yukarıdan Kayma</option>
                      <option value="slide-left">⬅️ Sağdan Kayma</option>
                      <option value="slide-right">➡️ Soldan Kayma</option>
                      <option value="zoom-crash">🚀 Zoom Crash</option>
                      <option value="typewriter">⌨️ Daktilo</option>
                      <option value="blur-in">🌫️ Sinematik Odak</option>
                      <option value="glitch">⚡ Siber Glitch</option>
                    </select>
                  </div>
                  <div class="space-y-1">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Çıkış Animasyonu</label>
                    <select [(ngModel)]="inspectorData.exitAnimation" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                      <option value="none">Yok</option>
                      <option value="fade">Fade Out</option>
                      <option value="scale-out">Scale Out (Küçül)</option>
                      <option value="slide-down">Aşağı Kayarak Çık</option>
                    </select>
                  </div>
                </div>

                <!-- Sürekli Döngü (Loop) Animasyonu -->
                <div class="space-y-1">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">🔄 Sürekli Döngü (Loop) Efekti</label>
                  <select [(ngModel)]="inspectorData.loopAnimation" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                    <option value="none">Sabit (Döngü Yok)</option>
                    <option value="pulse">💓 Kalp Atışı (Pulse)</option>
                    <option value="float">☁️ Havada Süzülme (Float)</option>
                    <option value="wiggle">🎸 Sallanma (Wiggle)</option>
                    <option value="shake">🔥 Deprem Titreme (Shake)</option>
                    <option value="neon-flicker">⚡ Neon Titreme (Flicker)</option>
                    <option value="pendulum">🕰️ Sarkaç (Pendulum)</option>
                  </select>
                </div>

                <!-- Keyframe (◆ Anahtar Kare) Sistemi -->
                <div class="p-2 bg-dark-900 rounded-lg border border-slate-800 space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold text-amber-300 flex items-center gap-1">◆ Keyframe (Anahtar Kare)</span>
                    <button type="button" (click)="addKeyFrameToSelectedOverlay()" class="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 border border-amber-500/40 text-[9px] font-bold cursor-pointer">
                      + ◆ Bu Ana Ekle
                    </button>
                  </div>
                  <p class="text-[9px] text-slate-400 leading-tight">
                    Farklı saniyelerde konum/boyut belirleyerek katmanı ekranda otomatik hareket ettirin.
                  </p>
                  <div *ngIf="inspectorData.keyframes && inspectorData.keyframes.length > 0" class="space-y-1 max-h-24 overflow-y-auto">
                    <div *ngFor="let kf of inspectorData.keyframes; let i = index" class="flex items-center justify-between text-[9px] bg-dark-950 px-2 py-1 rounded border border-slate-800 font-mono">
                      <span class="text-amber-300">◆ +{{ kf.timeOffset.toFixed(1) }}sn</span>
                      <span class="text-slate-400">X:{{ kf.x.toFixed(0) }}% Y:{{ kf.y.toFixed(0) }}%</span>
                      <button type="button" (click)="removeKeyframeFromSelectedOverlay(i)" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 5. 📐 3D & YAY (PHOTOSHOP WARP & PERSPECTIVE) SEKMESİ -->
              <div *ngIf="textInspectorTab() === 'transform'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <!-- Yay / Kavisli Metin (Curved Text Arc) -->
                <div class="space-y-1">
                  <div class="flex justify-between items-center text-[10px]">
                    <span class="text-slate-200 font-bold">🌈 Yay / Kavisli Yazı (Arc Bend)</span>
                    <span class="text-brand-cyan font-mono font-bold">{{ inspectorData.curveBend || 0 }}%</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <input type="range" min="-100" max="100" step="5" [(ngModel)]="inspectorData.curveBend" (ngModelChange)="onInspectorChange()" class="flex-1 accent-brand-cyan cursor-pointer" />
                    <button type="button" (click)="inspectorData.curveBend = 0; onInspectorChange()" class="px-1.5 py-0.5 text-[9px] bg-dark-900 border border-slate-700 rounded text-slate-400 hover:text-white cursor-pointer">0</button>
                  </div>
                </div>

                <!-- 3D Perspektif (RotateX, RotateY, Rotation, SkewX) -->
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/70 text-[9px] text-slate-400">
                  <div>
                    <div class="flex justify-between"><span>3D Eğim X</span><span class="text-brand-cyan font-mono">{{ inspectorData.rotateX || 0 }}°</span></div>
                    <input type="range" min="-60" max="60" step="5" [(ngModel)]="inspectorData.rotateX" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>3D Dönüş Y</span><span class="text-brand-cyan font-mono">{{ inspectorData.rotateY || 0 }}°</span></div>
                    <input type="range" min="-60" max="60" step="5" [(ngModel)]="inspectorData.rotateY" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>2D Döndür</span><span class="text-brand-cyan font-mono">{{ inspectorData.rotation || 0 }}°</span></div>
                    <input type="range" min="-180" max="180" step="5" [(ngModel)]="inspectorData.rotation" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>İtalik Eğim (Skew)</span><span class="text-brand-cyan font-mono">{{ inspectorData.skewX || 0 }}°</span></div>
                    <input type="range" min="-35" max="35" step="5" [(ngModel)]="inspectorData.skewX" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                </div>

                <!-- X / Y Konum & Kanal -->
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/70">
                  <div class="space-y-0.5">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">X Konum (%)</label>
                    <input type="number" step="0.5" [(ngModel)]="inspectorData.positionX" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white font-mono" />
                  </div>
                  <div class="space-y-0.5">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Y Konum (%)</label>
                    <input type="number" step="0.5" [(ngModel)]="inspectorData.positionY" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white font-mono" />
                  </div>
                </div>
              </div>
            </ng-container>

            <!-- ========================================================================= -->
            <!-- B. GÖRSEL, PiP VİDEO & AI STICKER STÜDYOSU (4 SEKMELİ PHOTOSHOP MOTORU)   -->
            <!-- ========================================================================= -->
            <ng-container *ngIf="inspectorData.type === 'image' || inspectorData.type === 'video' || inspectorData.type === 'sticker' || inspectorData.type === 'gif'">
              <!-- 4 Sekmeli Bar -->
              <div class="grid grid-cols-4 gap-1 p-1 bg-dark-950 rounded-xl border border-slate-800 text-[9px] font-bold">
                <button type="button" (click)="imageInspectorTab.set('ai')" [ngClass]="imageInspectorTab() === 'ai' ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">✂️ AI Sticker</button>
                <button type="button" (click)="imageInspectorTab.set('adjust')" [ngClass]="imageInspectorTab() === 'adjust' ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">🎨 Renk/Işık</button>
                <button type="button" (click)="imageInspectorTab.set('transform')" [ngClass]="imageInspectorTab() === 'transform' ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">📐 Boyut/3D</button>
                <button type="button" (click)="imageInspectorTab.set('anim')" [ngClass]="imageInspectorTab() === 'anim' ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white'" class="py-1.5 rounded-lg transition-all cursor-pointer">🎬 Hareket</button>
              </div>

              <!-- 1. ✂️ AI STICKER & MASKE SEKMESİ -->
              <div *ngIf="imageInspectorTab() === 'ai'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <!-- Canlı AI Arka Plan Kaldırma Butonu -->
                <div class="p-2.5 rounded-xl bg-gradient-to-br from-purple-950/60 to-indigo-950/40 border border-purple-500/40 space-y-2">
                  <div class="flex items-center justify-between">
                    <div>
                      <span class="text-xs font-bold text-white block">🪄 AI Arka Plan Kaldırıcı</span>
                      <span class="text-[9px] text-purple-200/80">Canlı önizlemede & renderda dekupe</span>
                    </div>
                    <input type="checkbox" [(ngModel)]="inspectorData.removeBg" (ngModelChange)="onInspectorChange()" class="rounded accent-purple-500 cursor-pointer" title="Render sırasında rembg AI kullan" />
                  </div>
                  <div class="flex gap-1.5">
                    <button
                      type="button"
                      [disabled]="isRemovingBgNow()"
                      (click)="removeBackgroundNow()"
                      class="flex-1 py-1.5 px-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[10px] transition-all cursor-pointer shadow flex items-center justify-center gap-1 disabled:opacity-50">
                      <span>⚡</span>
                      <span>{{ isRemovingBgNow() ? 'Dekupe Ediliyor...' : 'Şimdi Arka Planı Sil (Canlı)' }}</span>
                    </button>
                    <button
                      *ngIf="inspectorData.originalSource"
                      type="button"
                      (click)="restoreOriginalBackground()"
                      class="px-2 py-1.5 rounded-lg bg-dark-800 hover:bg-slate-700 text-slate-300 text-[10px] border border-slate-700 cursor-pointer"
                      title="Orijinal Görsele Dön">
                      ↩
                    </button>
                  </div>
                </div>

                <!-- Gerçek Silüet Sticker Konturu -->
                <div class="space-y-1.5 pt-1 border-t border-slate-800/60">
                  <div class="flex items-center justify-between">
                    <span class="text-xs text-slate-200 font-semibold">🏷️ Silüet Sticker Konturu</span>
                    <input type="checkbox" [(ngModel)]="inspectorData.stickerBorder" (ngModelChange)="onInspectorChange()" class="rounded accent-brand-cyan cursor-pointer" />
                  </div>
                  <div *ngIf="inspectorData.stickerBorder" class="grid grid-cols-2 gap-2 pt-1">
                    <div class="space-y-0.5">
                      <span class="text-[9px] text-slate-400">Kalınlık ({{ inspectorData.stickerBorderWidth || 6 }}px)</span>
                      <input type="range" min="2" max="18" step="1" [(ngModel)]="inspectorData.stickerBorderWidth" (ngModelChange)="onInspectorChange()" class="w-full accent-brand-cyan" />
                    </div>
                    <div class="space-y-0.5">
                      <span class="text-[9px] text-slate-400">Kontur Rengi</span>
                      <input type="color" [(ngModel)]="inspectorData.stickerBorderColor" (ngModelChange)="onInspectorChange()" class="w-full h-6 rounded bg-transparent border border-slate-700 p-0 cursor-pointer" />
                    </div>
                  </div>
                </div>

                <!-- Kırpma / Şekil Maskesi (7 Geometrik Şekil) -->
                <div class="space-y-1.5 pt-1 border-t border-slate-800/60">
                  <span class="text-[10px] text-slate-400 uppercase font-semibold block">Kırpma / Şekil Maskesi</span>
                  <div class="grid grid-cols-4 gap-1">
                    <button type="button" (click)="inspectorData.maskShape = 'rect'; onInspectorChange()" [ngClass]="(!inspectorData.maskShape || inspectorData.maskShape === 'rect') ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Tam</button>
                    <button type="button" (click)="inspectorData.maskShape = 'rounded'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'rounded' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Yuvarlak</button>
                    <button type="button" (click)="inspectorData.maskShape = 'circle'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'circle' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">Daire</button>
                    <button type="button" (click)="inspectorData.maskShape = 'star'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'star' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">⭐ Yıldız</button>
                    <button type="button" (click)="inspectorData.maskShape = 'heart'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'heart' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">❤️ Kalp</button>
                    <button type="button" (click)="inspectorData.maskShape = 'hexagon'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'hexagon' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">⬡ Altıgen</button>
                    <button type="button" (click)="inspectorData.maskShape = 'diamond'; onInspectorChange()" [ngClass]="inspectorData.maskShape === 'diamond' ? 'bg-purple-500 text-white font-bold' : 'bg-dark-900 text-slate-400'" class="py-1 rounded text-[9px] border border-slate-700 cursor-pointer">◆ Elmas</button>
                  </div>
                </div>

                <!-- Görsel URL -->
                <div class="space-y-1 pt-1 border-t border-slate-800/60">
                  <div class="flex items-center justify-between">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Görsel / GIF URL</label>
                    <button type="button" (click)="focusDockPanel('media')" class="text-[10px] font-medium text-[#4A88E5] hover:underline cursor-pointer">Medyadan Seç</button>
                  </div>
                  <input type="text" [(ngModel)]="inspectorData.source" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-[11px] text-white focus:border-brand-cyan focus:outline-none" placeholder="https://..." />
                </div>
              </div>

              <!-- 2. 🎨 PHOTOSHOP RENK & IŞIK SEKMESİ -->
              <div *ngIf="imageInspectorTab() === 'adjust'" class="space-y-2.5 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <div class="flex items-center justify-between border-b border-slate-800 pb-1">
                  <span class="text-[10px] font-bold text-slate-300 uppercase">🎨 Katman Renk & Işık (Photoshop)</span>
                  <button type="button" (click)="resetImageAdjustments()" class="text-[9px] text-amber-400 hover:underline cursor-pointer">Sıfırla</button>
                </div>

                <div class="grid grid-cols-2 gap-2 text-[9px] text-slate-400">
                  <div>
                    <div class="flex justify-between"><span>☀️ Parlaklık</span><span class="text-purple-300 font-mono">{{ inspectorData.brightness || 0 }}</span></div>
                    <input type="range" min="-80" max="80" step="5" [(ngModel)]="inspectorData.brightness" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>🌓 Kontrast</span><span class="text-purple-300 font-mono">{{ inspectorData.contrast || 0 }}</span></div>
                    <input type="range" min="-80" max="80" step="5" [(ngModel)]="inspectorData.contrast" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>🌈 Doygunluk</span><span class="text-purple-300 font-mono">{{ inspectorData.saturation || 0 }}</span></div>
                    <input type="range" min="-100" max="100" step="5" [(ngModel)]="inspectorData.saturation" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>🌡️ Sıcaklık</span><span class="text-purple-300 font-mono">{{ inspectorData.warmth || 0 }}</span></div>
                    <input type="range" min="-80" max="80" step="5" [(ngModel)]="inspectorData.warmth" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>🎨 Ton (Hue)</span><span class="text-purple-300 font-mono">{{ inspectorData.hue || 0 }}°</span></div>
                    <input type="range" min="-180" max="180" step="10" [(ngModel)]="inspectorData.hue" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>💧 Bulanıklık</span><span class="text-purple-300 font-mono">{{ inspectorData.blur || 0 }}px</span></div>
                    <input type="range" min="0" max="20" step="1" [(ngModel)]="inspectorData.blur" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>🔪 Keskinlik</span><span class="text-purple-300 font-mono">{{ inspectorData.sharpen || 0 }}</span></div>
                    <input type="range" min="0" max="100" step="10" [(ngModel)]="inspectorData.sharpen" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>👻 Opaklık</span><span class="text-purple-300 font-mono">%{{ inspectorData.opacity ?? 100 }}</span></div>
                    <input type="range" min="10" max="100" step="5" [(ngModel)]="inspectorData.opacity" (ngModelChange)="onInspectorChange()" class="w-full accent-purple-500" />
                  </div>
                </div>
              </div>

              <!-- 3. 📐 BOYUT, 3D & KARIŞIM MODU SEKMESİ -->
              <div *ngIf="imageInspectorTab() === 'transform'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <div class="grid grid-cols-2 gap-2 text-[9px] text-slate-400">
                  <div>
                    <div class="flex justify-between"><span>Ölçek (Scale)</span><span class="text-brand-cyan font-mono">{{ inspectorData.scale || 1.0 }}x</span></div>
                    <input type="range" min="0.2" max="4.5" step="0.05" [(ngModel)]="inspectorData.scale" (ngModelChange)="exitFullscreenForTransform(); onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                  <div>
                    <div class="flex justify-between"><span>Döndür</span><span class="text-brand-cyan font-mono">{{ inspectorData.rotation || 0 }}°</span></div>
                    <input type="range" min="-180" max="180" step="5" [(ngModel)]="inspectorData.rotation" (ngModelChange)="exitFullscreenForTransform(); onInspectorChange()" class="w-full accent-brand-cyan" />
                  </div>
                </div>

                <!-- Aynalama (Flip H / Flip V) & Karışım Modu -->
                <div class="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/60">
                  <button type="button" (click)="inspectorData.flipH = !inspectorData.flipH; onInspectorChange()" [ngClass]="inspectorData.flipH ? 'bg-purple-500/30 border-purple-400 text-purple-200 font-bold' : 'bg-dark-900 border-slate-700 text-slate-400'" class="py-1.5 rounded-lg border text-[10px] cursor-pointer">
                    ↔️ Yatay Çevir
                  </button>
                  <button type="button" (click)="inspectorData.flipV = !inspectorData.flipV; onInspectorChange()" [ngClass]="inspectorData.flipV ? 'bg-purple-500/30 border-purple-400 text-purple-200 font-bold' : 'bg-dark-900 border-slate-700 text-slate-400'" class="py-1.5 rounded-lg border text-[10px] cursor-pointer">
                    ↕️ Dikey Çevir
                  </button>
                </div>

                <div class="space-y-1">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">Karışım Modu (Blend Mode)</label>
                  <select [(ngModel)]="inspectorData.blendMode" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                    <option value="normal">Normal</option>
                    <option value="screen">Screen (Işık Ekle)</option>
                    <option value="multiply">Multiply (Koyulaştır)</option>
                    <option value="overlay">Overlay (Kontrast)</option>
                  </select>
                </div>

                <!-- X / Y Konum -->
                <div class="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/60">
                  <div class="space-y-0.5">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">X Konum (%)</label>
                    <input type="number" step="0.5" [(ngModel)]="inspectorData.positionX" (ngModelChange)="exitFullscreenForTransform(); onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white font-mono" />
                  </div>
                  <div class="space-y-0.5">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Y Konum (%)</label>
                    <input type="number" step="0.5" [(ngModel)]="inspectorData.positionY" (ngModelChange)="exitFullscreenForTransform(); onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1 text-xs text-white font-mono" />
                  </div>
                </div>
              </div>

              <!-- 4. 🎬 GÖRSEL HAREKET & KEYFRAME SEKMESİ -->
              <div *ngIf="imageInspectorTab() === 'anim'" class="space-y-3 p-2.5 bg-dark-950/70 rounded-xl border border-slate-800">
                <div class="grid grid-cols-2 gap-2">
                  <div class="space-y-1">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Giriş</label>
                    <select [(ngModel)]="inspectorData.animation" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                      <option value="none">Yok</option>
                      <option value="pop-up">💥 Pop-Up</option>
                      <option value="bounce">🏀 Bounce</option>
                      <option value="fade">✨ Fade In</option>
                      <option value="slide-up">⬆️ Slide Up</option>
                      <option value="slide-left">⬅️ Slide Left</option>
                      <option value="zoom-crash">🚀 Zoom Crash</option>
                    </select>
                  </div>
                  <div class="space-y-1">
                    <label class="text-[9px] text-slate-400 uppercase font-semibold">Döngü (Loop)</label>
                    <select [(ngModel)]="inspectorData.loopAnimation" (ngModelChange)="onInspectorChange()" class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white outline-none">
                      <option value="none">Sabit</option>
                      <option value="pulse">💓 Pulse</option>
                      <option value="float">☁️ Float</option>
                      <option value="wiggle">🎸 Wiggle</option>
                      <option value="shake">🔥 Shake</option>
                      <option value="pendulum">🕰️ Pendulum</option>
                    </select>
                  </div>
                </div>

                <!-- Keyframe -->
                <div class="p-2 bg-dark-900 rounded-lg border border-slate-800 space-y-1.5">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold text-amber-300">◆ Keyframe Hareketi</span>
                    <button type="button" (click)="addKeyFrameToSelectedOverlay()" class="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 border border-amber-500/40 text-[9px] font-bold cursor-pointer">
                      + ◆ Keyframe Ekle
                    </button>
                  </div>
                  <div *ngIf="inspectorData.keyframes && inspectorData.keyframes.length > 0" class="space-y-1 max-h-24 overflow-y-auto">
                    <div *ngFor="let kf of inspectorData.keyframes; let i = index" class="flex items-center justify-between text-[9px] bg-dark-950 px-2 py-1 rounded border border-slate-800 font-mono">
                      <span class="text-amber-300">◆ +{{ kf.timeOffset.toFixed(1) }}sn</span>
                      <span class="text-slate-400">X:{{ kf.x.toFixed(0) }}% Y:{{ kf.y.toFixed(0) }}%</span>
                      <button type="button" (click)="removeKeyframeFromSelectedOverlay(i)" class="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
                    </div>
                  </div>
                </div>
              </div>
            </ng-container>

            <!-- Katman Sırası / Track Kanalı -->
            <div class="p-2 bg-dark-950 rounded-xl border border-slate-800 flex items-center justify-between">
              <span class="text-[10px] text-slate-400 uppercase font-semibold">🥞 Kanal:</span>
              <div class="flex items-center gap-1 flex-wrap">
                <button 
                  *ngFor="let t of overlayTrackNumbers()" 
                  type="button"
                  (click)="setOverlayTrack(selectedOverlayId()!, t)"
                  [ngClass]="(inspectorData.trackId || 1) === t ? 'bg-sky-500 text-white font-bold border-sky-400' : 'bg-dark-800 text-slate-400 hover:text-white border-slate-700'"
                  class="px-2 py-0.5 rounded text-[10px] border transition-all cursor-pointer font-mono">
                  T{{ t }}
                </button>
                <button type="button" (click)="addTrackLane()" class="px-1.5 py-0.5 rounded text-[10px] bg-dark-800 text-sky-400 border border-slate-700 font-semibold cursor-pointer">+</button>
              </div>
            </div>

            <!-- Kaydet / Çoğalt / Sil Butonları -->
            <div class="pt-1 border-t border-slate-800 flex flex-col gap-1.5">
              <button (click)="saveInspector()" class="w-full py-2 bg-brand-cyan hover:bg-cyan-400 text-slate-900 font-bold rounded-lg transition-colors shadow-glow-sm cursor-pointer text-xs">
                ✓ Katman Ayarlarını Kaydet
              </button>
              <div class="flex gap-2">
                <button (click)="copySelectedItem()" class="flex-1 py-1.5 bg-dark-800 hover:bg-slate-700 text-brand-cyan border border-brand-cyan/40 rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center gap-1" title="Katmanı Kopyala (Ctrl+C)">
                  <span>📋</span> Kopyala
                </button>
                <button (click)="duplicateOverlay(selectedOverlayId()!)" class="flex-1 py-1.5 bg-dark-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold cursor-pointer">
                  Çoğalt (Ctrl+D)
                </button>
                <button (click)="removeOverlay(selectedOverlayId()!)" class="px-3 py-1.5 bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-600/40 rounded-lg text-xs font-semibold cursor-pointer">
                  Sil (Del)
                </button>
              </div>
            </div>
          </div>

          <!-- 1.5. Durum: Altyazı Seçili -->
          <div *ngIf="!selectedOverlay() && selectedSubtitle()" class="space-y-4">
            <div class="flex items-center justify-between border-b border-slate-800 pb-2">
              <div class="flex items-center gap-2">
                <h3 class="text-xs font-bold text-slate-200 uppercase tracking-wider">Altyazı Özellikleri</h3>
                <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Whisper Altyazı
                </span>
              </div>
              <button 
                type="button" 
                (click)="clearSubtitleSelection()" 
                class="text-slate-400 hover:text-white text-xs px-1.5 py-0.5 rounded hover:bg-dark-800"
                title="Seçimi Kapat">
                ✕
              </button>
            </div>

            <!-- Metin İçeriği -->
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] text-slate-400 uppercase font-semibold">Altyazı Metni</label>
                <span class="text-[10px] text-slate-500 font-mono">{{ subtitleInspectorData.text.length || 0 }} kr</span>
              </div>
              <textarea 
                [(ngModel)]="subtitleInspectorData.text" 
                (ngModelChange)="onSubtitleTextChange()"
                class="w-full bg-dark-950 border border-slate-700 rounded-lg p-2 text-xs text-white focus:border-brand-cyan focus:outline-none focus:ring-1 focus:ring-brand-cyan leading-relaxed"
                rows="3"
                placeholder="Altyazı metnini girin..."></textarea>
            </div>

            <!-- Zamanlama (Başlangıç, Bitiş, Süre) -->
            <div class="p-3 bg-dark-950 rounded-xl border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[10px] text-slate-400 uppercase font-semibold">⏱ Zamanlama Ayarı</span>
                <span class="text-[10px] font-mono text-brand-cyan font-bold">
                  {{ subtitleInspectorData.duration }} sn
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">Başlangıç (sn)</label>
                  <input 
                    type="number" 
                    step="0.05" 
                    [(ngModel)]="subtitleInspectorData.start" 
                    (ngModelChange)="onSubtitleStartChange()"
                    class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white focus:border-brand-cyan font-mono" />
                </div>
                <div class="space-y-1">
                  <label class="text-[9px] text-slate-400 uppercase font-semibold">Bitiş (sn)</label>
                  <input 
                    type="number" 
                    step="0.05" 
                    [(ngModel)]="subtitleInspectorData.end" 
                    (ngModelChange)="onSubtitleEndChange()"
                    class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white focus:border-brand-cyan font-mono" />
                </div>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between text-[9px] text-slate-400 uppercase font-semibold">
                  <span>Süre (sn)</span>
                  <span class="font-mono text-amber-300">{{ subtitleInspectorData.duration }}s</span>
                </div>
                <input 
                  type="number" 
                  step="0.1" 
                  min="0.1" 
                  [(ngModel)]="subtitleInspectorData.duration" 
                  (ngModelChange)="onSubtitleDurationChange()"
                  class="w-full bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white focus:border-brand-cyan font-mono" />
              </div>
            </div>

            <!-- Görünüm & Konum (Tüm Altyazılar İçin Canlı) -->
            <div class="space-y-3 p-3 bg-dark-950/70 rounded-xl border border-slate-800/80">
              <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span class="text-[10px] text-slate-300 uppercase font-bold tracking-wider">🎨 Altyazı Stili & Şablonlar (CapCut)</span>
                <span class="text-[9px] text-brand-cyan font-mono font-bold">{{ subtitlePreset() }}</span>
              </div>

              <!-- Hazır Stil Preset Kartları -->
              <div class="space-y-1.5">
                <label class="text-[10px] text-slate-400 uppercase font-semibold">Hazır Şablonlar</label>
                <div class="grid grid-cols-2 gap-2">
                  <button 
                    type="button" 
                    (click)="applySubtitlePreset('tiktok_yellow')"
                    [ngClass]="subtitlePreset() === 'tiktok_yellow' ? 'border-amber-400 bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50' : 'border-slate-800 bg-dark-900/60 text-slate-400 hover:border-slate-700'"
                    class="p-2 rounded-lg border text-left flex flex-col gap-1 transition-all">
                    <span class="text-[11px] font-bold">⚡ TikTok Sarı</span>
                    <span class="text-[9px] text-slate-400 font-sans">Sarı Vurgulu & Konturlu</span>
                  </button>
                  <button 
                    type="button" 
                    (click)="applySubtitlePreset('cinematic_shadow')"
                    [ngClass]="subtitlePreset() === 'cinematic_shadow' ? 'border-sky-400 bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50' : 'border-slate-800 bg-dark-900/60 text-slate-400 hover:border-slate-700'"
                    class="p-2 rounded-lg border text-left flex flex-col gap-1 transition-all">
                    <span class="text-[11px] font-bold">🎬 Sinematik</span>
                    <span class="text-[9px] text-slate-400 font-sans">Gölge & Zarif Serif</span>
                  </button>
                  <button 
                    type="button" 
                    (click)="applySubtitlePreset('opaque_banner')"
                    [ngClass]="subtitlePreset() === 'opaque_banner' ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50' : 'border-slate-800 bg-dark-900/60 text-slate-400 hover:border-slate-700'"
                    class="p-2 rounded-lg border text-left flex flex-col gap-1 transition-all">
                    <span class="text-[11px] font-bold">🏷️ Opaque Kutu</span>
                    <span class="text-[9px] text-slate-400 font-sans">Koyu Banner Rozet</span>
                  </button>
                  <button 
                    type="button" 
                    (click)="applySubtitlePreset('neon_glow')"
                    [ngClass]="subtitlePreset() === 'neon_glow' ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-400/50' : 'border-slate-800 bg-dark-900/60 text-slate-400 hover:border-slate-700'"
                    class="p-2 rounded-lg border text-left flex flex-col gap-1 transition-all">
                    <span class="text-[11px] font-bold">🔮 Neon Glow</span>
                    <span class="text-[9px] text-slate-400 font-sans">Siyan Parıltı & Büyük</span>
                  </button>
                </div>
              </div>

              <!-- Dikey Konum -->
              <div class="space-y-1.5">
                <div class="flex justify-between items-center text-[10px] text-slate-400 uppercase font-semibold">
                  <span>Dikey Konum</span>
                  <span class="text-brand-cyan font-mono font-bold">{{ subtitlePositionY() }}%</span>
                </div>
                <div class="grid grid-cols-3 gap-1">
                  <button 
                    type="button"
                    (click)="subtitlePositionY.set(85); persistSubtitleStyle()" 
                    [ngClass]="subtitlePositionY() >= 75 ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400 hover:text-white'"
                    class="py-1 rounded text-[10px] border border-slate-700 transition-colors">
                    Alt
                  </button>
                  <button 
                    type="button"
                    (click)="subtitlePositionY.set(50); persistSubtitleStyle()" 
                    [ngClass]="subtitlePositionY() > 30 && subtitlePositionY() < 75 ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400 hover:text-white'"
                    class="py-1 rounded text-[10px] border border-slate-700 transition-colors">
                    Orta
                  </button>
                  <button 
                    type="button"
                    (click)="subtitlePositionY.set(15); persistSubtitleStyle()" 
                    [ngClass]="subtitlePositionY() <= 30 ? 'bg-brand-cyan text-slate-900 font-bold' : 'bg-dark-900 text-slate-400 hover:text-white'"
                    class="py-1 rounded text-[10px] border border-slate-700 transition-colors">
                    Üst
                  </button>
                </div>
                <input 
                  type="range" 
                  min="10" 
                  max="90" 
                  step="1" 
                  [ngModel]="subtitlePositionY()" 
                  (ngModelChange)="subtitlePositionY.set($event); persistSubtitleStyle()"
                  class="w-full accent-brand-cyan cursor-pointer mt-1" />
              </div>

              <!-- Tipografi & Boyut -->
              <div class="space-y-1.5">
                <div class="flex justify-between items-center text-[10px] text-slate-400 uppercase font-semibold">
                  <span>Yazı Tipi & Boyutu</span>
                  <span class="text-brand-cyan font-mono font-bold">{{ subtitleFontSize() }}px</span>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <select 
                    [ngModel]="subtitleFont()" 
                    (ngModelChange)="subtitleFont.set($event); studio.ensureFontLoaded($event); persistSubtitleStyle()" 
                    class="bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-xs text-white focus:border-brand-cyan outline-none">
                    <optgroup *ngFor="let cat of studio.fontCategories" [label]="cat.label">
                      <option *ngFor="let f of getFontsByCategory(cat.id)" [value]="f.family" [style.fontFamily]="f.family">
                        {{ f.name }}
                      </option>
                    </optgroup>
                  </select>
                  <input 
                    type="range" 
                    min="14" 
                    max="72" 
                    step="1" 
                    [ngModel]="subtitleFontSize()" 
                    (ngModelChange)="subtitleFontSize.set($event); persistSubtitleStyle()"
                    class="accent-brand-cyan cursor-pointer w-full self-center" />
                </div>
              </div>

              <!-- Renkler -->
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <label class="text-[10px] text-slate-400 uppercase font-semibold">Yazı Rengi</label>
                  <div class="flex items-center gap-1.5">
                    <input 
                      type="color" 
                      [ngModel]="subtitleColor()" 
                      (ngModelChange)="subtitleColor.set($event); persistSubtitleStyle()" 
                      class="w-7 h-7 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                    <input 
                      type="text" 
                      [ngModel]="subtitleColor()" 
                      (ngModelChange)="subtitleColor.set($event); persistSubtitleStyle()" 
                      class="flex-1 min-w-0 bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-[11px] text-white font-mono" />
                  </div>
                </div>

                <div class="space-y-1">
                  <label class="text-[10px] text-slate-400 uppercase font-semibold">Karaoke Vurgu</label>
                  <div class="flex items-center gap-1.5">
                    <input 
                      type="color" 
                      [ngModel]="subtitleHighlightColor()" 
                      (ngModelChange)="subtitleHighlightColor.set($event); persistSubtitleStyle()" 
                      class="w-7 h-7 rounded border border-slate-700 bg-transparent p-0 cursor-pointer" />
                    <input 
                      type="text" 
                      [ngModel]="subtitleHighlightColor()" 
                      (ngModelChange)="subtitleHighlightColor.set($event); persistSubtitleStyle()" 
                      class="flex-1 min-w-0 bg-dark-900 border border-slate-700 rounded-lg p-1.5 text-[11px] text-white font-mono" />
                  </div>
                </div>
              </div>

              <!-- Kontur (Stroke) & Harf Seçenekleri -->
              <div class="grid grid-cols-2 gap-2 items-center pt-1 border-t border-slate-800/60">
                <div class="space-y-1">
                  <div class="flex justify-between items-center text-[10px] text-slate-400 uppercase font-semibold">
                    <span>Kontur Kalınlığı</span>
                    <span class="text-brand-cyan font-mono font-bold">{{ subtitleStrokeWidth() }}px</span>
                  </div>
                  <input 
                    type="range" 
                    min="0" 
                    max="6" 
                    step="1" 
                    [ngModel]="subtitleStrokeWidth()" 
                    (ngModelChange)="subtitleStrokeWidth.set($event); persistSubtitleStyle()"
                    class="w-full accent-brand-cyan cursor-pointer" />
                </div>
                <div class="flex items-center gap-2 pt-2">
                  <label class="flex items-center gap-2 cursor-pointer text-[11px] text-slate-300">
                    <input 
                      type="checkbox" 
                      [checked]="subtitleAllCaps()" 
                      (change)="subtitleAllCaps.set($any($event.target).checked); persistSubtitleStyle()" 
                      class="rounded accent-brand-cyan" />
                    <span>Tümü BÜYÜK</span>
                  </label>
                </div>
              </div>

              <!-- Kaydet Butonu -->
              <button 
                type="button"
                (click)="persistSubtitleStyle()" 
                class="w-full py-1.5 bg-brand-cyan/20 hover:bg-brand-cyan/30 text-brand-cyan border border-brand-cyan/40 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                <span>📌</span> Bu Stili Tüm Altyazılara Kaydet
              </button>
            </div>

            <!-- Eylemler -->
            <div class="pt-2 border-t border-slate-800 flex flex-col gap-2">
              <button 
                type="button"
                (click)="saveSubtitleInspector()" 
                class="w-full py-2 bg-brand-cyan hover:bg-cyan-400 text-slate-900 font-bold rounded-lg transition-colors shadow-glow-sm cursor-pointer text-xs flex items-center justify-center gap-1.5">
                <span>✓</span> Altyazı Değişikliklerini Kaydet
              </button>

              <button 
                type="button"
                (click)="convertSubtitleToOverlay()" 
                class="w-full py-2 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-bold rounded-lg transition-all shadow-glow-sm cursor-pointer text-xs flex items-center justify-center gap-1.5"
                title="Bu altyazıyı bağımsız hareket edebilen, boyutlandırılabilen ve animasyonlu bir katmana dönüştürür.">
                <span>✨</span> Serbest Katmana Dönüştür
              </button>

              <button 
                type="button"
                (click)="deleteSubtitleSegment()" 
                class="w-full py-1.5 bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-600/40 rounded-lg text-xs font-semibold cursor-pointer transition-colors flex items-center justify-center gap-1">
                <span>🗑</span> Bu Altyazı Segmentini Sil
              </button>
            </div>
          </div>

          <!-- 2. Durum: Klip Seçili -->
          <div *ngIf="!selectedOverlay() && !selectedSubtitle() && selectedClipIds().length > 0" class="space-y-3.5">
            <div class="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 class="text-xs font-bold text-slate-200 uppercase tracking-wider">Klip Özellikleri</h3>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                {{ selectedClipIds().length }} Klip Seçili
              </span>
            </div>

            <div class="p-3 bg-dark-950 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div class="flex justify-between text-slate-400">
                <span>Durum:</span>
                <span class="font-bold text-white">{{ selectedHasKeep() ? 'Korunan Sahne' : 'Kesilen Bölge' }}</span>
              </div>
              <div class="flex justify-between text-slate-400">
                <span>İşlem Kısayolları:</span>
                <span class="font-mono text-brand-cyan">Del / B / V / M</span>
              </div>
            </div>

            <!-- Önizleme Oynatma Hızı & Sahne Geçişi (Yalnızca Editör Önizleme — Render'a Yansımaz) -->
            <div class="p-3 bg-dark-950 rounded-xl border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between text-[10px]">
                <span class="text-slate-300 uppercase font-bold">⚡ Önizleme Hızı (Render'a Yansımaz)</span>
                <span class="text-emerald-300 font-mono font-bold">{{ playbackSpeed() }}x</span>
              </div>
              <div class="grid grid-cols-6 gap-1">
                <button *ngFor="let spd of [1.0, 1.25, 1.5, 2.0, 2.5, 3.0]"
                        type="button"
                        (click)="setPlaybackSpeed(spd, true)"
                        [ngClass]="playbackSpeed() === spd ? 'bg-emerald-400 text-slate-950 font-bold border-emerald-300' : 'bg-dark-900 text-slate-400 border-slate-700 hover:text-white'"
                        class="py-1 rounded text-[9px] font-mono border transition-colors cursor-pointer">
                  {{ spd }}x
                </button>
              </div>
              <div class="pt-1 border-t border-slate-800/70 space-y-1.5">
                <!-- FAZ E: V1 Klip Sıralama & Taşıma Kontrolleri -->
                <div *ngIf="selectedHasKeep()" class="space-y-1">
                  <span class="text-[9px] text-slate-400 uppercase font-bold block">🔀 Klip Sıralaması (V1 Sekansı)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      (click)="moveSelectedClipOrder(-1)"
                      class="py-1.5 px-2 rounded-lg bg-dark-900 hover:bg-brand-cyan/20 text-slate-200 hover:text-brand-cyan border border-slate-700 hover:border-brand-cyan/50 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors">
                      <span>⬅️</span>
                      <span>Sola Taşı</span>
                    </button>
                    <button
                      type="button"
                      (click)="moveSelectedClipOrder(1)"
                      class="py-1.5 px-2 rounded-lg bg-dark-900 hover:bg-brand-cyan/20 text-slate-200 hover:text-brand-cyan border border-slate-700 hover:border-brand-cyan/50 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors">
                      <span>Sağa Taşı</span>
                      <span>➡️</span>
                    </button>
                  </div>
                </div>
                <button type="button" (click)="openTransitionModalForSelectedClip()" class="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                  <span>⚡</span>
                  <span>Sahne Geçiş Efekti Ekle / Düzenle (45 Efekt)</span>
                </button>
                <div class="grid grid-cols-2 gap-1.5">
                  <button type="button" (click)="triggerAssetUpload('broll')" class="py-1.5 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors" title="İmlecin olduğu saniyeye Tam Ekran B-Roll video katmanı ekler">
                    <span>🎬</span>
                    <span>+ B-Roll Video</span>
                  </button>
                  <button type="button" (click)="triggerAssetUpload('pip')" class="py-1.5 px-2 rounded-lg bg-brand-cyan/20 hover:bg-brand-cyan/35 text-brand-cyan border border-brand-cyan/40 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors" title="İmlecin olduğu saniyeye PiP video katmanı ekler">
                    <span>🖼️</span>
                    <span>+ PiP Video</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="space-y-2 pt-1">
              <button *ngIf="selectedHasKeep()" (click)="deleteSelectedClips()" class="w-full py-2 bg-rose-600/80 hover:bg-rose-500 text-white font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-glow-sm cursor-pointer">
                <span>✕</span> Bu Klipleri Kes / Çıkar (Del)
              </button>
              <button *ngIf="selectedHasCuts()" (click)="restoreSelectedCuts()" class="w-full py-2 bg-sky-600/80 hover:bg-sky-500 text-white font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-glow-sm cursor-pointer">
                <span>↩</span> Kesimi İptal Et ve Geri Al
              </button>
              <button *ngIf="selectedClipIds().length > 1" (click)="mergeSelectedClips()" class="w-full py-2 bg-emerald-600/80 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-glow-sm cursor-pointer">
                <span>🔗</span> Seçili Klipleri Birleştir (M)
              </button>
              <button (click)="selectedClipIds.set([])" class="w-full py-1.5 bg-dark-800 text-slate-400 hover:text-white rounded-lg text-xs border border-slate-700 cursor-pointer">
                Seçimi Temizle (Esc)
              </button>
            </div>
          </div>

          <!-- 2B. Durum: SFX (Ses Efekti) Seçili -->
          <div *ngIf="selectedSfx() as sfx" class="space-y-4 animate-fade-in">
            <div class="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div class="flex items-center gap-2">
                <span class="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 text-sm">🔊</span>
                <div>
                  <h4 class="text-xs font-extrabold text-white tracking-wide">Ses Efekti Denetçisi</h4>
                  <p class="text-[10px] text-amber-400 font-mono truncate max-w-[165px]">{{ sfxInspectorData.name || sfx.name || 'SFX' }}</p>
                </div>
              </div>
              <button
                type="button"
                (click)="selectedSfxId.set(null)"
                class="p-1 rounded-md bg-dark-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs cursor-pointer"
                title="Seçimi Kapat (Esc)">
                ✕
              </button>
            </div>

            <!-- Hızlı Dinle, Kopyala ve Çoğalt -->
            <div class="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                (click)="previewSfxClip(sfx)"
                class="py-2 px-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                title="Ses Efektini Dinle">
                <span>▶</span> Dinle
              </button>
              <button
                type="button"
                (click)="copySelectedItem()"
                class="py-2 px-2 rounded-lg bg-dark-800 hover:bg-slate-700 border border-brand-cyan/40 text-brand-cyan font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                title="Ses Efektini Kopyala (Ctrl+C)">
                <span>📋</span> Kopyala
              </button>
              <button
                type="button"
                (click)="duplicateSfxClip(sfx)"
                class="py-2 px-2 rounded-lg bg-dark-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                title="Ses Efektini Çoğalt">
                <span>📄</span> Çoğalt
              </button>
            </div>

            <!-- Ses Efekti Türü / Preset Değiştirici -->
            <div class="p-3 rounded-xl bg-dark-800/80 border border-slate-700/70 space-y-2.5">
              <label class="text-[10px] font-bold text-slate-300 uppercase tracking-wider block">Ses Efekti Seçimi (Preset)</label>
              <select
                [(ngModel)]="sfxInspectorData.presetId"
                (ngModelChange)="onSfxPresetSelectChange($event)"
                class="w-full px-2.5 py-2 rounded-lg bg-dark-900 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none">
                <option *ngFor="let item of studio.sfxLibrary" [value]="item.id">
                  {{ item.icon }} {{ item.name }} ({{ item.category }})
                </option>
              </select>

              <div>
                <label class="text-[10px] text-slate-400 block mb-1">Görünen Etiket Adı</label>
                <input
                  type="text"
                  [(ngModel)]="sfxInspectorData.name"
                  (ngModelChange)="onSfxInspectorChange()"
                  (blur)="saveSfxInspector()"
                  class="w-full px-2.5 py-1.5 rounded-lg bg-dark-900 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none" />
              </div>
            </div>

            <!-- Tekil Ses Seviyesi (Seçili Efekt) + Genel SFX Kanal Seviyesi -->
            <div class="p-3 rounded-xl bg-dark-800/80 border border-slate-700/70 space-y-3">
              <!-- 1. Tekil Efekt Ses Seviyesi -->
              <div class="space-y-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-slate-200 font-bold">Bu Efektin Sesi (Tekil)</span>
                  <div class="flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="200"
                      step="1"
                      [(ngModel)]="sfxInspectorData.volumePercent"
                      (ngModelChange)="onSfxInspectorChange()"
                      (blur)="saveSfxInspector()"
                      class="w-14 px-1.5 py-0.5 rounded bg-dark-900 border border-slate-700 text-right font-mono text-xs text-amber-400 font-bold focus:border-amber-400 focus:outline-none" />
                    <span class="text-[10px] font-mono text-slate-400">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  step="1"
                  [(ngModel)]="sfxInspectorData.volumePercent"
                  (ngModelChange)="onSfxInspectorChange()"
                  (change)="saveSfxInspector(); previewSfxClip(sfx)"
                  class="w-full accent-amber-400 cursor-pointer" />
                <div class="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    *ngFor="let presetPct of [0, 20, 50, 85, 120, 160]"
                    (click)="setSingleSfxVolumeQuick(presetPct)"
                    [ngClass]="sfxInspectorData.volumePercent === presetPct ? 'bg-amber-500/30 text-amber-200 border-amber-400/60 font-bold' : 'bg-dark-900 text-slate-400 border-slate-700 hover:text-white'"
                    class="flex-1 py-0.5 rounded border text-[9px] font-mono cursor-pointer transition-colors">
                    %{{ presetPct }}
                  </button>
                </div>
                <button
                  type="button"
                  (click)="applyVolumeToAllSfx(sfxInspectorData.volumePercent)"
                  class="w-full py-1 rounded-lg bg-dark-900 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-400/50 text-[10px] text-slate-300 hover:text-amber-200 font-semibold transition-colors cursor-pointer"
                  title="Bu yüzde değerini videodaki tüm ses efektlerine tek tıkla uygular">
                  ⚡ Bu Seviyeyi (%{{ sfxInspectorData.volumePercent }}) Tüm {{ sfxClips().length }} SFX'e Uygula
                </button>
              </div>

              <!-- 2. Genel SFX Kanal Seviyesi (Master) -->
              <div class="pt-2.5 border-t border-slate-700/70 space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-amber-300/90 font-semibold text-[11px]">Genel SFX Kanalı (Tüm Efektler)</span>
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      (click)="toggleSfxMute($event)"
                      [ngClass]="sfxMuted() ? 'bg-rose-500/30 text-rose-300 border-rose-500/50' : 'bg-dark-900 text-slate-300 border-slate-700 hover:text-white'"
                      class="px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer">
                      {{ sfxMuted() ? '🔇 Sessizde' : '🔊 Açık' }}
                    </button>
                    <span class="font-mono text-amber-400 font-bold text-[11px]">%{{ sfxMuted() ? 0 : (sfxMasterVolume() * 100).toFixed(0) }}</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  step="5"
                  [value]="sfxMuted() ? 0 : (sfxMasterVolume() * 100)"
                  (input)="onSfxMasterVolumePercentInput($any($event.target).value)"
                  (change)="persistSfxMasterSettings(); previewSfxClip(sfx)"
                  class="w-full accent-amber-500 cursor-pointer" />
                <div class="flex justify-between text-[9px] text-slate-400 font-mono">
                  <span>Net Çıkış: %{{ (getEffectiveSfxVolume(sfx.volume) * 100).toFixed(0) }}</span>
                  <span>Render & Önizleme Senkron</span>
                </div>
              </div>
            </div>

            <!-- Zamanlama (Başlangıç ve Süre) -->
            <div class="p-3 rounded-xl bg-dark-800/80 border border-slate-700/70 space-y-2.5">
              <span class="text-[10px] font-bold text-slate-300 uppercase tracking-wider block">Zaman Çizelgesi Konumu</span>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10px] text-slate-400 block mb-1">Başlangıç (sn)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    [(ngModel)]="sfxInspectorData.seqStart"
                    (ngModelChange)="onSfxInspectorChange()"
                    (blur)="saveSfxInspector()"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-dark-900 border border-slate-700 text-xs font-mono text-white focus:border-amber-400 focus:outline-none" />
                </div>
                <div>
                  <label class="text-[10px] text-slate-400 block mb-1">Süre (sn)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.2"
                    max="15"
                    [(ngModel)]="sfxInspectorData.duration"
                    (ngModelChange)="onSfxInspectorChange()"
                    (blur)="saveSfxInspector()"
                    class="w-full px-2.5 py-1.5 rounded-lg bg-dark-900 border border-slate-700 text-xs font-mono text-white focus:border-amber-400 focus:outline-none" />
                </div>
              </div>
              <button
                type="button"
                (click)="sfxInspectorData.seqStart = getVisTimeFromRawTime(currentTime()); onSfxInspectorChange(); saveSfxInspector()"
                class="w-full py-1.5 rounded-lg bg-dark-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-amber-300 font-semibold transition-colors cursor-pointer">
                📍 Oynatma İmlecinin Olduğu Yere Taşı ({{ getVisTimeFromRawTime(currentTime()).toFixed(2) }}sn)
              </button>
            </div>

            <!-- Sil Butonu -->
            <div class="pt-2 border-t border-slate-800 flex flex-col gap-2">
              <button
                type="button"
                (click)="removeSfxClip(sfx.id); selectedSfxId.set(null)"
                class="w-full py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                <span>🗑</span> Ses Efektini Sil (Del)
              </button>
            </div>
          </div>

          <!-- 3. Durum: Hiçbir Şey Seçili Değil (FilmCraft / Premiere Temiz Liste + Proje Özeti) -->
          <div *ngIf="!selectedOverlay() && !selectedSubtitle() && !selectedSfx() && selectedClipIds().length === 0" class="py-2 px-0.5 space-y-2.5 text-[#CCCCCC]">
            <div class="text-center space-y-1 border-b border-[#2A2A2A] pb-2.5">
              <app-nle-icon name="sliders" [size]="15" class="text-[#7A7A7A] mx-auto" />
              <p class="font-medium text-[#E0E0E0] text-[11px]">Özellikler Denetçisi</p>
              <p class="text-[10px] text-[#7A7A7A] leading-snug">
                Düzenlemek için zaman çizelgesinden veya monitörden bir öğe seçin.
              </p>
            </div>

            <!-- Kompakt Proje Özeti (Info Panel Stili) -->
            <div class="bg-[#171717] border border-[#2A2A2A] rounded-[2px] p-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
              <div class="flex items-center justify-between">
                <span class="text-[#7A7A7A]">Klip</span>
                <span class="nle-timecode text-[#DCDCDC]">{{ clips().length }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-[#7A7A7A]">Kesim</span>
                <span class="nle-timecode text-[#DCDCDC]">{{ activeEdl()?.cuts?.length || 0 }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-[#7A7A7A]">Katman</span>
                <span class="nle-timecode text-[#DCDCDC]">{{ allOverlaysSignal().length }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-[#7A7A7A]">Ses Efekti</span>
                <span class="nle-timecode text-[#DCDCDC]">{{ sfxClips().length }}</span>
              </div>
            </div>

            <div class="space-y-1">
              <span class="text-[9px] font-semibold uppercase tracking-wider text-[#7A7A7A] block px-0.5">Hızlı Katman Ekle</span>
              <button type="button" (click)="addTextOverlay()" class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#323232] text-[#E0E0E0] text-[11px] flex items-center justify-between cursor-pointer transition-colors">
                <span class="flex items-center gap-2"><app-nle-icon name="type" [size]="12" class="text-[#4A88E5]" /><span>Yeni Yazı Katmanı</span></span>
                <kbd class="nle-timecode text-[10px] text-[#7A7A7A]">T</kbd>
              </button>
              <button type="button" (click)="showPhotoStudioModal.set(true)" class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#323232] text-[#E0E0E0] text-[11px] flex items-center justify-between cursor-pointer transition-colors">
                <span class="flex items-center gap-2"><app-nle-icon name="wand" [size]="12" class="text-[#4A88E5]" /><span>AI Görsel Tasarla / Üret</span></span>
                <span class="text-[9px] text-[#7A7A7A]">AI</span>
              </button>
              <button type="button" (click)="triggerAssetUpload('pip')" class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#323232] text-[#E0E0E0] text-[11px] flex items-center justify-between cursor-pointer transition-colors">
                <span class="flex items-center gap-2"><app-nle-icon name="image" [size]="12" /><span>Görsel / PiP Yükle</span></span>
                <span class="text-[9px] text-[#7A7A7A]">+</span>
              </button>
              <button type="button" (click)="triggerAssetUpload('broll')" class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#323232] text-[#E0E0E0] text-[11px] flex items-center justify-between cursor-pointer transition-colors">
                <span class="flex items-center gap-2"><app-nle-icon name="film" [size]="12" /><span>B-Roll Video Katmanı</span></span>
                <span class="text-[9px] text-[#7A7A7A]">+</span>
              </button>
              <button type="button" (click)="triggerAssetUpload('v1')" class="w-full py-1.5 px-2.5 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#323232] text-[#E0E0E0] text-[11px] flex items-center justify-between cursor-pointer transition-colors">
                <span class="flex items-center gap-2"><app-nle-icon name="plus" [size]="12" /><span>V1 Ana Kanala Klip Ekle</span></span>
                <span class="text-[9px] text-[#7A7A7A]">V1</span>
              </button>
            </div>

            <div class="pt-2 border-t border-[#2A2A2A] text-left space-y-1 text-[10px] text-[#7A7A7A]">
              <p>• Sekme başlıklarını sürükleyerek panellerin yerini değiştirebilirsiniz.</p>
              <p>• Çift tıklayarak kesilen sahneleri anında geri yükleyebilirsiniz.</p>
            </div>
          </div>
          </div>
          </ng-template>
        </aside>
      </div>

      <!-- Yatay Ayraç (Üst 3-Dock <-> Alt Medya + Araçlar + Timeline Splitter) -->
      <div (mousedown)="startLayoutResize($event, 'horizontal')" class="nle-splitter-h shrink-0" title="Zaman çizelgesi yüksekliğini ayarlamak için sürükleyin"></div>

      <!-- Alt Alan: FilmCraft Sol Alt Dock (Medya | SFX) + Dikey Araç Çubuğu (32px) + Sağ Alt Timeline -->
      <div class="flex-1 min-h-[190px] flex flex-row overflow-hidden bg-[#000000]">

        <!-- 4. SOL ALT DOCK BÖLGESİ (Varsayılan: Medya | SFX — Sürükle-Bırak Taşınabilir) -->
        <aside
          (mousedown)="activePanel.set('bottomLeft')"
          (dragover)="onDockZoneDragOver($event, 'bottomLeft')"
          (dragleave)="onDockZoneDragLeave('bottomLeft')"
          (drop)="onDockZoneDrop($event, 'bottomLeft')"
          [style.width.px]="bottomLeftCollapsed() ? 30 : bottomLeftWidth()"
          [class.nle-dock-active]="activePanel() === 'bottomLeft'"
          [class.nle-drop-target]="dragOverZone() === 'bottomLeft'"
          class="nle-dock shrink-0 flex flex-col overflow-hidden bg-[#1D1D1D]">

          <div *ngIf="bottomLeftCollapsed()" class="flex-1 flex flex-col items-center py-2 gap-1.5 bg-[#171717]">
            <button type="button" (click)="bottomLeftCollapsed.set(false); saveNleLayoutPrefs()" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#9E9E9E] hover:text-white flex items-center justify-center cursor-pointer" title="Medya Panelini Aç">
              <app-nle-icon name="panel-left" [size]="13" />
            </button>
            <div class="w-4 h-px bg-[#2C2C2C]"></div>
            <button *ngFor="let pid of dockZones().bottomLeft" type="button" (click)="selectZoneTab('bottomLeft', pid); bottomLeftCollapsed.set(false); saveNleLayoutPrefs()" [class.text-[#4A88E5]]="zoneActivePanel().bottomLeft === pid" class="w-6 h-6 rounded-[2px] hover:bg-[#2A2A2A] text-[#8E8E8E] flex items-center justify-center cursor-pointer" [title]="panelMeta[pid].label">
              <app-nle-icon [name]="panelMeta[pid].icon" [size]="13" />
            </button>
          </div>

          <div *ngIf="!bottomLeftCollapsed()" class="h-7 flex items-center justify-between border-b border-[#2B2B2B] bg-[#171717] shrink-0">
            <div class="flex items-stretch h-full overflow-x-auto no-scrollbar flex-1">
              <button
                *ngFor="let pid of dockZones().bottomLeft"
                type="button"
                draggable="true"
                (dragstart)="onPanelTabDragStart($event, pid)"
                (dragend)="onPanelTabDragEnd()"
                (dragover)="onDockZoneDragOver($event, 'bottomLeft')"
                (drop)="onDockZoneDrop($event, 'bottomLeft', pid)"
                (click)="selectZoneTab('bottomLeft', pid)"
                [ngClass]="zoneActivePanel().bottomLeft === pid ? 'text-white border-b-2 border-b-[#4A88E5] bg-[#1D1D1D] font-medium' : 'text-[#8E8E8E] hover:text-[#CCCCCC] border-b-2 border-b-transparent'"
                class="px-2.5 h-full text-[11px] flex items-center gap-1.5 whitespace-nowrap cursor-grab active:cursor-grabbing border-r border-[#262626] transition-colors"
                [title]="panelMeta[pid].label + ' (Taşımak için sürükleyin)'">
                <span class="truncate">{{ panelMeta[pid].label }}</span>
              </button>
            </div>
            <div class="flex items-center px-1 gap-0.5 shrink-0">
              <button *ngIf="dockZones().bottomLeft.length > 0" type="button" (click)="floatPanel(zoneActivePanel().bottomLeft)" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Bu paneli serbest pencere yap">
                <app-nle-icon name="external-link" [size]="11" />
              </button>
              <button type="button" (click)="bottomLeftCollapsed.set(true); saveNleLayoutPrefs()" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#7A7A7A] hover:text-white flex items-center justify-center cursor-pointer" title="Paneli Daralt">
                <app-nle-icon name="panel-left" [size]="11" />
              </button>
            </div>
          </div>

          <div [class.hidden]="bottomLeftCollapsed()" class="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#1D1D1D]">
            <div *ngIf="dockZones().bottomLeft.length === 0" class="flex-1 flex flex-col items-center justify-center p-4 text-center text-[11px] text-[#7A7A7A]">
              <p>Buradaki tüm paneller taşındı. Sekmeleri buraya sürükleyebilirsiniz.</p>
            </div>
            <ng-container *ngIf="dockZones().bottomLeft.length > 0">
              <ng-container [ngTemplateOutlet]="getPanelTemplate(zoneActivePanel().bottomLeft)"></ng-container>
            </ng-container>
          </div>
        </aside>

        <!-- Sol Alt Dikey Ayraç -->
        <div (mousedown)="startLayoutResize($event, 'bottomLeft')" class="nle-splitter-v shrink-0" title="Genişliği ayarlamak için sürükleyin"></div>

        <!-- Premiere / FilmCraft 32px Dikey Araç Çubuğu -->
        <nav class="w-[32px] shrink-0 bg-[#181818] border-r-2 border-black flex flex-col items-center py-1 gap-0.5 select-none overflow-y-auto no-scrollbar" aria-label="Kurgu Araçları">
          <button type="button" (click)="clearAllSelections()" class="w-6 h-[22px] shrink-0 rounded-[2px] bg-[#2F6BDF] text-white flex items-center justify-center cursor-pointer" title="Seçim Aracı (V / Esc)">
            <app-nle-icon name="pointer" [size]="12" />
          </button>
          <button type="button" (click)="addSplitMarker()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Jilet / İmleçten Böl (B)">
            <app-nle-icon name="scissors" [size]="12" />
          </button>
          <button type="button" (click)="rippleDeleteLeft()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Soldakini Kırp & Birleştir (X)">
            <app-nle-icon name="trim-left" [size]="12" />
          </button>
          <button type="button" (click)="rippleDeleteRight()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Sağdakini Kırp & Birleştir (N)">
            <app-nle-icon name="trim-right" [size]="12" />
          </button>

          <div class="w-4 h-px bg-[#2C2C2C] my-0.5 shrink-0"></div>

          <button type="button" (click)="copySelectedItem()" [disabled]="!canCopySelected()" [class.opacity-35]="!canCopySelected()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed" title="Kopyala (Ctrl+C)">
            <app-nle-icon name="copy" [size]="12" />
          </button>
          <button type="button" (click)="pasteCopiedItem()" [disabled]="!clipboardItem" [class.opacity-35]="!clipboardItem" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#9E9E9E] hover:text-white hover:bg-[#2A2A2A] relative flex items-center justify-center cursor-pointer disabled:cursor-not-allowed" title="Yapıştır (Ctrl+V)">
            <app-nle-icon name="paste" [size]="12" />
            <span *ngIf="clipboardItem" class="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[#4A88E5]"></span>
          </button>
          <button *ngIf="selectedClipIds().length > 0 || selectedOverlayId() || selectedOverlayIds().length > 0 || selectedSfxId() || selectedSfxIds().length > 0 || selectedSubtitle() || selectedSubtitleIds().length > 0" type="button" (click)="deleteSelectedItems()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-rose-400 hover:bg-[#3A2226] flex items-center justify-center cursor-pointer" title="Sil (Del)">
            <app-nle-icon name="trash" [size]="12" />
          </button>

          <div class="w-4 h-px bg-[#2C2C2C] my-0.5 shrink-0"></div>

          <button type="button" (click)="addTextOverlay()" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Yazı Katmanı Ekle (T)">
            <app-nle-icon name="type" [size]="12" />
          </button>
          <button type="button" (click)="triggerAssetUpload('pip')" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Görsel / PiP Katmanı Yükle">
            <app-nle-icon name="image" [size]="12" />
          </button>
          <button type="button" (click)="triggerAssetUpload('broll')" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="B-Roll Video Katmanı Ekle">
            <app-nle-icon name="film" [size]="12" />
          </button>
          <button type="button" (click)="triggerAssetUpload('v1')" class="w-6 h-[22px] shrink-0 rounded-[2px] text-[#B8B8B8] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer" title="Ana Kanala (V1) Klip Birleştir">
            <app-nle-icon name="plus" [size]="12" />
          </button>
        </nav>

        <!-- 5. SAĞ ALT DOCK: FilmCraft / Premiere Pro Çok Kanallı Timeline -->
        <section
          (mousedown)="activePanel.set('timeline')"
          [class.nle-dock-active]="activePanel() === 'timeline'"
          class="nle-dock flex-1 min-w-0 flex flex-col bg-[#141414] select-none overflow-hidden">

          <!-- FilmCraft h-7 Timeline Üst Başlık & Eşit Yükseklikte (h-5) Kontroller -->
          <div class="h-7 pl-0 pr-2 bg-[#171717] border-b border-[#2B2B2B] flex items-center justify-between gap-2 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0 h-full">
              <div class="px-2.5 h-full flex items-center text-[11px] font-medium text-white bg-[#1D1D1D] border-b-2 border-b-[#4A88E5] border-r border-[#262626]">
                Timeline
              </div>
              <span class="nle-timecode text-[11px] text-[#4A88E5] font-medium pl-1">
                {{ (isAnyRippleActive() ? getVisTimeFromRawTime(currentTime()) : currentTime()) | duration }}
              </span>

              <div class="h-3.5 w-px bg-[#2C2C2C] mx-0.5"></div>

              <button type="button" (click)="undo()" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#9E9E9E] hover:text-white inline-flex items-center justify-center cursor-pointer" title="Geri Al (Ctrl+Z)">
                <app-nle-icon name="undo" [size]="11" />
              </button>
              <button type="button" (click)="redo()" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#9E9E9E] hover:text-white inline-flex items-center justify-center cursor-pointer" title="İleri Al (Ctrl+Y)">
                <app-nle-icon name="redo" [size]="11" />
              </button>

              <!-- Tek Klip Sıra / Çoklu Birleştir -->
              <ng-container *ngIf="selectedClipIds().length === 1 && selectedHasKeep()">
                <div class="h-3.5 w-px bg-[#2C2C2C] mx-0.5"></div>
                <button type="button" (click)="moveSelectedClipOrder(-1)" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#CCCCCC] inline-flex items-center justify-center cursor-pointer" title="Klibi Sola Taşı">
                  <app-nle-icon name="move-left" [size]="11" />
                </button>
                <button type="button" (click)="moveSelectedClipOrder(1)" class="w-5 h-5 rounded-[2px] hover:bg-[#2A2A2A] text-[#CCCCCC] inline-flex items-center justify-center cursor-pointer" title="Klibi Sağa Taşı">
                  <app-nle-icon name="move-right" [size]="11" />
                </button>
              </ng-container>
              <button
                *ngIf="selectedClipIds().length > 1"
                type="button"
                (click)="mergeSelectedClips()"
                class="h-5 px-2 rounded-[2px] bg-[#262626] hover:bg-[#4A88E5] text-white border border-[#333333] text-[10px] font-medium inline-flex items-center gap-1 leading-none cursor-pointer"
                title="Seçili Klipleri Birleştir (M)">
                <app-nle-icon name="link" [size]="10" />
                <span>Birleştir</span>
              </button>
            </div>

            <!-- Sağ: Mıknatıs, Kesimler Menüsü, Katman & Zoom -->
            <div class="flex items-center gap-1 shrink-0" (click)="$event.stopPropagation()">
              <!-- Kesimler Popover -->
              <div class="relative flex items-center gap-1">
                <button
                  type="button"
                  (click)="showCutsMenu.set(!showCutsMenu())"
                  [ngClass]="showCutsMenu() ? 'bg-[#2C2C2C] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#B8B8B8] border-[#303030] hover:text-white'"
                  class="h-5 px-2 rounded-[2px] border text-[10px] font-medium inline-flex items-center gap-1 leading-none cursor-pointer"
                  title="AI, Retake, Sessizlik ve Manuel Kesimleri Yönet">
                  <app-nle-icon name="sliders" [size]="10" />
                  <span>Kesimler</span>
                  <span *ngIf="autoCuts().length > 0" class="nle-timecode text-[9px] text-[#4A88E5]">{{ autoCuts().length }}</span>
                  <app-nle-icon name="chevron-down" [size]="9" />
                </button>

                <button
                  *ngIf="retakeCount() > 0"
                  type="button"
                  (click)="deleteRetakeCuts()"
                  class="hidden 2xl:inline-flex h-5 px-2 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#D8B46A] border border-[#353535] text-[10px] items-center gap-1 leading-none cursor-pointer"
                  title="Tespit edilen Retake kesimlerini geri al">
                  <app-nle-icon name="rotate-ccw" [size]="10" />
                  <span>{{ retakeCount() }} Retake</span>
                </button>

                <div *ngIf="showCutsMenu()" class="absolute right-0 top-full mt-1 w-72 bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl z-50 p-2 space-y-2 text-[11px]">
                  <div class="flex items-center justify-between border-b border-[#2C2C2C] pb-1">
                    <span class="font-medium text-white">Kesim Görünümü &amp; Sıkıştırma</span>
                    <button type="button" (click)="showCutsMenu.set(false)" class="text-[#7A7A7A] hover:text-white cursor-pointer"><app-nle-icon name="x" [size]="11" /></button>
                  </div>
                  <div class="grid grid-cols-2 gap-1 text-[10px]">
                    <button type="button" (click)="rippleAi.set(!rippleAi())" [ngClass]="rippleAi() ? 'bg-[#4A88E5]/20 text-[#8AB8F5] border-[#4A88E5]' : 'bg-[#141414] text-[#9E9E9E] border-[#2C2C2C]'" class="px-2 py-1 rounded-[2px] border text-left cursor-pointer">
                      AI Sessizlik: {{ rippleAi() ? 'Sıkışık' : 'Açık' }}
                    </button>
                    <button type="button" (click)="rippleRetake.set(!rippleRetake())" [ngClass]="rippleRetake() ? 'bg-[#4A88E5]/20 text-[#8AB8F5] border-[#4A88E5]' : 'bg-[#141414] text-[#9E9E9E] border-[#2C2C2C]'" class="px-2 py-1 rounded-[2px] border text-left cursor-pointer">
                      Retake: {{ rippleRetake() ? 'Sıkışık' : 'Açık' }}
                    </button>
                    <button type="button" (click)="rippleUncertainRetake.set(!rippleUncertainRetake())" [ngClass]="rippleUncertainRetake() ? 'bg-[#4A88E5]/20 text-[#8AB8F5] border-[#4A88E5]' : 'bg-[#141414] text-[#9E9E9E] border-[#2C2C2C]'" class="px-2 py-1 rounded-[2px] border text-left cursor-pointer">
                      Belirsiz: {{ rippleUncertainRetake() ? 'Sıkışık' : 'Açık' }}
                    </button>
                    <button type="button" (click)="rippleManual.set(!rippleManual())" [ngClass]="rippleManual() ? 'bg-[#4A88E5]/20 text-[#8AB8F5] border-[#4A88E5]' : 'bg-[#141414] text-[#9E9E9E] border-[#2C2C2C]'" class="px-2 py-1 rounded-[2px] border text-left cursor-pointer">
                      Manuel: {{ rippleManual() ? 'Sıkışık' : 'Açık' }}
                    </button>
                  </div>
                  <div *ngIf="autoCuts().length > 0" class="border-t border-[#2C2C2C] pt-1.5 space-y-1">
                    <button type="button" (click)="openCutAdjustModal(); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] bg-[#262626] hover:bg-[#303030] text-left text-[#DCDCDC] flex justify-between cursor-pointer">
                      <span>Kesim Payı Ayarla (ms)...</span><span class="nle-timecode text-[10px] text-[#7A7A7A]">Trim</span>
                    </button>
                    <button *ngIf="retakeCount() > 0" type="button" (click)="deleteRetakeCuts(); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] hover:bg-[#2A2A2A] text-left text-[#D8B46A] flex justify-between cursor-pointer">
                      <span>Tüm Retake Kesimlerini Geri Al</span><span class="nle-timecode text-[10px]">{{ retakeCount() }}</span>
                    </button>
                    <button *ngIf="uncertainRetakeCount() > 0" type="button" (click)="deleteUncertainRetakeCuts(); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] hover:bg-[#2A2A2A] text-left text-[#D8B46A] flex justify-between cursor-pointer">
                      <span>Belirsiz Retake Kesimlerini Geri Al</span><span class="nle-timecode text-[10px]">{{ uncertainRetakeCount() }}</span>
                    </button>
                    <button type="button" (click)="restoreCutsByScope('short'); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] hover:bg-[#2A2A2A] text-left text-[#CCCCCC] flex justify-between cursor-pointer">
                      <span>1sn Altı Nefes Kesimlerini Geri Al</span><span class="nle-timecode text-[10px] text-[#8E8E8E]">{{ shortCuts().length }}</span>
                    </button>
                    <button type="button" (click)="restoreCutsByScope('long'); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] hover:bg-[#2A2A2A] text-left text-[#CCCCCC] flex justify-between cursor-pointer">
                      <span>1sn Üstü Duraklamaları Geri Al</span><span class="nle-timecode text-[10px] text-[#8E8E8E]">{{ longCuts().length }}</span>
                    </button>
                    <button type="button" (click)="restoreCutsByScope('all'); showCutsMenu.set(false)" class="w-full px-2 py-1 rounded-[2px] hover:bg-[#3A2226] text-left text-rose-300 flex justify-between cursor-pointer">
                      <span>Tüm Otomatik Kesimleri Geri Al</span><span class="nle-timecode text-[10px]">{{ autoCuts().length }}</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                (click)="timelineSnapEnabled.set(!timelineSnapEnabled())"
                [ngClass]="timelineSnapEnabled() ? 'bg-[#4A88E5]/20 text-[#4A88E5] border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#303030] hover:text-white'"
                class="w-5 h-5 rounded-[2px] border inline-flex items-center justify-center cursor-pointer"
                title="Mıknatıs / Manyetik Hizalama (S)">
                <app-nle-icon name="magnet" [size]="11" />
              </button>

              <button type="button" (click)="addTrackLane()" class="h-5 px-1.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#B8B8B8] hover:text-white border border-[#303030] text-[10px] inline-flex items-center gap-1 leading-none cursor-pointer" title="Yeni Katman Kanalı Ekle">
                <app-nle-icon name="plus" [size]="10" />
                <span class="hidden xl:inline">Katman</span>
              </button>

              <div class="h-5 flex items-center gap-1 bg-[#141414] px-1.5 rounded-[2px] border border-[#2C2C2C]">
                <button type="button" (click)="setTimelineZoomAnchored(1)" class="w-4 h-4 text-[#8E8E8E] hover:text-white inline-flex items-center justify-center cursor-pointer" title="Ekrana Sığdır (F)">
                  <app-nle-icon name="fit" [size]="10" />
                </button>
                <button type="button" (click)="zoomOut()" class="w-4 h-4 text-[#8E8E8E] hover:text-white inline-flex items-center justify-center cursor-pointer" title="Uzaklaştır (-)">
                  <app-nle-icon name="zoom-out" [size]="10" />
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="0.5"
                  [ngModel]="zoomSliderValue()"
                  (ngModelChange)="onZoomSliderChange($event)"
                  class="w-16 xl:w-20 cursor-pointer"
                  title="Zoom (Ctrl + Tekerlek imleç odaklı)" />
                <button type="button" (click)="zoomIn()" class="w-4 h-4 text-[#8E8E8E] hover:text-white inline-flex items-center justify-center cursor-pointer" title="Yakınlaştır (+)">
                  <app-nle-icon name="zoom-in" [size]="10" />
                </button>
                <span class="nle-timecode text-[10px] text-[#8E8E8E] min-w-[28px] text-right leading-none">{{ timelineZoom() >= 10 ? timelineZoom().toFixed(0) : timelineZoom().toFixed(1) }}x</span>
              </div>
            </div>
          </div>

        <!-- Çok Kanallı Zaman Çizelgesi Gövdesi (Sol Sabit Başlıklar + Sağ Kaydırılabilir Alan) -->
        <div class="flex-1 flex overflow-hidden relative">
          
          <!-- 1. SOL SABİT KATMAN BAŞLIKLARI (FilmCraft 148px Net Başlıklar) -->
          <div class="w-36 md:w-[148px] shrink-0 bg-[#191919] border-r border-[#2B2B2B] flex flex-col z-30 select-none overflow-hidden">
            <!-- Cetvel Köşesi -->
            <div class="h-6 shrink-0 border-b border-[#2B2B2B] px-1.5 flex items-center justify-between bg-[#141414] text-[10px] text-[#8E8E8E]">
              <span class="font-medium text-[#B8B8B8]">KANALLAR</span>
              <button type="button" (click)="addTrackLane()" class="px-1.5 py-0.5 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#CCCCCC] border border-[#323232] text-[9px] cursor-pointer" title="Yeni Katman Kanalı Ekle">
                +
              </button>
            </div>

            <div #leftTrackHeadersBody class="flex-1 overflow-hidden flex flex-col pb-2">
              <!-- Altyazı Kanalı Başlığı (C1) -->
              <div
                [style.height.px]="trackHeights().subtitle"
                (dblclick)="toggleTrackHeight('subtitle')"
                class="relative shrink-0 border-b border-[#262626] px-1.5 flex items-center justify-between text-xs bg-[#191919] hover:bg-[#222222] transition-colors z-10"
                title="Yüksekliği ayarlamak için alt kenarı sürükleyin veya çift tıklayın">
                <div class="flex items-center gap-1 min-w-0">
                  <span class="w-4 h-4 rounded-[2px] shrink-0 flex items-center justify-center text-[8px] font-semibold bg-[#4A3A66]/70 text-[#C5B3E6]">C1</span>
                  <span class="text-[10px] font-medium text-[#CCCCCC] whitespace-nowrap">Altyazı</span>
                </div>
                <button
                  type="button"
                  (click)="toggleSubtitles()"
                  [title]="showSubtitles() ? 'Altyazıyı Gizle' : 'Altyazıyı Göster'"
                  class="w-4 h-4 rounded-[2px] flex items-center justify-center cursor-pointer"
                  [ngClass]="showSubtitles() ? 'text-[#4A88E5] hover:bg-[#2A2A2A]' : 'text-[#666666] hover:text-[#CCCCCC]'">
                  <app-nle-icon [name]="showSubtitles() ? 'eye' : 'eye-off'" [size]="10" />
                </button>
                <div (mousedown)="onAnyTrackResizeStart($event, 'subtitle')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5]"></div>
              </div>

              <!-- Overlay Katman Başlıkları (T1..Tn) -->
              <div
                *ngFor="let trackNum of overlayTrackNumbers()"
                [style.height.px]="getOverlayTrackHeight(trackNum)"
                (dblclick)="toggleTrackHeight('overlay', trackNum)"
                class="relative shrink-0 border-b border-[#262626] px-1.5 flex items-center justify-between text-xs bg-[#191919] hover:bg-[#222222] transition-colors group"
                title="Yüksekliği ayarlamak için alt kenarı sürükleyin veya çift tıklayın">
                <div class="flex items-center gap-1 min-w-0">
                  <span class="w-4 h-4 rounded-[2px] flex items-center justify-center text-[8px] font-semibold shrink-0 bg-[#732741]/60 text-[#E6A1B8]">
                    T{{ trackNum }}
                  </span>
                  <span class="text-[10px] text-[#CCCCCC] whitespace-nowrap" [title]="'Katman #' + trackNum">
                    Katman {{ trackNum }}
                  </span>
                </div>

                <div class="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    (click)="toggleTrackVisibility(trackNum)"
                    [title]="isTrackHidden(trackNum) ? 'Katmanı Göster' : 'Katmanı Gizle'"
                    class="w-4 h-4 rounded-[2px] flex items-center justify-center cursor-pointer"
                    [ngClass]="isTrackHidden(trackNum) ? 'text-rose-400' : 'text-[#8E8E8E] hover:text-white'">
                    <app-nle-icon [name]="isTrackHidden(trackNum) ? 'eye-off' : 'eye'" [size]="10" />
                  </button>

                  <button
                    type="button"
                    (click)="toggleTrackLock(trackNum)"
                    [title]="isTrackLocked(trackNum) ? 'Kilidi Aç' : 'Katmanı Kilitle'"
                    class="w-4 h-4 rounded-[2px] flex items-center justify-center cursor-pointer"
                    [ngClass]="isTrackLocked(trackNum) ? 'text-[#4A88E5]' : 'text-[#666666] hover:text-[#CCCCCC]'">
                    <app-nle-icon [name]="isTrackLocked(trackNum) ? 'lock' : 'unlock'" [size]="10" />
                  </button>

                  <button
                    type="button"
                    (click)="deleteTrackLane(trackNum)"
                    [title]="'Katman #' + trackNum + ' Kanalını Sil'"
                    class="w-3.5 h-4 rounded-[2px] flex items-center justify-center text-[#666666] hover:text-rose-400 cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity">
                    <app-nle-icon name="x" [size]="9" />
                  </button>
                </div>
                <div (mousedown)="onAnyTrackResizeStart($event, 'overlay', trackNum)" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5]"></div>
              </div>

              <!-- Video Kanalı Başlığı (V1) -->
              <div
                [style.height.px]="audioTrackHeight()"
                (dblclick)="toggleTrackHeight('v1')"
                class="relative shrink-0 px-1.5 flex items-center justify-between text-xs bg-[#191919] border-b border-[#262626]"
                title="Yüksekliği ayarlamak için alt kenarı sürükleyin veya çift tıklayın">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="w-4 h-4 rounded-[2px] shrink-0 flex items-center justify-center text-[8px] font-semibold bg-[#2B4F6B] text-[#B3D6EE]">
                    V1
                  </span>
                  <div class="flex flex-col leading-tight min-w-0">
                    <span class="text-[10px] font-medium text-[#DCDCDC] truncate">Ana Video</span>
                    <span class="text-[9px] text-[#7A7A7A] nle-timecode">{{ clips().length }} Klip</span>
                  </div>
                </div>
                <app-nle-icon name="volume" [size]="11" class="text-[#7A7A7A] shrink-0" />
                <div (mousedown)="onAnyTrackResizeStart($event, 'v1')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5]"></div>
              </div>

              <!-- Arka Plan Müziği Kanalı Başlığı (A1) -->
              <div
                [style.height.px]="trackHeights().bgm"
                (dblclick)="toggleTrackHeight('bgm')"
                class="relative shrink-0 px-1.5 flex items-center justify-between text-xs bg-[#191919] border-b border-[#262626] group"
                [title]="'A1 BGM: ' + (bgmUrl() ? bgmTitle() : 'Parça Yok') + ' (Yeniden boyutlandırmak için alt kenarı sürükleyin)'">
                <div class="flex items-center gap-1 min-w-0">
                  <span class="w-4 h-4 rounded-[2px] flex items-center justify-center text-[8px] font-semibold bg-[#2E5233] text-[#9ED4A5] shrink-0">
                    A1
                  </span>
                  <div class="flex flex-col overflow-hidden leading-tight">
                    <span class="text-[10px] font-medium text-[#CCCCCC] truncate">BGM</span>
                    <span *ngIf="trackHeights().bgm >= 38" class="text-[8px] text-[#7A7A7A] truncate">
                      {{ bgmUrl() ? bgmTitle() : 'Parça Yok' }}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  (click)="isBgmSelectorOpen.set(true)"
                  class="w-4 h-4 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#9E9E9E] hover:text-white border border-[#323232] flex items-center justify-center cursor-pointer shrink-0"
                  title="Müzik Seç / Ayarla">
                  <app-nle-icon name="music" [size]="9" />
                </button>
                <div (mousedown)="onAnyTrackResizeStart($event, 'bgm')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5]"></div>
              </div>

              <!-- Ses Efektleri (SFX) Kanalı Başlığı (A2) -->
              <div
                [style.height.px]="trackHeights().sfx"
                (dblclick)="toggleTrackHeight('sfx')"
                class="relative shrink-0 px-1.5 flex items-center justify-between gap-1 text-xs bg-[#191919] border-b border-[#262626] group"
                [title]="'A2 SFX Seviyesi: %' + (sfxMuted() ? 0 : (sfxMasterVolume() * 100).toFixed(0))">
                <div class="flex items-center gap-1 min-w-0 flex-1">
                  <button
                    type="button"
                    (click)="toggleSfxMute($event)"
                    [ngClass]="sfxMuted() || sfxMasterVolume() <= 0.001 ? 'bg-[#3A2226] text-rose-300 border-rose-500/40' : 'bg-[#244F5C] text-[#9BD4E4] border-[#316878]'"
                    class="w-4 h-4 shrink-0 rounded-[2px] flex items-center justify-center border cursor-pointer"
                    [title]="sfxMuted() ? 'SFX Sesini Aç' : 'Tüm SFX Seslerini Kapat'">
                    <app-nle-icon [name]="sfxMuted() || sfxMasterVolume() <= 0.001 ? 'volume-x' : 'volume'" [size]="9" />
                  </button>
                  <span class="text-[9px] font-medium text-[#CCCCCC] shrink-0">A2</span>
                  <input
                    type="range"
                    min="0"
                    max="200"
                    step="5"
                    [value]="sfxMuted() ? 0 : (sfxMasterVolume() * 100)"
                    (input)="onSfxMasterVolumePercentInput($any($event.target).value)"
                    (change)="persistSfxMasterSettings()"
                    (mousedown)="$event.stopPropagation()"
                    (click)="$event.stopPropagation()"
                    [title]="'Genel SFX Seviyesi: %' + (sfxMuted() ? 0 : (sfxMasterVolume() * 100).toFixed(0))"
                    class="w-12 flex-1 min-w-0 cursor-pointer" />
                </div>
                <button
                  type="button"
                  (click)="focusDockPanel('sfx')"
                  class="w-4 h-4 shrink-0 rounded-[2px] bg-[#242424] hover:bg-[#303030] text-[#9E9E9E] hover:text-white border border-[#323232] flex items-center justify-center cursor-pointer"
                  title="SFX Kütüphanesini Aç ({{ sfxClips().length }} SFX)">
                  <app-nle-icon name="plus" [size]="9" />
                </button>
                <div (mousedown)="onAnyTrackResizeStart($event, 'sfx')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5]"></div>
              </div>
            </div>
          </div>

          <!-- 2. SAĞ KAYDIRILABİLİR ZAMAN ÇİZELGESİ (Scrollable Timeline Canvas) -->
          <div 
            #timelineScrollContainer
            data-timeline-scroll="true"
            (wheel)="onTimelineWheel($event)"
            (scroll)="onTimelineScroll($event)"
            class="flex-1 overflow-x-auto overflow-y-auto relative pb-2">
            <div 
              #timelineTrack
              id="timelineTrack"
              (mousedown)="onTimelineTrackMouseDown($event)"
              (click)="seekTimeline($event)"
              (contextmenu)="openTimelineContextMenu($event)"
              [style.width.%]="100 * timelineZoom()"
              class="relative min-w-full flex flex-col select-none cursor-pointer bg-[#141414] min-h-full">
              
              <!-- Zaman Cetveli (Timecode Ruler) -->
              <div 
                (mousedown)="onRulerMouseDown($event)"
                class="sticky top-0 shrink-0 h-6 bg-[#141414] border-b border-[#2B2B2B] overflow-hidden select-none cursor-pointer z-40">
                <div class="absolute inset-0 bg-[linear-gradient(to_right,#262626_1px,transparent_1px)] bg-[size:12px_100%] opacity-60 pointer-events-none"></div>
                <ng-container *ngFor="let mark of timelineRulerMarks(); trackBy: trackByRulerMark">
                  <div
                    class="absolute top-0 bottom-0 flex flex-col pointer-events-none"
                    [ngClass]="mark.percent === 0 ? 'translate-x-3 items-start' : '-translate-x-1/2 items-center'"
                    [style.left.%]="mark.percent">
                    <span class="text-[9px] nle-timecode text-[#8E8E8E] pt-0.5 whitespace-nowrap">{{ mark.label }}</span>
                    <div class="w-px flex-1 bg-[#333333] mt-0.5"></div>
                  </div>
                </ng-container>
              </div>

              <!-- Altyazı Kanalı (C1 - Mat Lavanta) -->
              <div [ngClass]="showSubtitles() ? 'opacity-100' : 'opacity-40'"
                   [style.height.px]="trackHeights().subtitle"
                   class="relative shrink-0 bg-[#161616] border-b border-[#262626] overflow-hidden flex items-center">
                <div class="absolute left-0 right-0 top-0 bottom-0 overflow-hidden">
                  <div *ngFor="let seg of visibleSubtitleSegments(); trackBy: trackBySubtitleId"
                       [attr.data-marquee-kind]="'subtitle'"
                       [attr.data-marquee-id]="getSubtitleId(seg)"
                       (mousedown)="onSubtitleMouseDown($event, seg)"
                       (click)="$event.stopPropagation(); selectSubtitle(seg, undefined, $event)"
                       (dblclick)="$event.stopPropagation(); startEditSubtitle(seg)"
                       (contextmenu)="openSubtitleContextMenu($event, seg)"
                       class="subtitle-segment group absolute top-1 bottom-1 bg-[#4A3A66]/85 border border-[#6E5996] border-t-2 border-t-[#8E75C2] rounded-[1px] flex items-center px-0 box-border min-w-[1px] text-[9px] text-[#E9E2F5] overflow-hidden hover:brightness-110 z-20 cursor-pointer select-none"
                       [ngClass]="isSelectedSubtitle(seg) ? 'ring-1 ring-white z-30 brightness-120 font-semibold' : ''"
                       [style.left.%]="seg.leftPercent"
                       [style.width.%]="seg.widthPercent"
                       [title]="editingSubtitleId() === getSubtitleId(seg) ? '' : 'Düzenlemek için tıkla: ' + seg.text">

                       <!-- Sol Yeniden Boyutlandırma Kolu -->
                       <div 
                         *ngIf="isSelectedSubtitle(seg)" 
                         (mousedown)="onSubtitleResizeStart($event, seg, 'left')" 
                         class="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 z-40 flex items-center justify-center">
                         <div class="w-0.5 h-3 bg-slate-900 rounded"></div>
                       </div>

                       <span *ngIf="editingSubtitleId() !== getSubtitleId(seg)" class="truncate font-semibold px-1 w-full">{{ seg.text }}</span>
                       <input *ngIf="editingSubtitleId() === getSubtitleId(seg)" 
                              type="text" 
                              class="w-full bg-dark-950 text-white outline-none border-b border-amber-400 font-semibold h-full shadow-inner"
                              [value]="seg.text"
                              (blur)="saveSubtitleEdit(seg, subtitleInput.value)"
                              (keydown.enter)="$event.preventDefault(); saveSubtitleEdit(seg, subtitleInput.value)"
                              (keydown.escape)="cancelSubtitleEdit()"
                              #subtitleInput 
                              autofocus>

                       <!-- Sağ Yeniden Boyutlandırma Kolu -->
                       <div 
                         *ngIf="isSelectedSubtitle(seg)" 
                         (mousedown)="onSubtitleResizeStart($event, seg, 'right')" 
                         class="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 z-40 flex items-center justify-center">
                         <div class="w-0.5 h-3 bg-slate-900 rounded"></div>
                       </div>
                  </div>

                  <!-- Altyazı Sürükleme Hayalet Önizlemesi (Ghost Drop Preview) -->
                  <div
                    *ngIf="timelineGhostPreview() as ghost"
                    [ngClass]="ghost.kind === 'subtitle' ? 'block' : 'hidden'"
                    [style.left.%]="ghost.leftPercent"
                    [style.width.%]="ghost.widthPercent"
                    class="absolute top-0.5 bottom-0.5 rounded border-2 border-dashed border-brand-cyan bg-brand-cyan/25 backdrop-blur-xs pointer-events-none z-40 flex items-center justify-between px-1.5 text-[8px] font-bold text-cyan-100 shadow-[0_0_12px_rgba(6,182,212,0.5)]">
                    <span class="truncate">📍 {{ ghost.label }}</span>
                    <span class="font-mono text-[7px] text-brand-cyan shrink-0 ml-1">{{ ghost.timeLabel }}</span>
                  </div>
                </div>
                <div (mousedown)="onAnyTrackResizeStart($event, 'subtitle')" class="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize z-30 hover:bg-brand-cyan/60 transition-colors"></div>
              </div>

              <!-- Katman Şeritleri (T3, T2, T1) -->
              <div 
                *ngFor="let trackNum of overlayTrackNumbers()" 
                [attr.data-overlay-track]="trackNum"
                [attr.data-track-kind]="'overlay'"
                [attr.data-track-locked]="isTrackLocked(trackNum)"
                [attr.data-track-hidden]="isTrackHidden(trackNum)"
                [style.height.px]="getOverlayTrackHeight(trackNum)"
                [ngClass]="{'opacity-35 grayscale pointer-events-none select-none': isTrackHidden(trackNum)}"
                class="relative shrink-0 bg-dark-900/40 border-b border-slate-800/60 overflow-hidden flex items-center hover:bg-dark-900/70 transition-colors">
                <div class="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px)] bg-[size:50px_100%] opacity-15 pointer-events-none"></div>

                <div *ngIf="getOverlaysForTrack(trackNum).length === 0 && !(timelineGhostPreview()?.kind === 'overlay' && timelineGhostPreview()?.trackId === trackNum)" class="absolute inset-0 flex items-center justify-center text-[10px] text-slate-600/40 italic pointer-events-none select-none">
                  Katman #{{ trackNum }} (Boş)
                </div>

                <!-- Katman Sürükleme Orijinal Konum İzi (Origin Ghost) -->
                <div
                  *ngIf="overlayOriginGhost() as origGhost"
                  [ngClass]="origGhost.trackId === trackNum ? 'block' : 'hidden'"
                  [style.left.%]="origGhost.leftPercent"
                  [style.width.%]="origGhost.widthPercent"
                  class="absolute top-1 bottom-1 rounded-lg border border-dashed border-slate-400/60 bg-slate-700/20 pointer-events-none z-10 flex items-center px-2 text-[9px] text-slate-400/80 italic">
                  <span class="truncate">Önceki Konum ({{ origGhost.label }})</span>
                </div>

                <!-- Katman Hedef Hayalet Önizlemesi (Semi-Transparent Ghost Drop Preview) -->
                <div
                  *ngIf="timelineGhostPreview() as ghost"
                  [ngClass]="(ghost.kind === 'overlay' && ghost.trackId === trackNum) ? 'flex' : 'hidden'"
                  [style.left.%]="ghost.leftPercent"
                  [style.width.%]="ghost.widthPercent"
                  class="absolute top-0.5 bottom-0.5 rounded-lg border-2 border-dashed border-brand-cyan bg-brand-cyan/30 backdrop-blur-xs pointer-events-none z-40 items-center justify-between px-2 text-[10px] font-extrabold text-white shadow-[0_0_16px_rgba(6,182,212,0.65)]">
                  <span class="truncate flex items-center gap-1">
                    <span class="px-1 py-0.2 rounded bg-brand-cyan text-slate-950 text-[8px] font-black">ÖNİZLEME</span>
                    <span>{{ ghost.label }}</span>
                  </span>
                  <span class="font-mono text-[8px] text-cyan-200 bg-dark-950/80 px-1 rounded shrink-0 ml-1">{{ ghost.timeLabel }}</span>
                </div>

                <!-- Katman Öğeleri (Mat FilmCraft Semantik Etiketler) -->
                <div 
                  *ngFor="let ov of getOverlaysForTrack(trackNum); trackBy: trackByOverlayId"
                  [attr.data-marquee-kind]="'overlay'"
                  [attr.data-marquee-id]="ov.id"
                  (mousedown)="!isTrackLocked(trackNum) && onOverlayDragStart($event, ov.id)"
                  (click)="$event.stopPropagation(); !isTrackLocked(trackNum) && selectOverlay(ov.id, $event)"
                  (contextmenu)="openOverlayContextMenu($event, ov)"
                  class="overlay-item absolute top-1 bottom-1 rounded-[1px] px-0 box-border flex items-center justify-between text-[10px] font-medium z-20 group transition-colors select-none overflow-hidden min-w-[4px] border border-t-2"
                  [ngClass]="[
                     isTrackLocked(trackNum) ? 'cursor-not-allowed opacity-85' : 'cursor-grab active:cursor-grabbing',
                     ov.type === 'text' 
                       ? 'bg-[#732741] text-[#F5E6EB] border-[#591E32] border-t-[#B84A6F] hover:brightness-110' 
                       : (ov.type === 'video'
                           ? 'bg-[#37416B] text-[#E6EBF5] border-[#293152] border-t-[#5E70B8] hover:brightness-110'
                           : 'bg-[#4F3669] text-[#EEE6F5] border-[#3C2852] border-t-[#8660AD] hover:brightness-110'),
                     (selectedOverlayId() === ov.id || selectedOverlayIds().includes(ov.id))
                       ? 'ring-1 ring-white z-30 brightness-120' 
                       : '',
                     (isDraggingOverlay && (selectedOverlayId() === ov.id || selectedOverlayIds().includes(ov.id))) ? 'opacity-65 ring-1 ring-white' : ''
                  ]"
                  [ngStyle]="getOverlayStyle(ov)"
                  [title]="(ov.type === 'text' ? 'Metin: ' : (ov.type === 'video' ? 'Video: ' : 'Görsel: ')) + (ov.content || ov.source || ov.id) + ' (' + getOverlaySeqDuration(ov).toFixed(1) + 'sn — Katman #' + trackNum + (isTrackLocked(trackNum) ? ' - Kilitli' : '') + ')'">
                  
                  <!-- Sol Boyutlandırma Kolu (Yalnızca Seçili İken Aktif — Uzak Zoom'da Yanlışlıkla Boyutlandırmayı Önler) -->
                  <div *ngIf="!isTrackLocked(trackNum) && selectedOverlayId() === ov.id" (mousedown)="onOverlayResizeStart($event, ov.id, 'left')" class="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 rounded-l flex items-center justify-center z-30">
                    <div class="w-0.5 h-3.5 bg-slate-950 rounded"></div>
                  </div>

                  <!-- İçerik -->
                  <div class="truncate px-1.5 w-full pointer-events-none font-semibold flex items-center gap-1 drop-shadow-sm overflow-hidden">
                    <span class="w-3.5 h-3.5 shrink-0 rounded text-[8px] font-black flex items-center justify-center bg-black/30 border border-white/20">
                      {{ ov.type === 'text' ? 'T' : (ov.type === 'video' ? '🎬' : '🖼️') }}
                    </span>
                    <span *ngIf="isTrackLocked(trackNum)" class="text-[9px] shrink-0" title="Katman Kilitli">🔒</span>
                    <span class="truncate">{{ ov.content || (ov.type === 'text' ? 'Metin' : (ov.type === 'video' ? 'Video' : 'Görsel')) }}</span>
                    <span class="text-[9px] font-mono opacity-80 font-normal ml-0.5 shrink-0">({{ getOverlaySeqDuration(ov).toFixed(1) }}s)</span>
                  </div>

                  <!-- Sağ Boyutlandırma Kolu (Yalnızca Seçili İken Aktif) -->
                  <div *ngIf="!isTrackLocked(trackNum) && selectedOverlayId() === ov.id" (mousedown)="onOverlayResizeStart($event, ov.id, 'right')" class="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 rounded-r flex items-center justify-center z-30">
                    <div class="w-0.5 h-3.5 bg-slate-950 rounded"></div>
                  </div>
                </div>
                <div (mousedown)="onAnyTrackResizeStart($event, 'overlay', trackNum)" class="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize z-30 hover:bg-brand-cyan/60 transition-colors"></div>
              </div>

              <!-- Video Klipleri Şeridi (V1 - Ana Video Kanalı, Gerçek Ses Dalgası & [⚡] Sahne Geçişleri & Klip Sıralama) -->
              <div class="relative shrink-0 bg-dark-950 flex overflow-hidden border-b border-slate-800" [style.height.px]="audioTrackHeight()">
                <!-- Klipler (O(1) Pre-Computed Layout + TrackBy + Drag-and-Drop Reorder) -->
                <ng-container *ngFor="let clip of clips(); trackBy: trackByClipId">
                  <div 
                    *ngIf="clip.isVisibleClip"
                    [attr.draggable]="!clip.isCut"
                    [attr.data-marquee-kind]="'clip'"
                    [attr.data-marquee-id]="clip.id"
                    (dragstart)="onClipDragStart($event, clip)"
                    (dragover)="onClipDragOver($event, clip)"
                    (dragleave)="onClipDragLeave($event, clip)"
                    (dragend)="onClipDragEnd()"
                    (drop)="onClipDrop($event, clip)"
                    (mousedown)="onClipMouseDown($event, clip.id)"
                    (click)="selectClip(clip.id, $event)"
                    (dblclick)="toggleClip(clip, $event)"
                    (contextmenu)="openClipContextMenu($event, clip)"
                    class="timeline-clip absolute top-0.5 bottom-0.5 transition-colors border-r border-black/80 border-t-2 box-border group flex flex-col justify-between p-0 overflow-hidden min-w-[2px] select-none z-10 cursor-pointer"
                    [ngClass]="{
                       'bg-[#38251C] hover:bg-[#452E23] border-t-[#B87C44]': clip.isUncertainRetake,
                       'bg-[#382E1C] hover:bg-[#473A23] border-t-[#B08A42]': clip.isRetake && !clip.isUncertainRetake,
                       'bg-[#2C1C20] hover:bg-[#3A2429] border-t-[#9E4F5B]': clip.isManual,
                       'bg-[#241B1E] hover:bg-[#302327] border-t-[#7A444E]': clip.isCut && !clip.isRetake && !clip.isUncertainRetake && !clip.isManual,
                       'bg-[#354873] hover:bg-[#3F5587] border-t-[#5A75B5]': !clip.isCut && clip.isExternal,
                       'bg-[#2B4F6B] hover:bg-[#325B7A] border-t-[#4A80A8]': !clip.isCut && !clip.isExternal,
                       'ring-1 ring-inset ring-white z-20': selectedClipIds().includes(clip.id),
                       'opacity-45 border-dashed border-[#4A88E5]': draggedClipIdSignal() === clip.id
                    }"
                    [style.left.%]="clip.leftPercent"
                    [style.width.%]="clip.widthPercent"
                    [title]="clip.tooltip">
                    
                    <!-- Per-Clip Gerçek Ses Dalgası (CapCut & Premiere Pro Bar & Zoom LOD Style) -->
                    <div class="absolute inset-0 pointer-events-none z-0 overflow-hidden">
                      <canvas
                        appClipWaveform
                        [peaks]="audioPeaks()"
                        [clipStart]="clip.start"
                        [clipEnd]="clip.end"
                        [totalDuration]="totalDuration()"
                        [isCut]="clip.isCut"
                        [zoom]="timelineZoom()"
                        [trackHeight]="audioTrackHeight()"
                        class="w-full h-full block">
                      </canvas>
                    </div>

                    <!-- Üst Klip Başlığı (Sadece yeterli genişlikteyse göster — 1.0x zoomda çakışmayı önler) -->
                    <div *ngIf="(clip.widthPercent * timelineZoom()) >= 3.2" class="relative flex items-center justify-between px-1 pt-0.5 text-[9px] text-white/90 font-mono truncate pointer-events-none z-10 w-full overflow-hidden">
                      <span class="truncate font-semibold flex items-center gap-1">
                        <span *ngIf="clip.isCut" class="w-1.5 h-1.5 rounded-full" [ngClass]="clip.isUncertainRetake ? 'bg-orange-300' : 'bg-rose-400'"></span>
                        <span>{{ clip.isCut ? (clip.isUncertainRetake ? 'Belirsiz Tekrar' : (clip.isRetake ? 'Tekrar' : 'Kesilen')) : (clip.label || 'Klip') }}</span>
                      </span>
                      <span *ngIf="(clip.widthPercent * timelineZoom()) >= 5.5" class="text-[8px] opacity-80">{{ clip.duration.toFixed(1) }}s</span>
                    </div>

                    <!-- FAZ E: Seçili Klipte Hızlı Sola/Sağa Taşıma Butonları -->
                    <div *ngIf="!clip.isCut && selectedClipIds().includes(clip.id)" class="relative z-20 flex items-center justify-center gap-1 my-auto">
                      <button
                        type="button"
                        (click)="$event.stopPropagation(); moveClipOrder(clip.id, -1)"
                        class="px-1.5 py-0.5 rounded-[2px] bg-[#1D1D1D]/95 hover:bg-[#2F6BDF] text-white border border-[#4A88E5] text-[9px] font-bold cursor-pointer"
                        title="Bu klibi sola taşı">
                        ←
                      </button>
                      <button
                        type="button"
                        (click)="$event.stopPropagation(); moveClipOrder(clip.id, 1)"
                        class="px-1.5 py-0.5 rounded-[2px] bg-[#1D1D1D]/95 hover:bg-[#2F6BDF] text-white border border-[#4A88E5] text-[9px] font-bold cursor-pointer"
                        title="Bu klibi sağa taşı">
                        →
                      </button>
                    </div>

                    <!-- Kesilen Alan Rozeti (Yeterli genişlikteyse göster) -->
                    <div *ngIf="clip.isCut && (clip.widthPercent * timelineZoom()) >= 4.5" class="my-auto self-center pointer-events-none">
                      <span class="px-1.5 py-0.5 rounded-[1px] text-[8px] font-semibold border"
                            [ngClass]="clip.isUncertainRetake ? 'bg-orange-950/90 text-orange-200 border-orange-500/60' : 'bg-rose-900/90 text-rose-200 border-rose-600/50'">
                        {{ clip.isUncertainRetake ? 'BELİRSİZ TEKRAR' : (clip.isRetake ? 'TEKRAR' : 'SESSİZLİK') }}
                      </span>
                    </div>

                    <!-- Çift Tıkla İade İpucu -->
                    <div *ngIf="clip.isCut" class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-[2px] opacity-0 group-hover:opacity-100 bg-rose-950/95 border border-rose-500/40 transition-opacity z-20 whitespace-nowrap">
                      <span class="text-[9px] text-white font-medium">↩ Geri Yükle</span>
                    </div>
                  </div>
                </ng-container>

                <!-- V1 Klip Sürükleme Yarı-Şeffaf Hayalet Yerleştirme Önizlemesi (Clip Ghost Drop Preview) -->
                <div
                  *ngIf="clipDropPreview() as cGhost"
                  [style.left.%]="cGhost.ghostLeftPercent"
                  [style.width.%]="cGhost.ghostWidthPercent"
                  class="absolute top-0.5 bottom-0.5 rounded-[1px] border border-dashed border-[#4A88E5] bg-[#4A88E5]/20 pointer-events-none z-40 flex flex-col items-center justify-center px-2 text-center">
                  <span class="px-1.5 py-0.5 rounded-[1px] bg-[#2F6BDF] text-white text-[8px] font-semibold uppercase tracking-wider">
                    {{ cGhost.insertBefore ? '← Araya Ekle (Sol)' : 'Araya Ekle (Sağ) →' }}
                  </span>
                  <span class="text-[9px] font-medium text-white truncate max-w-full mt-0.5">{{ cGhost.label }}</span>
                </div>

                <!-- Sahne Geçiş İkonları (Mat FilmCraft Crossfade İşaretçileri) -->
                <ng-container *ngFor="let b of clipTransitionBoundaries(); trackBy: trackByBoundaryId">
                  <button
                    *ngIf="b.existing || timelineZoom() >= 2.5"
                    type="button"
                    (click)="$event.stopPropagation(); openTransitionModal(b)"
                    [style.left.%]="b.leftPercent"
                    [ngClass]="b.existing ? 'w-3 h-4 hover:scale-110 bg-[#D49B38] hover:bg-[#E8B24D] text-[#141414] border-black/85 opacity-100' : 'w-3 h-4 bg-[#1D1D1D]/95 hover:bg-[#2F6BDF] text-[#8E8E8E] hover:text-white border-[#3A3A3A] hover:border-[#4A88E5] opacity-0 hover:opacity-100'"
                    class="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[1px] border flex items-center justify-center z-30 transition-all cursor-pointer"
                    [title]="b.existing ? ('Geçiş: ' + b.existing.type + ' (' + b.existing.duration + 'sn) — Düzenlemek için tıkla') : 'Sahne Geçiş Efekti Ekle'">
                    <svg *ngIf="b.existing" viewBox="0 0 12 12" class="w-2 h-2 pointer-events-none" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                    </svg>
                    <span *ngIf="!b.existing" class="text-[9px] leading-none pointer-events-none">+</span>
                  </button>
                </ng-container>
                <div (mousedown)="onAnyTrackResizeStart($event, 'v1')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5] transition-colors"></div>
              </div>

              <!-- Arka Plan Müziği Kanalı (A1 BGM Track) -->
              <div [style.height.px]="trackHeights().bgm"
                   (contextmenu)="openBgmContextMenu($event)"
                   class="relative shrink-0 bg-[#151515] border-b border-[#262626] overflow-hidden flex items-center select-none">

                <!-- Müzik Yüklü İse (A1 Mat Orman Yeşili) -->
                <ng-container *ngIf="bgmUrl(); else noBgmTemplate">
                  <div class="absolute inset-x-1 top-1 bottom-1 rounded-[1px] bg-[#2E5233] border border-[#244028] border-t-2 border-t-[#4E8A56] flex items-center justify-between px-2.5 text-[#E4F0E5]">
                    <div class="flex items-center gap-2 overflow-hidden">
                      <app-nle-icon name="music" [size]="11" class="text-[#9ED4A5] shrink-0" />
                      <div class="flex items-center gap-2 truncate">
                        <span class="text-[11px] font-medium text-[#E4F0E5] truncate">{{ bgmTitle() }}</span>
                        <span class="text-[9px] text-[#9ED4A5]/80 hidden sm:inline">Döngü</span>
                        <span class="text-[9px] text-[#9ED4A5] font-medium" *ngIf="bgmAutoDucking()">· Auto-Ducking</span>
                      </div>
                    </div>

                    <div class="flex items-center gap-2.5 shrink-0" (click)="$event.stopPropagation()">
                      <div class="flex items-center gap-1.5" title="Müzik Seviyesi">
                        <app-nle-icon name="volume" [size]="11" class="text-[#9ED4A5]" />
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          [value]="bgmVolume()"
                          (input)="bgmVolume.set($any($event.target).value); persistBgmSettings()"
                          class="w-16 cursor-pointer" />
                        <span class="text-[9px] nle-timecode text-[#E4F0E5] w-7 text-right">{{ (bgmVolume() * 100).toFixed(0) }}%</span>
                      </div>

                      <button
                        type="button"
                        (click)="toggleAutoDucking()"
                        [ngClass]="bgmAutoDucking() ? 'bg-[#1D3520] text-[#9ED4A5] border-[#4E8A56]' : 'bg-[#242424] text-[#8E8E8E] border-[#333333]'"
                        class="px-1.5 py-0.5 rounded-[2px] text-[9px] font-medium border transition-colors cursor-pointer"
                        title="Konuşmacı varken müzik sesini otomatik kısar">
                        Ducking: {{ bgmAutoDucking() ? 'Açık' : 'Kapalı' }}
                      </button>

                      <button
                        type="button"
                        (click)="isBgmSelectorOpen.set(true)"
                        class="p-1 rounded-[2px] text-[#B8D8BD] hover:text-white hover:bg-[#1D3520] transition-colors cursor-pointer"
                        title="Müzik Ayarları">
                        <app-nle-icon name="settings" [size]="11" />
                      </button>
                      <button
                        type="button"
                        (click)="removeBgm()"
                        class="p-1 rounded-[2px] text-[#B8D8BD] hover:text-rose-300 hover:bg-[#3A2226] transition-colors cursor-pointer"
                        title="Müziği Kaldır">
                        <app-nle-icon name="x" [size]="11" />
                      </button>
                    </div>
                  </div>
                </ng-container>

                <!-- Müzik Yüklü Değil İse Mat FilmCraft Boş Slot -->
                <ng-template #noBgmTemplate>
                  <div
                    (click)="isBgmSelectorOpen.set(true)"
                    class="absolute inset-x-2 top-1 bottom-1 rounded-[2px] border border-dashed border-[#303030] hover:border-[#4A88E5] bg-[#161616] hover:bg-[#1E1E1E] flex items-center justify-center gap-1.5 text-[#7A7A7A] hover:text-[#CCCCCC] transition-colors cursor-pointer">
                    <app-nle-icon name="music" [size]="11" />
                    <span class="text-[10px] font-medium">+ Arka Plan Müziği Ekle (Lo-Fi, Vlog, Sinematik...)</span>
                  </div>
                </ng-template>
                <div (mousedown)="onAnyTrackResizeStart($event, 'bgm')" class="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize z-30 hover:bg-[#4A88E5] transition-colors"></div>
              </div>

              <!-- Ses Efektleri Kanalı (A2 SFX Track) -->
              <div [style.height.px]="trackHeights().sfx" class="relative shrink-0 bg-dark-900/50 border-b border-slate-800/80 overflow-hidden flex items-center select-none">
                <div class="absolute inset-0 bg-[linear-gradient(to_right,#78350f_1px,transparent_1px)] bg-[size:50px_100%] opacity-15 pointer-events-none"></div>

                <div *ngIf="sfxClips().length === 0" (click)="focusDockPanel('sfx')" class="absolute inset-x-2 top-1 bottom-1 rounded-[2px] border border-dashed border-[#353535] hover:border-[#4A88E5] flex items-center justify-center gap-1.5 text-[10px] text-[#7A7A7A] hover:text-[#CCCCCC] cursor-pointer transition-colors">
                  <app-nle-icon name="volume" [size]="11" />
                  <span>+ Ses Efekti (SFX) Ekle</span>
                </div>

                <!-- A2 SFX Sürükleme Hayalet Önizlemesi -->
                <div
                  *ngIf="timelineGhostPreview() as ghost"
                  [ngClass]="ghost.kind === 'sfx' ? 'flex' : 'hidden'"
                  [style.left.%]="ghost.leftPercent"
                  [style.width.%]="ghost.widthPercent"
                  class="absolute top-0.5 bottom-0.5 rounded-[1px] border border-dashed border-[#4A88E5] bg-[#4A88E5]/20 pointer-events-none z-40 items-center justify-between px-2 text-[9px] font-medium text-white">
                  <span class="truncate">{{ ghost.label }}</span>
                  <span class="nle-timecode text-[8px] text-[#8AB8F5] ml-1">{{ ghost.timeLabel }}</span>
                </div>

                <div
                  *ngFor="let sfx of sfxClips(); trackBy: trackBySfxId"
                  [attr.data-marquee-kind]="'sfx'"
                  [attr.data-marquee-id]="sfx.id"
                  (mousedown)="onSfxDragStart($event, sfx)"
                  (click)="$event.stopPropagation(); selectSfx(sfx, true, $event)"
                  (contextmenu)="openSfxContextMenu($event, sfx)"
                  [ngStyle]="getSfxClipStyle(sfx)"
                  [ngClass]="[
                    (selectedSfxId() === sfx.id || selectedSfxIds().includes(sfx.id))
                      ? 'ring-1 ring-white z-30 brightness-125 bg-[#2B5F6E] border-[#428CA1]'
                      : 'bg-[#244F5C] border-[#1B3D47] border-t-[#428CA1] hover:brightness-110 z-20',
                    (isDraggingSfx && (selectedSfxId() === sfx.id || selectedSfxIds().includes(sfx.id))) ? 'opacity-65 ring-1 ring-white' : '',
                    (sfxMuted() || sfxMasterVolume() <= 0.001 || (sfx.volume !== undefined && sfx.volume <= 0.005)) ? 'opacity-40 grayscale' : ''
                  ]"
                  class="sfx-clip absolute top-1 bottom-1 rounded-[1px] border border-t-2 px-0 box-border flex items-center justify-between text-[10px] font-medium text-[#E2F2F7] cursor-grab active:cursor-grabbing group transition-colors select-none overflow-hidden min-w-[4px]"
                  [title]="'Ses Efekti: ' + (sfx.name || sfx.title || 'SFX') + ' | Ses: %' + Math.round((sfx.volume ?? 0.85) * 100) + ' (Net: %' + Math.round(getEffectiveSfxVolume(sfx.volume) * 100) + ') | Başlangıç: ' + getVisTimeFromRawTime(sfx.start).toFixed(2) + 'sn — Sesi ayarlamak için tıkla'">
                  <!-- Sol Süre Boyutlandırma Tutamacı (Yalnızca Seçili İken Aktif) -->
                  <div
                    *ngIf="selectedSfxId() === sfx.id"
                    (mousedown)="onSfxResizeStart($event, sfx, 'left')"
                    (click)="$event.stopPropagation()"
                    class="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 rounded-l flex items-center justify-center z-30">
                    <div class="w-0.5 h-3.5 bg-slate-950 rounded"></div>
                  </div>
                  <!-- İçerik (T1..T5 Katman Öğeleri ile Birebir Aynı Responsive Düzen) -->
                  <div class="truncate px-1.5 w-full pointer-events-none font-semibold flex items-center gap-1 drop-shadow-sm overflow-hidden">
                    <span class="w-3.5 h-3.5 shrink-0 rounded text-[8px] font-black flex items-center justify-center bg-black/30 border border-white/20">
                      {{ (sfxMuted() || sfxMasterVolume() <= 0.001 || (sfx.volume !== undefined && sfx.volume <= 0.005)) ? '🔇' : '🔊' }}
                    </span>
                    <span class="truncate">{{ sfx.name || sfx.title || 'SFX' }}</span>
                    <span class="text-[9px] font-mono opacity-85 font-normal ml-0.5 shrink-0">%{{ Math.round((sfx.volume ?? 0.85) * 100) }}</span>
                  </div>
                  <!-- Sağ Süre Boyutlandırma Tutamacı (Yalnızca Seçili İken Aktif) -->
                  <div
                    *ngIf="selectedSfxId() === sfx.id"
                    (mousedown)="onSfxResizeStart($event, sfx, 'right')"
                    (click)="$event.stopPropagation()"
                    class="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-brand-cyan/90 hover:bg-cyan-300 rounded-r flex items-center justify-center z-30">
                    <div class="w-0.5 h-3.5 bg-slate-950 rounded"></div>
                  </div>
                </div>
                <div (mousedown)="onAnyTrackResizeStart($event, 'sfx')" class="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize z-30 hover:bg-brand-cyan/60 transition-colors"></div>
              </div>

              <!-- Dikey Manyetik Hizalama Kılavuz Çizgisi (Magnetic Snap Line) -->
              <div
                *ngIf="activeSnapLinePercent() !== null"
                [style.left.%]="activeSnapLinePercent()"
                class="absolute top-0 bottom-0 w-0.5 bg-brand-cyan shadow-[0_0_12px_#06b6d4] z-50 pointer-events-none -translate-x-1/2">
                <div class="px-1.5 py-0.5 rounded bg-brand-cyan text-slate-950 text-[8px] font-black font-mono whitespace-nowrap -translate-x-1/2 mt-1 shadow">
                  🧲 SNAP
                </div>
              </div>

              <!-- Çoklu Seçim Dikdörtgeni (Marquee Selection Box) -->
              <div
                *ngIf="marqueeRect() as mRect"
                [style.left.px]="mRect.left"
                [style.top.px]="mRect.top"
                [style.width.px]="mRect.width"
                [style.height.px]="mRect.height"
                class="absolute bg-brand-cyan/15 border border-brand-cyan rounded-[2px] pointer-events-none z-50 shadow-[0_0_12px_rgba(6,182,212,0.3)]">
              </div>

              <!-- Ortak Zaman İmleci (FilmCraft Keskin #4A88E5 Playhead) -->
              <div
                #playhead
                id="playhead"
                (pointerdown)="onPlayheadPointerDown($event)"
                (pointermove)="onPlayheadPointerMove($event)"
                (pointerup)="onPlayheadPointerUp($event)"
                (pointercancel)="onPlayheadPointerUp($event)"
                class="absolute top-0 bottom-0 w-4 -translate-x-1/2 z-50 cursor-ew-resize pointer-events-auto flex flex-col items-center group touch-none select-none"
                [style.left.%]="getPlayheadPosition()">
                <svg
                  viewBox="0 0 11 11"
                  [style.transform]="getPlayheadPosition() < 0.25 ? 'translateX(5px)' : 'none'"
                  class="w-[11px] h-[11px] shrink-0 pointer-events-none text-[#4A88E5] group-hover:text-[#6DA4F2] transition-colors"
                  fill="currentColor">
                  <path d="M1 0h9a1 1 0 0 1 1 1v5.2L5.5 11 0 6.2V1a1 1 0 0 1 1-1z" />
                </svg>
                <div class="w-px flex-1 bg-[#4A88E5] group-hover:bg-[#6DA4F2] pointer-events-none"></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      </div>

      <!-- En Alt Tek Satır 24px FilmCraft / Premiere Pro Durum & Gezinme Çubuğu -->
      <footer class="h-[24px] px-2.5 bg-[#141414] border-t-2 border-black flex items-center justify-between text-[10px] text-[#7A7A7A] shrink-0 select-none">
        <div class="flex items-center gap-3 min-w-0">
          <div class="flex items-center gap-1.5 nle-timecode shrink-0">
            <span class="text-[#CCCCCC]">{{ formatTime(isAnyRippleActive() ? getVisTimeFromRawTime(currentTime()) : currentTime()) }}</span>
            <span>/</span>
            <span>{{ formatTime(isAnyRippleActive() ? visibleDuration() : totalDuration()) }}</span>
          </div>
          <span class="hidden xl:inline text-[#5E5E5E] truncate">Ctrl+Tekerlek: Yakınlaş • Alt: Mıknatıs Kapat • Sekmeleri sürükle</span>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button type="button" (click)="scrollTimelineLeft()" class="h-[17px] px-1.5 rounded-[2px] bg-[#222222] text-[#9E9E9E] hover:text-white border border-[#303030] text-[9px] leading-none inline-flex items-center justify-center cursor-pointer" title="Sola Kaydır">◀</button>
          <button type="button" (click)="scrollTimelineToPlayhead()" class="h-[17px] px-2 rounded-[2px] bg-[#222222] text-[#4A88E5] hover:text-white border border-[#303030] text-[9px] leading-none inline-flex items-center justify-center cursor-pointer" title="İmlece Odaklan">İmleç</button>
          <button type="button" (click)="scrollTimelineRight()" class="h-[17px] px-1.5 rounded-[2px] bg-[#222222] text-[#9E9E9E] hover:text-white border border-[#303030] text-[9px] leading-none inline-flex items-center justify-center cursor-pointer" title="Sağa Kaydır">▶</button>
        </div>

        <div class="flex items-center gap-3 shrink-0">
          <span *ngIf="inspectorSaveState() === 'saving'" class="text-[#4A88E5]">Kaydediliyor...</span>
          <span *ngIf="inspectorSaveState() !== 'saving'" class="text-[#8E8E8E]">Hazır</span>
          <span class="flex items-center gap-1" [title]="signalr.isConnected() ? 'Canlı EDL Bağlı' : 'Bağlanıyor...'">
            <span class="w-1.5 h-1.5 rounded-full" [ngClass]="signalr.isConnected() ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'"></span>
            <span>{{ signalr.isConnected() ? 'Canlı Senkron' : 'Bağlanıyor' }}</span>
          </span>
        </div>
      </footer>

      <!-- CapCut Stili Kayan Sağ Tık Bağlam Menüsü (Floating Context Menu) -->
      <div 
        #contextMenuEl
        *ngIf="contextMenu() as menu"
        (click)="$event.stopPropagation()"
        [style.left.px]="menu.x"
        [style.top.px]="menu.y"
        class="fixed z-50 min-w-[225px] bg-dark-900/95 backdrop-blur-xl border border-slate-700 rounded-xl shadow-2xl py-1.5 text-xs text-slate-200 select-none">
        
        <!-- Klip Menüsü -->
        <ng-container *ngIf="menu.type === 'clip'">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
            <span>🎬 Klip İşlemleri</span>
            <span class="font-mono text-[9px] text-brand-cyan">{{ menu.targetClip?.duration?.toFixed(1) }}s</span>
          </div>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="splitClipAtTarget(menu.targetClip, menu.seekTime)"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>✂</span> Bu Noktadan Böl</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">B</kbd>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="copyClip(menu.targetClip); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📋</span> Klibi Kopyala (B-Roll)</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+C</kbd>
          </button>
          <button 
            *ngIf="clipboardItem"
            (click)="pasteCopiedItem(menu.seekTime, true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📥</span> İmlece Yapıştır</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+V</kbd>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="moveClipOrder(menu.targetClip?.id, -1); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>⬅️</span> Klibi Sola Taşı</span>
            <span class="text-[10px] text-slate-400 font-mono">Sıra -1</span>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="moveClipOrder(menu.targetClip?.id, 1); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>➡️</span> Klibi Sağa Taşı</span>
            <span class="text-[10px] text-slate-400 font-mono">Sıra +1</span>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="rippleDeleteLeft(menu.seekTime, menu.targetClip); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-amber-500/20 hover:text-amber-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>⏪</span> Soldakini Kırp & Birleştir</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-amber-300 border border-amber-400/50 font-bold">X</kbd>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="rippleDeleteRight(menu.seekTime, menu.targetClip); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-amber-500/20 hover:text-amber-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>⏩</span> Sağdakini Kırp & Birleştir</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-amber-300 border border-amber-400/50 font-bold">N</kbd>
          </button>
          <button 
            *ngIf="!menu.targetClip?.isCut"
            (click)="deleteClip(menu.targetClip)"
            class="w-full px-3 py-2 text-left hover:bg-rose-500/20 hover:text-rose-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>🗑</span> Klibi Kes / Çıkar</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Del</kbd>
          </button>
          <button 
            *ngIf="menu.targetClip?.isCut"
            (click)="restoreClip(menu.targetClip)"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>↩</span> Kesimi İptal Et (Geri Al)</span>
            <span class="text-[10px] text-slate-500">Restore</span>
          </button>
          <button 
            *ngIf="selectedClipIds().length > 1"
            (click)="mergeSelectedClips(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-sky-500/20 hover:text-sky-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>🔗</span> Seçili Klipleri Birleştir</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">M</kbd>
          </button>
        </ng-container>

        <!-- Katman (Overlay) Menüsü -->
        <ng-container *ngIf="menu.type === 'overlay' && menu.targetOverlay">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
            <span>🥞 Katman (#{{ menu.targetOverlay.trackId || 1 }}) {{ isTrackLocked(menu.targetOverlay.trackId || 1) ? '🔒' : '' }}</span>
            <span class="font-mono text-[9px] text-amber-400">
              {{ menu.targetOverlay.type === 'text' ? 'Metin' : menu.targetOverlay.type === 'video' ? 'Video' : (menu.targetOverlay.type === 'sticker' || menu.targetOverlay.type === 'gif') ? 'Sticker' : 'Görsel' }}
            </span>
          </div>
          <button 
            (click)="selectOverlay(menu.targetOverlay!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-amber-500/20 hover:text-amber-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>📝</span> Özellikleri Düzenle
          </button>
          <button 
            (click)="copyOverlay(menu.targetOverlay!); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📋</span> Katmanı Kopyala</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+C</kbd>
          </button>
          <button 
            *ngIf="clipboardItem"
            (click)="pasteCopiedItem(menu.seekTime, true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📥</span> İmlece Yapıştır</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+V</kbd>
          </button>
          <button 
            [disabled]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            [class.opacity-40]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            (click)="duplicateOverlay(menu.targetOverlay!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer disabled:cursor-not-allowed">
            <span class="flex items-center gap-2"><span>📄</span> Katmanı Hemen Çoğalt</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+D</kbd>
          </button>
          <button 
            [disabled]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            [class.opacity-40]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            (click)="splitOverlayAtPlayhead(menu.targetOverlay!, menu.seekTime); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-sky-500/20 hover:text-sky-300 flex items-center justify-between transition-colors cursor-pointer disabled:cursor-not-allowed">
            <span class="flex items-center gap-2"><span>✂</span> Bu Noktadan İkiye Böl</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Shift+B</kbd>
          </button>
          <div class="h-px bg-slate-800 my-1"></div>
          <button 
            [disabled]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            [class.opacity-40]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            (click)="bringOverlayForward(menu.targetOverlay!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed">
            <span>🔼</span> Bir Üst Katmana Çık (+1)
          </button>
          <button 
            [disabled]="(menu.targetOverlay.trackId || 1) <= 1 || isTrackLocked(menu.targetOverlay.trackId || 1)"
            [class.opacity-40]="(menu.targetOverlay.trackId || 1) <= 1 || isTrackLocked(menu.targetOverlay.trackId || 1)"
            (click)="sendOverlayBackward(menu.targetOverlay!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed">
            <span>🔽</span> Bir Alt Katmana İn (-1)
          </button>
          <div class="h-px bg-slate-800 my-1"></div>
          <button 
            [disabled]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            [class.opacity-40]="isTrackLocked(menu.targetOverlay.trackId || 1)"
            (click)="removeOverlay(menu.targetOverlay!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-rose-500/20 hover:text-rose-400 flex items-center justify-between transition-colors cursor-pointer disabled:cursor-not-allowed">
            <span class="flex items-center gap-2"><span>🗑</span> Katmanı Sil</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Del</kbd>
          </button>
        </ng-container>

        <!-- Ses Efekti (SFX) Menüsü -->
        <ng-container *ngIf="menu.type === 'sfx' && menu.targetSfx">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
            <span>🔊 Ses Efekti (A2)</span>
            <span class="font-mono text-[9px] text-amber-400">{{ menu.targetSfx.name || 'SFX' }}</span>
          </div>
          <button
            (click)="selectSfx(menu.targetSfx!); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-amber-500/20 hover:text-amber-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>🎛️</span> Özellikleri Düzenle & Dinle
          </button>
          <button 
            (click)="copySfx(menu.targetSfx!); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📋</span> Ses Efektini Kopyala</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+C</kbd>
          </button>
          <button 
            *ngIf="clipboardItem"
            (click)="pasteCopiedItem(menu.seekTime, true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📥</span> İmlece Yapıştır</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+V</kbd>
          </button>
          <button
            (click)="duplicateSfxClip(menu.targetSfx!); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center gap-2 transition-colors cursor-pointer">
            <span>📄</span> Ses Efektini Çoğalt
          </button>
          <div class="h-px bg-slate-800 my-1"></div>
          <button
            (click)="removeSfxClip(menu.targetSfx!.id); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-rose-500/20 hover:text-rose-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>🗑</span> Ses Efektini Sil</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Del</kbd>
          </button>
        </ng-container>

        <!-- Altyazı Sağ Tık Menüsü -->
        <ng-container *ngIf="menu.type === 'subtitle' && menu.targetSubtitle">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
            <span>💬 Altyazı Segmenti</span>
            <span class="font-mono text-[9px] text-amber-400">{{ (menu.targetSubtitle.start || 0).toFixed(1) }}s - {{ (menu.targetSubtitle.end || 0).toFixed(1) }}s</span>
          </div>
          <button
            (click)="selectSubtitle(menu.targetSubtitle); startEditSubtitle(menu.targetSubtitle); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-amber-500/20 hover:text-amber-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>📝</span> Metni Hızlı Düzenle
          </button>
          <button
            (click)="selectSubtitle(menu.targetSubtitle); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center gap-2 transition-colors cursor-pointer">
            <span>⏱</span> Zamanlamayı Ayarla (Denetçi)
          </button>
          <button
            (click)="copySubtitle(menu.targetSubtitle); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📋</span> Altyazıyı Kopyala</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+C</kbd>
          </button>
          <button
            (click)="splitSubtitleAtTime(menu.targetSubtitle, menu.seekTime); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-sky-500/20 hover:text-sky-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>✂</span> İmleçte Altyazıyı Böl
          </button>
          <div class="h-px bg-slate-800 my-1"></div>
          <button
            (click)="deleteSelectedItems(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-rose-500/20 hover:text-rose-400 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>🗑</span> Altyazıyı Sil</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Del</kbd>
          </button>
        </ng-container>

        <!-- Arka Plan Müziği (BGM) Sağ Tık Menüsü -->
        <ng-container *ngIf="menu.type === 'bgm'">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
            <span>🎵 Arka Plan Müziği (A1)</span>
            <span class="font-mono text-[9px] text-violet-400">{{ bgmUrl() ? 'Aktif' : 'Boş' }}</span>
          </div>
          <button
            (click)="isBgmSelectorOpen.set(true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-violet-500/20 hover:text-violet-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>🎚️</span> Ses & Auto-Ducking Ayarları
          </button>
          <button
            (click)="isBgmSelectorOpen.set(true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center gap-2 transition-colors cursor-pointer">
            <span>🔀</span> {{ bgmUrl() ? 'Müziği Değiştir / Kütüphane' : 'Müzik Ekle / Kütüphane' }}
          </button>
          <button
            *ngIf="bgmUrl()"
            (click)="toggleAutoDucking(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>🦆</span> Auto-Ducking</span>
            <span class="text-[10px] font-mono text-emerald-400">{{ bgmAutoDucking() ? 'AÇIK' : 'KAPALI' }}</span>
          </button>
          <ng-container *ngIf="bgmUrl()">
            <div class="h-px bg-slate-800 my-1"></div>
            <button
              (click)="removeBgm(); closeContextMenu()"
              class="w-full px-3 py-2 text-left hover:bg-rose-500/20 hover:text-rose-400 flex items-center gap-2 transition-colors cursor-pointer">
              <span>🗑</span> Arka Plan Müziğini Kaldır
            </button>
          </ng-container>
        </ng-container>

        <!-- Boş Zaman Çizelgesi Menüsü -->
        <ng-container *ngIf="menu.type === 'timeline'">
          <div class="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
            ⏱ Zaman Çizgisi
          </div>
          <button 
            *ngIf="clipboardItem"
            (click)="pasteCopiedItem(menu.seekTime, true); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-emerald-500/20 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>📥</span> Kopyalananı Buraya Yapıştır</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+V</kbd>
          </button>
          <button 
            (click)="splitClipAtTarget(undefined, menu.seekTime)"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>✂</span> Buradan Böl</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">B</kbd>
          </button>
          <button 
            (click)="addTextOverlay(menu.seekTime); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-brand-cyan/20 hover:text-brand-cyan flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span class="font-bold">T</span> Metin Ekle</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">T</kbd>
          </button>
          <button 
            (click)="addImageOverlay(menu.seekTime); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-purple-500/20 hover:text-purple-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>🖼️</span> Görsel / B-Roll Ekle
          </button>
          <button 
            (click)="addTrackLane(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-sky-500/20 hover:text-sky-300 flex items-center gap-2 transition-colors cursor-pointer">
            <span>➕</span> Yeni Katman Kanalı Ekle
          </button>
          <div class="h-px bg-slate-800 my-1"></div>
          <button 
            (click)="undo(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-slate-800 hover:text-white flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>⟲</span> Geri Al</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+Z</kbd>
          </button>
          <button 
            (click)="redo(); closeContextMenu()"
            class="w-full px-3 py-2 text-left hover:bg-slate-800 hover:text-white flex items-center justify-between transition-colors cursor-pointer">
            <span class="flex items-center gap-2"><span>⟳</span> İleri Al</span>
            <kbd class="px-1.5 py-0.5 rounded bg-dark-800 text-[10px] font-mono text-slate-400 border border-slate-700">Ctrl+Y</kbd>
          </button>
        </ng-container>
      </div>

      <!-- ARKA PLAN MÜZİĞİ (BGM) VE AUTO-DUCKING SEÇİM MODALI (B5) -->
      <div 
        *ngIf="isBgmSelectorOpen()" 
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150"
        (click)="isBgmSelectorOpen.set(false)">
        <div 
          class="bg-dark-900 border border-slate-700/80 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col"
          (click)="$event.stopPropagation()">
          
          <!-- Modal Başlığı -->
          <div class="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-dark-950/60">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-lg bg-violet-600/20 text-violet-400 flex items-center justify-center text-lg border border-violet-500/30">
                🎵
              </span>
              <div>
                <h3 class="text-base font-bold text-white tracking-wide">Arka Plan Müziği & Auto-Ducking</h3>
                <p class="text-xs text-slate-400">Telif ücretsiz müzik kütüphanesinden seçin veya kendi parçanızı ekleyin</p>
              </div>
            </div>
            <button 
              type="button"
              (click)="isBgmSelectorOpen.set(false)"
              class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors text-sm cursor-pointer">
              ✕
            </button>
          </div>

          <!-- Modal İçeriği: Hazır Telif Ücretsiz Parçalar & Özel URL -->
          <div class="p-6 space-y-5 max-h-[70vh] overflow-y-auto scrollbar-thin">
            <!-- Hazır Preset Kartları -->
            <div>
              <span class="text-xs font-semibold text-slate-300 block mb-2.5 uppercase tracking-wider">Öne Çıkan Parçalar (Royalty-Free)</span>
              <div class="grid grid-cols-2 gap-3">
                <!-- Lo-Fi Chill -->
                <button
                  type="button"
                  (click)="setBgmPreset('https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=lofi-study-112191.mp3', '☕ Lo-Fi Chill Beat')"
                  [ngClass]="bgmTitle() === '☕ Lo-Fi Chill Beat' ? 'border-violet-500 bg-violet-950/30 ring-1 ring-violet-500' : 'border-slate-800 bg-dark-800/60 hover:border-slate-700 hover:bg-dark-800'"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer group">
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold text-violet-300 group-hover:text-violet-200">☕ Lo-Fi Chill</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-semibold">Sakin & Vlog</span>
                  </div>
                  <p class="text-[11px] text-slate-400 line-clamp-1">Odaklanma, sakin anlatımlar ve vloglar için yumuşak ritim</p>
                </button>

                <!-- Upbeat Vlog -->
                <button
                  type="button"
                  (click)="setBgmPreset('https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3?filename=electronic-future-beats-117997.mp3', '⚡ Upbeat Tech Vlog')"
                  [ngClass]="bgmTitle() === '⚡ Upbeat Tech Vlog' ? 'border-violet-500 bg-violet-950/30 ring-1 ring-violet-500' : 'border-slate-800 bg-dark-800/60 hover:border-slate-700 hover:bg-dark-800'"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer group">
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold text-violet-300 group-hover:text-violet-200">⚡ Upbeat Tech</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">Dinamik</span>
                  </div>
                  <p class="text-[11px] text-slate-400 line-clamp-1">YouTube inceleme ve Reels için enerjik elektronik ritim</p>
                </button>

                <!-- Cinematic Ambient -->
                <button
                  type="button"
                  (click)="setBgmPreset('/assets/bgm/cinematic-documentary.mp3', '🎬 Belgesel Ambient (Sinematik)')"
                  [ngClass]="bgmTitle() === '🎬 Belgesel Ambient (Sinematik)' ? 'border-violet-500 bg-violet-950/30 ring-1 ring-violet-500' : 'border-slate-800 bg-dark-800/60 hover:border-slate-700 hover:bg-dark-800'"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer group">
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold text-violet-300 group-hover:text-violet-200">🎬 Belgesel Ambient</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">Felsefe & Belgesel</span>
                  </div>
                  <p class="text-[11px] text-slate-400 line-clamp-1">Konuşma altını kapatmayan derin sinematik yaylı & piyano atmosferi</p>
                </button>

                <!-- Modern Synthwave -->
                <button
                  type="button"
                  (click)="setBgmPreset('https://cdn.pixabay.com/download/audio/2022/10/14/audio_9939f77cd0.mp3?filename=synthwave-80s-110045.mp3', '🚀 Modern Synthwave')"
                  [ngClass]="bgmTitle() === '🚀 Modern Synthwave' ? 'border-violet-500 bg-violet-950/30 ring-1 ring-violet-500' : 'border-slate-800 bg-dark-800/60 hover:border-slate-700 hover:bg-dark-800'"
                  class="p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer group">
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-bold text-violet-300 group-hover:text-violet-200">🚀 Modern Synth</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold">Retro Hızlı</span>
                  </div>
                  <p class="text-[11px] text-slate-400 line-clamp-1">80'ler retro-fütüristik dinamik video akışı</p>
                </button>
              </div>
            </div>

            <!-- Özel Ses Dosyası / URL -->
            <div class="pt-2 border-t border-slate-800">
              <label class="text-xs font-semibold text-slate-300 block mb-1.5">Özel Ses URL'si (MP3/WAV)</label>
              <div class="flex gap-2">
                <input 
                  type="text" 
                  #customBgmInput
                  [value]="bgmUrl()"
                  placeholder="https://example.com/audio/track.mp3"
                  class="flex-1 bg-dark-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 font-mono" />
                <button
                  type="button"
                  (click)="setBgmPreset(customBgmInput.value, 'Özel Ses Parçası')"
                  class="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0">
                  Uygula
                </button>
              </div>
            </div>

            <!-- Auto-Ducking ve Ses Seviyesi Detay Ayarları -->
            <div class="pt-3 border-t border-slate-800 space-y-3">
              <span class="text-xs font-semibold text-slate-300 block">Akıllı Ses Mikseri & Auto-Ducking</span>
              
              <!-- Ducking Toggle -->
              <div class="flex items-center justify-between p-3 rounded-xl bg-dark-950/60 border border-slate-800">
                <div class="flex items-center gap-2.5">
                  <span class="text-lg">🦆</span>
                  <div>
                    <span class="text-xs font-bold text-white block">Sidechain Auto-Ducking</span>
                    <p class="text-[11px] text-slate-400">Konuşmacı başladığında müziği yumuşakça kısar, susunca eski seviyesine yükseltir.</p>
                  </div>
                </div>
                <button
                  type="button"
                  (click)="toggleAutoDucking()"
                  [ngClass]="bgmAutoDucking() ? 'bg-violet-600 text-white' : 'bg-slate-800 text-slate-400'"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer">
                  {{ bgmAutoDucking() ? 'Aktif' : 'Pasif' }}
                </button>
              </div>

              <!-- Ses Seviyeleri -->
              <div class="grid grid-cols-2 gap-4">
                <div>
                  <div class="flex justify-between text-xs text-slate-300 mb-1">
                    <span>Müzik Ses Gücü</span>
                    <span class="font-mono text-violet-400 font-bold">{{ (bgmVolume() * 100).toFixed(0) }}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    [value]="bgmVolume()"
                    (input)="bgmVolume.set($any($event.target).value); persistBgmSettings()"
                    class="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-violet-500" />
                </div>
                <div>
                  <div class="flex justify-between text-xs text-slate-300 mb-1">
                    <span>Ducking Seviyesi (Konuşma Anında)</span>
                    <span class="font-mono text-emerald-400 font-bold">{{ (bgmDuckingAmount() * 100).toFixed(0) }}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.40"
                    step="0.02"
                    [value]="bgmDuckingAmount()"
                    (input)="bgmDuckingAmount.set($any($event.target).value); persistBgmSettings()"
                    class="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500" />
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Altı -->
          <div class="px-6 py-3 border-t border-slate-800 bg-dark-950/80 flex items-center justify-between">
            <button
              *ngIf="bgmUrl()"
              type="button"
              (click)="removeBgm()"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 transition-colors cursor-pointer">
              Müziği Kaldır
            </button>
            <div *ngIf="!bgmUrl()"></div>
            <button
              type="button"
              (click)="isBgmSelectorOpen.set(false)"
              class="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors cursor-pointer">
              Tamamla
            </button>
          </div>

        </div>
      </div>

      <!-- TOPLU KESİM İNCE AYAR (MİLİSANİYE TRİM) MODALI -->
      <div 
        *ngIf="showCutAdjustModal()" 
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
        (click)="showCutAdjustModal.set(false)">
        <div 
          class="bg-dark-900 border border-indigo-500/40 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col"
          (click)="$event.stopPropagation()">
          
          <!-- Modal Başlığı -->
          <div class="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-dark-950/80">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center text-lg border border-indigo-500/30">
                ⏱️
              </span>
              <div>
                <h3 class="text-base font-bold text-white tracking-wide">Toplu Kesim İnce Ayar (Milisaniye Trim)</h3>
                <p class="text-xs text-slate-400">Kelimelerin erken kesilmesini önlemek ve nefes aralıklarını kusursuz hizalamak için sınırları kaydırın</p>
              </div>
            </div>
            <button 
              type="button"
              (click)="showCutAdjustModal.set(false)"
              class="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors text-sm cursor-pointer">
              ✕
            </button>
          </div>

          <!-- Modal İçeriği -->
          <div class="p-6 space-y-5">
            <!-- 1. Kapsam Seçimi -->
            <div>
              <label class="text-xs font-semibold text-slate-300 block mb-2">1. Hangi Kesimler Güncellensin?</label>
              <div class="grid grid-cols-3 gap-2">
                <button 
                  type="button"
                  (click)="cutAdjustScope.set('short')"
                  [ngClass]="cutAdjustScope() === 'short' ? 'bg-indigo-600 text-white border-indigo-400 shadow-glow-sm' : 'bg-dark-800 text-slate-400 border-slate-700 hover:text-slate-200'"
                  class="p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1">
                  <span class="text-xs font-bold">💨 Kısa Kesimler</span>
                  <span class="text-[10px] opacity-80">&lt; 1.0s ({{ shortCuts().length }} adet)</span>
                </button>
                <button 
                  type="button"
                  (click)="cutAdjustScope.set('long')"
                  [ngClass]="cutAdjustScope() === 'long' ? 'bg-indigo-600 text-white border-indigo-400 shadow-glow-sm' : 'bg-dark-800 text-slate-400 border-slate-700 hover:text-slate-200'"
                  class="p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1">
                  <span class="text-xs font-bold">⏳ Uzun Kesimler</span>
                  <span class="text-[10px] opacity-80">&gt;= 1.0s ({{ longCuts().length }} adet)</span>
                </button>
                <button 
                  type="button"
                  (click)="cutAdjustScope.set('all')"
                  [ngClass]="cutAdjustScope() === 'all' ? 'bg-indigo-600 text-white border-indigo-400 shadow-glow-sm' : 'bg-dark-800 text-slate-400 border-slate-700 hover:text-slate-200'"
                  class="p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1">
                  <span class="text-xs font-bold">⚡ Tüm Kesimler</span>
                  <span class="text-[10px] opacity-80">Hepsi ({{ autoCuts().length }} adet)</span>
                </button>
              </div>
            </div>

            <!-- 2. Kesim Başlangıç Kaydırma (Start Offset) -->
            <div class="p-3.5 rounded-xl bg-dark-950/60 border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between gap-3">
                <div class="flex-1">
                  <span class="text-xs font-bold text-white block">Kesim Başlangıç Noktası (Önceki Kelime Payı)</span>
                  <span class="text-[11px] text-slate-400 block">Pozitif (+) değer kesimi ileri iter; önceki kelimeye daha fazla nefes/sönümlenme payı bırakır.</span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <div class="flex items-center bg-dark-900 border border-indigo-500/40 rounded-lg px-2 py-0.5 focus-within:border-indigo-400">
                    <input 
                      type="number" 
                      step="10" 
                      [value]="cutStartOffsetMs()" 
                      (input)="onCutStartInput($event)" 
                      class="w-16 bg-transparent text-right font-mono text-xs font-bold text-indigo-300 focus:outline-none" />
                    <span class="text-[10px] font-mono font-bold text-indigo-400 ml-1">ms</span>
                  </div>
                  <button 
                    type="button" 
                    (click)="cutStartOffsetMs.set(0)" 
                    class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-bold border border-slate-700 transition-colors cursor-pointer"
                    title="Başlangıç Payını Sıfırla">
                    0 ms
                  </button>
                </div>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" *ngFor="let val of [-500, -250, -100, -50, 0, 50, 80, 100, 150, 250, 500, 1000]" 
                  (click)="cutStartOffsetMs.set(val)" 
                  [ngClass]="cutStartOffsetMs() === val ? 'bg-indigo-600 text-white border-indigo-400' : 'bg-dark-800 text-slate-300 border-slate-700 hover:bg-slate-700'"
                  class="px-2 py-0.8 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer">
                  {{ val > 0 ? '+' : '' }}{{ val }}ms
                </button>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[10px] font-mono text-slate-500 shrink-0">-5000</span>
                <input 
                  type="range" 
                  min="-5000" 
                  max="5000" 
                  step="10" 
                  [value]="cutStartOffsetMs()" 
                  (input)="cutStartOffsetMs.set($any($event.target).valueAsNumber)"
                  class="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500" />
                <span class="text-[10px] font-mono text-slate-500 shrink-0">+5000</span>
              </div>
            </div>

            <!-- 3. Kesim Bitiş Kaydırma (End Offset) -->
            <div class="p-3.5 rounded-xl bg-dark-950/60 border border-slate-800 space-y-2.5">
              <div class="flex items-center justify-between gap-3">
                <div class="flex-1">
                  <span class="text-xs font-bold text-white block">Kesim Bitiş Noktası (Sonraki Kelime Payı)</span>
                  <span class="text-[11px] text-slate-400 block">Negatif (-) değer kesimi erken bitirir; sonraki kelimenin başlangıç harfini/atağını korur.</span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <div class="flex items-center bg-dark-900 border border-emerald-500/40 rounded-lg px-2 py-0.5 focus-within:border-emerald-400">
                    <input 
                      type="number" 
                      step="10" 
                      [value]="cutEndOffsetMs()" 
                      (input)="onCutEndInput($event)" 
                      class="w-16 bg-transparent text-right font-mono text-xs font-bold text-emerald-300 focus:outline-none" />
                    <span class="text-[10px] font-mono font-bold text-emerald-400 ml-1">ms</span>
                  </div>
                  <button 
                    type="button" 
                    (click)="cutEndOffsetMs.set(0)" 
                    class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-bold border border-slate-700 transition-colors cursor-pointer"
                    title="Bitiş Payını Sıfırla">
                    0 ms
                  </button>
                </div>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" *ngFor="let val of [-1000, -500, -250, -150, -100, -80, -50, 0, 50, 100, 250, 500]" 
                  (click)="cutEndOffsetMs.set(val)" 
                  [ngClass]="cutEndOffsetMs() === val ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-dark-800 text-slate-300 border-slate-700 hover:bg-slate-700'"
                  class="px-2 py-0.8 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer">
                  {{ val > 0 ? '+' : '' }}{{ val }}ms
                </button>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[10px] font-mono text-slate-500 shrink-0">-5000</span>
                <input 
                  type="range" 
                  min="-5000" 
                  max="5000" 
                  step="10" 
                  [value]="cutEndOffsetMs()" 
                  (input)="cutEndOffsetMs.set($any($event.target).valueAsNumber)"
                  class="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500" />
                <span class="text-[10px] font-mono text-slate-500 shrink-0">+5000</span>
              </div>
            </div>

            <!-- Hızlı Tavsiye Butonları (Presets) & Sıfırla -->
            <div class="flex items-center justify-between p-2.5 rounded-lg bg-indigo-950/30 border border-indigo-900/50 text-[11px] flex-wrap gap-2">
              <div class="flex items-center gap-2">
                <span class="text-indigo-300 font-medium">💡 Hızlı Öneri: Kelime sonu erken kesiliyorsa</span>
                <button 
                  type="button"
                  (click)="cutStartOffsetMs.set(100); cutEndOffsetMs.set(-60)"
                  class="px-2.5 py-1 rounded bg-indigo-600/40 hover:bg-indigo-600 text-indigo-100 font-bold transition-colors cursor-pointer border border-indigo-400/40">
                  +100ms Baş / -60ms Son Ayarla
                </button>
              </div>
              <button 
                type="button"
                (click)="resetCutAdjustOffsets()"
                class="px-3 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/40 font-bold transition-colors cursor-pointer flex items-center gap-1.5">
                <span>🔄</span>
                <span>Tümünü Sıfırla (0 ms)</span>
              </button>
            </div>
          </div>

          <!-- Modal Altı Butonlar -->
          <div class="px-6 py-3.5 border-t border-slate-800 bg-dark-950/80 flex items-center justify-between">
            <span class="text-xs text-slate-400 font-medium">
              Uygulanacak: <strong class="text-white">{{ getTargetCutsCount() }}</strong> kesim
            </span>
            <div class="flex items-center gap-2">
              <button 
                type="button"
                (click)="showCutAdjustModal.set(false)"
                class="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer">
                Vazgeç
              </button>
              <button 
                type="button"
                [disabled]="cutAdjustLoading()"
                (click)="applyBatchCutAdjustment()"
                class="px-5 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition-all shadow-glow-sm cursor-pointer disabled:opacity-50">
                {{ cutAdjustLoading() ? 'Uygulanıyor...' : 'Değişiklikleri Uygula' }}
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- AYRILMIŞ SERBEST YÜZER PANELLER (Draggable & Resizable Floating Panels) -->
      <ng-container *ngFor="let fp of floatingPanels()">
        <div
          (mousedown)="bringFloatingPanelToFront(fp.id); $event.stopPropagation()"
          [style.left.px]="fp.x"
          [style.top.px]="fp.y"
          [style.width.px]="fp.width"
          [style.height.px]="fp.height"
          [style.zIndex]="fp.zIndex"
          class="fixed bg-[#1D1D1D] border border-[#4A88E5] rounded-[2px] shadow-2xl flex flex-col overflow-hidden select-none">
          <!-- Sürüklenebilir Başlık -->
          <div
            (mousedown)="startFloatingPanelDrag($event, fp.id)"
            class="h-7 px-2 bg-[#171717] border-b border-[#2C2C2C] flex items-center justify-between cursor-move shrink-0">
            <div class="flex items-center gap-1.5 text-[11px] font-medium text-white">
              <app-nle-icon name="grip" [size]="11" class="text-[#7A7A7A]" />
              <span>{{ panelMeta[fp.id].label }}</span>
            </div>
            <div class="flex items-center gap-1 text-[9px]" (mousedown)="$event.stopPropagation()">
              <button type="button" (click)="dockPanelBack(fp.id, 'topLeft')" class="px-1.5 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#333333] text-[#B8B8B8] hover:text-white cursor-pointer" title="Sol Üst panele geri yerleştir">Sol Üst</button>
              <button type="button" (click)="dockPanelBack(fp.id, 'topRight')" class="px-1.5 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#333333] text-[#B8B8B8] hover:text-white cursor-pointer" title="Sağ Üst panele geri yerleştir">Sağ Üst</button>
              <button type="button" (click)="dockPanelBack(fp.id, 'bottomLeft')" class="px-1.5 py-0.5 rounded-[2px] bg-[#262626] hover:bg-[#333333] text-[#B8B8B8] hover:text-white cursor-pointer" title="Sol Alt panele geri yerleştir">Sol Alt</button>
            </div>
          </div>
          <!-- Panel İçeriği -->
          <div class="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#1D1D1D]">
            <ng-container [ngTemplateOutlet]="getPanelTemplate(fp.id)"></ng-container>
          </div>
          <!-- Sağ Alt Boyutlandırma Tutamacı -->
          <div
            (mousedown)="startFloatingPanelResize($event, fp.id)"
            class="absolute right-0 bottom-0 w-3 h-3 cursor-nwse-resize z-30 border-r-2 border-b-2 border-[#4A88E5]/70">
          </div>
        </div>
      </ng-container>

      <!-- KURGU SENARYOSU, EDİT-SENARYO UYUM KONTROLÜ & REVİZYON MODALI -->
      <div
        *ngIf="showScenarioModal()"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-150"
        (click)="showScenarioModal.set(false)">
        <div
          class="bg-dark-900 border border-purple-500/40 rounded-2xl w-full max-w-5xl max-h-[90vh] shadow-2xl overflow-hidden flex flex-col"
          (click)="$event.stopPropagation()">

          <!-- Modal Üst Başlık Barı -->
          <div class="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-dark-950/90">
            <div class="flex items-center gap-3">
              <span class="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center text-lg border border-purple-500/40">
                📜
              </span>
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="text-sm font-extrabold text-white">Kurgu Senaryosu, Edit-Uyum Kontrolü & Revizyon Stüdyosu</h3>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                    {{ masterScriptScenes().length }} Sahne
                  </span>
                  <span *ngIf="masterScriptData()?.theme_display_name" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300">
                    Tema: {{ masterScriptData()?.theme_display_name }}
                  </span>
                </div>
                <p class="text-[11px] text-slate-400 mt-0.5">
                  Senaryoyu inceleyin, editin senaryoya uyup uymadığını denetleyin, revize yazıp "Tekrar Uygula" ile editi anında güncelleyin.
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="runScenarioComplianceAudit(false)"
                class="px-3 py-1.5 rounded-xl bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-slate-950 border border-brand-cyan/40 text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer">
                <span>🔍</span>
                <span>Edit Senaryoya Uyuyor mu Kontrol Et</span>
              </button>
              <button
                type="button"
                [disabled]="isScenarioBusy()"
                (click)="reapplyScenarioAndRefreshEdit()"
                class="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-lg cursor-pointer">
                <span>🔄</span>
                <span>{{ isScenarioBusy() ? 'Uygulanıyor...' : 'Senaryoyu Tekrar Uygula & Editi Yenile' }}</span>
              </button>
              <button
                type="button"
                (click)="showScenarioModal.set(false)"
                class="w-8 h-8 rounded-xl bg-dark-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-sm transition-colors cursor-pointer">
                ✕
              </button>
            </div>
          </div>

          <!-- Bilgi / İşlem Sonucu Bildirim Barı -->
          <div *ngIf="scenarioBannerMessage()" class="px-6 py-2.5 bg-emerald-950/60 border-b border-emerald-500/40 flex items-center justify-between text-xs text-emerald-200">
            <div class="flex items-center gap-2">
              <span>✅</span>
              <span class="font-semibold">{{ scenarioBannerMessage() }}</span>
            </div>
            <button type="button" (click)="scenarioBannerMessage.set('')" class="text-emerald-400 hover:text-white text-[11px] cursor-pointer">Gizle</button>
          </div>

          <!-- Modal Gövdesi -->
          <div class="p-6 space-y-5 overflow-y-auto flex-1">

            <!-- 1. EDİT - SENARYO UYUM DENETİM RAPORU -->
            <div *ngIf="scenarioAuditReport() as audit" class="p-4 rounded-xl border space-y-3"
              [ngClass]="audit.isFullyCompliant ? 'bg-emerald-950/25 border-emerald-500/40' : 'bg-amber-950/30 border-amber-500/40'">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <span class="text-lg">{{ audit.isFullyCompliant ? '✅' : '⚠️' }}</span>
                  <div>
                    <h4 class="text-xs font-extrabold uppercase tracking-wider"
                      [ngClass]="audit.isFullyCompliant ? 'text-emerald-300' : 'text-amber-300'">
                      Edit - Senaryo Uyum Kontrol Raporu (Uyum Skoru: %{{ audit.complianceScore }})
                    </h4>
                    <p class="text-[11px] text-slate-300 mt-0.5">{{ audit.summaryText }}</p>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="px-2.5 py-1 rounded-lg bg-dark-950/80 border border-slate-800 text-[11px] font-mono text-slate-200">
                    Senaryo Öğesi: <strong class="text-brand-cyan">{{ audit.matchedItems }}/{{ audit.totalScenarioItems }}</strong>
                  </span>
                  <span class="px-2.5 py-1 rounded-lg bg-dark-950/80 border border-slate-800 text-[11px] font-mono text-slate-200">
                    Zayıf/Boş Sahne: <strong [ngClass]="audit.sparseScenesCount > 0 ? 'text-amber-400' : 'text-emerald-400'">{{ audit.sparseScenesCount }}</strong>
                  </span>
                  <span class="px-2.5 py-1 rounded-lg bg-dark-950/80 border border-slate-800 text-[11px] font-mono text-slate-200">
                    Yazı Çakışması: <strong [ngClass]="audit.overlapCount > 0 ? 'text-rose-400' : 'text-emerald-400'">{{ audit.overlapCount }}</strong>
                  </span>
                  <button
                    *ngIf="!audit.isFullyCompliant"
                    type="button"
                    [disabled]="isScenarioBusy()"
                    (click)="reapplyScenarioAndRefreshEdit()"
                    class="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] cursor-pointer transition-all shadow">
                    🔧 Eksikleri Onar & Senaryoyu Tekrar Uygula
                  </button>
                </div>
              </div>

              <!-- Tespit Edilen Sorunlar Listesi -->
              <div *ngIf="audit.issues.length > 0" class="grid grid-cols-1 md:grid-cols-2 gap-1.5 pt-2 border-t border-slate-800/80 max-h-36 overflow-y-auto">
                <div *ngFor="let iss of audit.issues" class="px-2.5 py-1.5 rounded-lg bg-dark-950/70 border border-slate-800 text-[11px] text-amber-200 flex items-center justify-between gap-2">
                  <span class="truncate">• {{ iss.message }}</span>
                  <button *ngIf="iss.timestamp !== undefined" type="button" (click)="seekToScenarioScene(iss.timestamp)" class="text-[10px] font-mono text-brand-cyan hover:underline shrink-0 cursor-pointer">
                    ⏱ {{ iss.timestamp.toFixed(1) }}s'ye Git
                  </button>
                </div>
              </div>
            </div>

            <!-- 2. DOĞAL DİL SENARYO REVİZYON KUTUSU -->
            <div class="p-4 rounded-xl bg-dark-950/90 border border-purple-500/30 space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="text-xs font-extrabold text-purple-200 flex items-center gap-1.5">
                  <span>✏️</span>
                  <span>Senaryoyu Revize Et (Revizeye Göre Senaryo Değişir -> Yeniden Uygula Deyince Edit Değişir)</span>
                </label>
                <span class="text-[10px] text-slate-400">Örn: "7. sahneye 'İlahi Emanet' ekle", "8. sahnedeki 'Leviathan' yazısını kaldır", "7. sahneyi zenginleştir"</span>
              </div>
              <div class="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  [(ngModel)]="scenarioRevisionInput"
                  (keydown.enter)="submitEditorScenarioRevision(false)"
                  placeholder="Revizyon komutu yazın (Örn: 7. sahneye 'Hak Mefhumu' başlığı ekle / 2. sahnedeki 'İman' yazısını 'İman Hakikati' yap / boş sahneleri zenginleştir)..."
                  class="flex-1 px-3.5 py-2 rounded-xl bg-dark-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-400" />
                <button
                  type="button"
                  [disabled]="isScenarioBusy() || !scenarioRevisionInput.trim()"
                  (click)="submitEditorScenarioRevision(false)"
                  class="px-4 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-all cursor-pointer shrink-0">
                  {{ isScenarioBusy() ? 'İşleniyor...' : '✏️ Senaryoyu Revize Et' }}
                </button>
                <button
                  type="button"
                  [disabled]="isScenarioBusy() || !scenarioRevisionInput.trim()"
                  (click)="submitEditorScenarioRevision(true)"
                  class="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:brightness-110 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-all cursor-pointer shrink-0"
                  title="Revizyonu senaryoya işler ve anında timeline editine uygular">
                  ⚡ Revize Et & Hemen Uygula
                </button>
              </div>
              <p *ngIf="masterScriptData()?.last_critic_message" class="text-[11px] text-amber-200/90 pt-0.5">
                🤖 <strong>Son Senaryo Notu:</strong> {{ masterScriptData()?.last_critic_message }}
              </p>
            </div>

            <!-- 3. SAHNE LİSTESİ VE SAHNE BAZLI KONTROL / DÜZENLEME -->
            <div *ngIf="masterScriptScenes().length === 0" class="p-8 rounded-xl bg-dark-950 border border-slate-800 text-center space-y-3">
              <p class="text-xs text-slate-400">Bu projede henüz kayıtlı bir Master Script (Kurgu Senaryosu) bulunmuyor.</p>
              <button
                type="button"
                (click)="applyAutoDirectorCompose()"
                class="px-4 py-2 rounded-xl bg-brand-cyan text-slate-950 font-extrabold text-xs cursor-pointer">
                ✨ Şimdi Otomatik Kurgu Senaryosu Üret ve Uygula
              </button>
            </div>

            <div *ngIf="masterScriptScenes().length > 0" class="space-y-3">
              <div *ngFor="let sc of masterScriptScenes()" class="p-4 rounded-xl bg-dark-950/80 border border-slate-800 hover:border-slate-700 space-y-2.5 transition-all">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      (click)="seekToScenarioScene(sc.start_sec)"
                      class="px-2.5 py-0.5 rounded-md bg-brand-cyan/15 hover:bg-brand-cyan text-brand-cyan hover:text-slate-950 text-xs font-extrabold border border-brand-cyan/30 transition-colors cursor-pointer"
                      title="Videoda bu sahnenin başına git">
                      ▶ Sahne #{{ sc.scene_id }} ({{ sc.start_sec.toFixed(1) }}s - {{ sc.end_sec.toFixed(1) }}s | TL: {{ formatSecondsToMmSs(getVisTimeFromRawTime(sc.start_sec)) }})
                    </button>
                    <span class="text-xs font-bold text-white">{{ sc.title_tr }}</span>
                    <span class="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                      {{ (sc.end_sec - sc.start_sec).toFixed(0) }}sn
                    </span>
                  </div>

                  <div class="flex items-center gap-2">
                    <ng-container *ngIf="getSceneComplianceStatus(sc) as st">
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold border"
                        [ngClass]="st.ok ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'">
                        {{ st.label }}
                      </span>
                    </ng-container>
                    <button
                      type="button"
                      [disabled]="isScenarioBusy()"
                      (click)="quickEnrichSingleScene(sc.scene_id)"
                      class="px-2 py-0.5 rounded bg-purple-500/20 hover:bg-purple-500 text-purple-300 hover:text-slate-950 border border-purple-500/30 text-[10px] font-bold transition-colors cursor-pointer"
                      title="Bu sahnenin konuşma metninden otomatik kavramsal başlıklar çıkar ve zenginleştir">
                      ✨ Sahneyi Zenginleştir
                    </button>
                  </div>
                </div>

                <!-- Sahne Konuşma Metni -->
                <p class="text-[11px] text-slate-300 italic leading-relaxed bg-dark-900/70 p-2.5 rounded-lg border border-slate-800/80">
                  "{{ sc.transcript_text }}"
                </p>

                <!-- Sahnedeki Planlanan Öğeler -->
                <div class="flex flex-wrap gap-2 pt-1" *ngIf="sc.items?.length; else noItemsInSceneTpl">
                  <div *ngFor="let it of sc.items"
                    class="px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-2 transition-all"
                    [ngClass]="isScenarioItemActiveInTimeline(it) ? 'bg-dark-900 border-slate-700/90' : 'bg-rose-950/30 border-rose-500/50'">
                    <span [title]="isScenarioItemActiveInTimeline(it) ? 'Timeline üzerinde aktif' : 'Timeline üzerinde eksik — Tekrar Uygula ile eklenir'">
                      {{ isScenarioItemActiveInTimeline(it) ? '✅' : '❌' }}
                    </span>
                    <span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {{ it.action_type }}
                    </span>
                    <span class="font-bold text-white cursor-pointer hover:text-brand-cyan" (click)="seekToScenarioScene(it.start_sec)">
                      {{ it.text_primary }}
                    </span>
                    <span class="text-[10px] text-slate-400 font-mono">{{ it.start_sec.toFixed(1) }}s-{{ it.end_sec.toFixed(1) }}s</span>
                    <button
                      type="button"
                      [disabled]="isScenarioBusy()"
                      (click)="quickRemoveScenarioItem(sc.scene_id, it.text_primary)"
                      class="ml-1 text-slate-500 hover:text-rose-400 text-[11px] font-bold cursor-pointer"
                      title="Bu öğeyi senaryodan ve editten kaldır">
                      ✕
                    </button>
                  </div>
                </div>
                <ng-template #noItemsInSceneTpl>
                  <div class="p-2 rounded-lg bg-amber-950/20 border border-amber-500/30 flex items-center justify-between">
                    <span class="text-[11px] text-amber-300">⚠️ Bu sahnede henüz planlanmış bir yazı/görsel öğesi yok.</span>
                    <button
                      type="button"
                      (click)="quickEnrichSingleScene(sc.scene_id)"
                      class="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-bold text-[10px] cursor-pointer">
                      ✨ Otomatik Doldur
                    </button>
                  </div>
                </ng-template>

                <!-- Sahneye Hızlı Başlık Ekleme Satırı -->
                <div class="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    [ngModel]="sceneQuickAddMap[sc.scene_id] || ''"
                    (ngModelChange)="sceneQuickAddMap[sc.scene_id] = $event"
                    (keydown.enter)="quickAddScenarioItem(sc.scene_id)"
                    placeholder="Sahne #{{ sc.scene_id }} için yeni başlık ekle (Örn: HUKUK-U İBAD)..."
                    class="flex-1 px-2.5 py-1 rounded-lg bg-dark-900 border border-slate-800 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:border-brand-cyan" />
                  <button
                    type="button"
                    [disabled]="isScenarioBusy() || !(sceneQuickAddMap[sc.scene_id]?.trim())"
                    (click)="quickAddScenarioItem(sc.scene_id)"
                    class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-brand-cyan text-slate-200 hover:text-slate-950 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-40">
                    + Sahneye Ekle
                  </button>
                </div>
              </div>
            </div>

          </div>

          <!-- Modal Alt Çubuk -->
          <div class="px-6 py-3.5 border-t border-slate-800 bg-dark-950/90 flex items-center justify-between">
            <span class="text-[11px] text-slate-400">
              İpucu: Senaryoda yaptığınız her değişiklik kaydedilir; <strong>"Senaryoyu Tekrar Uygula & Editi Yenile"</strong> ile timeline anında senkronize edilir.
            </span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="showScenarioModal.set(false)"
                class="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer">
                Kapat
              </button>
              <button
                type="button"
                [disabled]="isScenarioBusy()"
                (click)="reapplyScenarioAndRefreshEdit()"
                class="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer shadow">
                🔄 Senaryoyu Tekrar Uygula & Editi Yenile
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- SAHNE GEÇİŞ EFEKTLERİ (FFMPEG XFADE TRANSITIONS) MODALI -->
      <div 
        *ngIf="showTransitionModal()" 
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
        (click)="showTransitionModal.set(false)">
        <div 
          class="bg-dark-900 border border-brand-cyan/40 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col"
          (click)="$event.stopPropagation()">
          
          <div class="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-dark-950/80">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-lg bg-brand-cyan/20 text-brand-cyan flex items-center justify-center text-lg border border-brand-cyan/30">
                ⚡
              </span>
              <div>
                <h3 class="text-sm font-bold text-white">Sahne Geçiş Efektleri (CapCut & Premiere Transitions)</h3>
                <p class="text-[11px] text-slate-400">
                  Kesim Noktası: <strong class="text-brand-cyan font-mono">{{ activeTransitionBoundary()?.boundaryTime?.toFixed(2) }}sn</strong> • FFmpeg xfade + acrossfade
                </p>
              </div>
            </div>
            <button type="button" (click)="showTransitionModal.set(false)" class="w-7 h-7 rounded-lg bg-dark-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-sm cursor-pointer">✕</button>
          </div>

          <div class="p-5 space-y-3.5 max-h-[72vh] overflow-y-auto">
            <!-- CapCut Geçiş Arama Çubuğu (Screenshot 3a & 3b) -->
            <div class="flex gap-1.5">
              <input
                type="text"
                [ngModel]="transitionSearchQuery()"
                (ngModelChange)="transitionSearchQuery.set($event)"
                placeholder="🔍 67 geçiş efektinde ara (sol, güneş flaşı, geçmişe dönüş, morf, 3d, bulut)..."
                class="flex-1 bg-dark-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-cyan outline-none" />
              <button
                *ngIf="transitionSearchQuery()"
                type="button"
                (click)="transitionSearchQuery.set('')"
                class="px-2.5 py-1 bg-dark-800 text-slate-400 hover:text-white rounded-xl text-xs cursor-pointer">
                ✕
              </button>
            </div>

            <!-- Kategori Filtresi (67 CapCut + GL Transitions + FFmpeg xfade Geçiş Efekti) -->
            <div class="flex items-center gap-1.5 overflow-x-auto pb-1 text-[10px] no-scrollbar">
              <button type="button" (click)="selectedTransitionCategory.set('all')" [ngClass]="selectedTransitionCategory() === 'all' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">Tümü ({{ studio.transitionLibrary.length }})</button>
              <button type="button" (click)="selectedTransitionCategory.set('trend')" [ngClass]="selectedTransitionCategory() === 'trend' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">🔥 Trend</button>
              <button type="button" (click)="selectedTransitionCategory.set('slide')" [ngClass]="selectedTransitionCategory() === 'slide' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">🎥 Kamera & Slayt</button>
              <button type="button" (click)="selectedTransitionCategory.set('light')" [ngClass]="selectedTransitionCategory() === 'light' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">☀️ Işık & Flaş</button>
              <button type="button" (click)="selectedTransitionCategory.set('blur')" [ngClass]="selectedTransitionCategory() === 'blur' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">🌫️ Bulanıklık</button>
              <button type="button" (click)="selectedTransitionCategory.set('zoom')" [ngClass]="selectedTransitionCategory() === 'zoom' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">🚀 Zoom & Morf</button>
              <button type="button" (click)="selectedTransitionCategory.set('3d')" [ngClass]="selectedTransitionCategory() === '3d' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">🧊 3D & Shader</button>
              <button type="button" (click)="selectedTransitionCategory.set('glitch')" [ngClass]="selectedTransitionCategory() === 'glitch' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">⚡ Glitch & Dijital</button>
              <button type="button" (click)="selectedTransitionCategory.set('shape')" [ngClass]="selectedTransitionCategory() === 'shape' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">⭕ Maske & Perde</button>
              <button type="button" (click)="selectedTransitionCategory.set('basic')" [ngClass]="selectedTransitionCategory() === 'basic' ? 'bg-brand-cyan text-slate-950 font-bold' : 'bg-dark-950 text-slate-400 hover:text-white'" class="px-2.5 py-1 rounded-full border border-slate-700 whitespace-nowrap cursor-pointer">✨ Temel</button>
            </div>

            <!-- Canlı Geometrik Geçiş Önizleme Sahnesi (Mini-Preview Stage) -->
            <div class="p-3 rounded-xl bg-dark-950 border border-slate-800 flex items-center gap-3.5">
              <div class="relative w-36 h-20 rounded-lg overflow-hidden border border-slate-700 shrink-0 bg-slate-900 select-none">
                <!-- Sahne A (Arka Plan) -->
                <div class="absolute inset-0 bg-gradient-to-br from-indigo-900 via-slate-900 to-emerald-900 flex items-center justify-center text-[10px] font-black text-slate-300 tracking-wider">
                  SAHNE A
                </div>
                <!-- Sahne B (Seçilen Geçiş Efektinin Canlı Geometrisi ile Gelen Sahne) -->
                <div
                  class="absolute inset-0 bg-gradient-to-br from-brand-cyan via-sky-600 to-amber-500 flex items-center justify-center text-[10px] font-black text-slate-950 tracking-wider shadow-inner"
                  [ngStyle]="getModalTransitionPreviewStyle(selectedTransitionType())">
                  SAHNE B
                </div>
              </div>
              <div class="flex-1 min-w-0 space-y-1">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/30 text-[10px] font-mono font-bold">
                    {{ selectedTransitionType() }}
                  </span>
                  <span class="text-xs font-bold text-white truncate">
                    {{ getTransitionMeta(selectedTransitionType())?.name || selectedTransitionType() }}
                  </span>
                </div>
                <p class="text-[11px] text-slate-400 leading-snug">
                  {{ getTransitionMeta(selectedTransitionType())?.description || 'FFmpeg xfade + acrossfade profesyonel sahne geçişi.' }}
                </p>
                <p class="text-[9px] text-emerald-400 font-semibold">
                  ✓ Hem canlı önizleme monitöründe hem de FFmpeg MP4 çıktısında birebir uygulanır.
                </p>
              </div>
            </div>

            <!-- 45 Geçiş Efekti Kartları -->
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              <button
                *ngFor="let tr of filteredTransitions()"
                type="button"
                (click)="onSelectTransitionTypeInModal(tr.type)"
                [ngClass]="selectedTransitionType() === tr.type ? 'border-brand-cyan bg-brand-cyan/15 ring-1 ring-brand-cyan text-white' : 'border-slate-800 bg-dark-950/70 hover:border-slate-700 text-slate-300'"
                class="p-2.5 rounded-xl border text-left flex items-start gap-2 transition-all cursor-pointer">
                <span class="text-lg shrink-0">{{ tr.icon }}</span>
                <div class="min-w-0">
                  <div class="text-xs font-bold truncate">{{ tr.name }}</div>
                  <div class="text-[9px] text-slate-400 line-clamp-1">{{ tr.description }}</div>
                </div>
              </button>
            </div>

            <!-- Geçiş Süresi -->
            <div class="p-3 rounded-xl bg-dark-950/70 border border-slate-800 space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold text-slate-200">⏱ Geçiş Süresi (Duration)</span>
                <span class="font-mono text-brand-cyan font-bold">{{ selectedTransitionDuration().toFixed(2) }} sn</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.5"
                step="0.05"
                [value]="selectedTransitionDuration()"
                (input)="selectedTransitionDuration.set($any($event.target).valueAsNumber)"
                class="w-full accent-brand-cyan cursor-pointer" />
            </div>
          </div>

          <div class="px-6 py-3.5 border-t border-slate-800 bg-dark-950/80 flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <button
                *ngIf="activeTransitionBoundary()?.existing"
                type="button"
                (click)="removeCurrentTransition()"
                class="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-semibold cursor-pointer">
                🗑 Geçişi Kaldır
              </button>
              <button
                type="button"
                (click)="applyTransitionToAllCuts()"
                class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold cursor-pointer">
                ⚡ Tüm Kesimlere Uygula
              </button>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" (click)="showTransitionModal.set(false)" class="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer">
                Kapat
              </button>
              <button type="button" (click)="saveCurrentTransition()" class="px-5 py-1.5 rounded-lg bg-brand-cyan hover:bg-cyan-400 text-slate-950 text-xs font-bold shadow-glow-sm cursor-pointer">
                ✓ Bu Kesime Uygula
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Kopyala / Yapıştır Bildirimi (Floating Toast Notification) -->
      <div 
        *ngIf="editorToast() as toast"
        class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-dark-900/95 text-slate-100 border border-brand-cyan/40 rounded-full shadow-2xl backdrop-blur-xl flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 pointer-events-none">
        <span class="text-base">{{ toast.icon || '📋' }}</span>
        <span>{{ toast.message }}</span>
      </div>

      <!-- YouTube Yayın Paketi Stüdyosu Modalı (Aşama 1: Açıklama & Bölümler + Aşama 2: 8 Katmanlı Kapak Stüdyosu) -->
      <app-youtube-package-modal
        [isOpen]="showYoutubePackageModal()"
        [projectId]="projectId"
        [projectTitle]="project()?.ad || ''"
        [initialTab]="youtubePackageInitialTab()"
        [selectedVideoTitle]="preRenderVideoTitle()"
        [canSeekInEditor]="true"
        [currentEditorTime]="currentTime()"
        [videoDuration]="edl()?.duration || 1200"
        (closed)="showYoutubePackageModal.set(false)"
        (seekToSourceTime)="seekToTranscript($event)">
      </app-youtube-package-modal>

      <!-- Video Editör İçi Gelişmiş Photoshop / AI Görsel Üretim Stüdyosu Modalı -->
      <div
        *ngIf="showPhotoStudioModal()"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4"
        (click)="showPhotoStudioModal.set(false)">
        <div
          class="bg-[#0b0e14] border border-slate-700/90 rounded-2xl w-full max-w-7xl shadow-2xl overflow-hidden flex flex-col h-[92vh]"
          (click)="$event.stopPropagation()">
          <div class="px-5 py-2.5 border-b border-slate-800 flex items-center justify-between bg-[#111622] shrink-0">
            <div class="flex items-center gap-2">
              <span class="text-lg">🎨</span>
              <span class="text-sm font-extrabold text-white">Editör İçi AI Görsel &amp; Foto Stüdyosu</span>
              <span class="text-[10px] text-slate-400">Ürettiğiniz veya düzenlediğiniz görseli tek tıkla videonun o anına katman olarak ekleyin</span>
            </div>
            <button type="button" (click)="showPhotoStudioModal.set(false)" class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer">✕</button>
          </div>
          <div class="flex-1 min-h-0 overflow-hidden">
            <app-cover-studio
              mode="video_overlay"
              [projectId]="projectId"
              [projectTitle]="project()?.ad || ''"
              [currentEditorTime]="currentTime()"
              [videoDuration]="edl()?.duration || 1200"
              (insertToVideo)="onInsertStudioImageToTimeline($event)">
            </app-cover-studio>
          </div>
        </div>
      </div>

      <!-- Render Öncesi Video İsmi Belirleme & AI Kapak Öneri Modu Modalı -->
      <div
        *ngIf="showPreRenderModal()"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
        (click)="showPreRenderModal.set(false)">
        <div
          class="bg-dark-900 border border-slate-700/90 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          (click)="$event.stopPropagation()">
          <div class="px-6 py-4 border-b border-slate-800 bg-dark-950/90 flex items-center justify-between">
            <div>
              <h3 class="text-base font-extrabold text-white flex items-center gap-2">
                <span>🚀</span>
                <span>Render Öncesi Video Başlığı &amp; AI Kapak Öneri Modu</span>
              </h3>
              <p class="text-[11px] text-slate-400 mt-0.5">
                Videonun adını/seri rozetini belirleyin veya AI'ın videoyu inceleyip ilgi çekici başlık &amp; kapak önermesini isteyin.
              </p>
            </div>
            <button type="button" (click)="showPreRenderModal.set(false)" class="text-slate-400 hover:text-white cursor-pointer">✕</button>
          </div>

          <div class="p-6 overflow-y-auto space-y-4">
            <div>
              <label class="block text-xs font-bold text-slate-200 mb-1.5">Video İsmi / Kapak Seri Yazısı</label>
              <div class="flex gap-2">
                <input
                  type="text"
                  [ngModel]="preRenderVideoTitle()"
                  (ngModelChange)="preRenderVideoTitle.set($event)"
                  placeholder="Örn: Özgür İrade #3"
                  class="flex-1 px-3.5 py-2 rounded-xl bg-dark-950 border border-slate-700 text-sm text-white font-semibold focus:border-brand-cyan focus:outline-none" />
                <button
                  type="button"
                  [disabled]="preRenderAiLoading()"
                  (click)="runPreRenderAiSuggestions()"
                  class="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs cursor-pointer disabled:opacity-50 shrink-0 flex items-center gap-1.5">
                  <span *ngIf="!preRenderAiLoading()">🧠</span>
                  <span *ngIf="preRenderAiLoading()" class="animate-spin">⏳</span>
                  <span>{{ preRenderAiLoading() ? 'Video İnceleniyor...' : 'AI Öneri Modu (Videoyu İncele)' }}</span>
                </button>
              </div>
            </div>

            <!-- AI Öneri Listesi -->
            <div *ngIf="preRenderSuggestions().length > 0" class="space-y-2">
              <div class="text-[11px] font-bold text-purple-300">Videonuza Özel İlgi Çekici Başlık &amp; Kapak Önerileri (Seçmek için tıklayın):</div>
              <div class="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
                <div
                  *ngFor="let sug of preRenderSuggestions(); let idx = index"
                  (click)="selectPreRenderSuggestion(sug, idx)"
                  [ngClass]="selectedPreRenderIdx() === idx ? 'border-brand-cyan bg-brand-cyan/10' : 'border-slate-800 bg-dark-950/90 hover:border-purple-400/60'"
                  class="p-3 rounded-xl border cursor-pointer transition-all space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span *ngIf="sug.angleTag" class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-bold">{{ sug.angleTag }}</span>
                    <span class="text-[10px] font-bold text-brand-cyan">{{ selectedPreRenderIdx() === idx ? '✓ Seçildi' : 'Seç' }}</span>
                  </div>
                  <div class="text-xs font-bold text-white">{{ sug.videoTitle || sug.middleYellowLine }}</div>
                  <div class="flex flex-wrap items-center gap-2 text-[10px] font-black">
                    <span class="text-white">{{ sug.topWhiteLine }}</span>
                    <span class="text-amber-300">{{ sug.middleYellowLine.replace('\n', ' ') }}</span>
                    <span class="px-2 py-0.5 rounded bg-white text-[#B91C1C]">{{ sug.bottomRedBadge }}</span>
                  </div>
                  <p *ngIf="sug.visualRationale" class="text-[10px] text-slate-400">{{ sug.visualRationale }}</p>
                </div>
              </div>
            </div>

            <label class="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <input type="checkbox" [ngModel]="preRenderApplyToCover()" (ngModelChange)="preRenderApplyToCover.set(!!$event)" class="rounded accent-cyan-400" />
              <span>Belirlenen başlık ve kapak yazısını projenin kapak tasarımına otomatik kaydet</span>
            </label>
          </div>

          <div class="px-6 py-4 border-t border-slate-800 bg-dark-950/80 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              (click)="openCoverFromPreRender()"
              class="px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/35 text-purple-200 border border-purple-500/40 text-xs font-bold cursor-pointer">
              🎨 Kapak Stüdyosunda Aç
            </button>
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="showPreRenderModal.set(false)"
                class="px-4 py-2 rounded-xl bg-dark-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer">
                İptal
              </button>
              <button
                type="button"
                [disabled]="rendering()"
                (click)="confirmPreRenderAndExport()"
                class="px-5 py-2 rounded-xl bg-gradient-to-r from-brand-blue via-brand-indigo to-brand-purple hover:from-blue-500 hover:to-purple-500 text-white font-extrabold text-xs shadow-glow-sm cursor-pointer disabled:opacity-50">
                {{ rendering() ? 'Kuyruğa Alınıyor...' : '🚀 Nihai Videoyu Render Et' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Eski Renderlar (Render Geçmişi) Modalı -->
      <div
        *ngIf="showRenderHistoryModal()"
        class="fixed inset-0 z-[96] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        (click)="showRenderHistoryModal.set(false)">
        <div
          class="w-full max-w-2xl bg-[#0e121b] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
          (click)="$event.stopPropagation()">
          <div class="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-brand-cyan/10 via-blue-500/10 to-purple-500/10">
            <div>
              <h3 class="text-base font-extrabold text-white flex items-center gap-2">
                <span>🎬 Geçmiş Render Çıktıları</span>
                <span class="text-[10px] px-2 py-0.5 rounded-full bg-brand-cyan/20 text-brand-cyan font-mono">{{ renderHistory().length }} kayıt</span>
              </h3>
              <p class="text-[11px] text-slate-400">Yeniden render başlatmadan önceki tamamlanmış videoları açabilir veya indirebilirsiniz.</p>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                [disabled]="loadingRenderHistory()"
                (click)="loadRenderHistory()"
                class="px-2.5 py-1 rounded-lg bg-dark-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer disabled:opacity-50">
                {{ loadingRenderHistory() ? '⏳' : '↻ Yenile' }}
              </button>
              <button type="button" (click)="showRenderHistoryModal.set(false)" class="text-slate-400 hover:text-white cursor-pointer px-1">✕</button>
            </div>
          </div>

          <div class="p-5 overflow-y-auto space-y-2.5">
            <div *ngIf="loadingRenderHistory() && renderHistory().length === 0" class="py-10 text-center text-xs text-slate-400">
              Render geçmişi yükleniyor...
            </div>

            <div *ngIf="!loadingRenderHistory() && renderHistory().length === 0" class="py-10 text-center space-y-2">
              <div class="text-3xl">🎞️</div>
              <p class="text-xs font-bold text-slate-300">Bu proje için henüz alınmış bir render bulunmuyor.</p>
              <p class="text-[11px] text-slate-500">Sağ üstteki "Nihai Videoyu Render Et" butonuyla ilk çıktınızı alabilirsiniz.</p>
            </div>

            <div
              *ngFor="let job of renderHistory(); let i = index"
              class="p-3.5 rounded-xl bg-dark-950/90 border border-slate-800 hover:border-slate-700 flex flex-wrap items-center justify-between gap-3 transition-all">
              <div class="space-y-1 min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-xs font-extrabold text-white">#{{ renderHistory().length - i }}</span>
                  <span
                    [ngClass]="{
                      'bg-emerald-500/20 text-emerald-300 border-emerald-500/40': job.durum === RenderDurumuEnum.Tamamlandi,
                      'bg-amber-500/20 text-amber-300 border-amber-500/40': job.durum === RenderDurumuEnum.RenderEdiliyor || job.durum === RenderDurumuEnum.Kuyrukta,
                      'bg-rose-500/20 text-rose-300 border-rose-500/40': job.durum === RenderDurumuEnum.Hata
                    }"
                    class="px-2 py-0.5 rounded-md border text-[10px] font-bold">
                    {{ job.durum === RenderDurumuEnum.Tamamlandi ? '✅ Tamamlandı' : (job.durum === RenderDurumuEnum.Hata ? '❌ Hata' : '⏳ ' + job.durum + (job.yuzde ? ' %' + job.yuzde : '')) }}
                  </span>
                  <span class="text-[11px] text-slate-300 font-medium">{{ formatRenderDate(job.baslangicZamani) }}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-dark-800 text-slate-400 font-mono">{{ formatRenderDuration(job) }}</span>
                </div>
                <div class="text-[10px] text-slate-500 font-mono truncate">Job ID: {{ job.renderJobId }}</div>
                <div *ngIf="job.hataMesaji" class="text-[10px] text-rose-400 truncate max-w-md">{{ job.hataMesaji }}</div>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  (click)="openRenderJobResult(job.renderJobId)"
                  class="px-3 py-1.5 rounded-lg bg-brand-cyan/20 hover:bg-brand-cyan/30 text-brand-cyan border border-brand-cyan/40 text-[11px] font-bold cursor-pointer">
                  👁️ Sonucu &amp; Stüdyoyu Aç
                </button>
                <button
                  *ngIf="job.durum === RenderDurumuEnum.Tamamlandi"
                  type="button"
                  (click)="downloadRenderJob(job.renderJobId)"
                  class="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold cursor-pointer">
                  ⬇️ İndir
                </button>
              </div>
            </div>
          </div>

          <div class="px-6 py-3 border-t border-slate-800 bg-dark-950/80 flex justify-end">
            <button
              type="button"
              (click)="showRenderHistoryModal.set(false)"
              class="px-4 py-1.5 rounded-xl bg-dark-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer">
              Kapat
            </button>
          </div>
        </div>
      </div>

      <!-- Global Ayarlar Modalı (Üst NLE Barından Açılır) -->
      <app-settings-modal></app-settings-modal>
    </main>
  `,
  styles: [`
    @keyframes loopPulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.08); }
    }
    @keyframes loopFloat {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-8px); }
    }
    @keyframes loopWiggle {
      0%, 100% { transform: rotate(-3deg); }
      50% { transform: rotate(3deg); }
    }
    @keyframes loopShake {
      0%, 100% { transform: translate(0, 0); }
      25% { transform: translate(-3px, 2px); }
      50% { transform: translate(3px, -2px); }
      75% { transform: translate(-2px, -2px); }
    }
    @keyframes loopNeonFlicker {
      0%, 19%, 21%, 23%, 25%, 54%, 56%, 100% { opacity: 1; }
      20%, 24%, 55% { opacity: 0.45; }
    }
    @keyframes loopPendulum {
      0%, 100% { transform: rotate(-6deg); transform-origin: top center; }
      50% { transform: rotate(6deg); transform-origin: top center; }
    }
    .anim-loop-pulse { animation: loopPulse 1.2s ease-in-out infinite; }
    .anim-loop-float { animation: loopFloat 2.0s ease-in-out infinite; }
    .anim-loop-wiggle { animation: loopWiggle 0.8s ease-in-out infinite; }
    .anim-loop-shake { animation: loopShake 0.35s linear infinite; }
    .anim-loop-neon { animation: loopNeonFlicker 2.2s infinite; }
    .anim-loop-pendulum { animation: loopPendulum 1.6s ease-in-out infinite; }
  `]
})
export class EditorComponent implements OnInit, OnDestroy {
  readonly Math = Math;
  readonly showYoutubePackageModal = signal(false);
  readonly youtubePackageInitialTab = signal<'description' | 'cover'>('description');
  readonly showPhotoStudioModal = signal(false);
  readonly showPreRenderModal = signal(false);
  readonly showRenderHistoryModal = signal(false);
  readonly loadingRenderHistory = signal(false);
  readonly renderHistory = signal<RenderStatusDto[]>([]);
  readonly preRenderVideoTitle = signal('');
  readonly preRenderAiLoading = signal(false);
  readonly preRenderSuggestions = signal<CoverHeadlineSuggestion[]>([]);
  readonly selectedPreRenderIdx = signal<number | null>(null);
  readonly preRenderApplyToCover = signal(true);
  isScrubbing = false;
  private wasDragging = false;
  private scrubSeekPending = false;
  private scrubTargetTime: number | null = null;
  private wasPlayingBeforeScrub = false;
  private scrubMoveLogCounter = 0;

  handleScrubMouseMove(clientX: number): void {
    if (!this.isScrubbing) return;
    this.wasDragging = true;

    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      const track = this.timelineTrackRef?.nativeElement;
      if (track) {
        const rect = track.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        this.seekToSequenceTime(pct * this.activeTimelineDuration());
        return;
      }
    }

    const targetTime = this.getTimeAtClientX(clientX);
    this.currentTime.set(targetTime);

    if (this.scrubMoveLogCounter++ % 5 === 0) {
      console.log(`%c[SCRUB:MOVE] clientX=${clientX} -> targetTime=${targetTime.toFixed(2)}s | playheadPos=${this.getPlayheadPosition().toFixed(1)}% | videoSeeking=${this.videoRef?.nativeElement?.seeking}`, 'color: #38bdf8;');
    }

    // Throttled video preview: requestAnimationFrame & fastSeek ile donma yapmayan akıcı önizleme
    this.scrubTargetTime = targetTime;
    if (!this.scrubSeekPending) {
      this.scrubSeekPending = true;
      requestAnimationFrame(() => {
        this.scrubSeekPending = false;
        const v = this.videoRef?.nativeElement;
        if (v && this.scrubTargetTime !== null && !v.seeking) {
          try {
            const videoEl = v as any;
            if (typeof videoEl.fastSeek === 'function') {
              videoEl.fastSeek(this.scrubTargetTime);
            } else {
              videoEl.currentTime = this.scrubTargetTime;
            }
          } catch (err) {
            console.error('[SCRUB:PREVIEW_ERROR]', err);
          }
        }
      });
    }
  }

  handleScrubMouseUp(): void {
    if (this.isScrubbing) {
      console.log(`%c[SCRUB:MOUSE_UP] Bırakıldı! wasDragging=${this.wasDragging}, currentTime=${this.currentTime().toFixed(2)}s`, 'color: #10b981; font-weight: bold;');
      this.isScrubbing = false;
      this.scrubTargetTime = null;
      const v = this.videoRef?.nativeElement;
      if (v) {
        try {
          v.currentTime = this.currentTime();
          if (this.wasPlayingBeforeScrub) {
            v.play().catch(e => console.warn('[SCRUB:RESUME_ERROR]', e));
            this.wasPlayingBeforeScrub = false;
          }
        } catch (err) {
          console.error('[SCRUB:MOUSE_UP_ERROR]', err);
        }
      }
    }
  }

  onPlayheadPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    if (target && typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch (e) {
        console.warn('[SCRUB:POINTER_CAPTURE_FAIL]', e);
      }
    }
    console.log(`%c[SCRUB:PLAYHEAD_POINTER_DOWN] Beyaz iğne tutuldu (PointerCapture)! clientX=${event.clientX}, currentTime=${this.currentTime().toFixed(2)}s`, 'color: #f59e0b; font-weight: bold;');
    this.startScrubbing(event.clientX);
  }

  onPlayheadPointerMove(event: PointerEvent): void {
    if (!this.isScrubbing) return;
    event.preventDefault();
    this.handleScrubMouseMove(event.clientX);
  }

  onPlayheadPointerUp(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement;
    if (target && typeof target.releasePointerCapture === 'function') {
      try {
        if (target.hasPointerCapture(event.pointerId)) {
          target.releasePointerCapture(event.pointerId);
        }
      } catch (e) {
        // ignore
      }
    }
    this.handleScrubMouseUp();
  }

  onPlayheadDragStart(event: MouseEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    console.log(`%c[SCRUB:PLAYHEAD_DOWN] Beyaz iğne tutuldu! clientX=${event.clientX}, currentTime=${this.currentTime().toFixed(2)}s`, 'color: #f59e0b; font-weight: bold;');
    this.startScrubbing(event.clientX);
  }

  onRulerMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    console.log(`%c[SCRUB:RULER_DOWN] Zaman Cetveli tıklandı! clientX=${event.clientX}`, 'color: #f59e0b; font-weight: bold;');
    this.startScrubbing(event.clientX);
  }

  onTimelineTrackMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target && (
      target.closest('button') ||
      target.closest('input') ||
      target.closest('.timeline-clip') ||
      target.closest('.overlay-item') ||
      target.closest('.sfx-clip') ||
      target.closest('.subtitle-segment') ||
      target.closest('#playhead')
    )) {
      return;
    }
    const track = this.timelineTrackRef?.nativeElement;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    this.isPendingMarquee = true;
    this.isMarqueeDragging = false;
    this.wasDragging = false;
    this.marqueeStartClientX = event.clientX;
    this.marqueeStartClientY = event.clientY;
    this.marqueeStartX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    this.marqueeStartY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    this.marqueeAdditive = event.shiftKey || event.ctrlKey || event.metaKey;
    this.marqueeBaseClips = this.marqueeAdditive ? [...this.selectedClipIds()] : [];
    this.marqueeBaseOverlays = this.marqueeAdditive ? [...this.selectedOverlayIds()] : [];
    this.marqueeBaseSfx = this.marqueeAdditive ? [...this.selectedSfxIds()] : [];
    this.marqueeBaseSubtitles = this.marqueeAdditive ? [...this.selectedSubtitleIds()] : [];
  }

  onClipMouseDown(event: MouseEvent, clipId: string): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    // Ctrl/Meta/Shift çoklu seçimi yalnızca (click) üzerinde işlenir; aksi halde Ctrl+Click iki kez tetiklenir!
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !this.selectedClipIds().includes(clipId)) {
      this.clearSubtitleSelection();
      this.selectedOverlayId.set(null);
      this.selectedOverlayIds.set([]);
      this.selectedSfxId.set(null);
      this.selectedSfxIds.set([]);
      this.selectedClipIds.set([clipId]);
    }
  }

  onSubtitleMouseDown(event: MouseEvent, seg: TranscriptSegment): void {
    if (event.button !== 0) return;
    this.onSubtitleDragStart(event, seg);
  }

  startScrubbing(clientX: number): void {
    this.isScrubbing = true;
    this.wasDragging = false;
    this.scrubMoveLogCounter = 0;
    this.recentlyPlayedTransitionSfxUntilMs.clear();
    const v = this.videoRef?.nativeElement;
    if (this.isHoldingTransition) {
      this.wasPlayingBeforeScrub = this.isPlaying();
      this.cancelTransitionHold();
      if (v && !v.paused) {
        v.pause();
      }
    } else if (v && !v.paused) {
      this.wasPlayingBeforeScrub = true;
      v.pause();
    } else {
      this.wasPlayingBeforeScrub = false;
    }
    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      const track = this.timelineTrackRef?.nativeElement;
      if (track) {
        const rect = track.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        this.seekToSequenceTime(pct * this.activeTimelineDuration());
        return;
      }
    }
    const targetTime = this.getTimeAtClientX(clientX);
    console.log(`%c[SCRUB:START] targetTime=${targetTime.toFixed(2)}s, totalDur=${this.totalDuration().toFixed(1)}s, visDur=${this.visibleDuration().toFixed(1)}s, ripple=${this.isAnyRippleActive()}`, 'color: #818cf8; font-weight: bold;');
    this.currentTime.set(targetTime);
    if (v && !v.seeking) {
      try {
        v.currentTime = targetTime;
      } catch (err) {
        console.error('[SCRUB:START_SEEK_ERROR]', err);
      }
    }
  }

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private projectService = inject(ProjectService);
  private videoService = inject(VideoService);
  private edlService = inject(EdlService);
  private chatService = inject(ChatService);
  private renderService = inject(RenderService);
  private assetService = inject(AssetService);
  private youtubeService = inject(YoutubePackageService);
  readonly signalr = inject(SignalrService);
  private diagnostics = inject(DiagnosticsService);
  readonly studio = inject(StudioEngineService);
  readonly studioEngine = this.studio;

  @ViewChild('videoPlayerA') videoPlayerARef?: ElementRef<HTMLVideoElement>;
  @ViewChild('videoPlayerB') videoPlayerBRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('extV1Player') extV1PlayerRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('contextMenuEl') contextMenuElRef?: ElementRef<HTMLDivElement>;
  readonly activeVideoSlot = signal<'A' | 'B'>('A');
  readonly activeSeqTime = signal<number>(0);
  private standbyPreseekTarget: number | null = null;
  private isSwappingVideoSlot = false;

  get videoRef(): ElementRef<HTMLVideoElement> | undefined {
    return this.activeVideoSlot() === 'B' ? this.videoPlayerBRef : this.videoPlayerARef;
  }

  private getStandbyVideoElement(): HTMLVideoElement | null {
    const standbyRef = this.activeVideoSlot() === 'B' ? this.videoPlayerARef : this.videoPlayerBRef;
    return standbyRef?.nativeElement ?? null;
  }
  @ViewChild('transitionSnapshotCanvas') transitionSnapshotCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('bgmAudioPlayer') bgmAudioRef?: ElementRef<HTMLAudioElement>;
  @ViewChild('chatMessagesContainer') chatContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('timelineTrack') timelineTrackRef!: ElementRef<HTMLDivElement>;
  @ViewChild('timelineScrollContainer') timelineScrollContainerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('leftTrackHeadersBody') leftTrackHeadersBodyRef?: ElementRef<HTMLDivElement>;
  @ViewChild('assetFileInput') assetFileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('panelMediaTpl') panelMediaTpl?: TemplateRef<any>;
  @ViewChild('panelSfxTpl') panelSfxTpl?: TemplateRef<any>;
  @ViewChild('panelAiTpl') panelAiTpl?: TemplateRef<any>;
  @ViewChild('panelTranscriptTpl') panelTranscriptTpl?: TemplateRef<any>;
  @ViewChild('panelLayersTpl') panelLayersTpl?: TemplateRef<any>;
  @ViewChild('panelInspectorTpl') panelInspectorTpl?: TemplateRef<any>;
  @ViewChild('panelColorTpl') panelColorTpl?: TemplateRef<any>;
  readonly hasTransitionSnapshot = signal<boolean>(false);

  readonly assets = signal<ProjectAssetDto[]>([]);
  readonly isUploadingAsset = signal<boolean>(false);
  readonly isDragOver = signal<boolean>(false);

  projectId = '';
  readonly project = signal<ProjectDetailDto | null>(null);
  readonly edl = signal<EdlContent | null>(null);
  readonly videoUrl = signal<string>('');
  readonly videoAspectRatio = signal<string>('16 / 9');
  readonly currentTime = signal<number>(0);
  readonly totalDuration = signal<number>(100);

  // Ses Dalga Formu (Web Audio API Waveform)
  readonly audioPeaks = signal<number[] | null>(null);
  readonly isWaveformLoading = signal<boolean>(false);

  // Oynatma Durumu
  readonly isPlaying = signal<boolean>(false);

  // Altyazı & Karaoke Stüdyosu (CapCut Stili B4)
  readonly showSubtitles = signal<boolean>(true);
  readonly subtitlePreset = signal<'tiktok_yellow' | 'cinematic_shadow' | 'opaque_banner' | 'neon_glow' | 'custom'>('tiktok_yellow');
  readonly subtitleFont = signal<string>('Montserrat, Inter, sans-serif');
  readonly subtitleFontSize = signal<number>(34);
  readonly subtitleColor = signal<string>('#FFFFFF');
  readonly subtitleHighlightColor = signal<string>('#FFD700');
  readonly subtitleStrokeColor = signal<string>('#000000');
  readonly subtitleStrokeWidth = signal<number>(3);
  readonly subtitleShadowColor = signal<string>('rgba(0, 0, 0, 0.8)');
  readonly subtitleShadowBlur = signal<number>(2);
  readonly subtitleBgColor = signal<string>('rgba(0, 0, 0, 0.7)');
  readonly subtitleBgPadding = signal<number>(10);
  readonly subtitleBorderRadius = signal<number>(8);
  readonly subtitleAllCaps = signal<boolean>(false);
  readonly subtitleLetterSpacing = signal<number>(0);
  readonly subtitlePositionY = signal<number>(85);

  // Arka Plan Müziği (BGM) & Auto-Ducking State (B5)
  readonly bgmUrl = signal<string>('');
  readonly bgmTitle = signal<string>('Arka Plan Müziği Yok');
  readonly bgmVolume = signal<number>(0.25);
  readonly bgmAutoDucking = signal<boolean>(true);
  readonly bgmDuckingAmount = signal<number>(0.15);
  readonly isBgmSelectorOpen = signal<boolean>(false);

  // Genel Ses Efektleri (Master SFX) Ses Seviyesi & Sessize Alma
  readonly sfxMasterVolume = signal<number>(0.3);
  readonly sfxMuted = signal<boolean>(false);

  // Profesyonel Stüdyo Sekme & Filtre Durumları (Faz 1-6 & Faz A-E)
  readonly textInspectorTab = signal<'style' | 'presets' | 'effects' | 'anim' | 'transform'>('style');
  readonly imageInspectorTab = signal<'ai' | 'adjust' | 'transform' | 'anim'>('ai');
  readonly selectedSfxCategory = signal<string>('all');
  readonly sfxSearchQuery = signal<string>('');
  readonly onlineSfxResults = signal<SfxLibraryItem[]>([]);
  readonly activePreviewSfx = signal<SfxLibraryItem | null>(null);
  private sfxSearchDebounce: any = null;
  readonly selectedStickerCategory = signal<string>('all');
  readonly selectedStickerSource = signal<'all' | 'giphy_stickers' | 'giphy_gifs' | 'noto_animated' | 'iconify'>('all');
  readonly stickerSearchQuery = signal<string>('');
  readonly onlineStickerResults = signal<StickerLibraryItem[]>([]);
  private stickerSearchDebounce: any = null;
  readonly selectedTransitionCategory = signal<string>('all');
  readonly transitionSearchQuery = signal<string>('');
  readonly textPresetSearchQuery = signal<string>('');
  readonly stockSearchQuery = signal<string>('');
  readonly onlineStockImages = signal<{ title: string; thumb: string; url: string; source?: string }[]>([]);
  private stockSearchDebounce: any = null;
  readonly onDemandAiLoading = signal<boolean>(false);
  readonly onDemandAiStatus = signal<string>('');
  private draggedClipId: string | null = null;
  readonly draggedClipIdSignal = signal<string | null>(null);
  readonly clipDropPreview = signal<{
    targetClipId: string;
    insertBefore: boolean;
    ghostLeftPercent: number;
    ghostWidthPercent: number;
    snapLinePercent: number;
    label: string;
  } | null>(null);
  readonly timelineGhostPreview = signal<{
    kind: 'overlay' | 'subtitle' | 'sfx';
    trackId?: number;
    leftPercent: number;
    widthPercent: number;
    label: string;
    timeLabel: string;
    snapped?: boolean;
  } | null>(null);
  readonly overlayOriginGhost = signal<{
    trackId: number;
    leftPercent: number;
    widthPercent: number;
    label: string;
  } | null>(null);
  readonly activeSnapLinePercent = signal<number | null>(null);
  readonly selectedSfxId = signal<string | null>(null);
  readonly selectedSfx = computed<EdlSfxClip | null>(() => {
    const id = this.selectedSfxId();
    if (!id) return null;
    return (this.activeEdl()?.sfxClips || []).find(s => s.id === id) || null;
  });
  sfxInspectorData: {
    id: string;
    name: string;
    presetId: string;
    volumePercent: number;
    start: number;
    seqStart: number;
    duration: number;
  } = { id: '', name: '', presetId: 'pop-bubble', volumePercent: 85, start: 0, seqStart: 0, duration: 1.0 };
  isDraggingSfx = false;
  isResizingSfx = false;
  sfxResizeEdge: 'left' | 'right' | null = null;
  dragSfxClipId: string | null = null;
  dragSfxOriginalStart = 0;
  dragSfxOriginalDuration = 1.0;
  readonly modalPreviewPhase = signal<number>(0);
  private modalPreviewTimer: any = null;
  customGifUrl = '';
  readonly isRemovingBgNow = signal<boolean>(false);
  readonly bgRemovalProcessing = this.isRemovingBgNow;
  readonly normalizeAudio = signal<boolean>(false);
  readonly smartPunchIn = signal<boolean>(false);
  readonly clipSpeedMap = signal<Record<string, number>>({});
  private triggeredSfxSet = new Set<string>();

  // Sahne Geçişleri (Transitions) Durumu (Faz 4 & Faz B)
  readonly showTransitionModal = signal<boolean>(false);
  readonly transitionModalOpen = this.showTransitionModal;
  readonly activeTransitionBoundary = signal<any | null>(null);
  readonly editingTransitionBoundaryTime = signal<number>(0);
  readonly selectedTransitionType = signal<string>('fade');
  readonly editingTransitionType = this.selectedTransitionType;
  readonly selectedTransitionDuration = signal<number>(0.45);
  readonly editingTransitionDuration = this.selectedTransitionDuration;

  readonly filteredTextPresets = computed<TextTemplatePreset[]>(() => {
    const q = this.textPresetSearchQuery().trim().toLowerCase();
    if (!q) return this.studio.textPresets;
    return this.studio.textPresets.filter(
      p => p.name.toLowerCase().includes(q) || p.badge.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
    );
  });

  readonly filteredTransitions = computed<TransitionLibraryItem[]>(() => {
    const cat = this.selectedTransitionCategory();
    const q = this.transitionSearchQuery().trim().toLowerCase();
    let list = this.studio.transitionLibrary;
    if (cat !== 'all') {
      list = list.filter(item => item.category === cat);
    }
    if (q) {
      list = list.filter(
        item =>
          item.name.toLowerCase().includes(q) ||
          item.type.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q)
      );
    }
    return list;
  });

  readonly filteredSfxLibrary = computed<SfxLibraryItem[]>(() => {
    const cat = this.selectedSfxCategory();
    const q = this.sfxSearchQuery().trim().toLowerCase();
    let localList = this.studio.sfxLibrary;
    if (cat !== 'all') {
      localList = localList.filter(item => item.category === cat);
    }
    if (q) {
      localList = localList.filter(
        item =>
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
      );
    }
    const online = this.onlineSfxResults();
    if (q.length >= 2 && online.length > 0) {
      return [...localList, ...online];
    }
    return localList;
  });

  readonly filteredStickers = computed<StickerLibraryItem[]>(() => {
    const online = this.onlineStickerResults();
    const q = this.stickerSearchQuery().trim().toLowerCase();
    if (q.length >= 2 && online.length > 0) {
      return online;
    }
    const cat = this.selectedStickerCategory();
    let list = this.studio.stickerLibrary;
    if (cat === 'animated') {
      list = list.filter(item => item.isAnimated || item.category === 'animated');
    } else if (cat !== 'all') {
      list = list.filter(item => item.category === cat);
    }
    if (q) {
      list = list.filter(item =>
        item.name.toLowerCase().includes(q) ||
        (item.tags || []).some(t => t.toLowerCase().includes(q))
      );
    }
    return list;
  });

  readonly sfxClips = computed<EdlSfxClip[]>(() => {
    const rawList = this.activeEdl()?.sfxClips || [];
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return rawList;
    }
    return rawList.filter(sfx => {
      const range = this.getVisibleRangeFromRawRange(Number(sfx.start) || 0, Number(sfx.duration) || 1.0);
      if (range.visible) return true;
      // Kullanıcının manuel eklediği veya seqStart değeri olan SFX'lerin asla kaybolmamasını sağla (görünürlük garantisi)
      if (sfx.id?.startsWith('sfx_') || typeof sfx.seqStart === 'number') {
        return true;
      }
      return false;
    });
  });

  readonly transitions = computed<EdlTransition[]>(() => {
    return this.activeEdl()?.transitions || [];
  });

  readonly pendingSuggestions = computed<SuggestionItem[]>(() => {
    return (this.activeEdl()?.suggestions || []).filter(s => s.status === 'pending' || !s.status);
  });

  readonly currentSubtitleSegment = computed<TranscriptSegment | null>(() => {
    const edl = this.activeEdl();
    const segments = edl?.transcript?.segments;
    if (!segments || segments.length === 0) return null;
    const t = this.currentTime();

    // Adım 4.1: Oynatma kafası aktif bir kesim bölgesindeyse (retake/sessizlik) altyazı gösterme
    const cuts = edl?.cuts;
    if (cuts && cuts.some(c => t >= c.start && t <= c.end)) {
      return null;
    }

    return segments.find(s => t >= s.start && t <= s.end) || null;
  });

  readonly vttTrackUrl = computed<string | null>(() => {
    const edl = this.activeEdl();
    const segments = edl?.transcript?.segments;
    if (!segments || segments.length === 0) return null;

    const cuts = edl?.cuts || [];

    let vttContent = 'WEBVTT\n\n';
    let trackIdx = 1;
    segments.forEach((seg) => {
      // Eğer segment tamamen bir kesimin içindeyse VTT parçasına ekleme
      const isCutOut = cuts.some(c => c.start <= seg.start && seg.end <= c.end);
      if (!isCutOut) {
        const start = this.formatVttTimestamp(seg.start);
        const end = this.formatVttTimestamp(seg.end);
        vttContent += `${trackIdx++}\n${start} --> ${end}\n${seg.text.trim()}\n\n`;
      }
    });

    const blob = new Blob([vttContent], { type: 'text/vtt' });
    return URL.createObjectURL(blob);
  });

  // Katman Kontrolleri (B7: Hide, Lock, Delete)
  readonly hiddenTracks = signal<Set<number>>(new Set());
  readonly lockedTracks = signal<Set<number>>(new Set());

  readonly activeOverlays = computed(() => {
    const overlays = this.activeEdl()?.overlays || [];
    const hidden = this.hiddenTracks();
    const playheadSeq = this.getPlayheadSeqTime();

    return overlays.filter(ov => {
      const trackId = Number(ov.trackId) || 1;
      if (hidden.has(trackId)) return false;
      if (!this.isOverlayVisibleInTimeline(ov)) return false;
      const dur = this.getOverlaySeqDuration(ov);
      const startSeq = this.getOverlaySeqStart(ov);
      return playheadSeq >= startSeq - 0.02 && playheadSeq <= (startSeq + dur + 0.02);
    });
  });

  readonly hasExternalV1Clips = computed(() =>
    this.activeVideoClips().some(vc => Boolean(vc.isExternal || vc.sourceUrl) && !vc.isCut)
  );

  readonly activeExternalV1Clip = computed(() => {
    const seqT = this.activeSeqTime();
    const t = this.currentTime();
    const useSeqClock = this.hasExternalV1Clips() || this.hasReorderedClips();
    const rippleActive = this.isAnyRippleActive() || useSeqClock;
    const playheadVis = useSeqClock ? seqT : (rippleActive ? this.getVisTimeFromRawTime(t) : t);
    const visClips = this.clips().filter(c => c.isVisibleClip && !c.isCut);
    const idx = this.activeOrderedClipIdx;
    if (useSeqClock && idx >= 0 && idx < visClips.length) {
      const candidate = visClips[idx];
      if ((candidate.isExternal || candidate.sourceUrl) && playheadVis >= candidate.visStart - 0.05 && playheadVis <= candidate.visEnd + 0.05) {
        return candidate;
      }
    }
    for (const c of visClips) {
      if (!c.isExternal && !c.sourceUrl) continue;
      if (rippleActive) {
        if (playheadVis >= c.visStart - 0.02 && playheadVis <= c.visEnd + 0.02) return c;
      } else {
        if (t >= c.start && t <= c.end) return c;
      }
    }
    return null;
  });

  // Sol Panel Aktif Sekmesi
  readonly activeTab = signal<'chat' | 'overlays' | 'inspector' | 'media' | 'sfx' | 'transcript'>('chat');
  readonly rendering = signal<boolean>(false);
  readonly rippleAi = signal<boolean>(true);
  readonly rippleManual = signal<boolean>(true);
  readonly rippleRetake = signal<boolean>(true);
  readonly rippleUncertainRetake = signal<boolean>(true);

  readonly retakeCount = computed(() => {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return 0;
    return edl.cuts.filter(c => {
      const r = (c.reason || '').toLowerCase();
      return (r.includes('retake') || r.includes('tekrar')) && !r.includes('uncertain') && !r.includes('belirsiz');
    }).length;
  });

  readonly uncertainRetakeCount = computed(() => {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return 0;
    return edl.cuts.filter(c => {
      const r = (c.reason || '').toLowerCase();
      return r.includes('uncertain_retake') || r.includes('uncertain') || r.includes('belirsiz');
    }).length;
  });

  // Önizleme Oynatma Hızı (Sadece Editör Önizleme — EDL/Render'a Yansımaz)
  readonly playbackSpeed = signal<number>(1.0);
  readonly showSpeedMenu = signal<boolean>(false);
  readonly previewSpeedOptions = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0];

  // Video Renk Ayarları (Color Grading)
  readonly showColorModal = signal<boolean>(false);
  readonly colorBypassPreview = signal<boolean>(false);
  readonly videoBrightness = signal<number>(100);
  readonly videoContrast = signal<number>(100);
  readonly videoSaturation = signal<number>(100);
  readonly videoTemperature = signal<number>(0);

  // FilmCraft / Premiere Pro 5-Zone Movable Dock & Floating Panel Durumu
  readonly activePanel = signal<'topLeft' | 'monitor' | 'topRight' | 'bottomLeft' | 'timeline'>('timeline');
  readonly activeWorkspace = signal<'edit' | 'captions' | 'color' | 'audio'>('edit');
  readonly activeTopMenu = signal<'file' | 'edit' | 'view' | 'ai' | null>(null);
  readonly showCutsMenu = signal<boolean>(false);
  readonly showVerticalGuide916 = signal<boolean>(false);
  readonly leftPanelWidth = signal<number>(276);
  readonly rightPanelWidth = signal<number>(276);
  readonly bottomLeftWidth = signal<number>(276);
  readonly topAreaPercent = signal<number>(52);
  readonly mediaSubTab = signal<'assets' | 'stickers' | 'stock'>('assets');
  readonly leftPanelCollapsed = signal<boolean>(false);
  readonly rightPanelCollapsed = signal<boolean>(false);
  readonly bottomLeftCollapsed = signal<boolean>(false);
  readonly dockZones = signal<Record<'topLeft' | 'topRight' | 'bottomLeft', ('inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx')[]>>({
    topLeft: ['inspector', 'ai', 'transcript'],
    topRight: ['color', 'layers'],
    bottomLeft: ['media', 'sfx'],
  });
  readonly zoneActivePanel = signal<Record<'topLeft' | 'topRight' | 'bottomLeft', 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'>>({
    topLeft: 'inspector',
    topRight: 'color',
    bottomLeft: 'media',
  });
  readonly floatingPanels = signal<{ id: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'; x: number; y: number; width: number; height: number; zIndex: number }[]>([]);
  readonly draggingPanelId = signal<'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx' | null>(null);
  readonly dragOverZone = signal<'topLeft' | 'topRight' | 'bottomLeft' | null>(null);
  readonly panelMeta: Record<'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx', { label: string; icon: any }> = {
    inspector: { label: 'Özellikler', icon: 'sliders' },
    ai: { label: 'AI Yönetmen', icon: 'sparkles' },
    transcript: { label: 'Transkript', icon: 'file-text' },
    color: { label: 'Lumetri Renk', icon: 'palette' },
    layers: { label: 'Katmanlar', icon: 'layers' },
    media: { label: 'Medya', icon: 'folder' },
    sfx: { label: 'SFX & Ses', icon: 'volume' },
  };
  private floatingZCounter = 45;
  readonly inspectorSaveState = signal<'idle' | 'saving' | 'saved'>('idle');
  private inspectorAutoSaveTimer: any = null;
  private inspectorSavedResetTimer: any = null;
  private activeResizeMoveHandler: ((e: MouseEvent) => void) | null = null;
  private activeResizeUpHandler: (() => void) | null = null;
  private activeFloatMoveHandler: ((e: MouseEvent) => void) | null = null;
  private activeFloatUpHandler: (() => void) | null = null;
  private playerStageNode: HTMLDivElement | null = null;

  readonly isColorGraded = computed<boolean>(() => {
    return this.videoBrightness() !== 100 || 
           this.videoContrast() !== 100 || 
           this.videoSaturation() !== 100 || 
           this.videoTemperature() !== 0;
  });
  readonly videoFilterStyle = computed<string>(() => {
    if (this.colorBypassPreview()) {
      return 'none';
    }
    const b = this.videoBrightness() / 100;
    const c = this.videoContrast() / 100;
    const s = this.videoSaturation() / 100;
    const h = this.videoTemperature();
    return `brightness(${b}) contrast(${c}) saturate(${s}) hue-rotate(${h}deg)`;
  });

  // B-Roll Stok Kütüphanesi
  readonly stockCategories = [
    { id: 'legal', name: '⚖️ Hukuk & Adalet' },
    { id: 'tech', name: '💻 Teknoloji' },
    { id: 'nature', name: '🌿 Doğa' },
    { id: 'history', name: '📚 Tarih & Kitap' },
    { id: 'business', name: '📈 İş & Ekonomi' }
  ];
  readonly selectedStockCategory = signal<string>('legal');
  readonly stockImagesLibrary: Record<string, { title: string; thumb: string; url: string }[]> = {
    legal: [
      { title: 'Adalet Terazisi', thumb: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=300&q=80', url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=1080&q=80' },
      { title: 'Mahkeme Tokmağı', thumb: 'https://images.unsplash.com/photo-1589994965851-a8f479c573a9?w=300&q=80', url: 'https://images.unsplash.com/photo-1589994965851-a8f479c573a9?w=1080&q=80' },
      { title: 'Hukuk Kütüphanesi', thumb: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?w=300&q=80', url: 'https://images.unsplash.com/photo-1505664194779-8beaceb93744?w=1080&q=80' },
      { title: 'Anayasa & Kanun', thumb: 'https://images.unsplash.com/photo-1453733197783-64a0888e5243?w=300&q=80', url: 'https://images.unsplash.com/photo-1453733197783-64a0888e5243?w=1080&q=80' }
    ],
    tech: [
      { title: 'Yapay Zeka & Kod', thumb: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=300&q=80', url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=1080&q=80' },
      { title: 'Siber Güvenlik', thumb: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=300&q=80', url: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=1080&q=80' },
      { title: 'Dijital Ağlar', thumb: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=300&q=80', url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=1080&q=80' }
    ],
    nature: [
      { title: 'Dağ & Gökyüzü', thumb: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=300&q=80', url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1080&q=80' },
      { title: 'Deniz Dalgası', thumb: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=300&q=80', url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1080&q=80' },
      { title: 'Orman Yolu', thumb: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=300&q=80', url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1080&q=80' }
    ],
    history: [
      { title: 'Antik Kitap & El Yazması', thumb: 'https://images.unsplash.com/photo-1461360370896-922624d12aa1?w=300&q=80', url: 'https://images.unsplash.com/photo-1461360370896-922624d12aa1?w=1080&q=80' },
      { title: 'Klasik Saat & Zaman', thumb: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=300&q=80', url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=1080&q=80' },
      { title: 'Tarihi Arşiv', thumb: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=300&q=80', url: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=1080&q=80' }
    ],
    business: [
      { title: 'Finansal Grafik & Analiz', thumb: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=300&q=80', url: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1080&q=80' },
      { title: 'Modern Ofis', thumb: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=300&q=80', url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=1080&q=80' }
    ]
  };
  readonly currentCategoryImages = computed(() => {
    const q = this.stockSearchQuery().trim();
    const online = this.onlineStockImages();
    if (q.length >= 2 && online.length > 0) {
      return online;
    }
    return this.stockImagesLibrary[this.selectedStockCategory()] || [];
  });

  // Toplu Kesim & Trim Aracı Durumu
  readonly showCutAdjustModal = signal<boolean>(false);
  readonly showRestoreDropdown = signal<boolean>(false);
  readonly cutAdjustScope = signal<'all' | 'short' | 'long'>('short');
  readonly cutStartOffsetMs = signal<number>(80);
  readonly cutEndOffsetMs = signal<number>(-50);
  readonly cutAdjustLoading = signal<boolean>(false);

  readonly autoCuts = computed(() => {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return [];
    return edl.cuts.filter(c => {
      const src = (c.source || 'auto').toLowerCase();
      const r = (c.reason || '').toLowerCase();
      return src === 'auto' || r.includes('silence') || r.includes('retake') || r.includes('jump');
    });
  });

  readonly shortCuts = computed(() => {
    return this.autoCuts().filter(c => {
      const bStart = typeof c.baseStart === 'number' ? c.baseStart : (typeof c.origStart === 'number' ? c.origStart : c.start);
      const bEnd = typeof c.baseEnd === 'number' ? c.baseEnd : (typeof c.origEnd === 'number' ? c.origEnd : c.end);
      return (bEnd - bStart) < 1.0;
    });
  });

  readonly longCuts = computed(() => {
    return this.autoCuts().filter(c => {
      const bStart = typeof c.baseStart === 'number' ? c.baseStart : (typeof c.origStart === 'number' ? c.origStart : c.start);
      const bEnd = typeof c.baseEnd === 'number' ? c.baseEnd : (typeof c.origEnd === 'number' ? c.origEnd : c.end);
      return (bEnd - bStart) >= 1.0;
    });
  });

  readonly timelineZoom = signal<number>(1);
  readonly timelineScrollLeft = signal<number>(0);
  readonly timelineViewportWidth = signal<number>(1200);
  private lastCtrlWheelZoomAt = 0;

  readonly trackHeights = signal<{
    subtitle: number;
    v1: number;
    bgm: number;
    sfx: number;
    overlays: Record<number, number>;
  }>(this.loadSavedTrackHeights());
  readonly audioTrackHeight = computed(() => this.trackHeights().v1);

  isResizingTrack = false;
  resizingTrackKind: 'subtitle' | 'overlay' | 'v1' | 'bgm' | 'sfx' = 'v1';
  resizingOverlayTrackNum: number | null = null;
  resizeStartY = 0;
  resizeStartHeight = 0;

  private loadSavedTrackHeights(): {
    subtitle: number;
    v1: number;
    bgm: number;
    sfx: number;
    overlays: Record<number, number>;
  } {
    const fallback = { subtitle: 26, v1: 72, bgm: 34, sfx: 36, overlays: {} as Record<number, number> };
    try {
      const raw = localStorage.getItem('otoedit_track_heights_v3');
      if (!raw) return fallback;
      const p = JSON.parse(raw);
      return {
        subtitle: Math.max(22, Math.min(200, Number(p.subtitle) || 26)),
        v1: Math.max(40, Math.min(360, Number(p.v1) || 72)),
        bgm: Math.max(26, Math.min(200, Number(p.bgm) || 34)),
        sfx: Math.max(28, Math.min(200, Number(p.sfx) || 36)),
        overlays: p.overlays && typeof p.overlays === 'object' ? p.overlays : {}
      };
    } catch {
      return fallback;
    }
  }

  private saveTrackHeights(): void {
    try {
      localStorage.setItem('otoedit_track_heights_v3', JSON.stringify(this.trackHeights()));
    } catch {}
  }

  getOverlayTrackHeight(trackNum: number): number {
    const val = Number(this.trackHeights().overlays[trackNum]);
    return val >= 24 && val <= 240 ? val : 30;
  }

  readonly activeTimelineDuration = computed(() =>
    Math.max(0.5, ((this.isAnyRippleActive() || this.hasExternalV1Clips()) ? this.visibleDuration() : this.totalDuration()) || 60)
  );

  readonly maxTimelineZoom = computed(() => {
    const dur = this.activeTimelineDuration();
    const vp = Math.max(400, this.timelineViewportWidth());
    return Math.max(60, Math.min(2000, Math.ceil((dur * 500) / vp)));
  });

  readonly zoomSliderValue = computed(() => {
    const maxZ = this.maxTimelineZoom();
    const cur = Math.max(1, Math.min(maxZ, this.timelineZoom()));
    if (maxZ <= 1.01) return 0;
    return parseFloat(((Math.log(cur) / Math.log(maxZ)) * 100).toFixed(1));
  });

  onZoomSliderChange(val: number): void {
    const maxZ = this.maxTimelineZoom();
    const pct = Math.max(0, Math.min(100, Number(val) || 0)) / 100;
    const nextZoom = Math.pow(maxZ, pct);
    this.setTimelineZoomAnchored(nextZoom);
  }
  
  readonly splitMarkers = signal<number[]>([]);
  readonly selectedClipIds = signal<string[]>([]);
  readonly selectedHasCuts = computed(() => {
    const selIds = this.selectedClipIds();
    return this.clips().some(c => selIds.includes(c.id) && c.isCut);
  });
  readonly selectedHasKeep = computed(() => {
    const selIds = this.selectedClipIds();
    return this.clips().some(c => selIds.includes(c.id) && !c.isCut);
  });
  readonly selectedOverlayId = signal<string | null>(null);
  readonly selectedOverlayIds = signal<string[]>([]);
  readonly selectedSfxIds = signal<string[]>([]);
  readonly selectedSubtitleId = signal<string | null>(null);
  readonly selectedSubtitleIds = signal<string[]>([]);
  readonly selectedSubtitleIndex = signal<number | null>(null);
  readonly marqueeRect = signal<{ left: number; top: number; width: number; height: number } | null>(null);
  private isPendingMarquee = false;
  private isMarqueeDragging = false;
  private marqueeStartX = 0;
  private marqueeStartY = 0;
  private marqueeStartClientX = 0;
  private marqueeStartClientY = 0;
  private marqueeAdditive = false;
  private marqueeBaseClips: string[] = [];
  private marqueeBaseOverlays: string[] = [];
  private marqueeBaseSfx: string[] = [];
  private marqueeBaseSubtitles: string[] = [];
  private groupOverlayDragBaselines: Record<string, { seqStart: number; seqDur: number }> = {};
  private groupSfxDragBaselines: Record<string, { seqStart: number; seqDur: number }> = {};
  readonly selectedSubtitle = computed(() => {
    const idx = this.selectedSubtitleIndex();
    const segs = this.activeEdl()?.transcript?.segments;
    if (idx !== null && segs && idx >= 0 && idx < segs.length) {
      return segs[idx];
    }
    const id = this.selectedSubtitleId();
    if (!id) return null;
    return segs?.find((s: any) => this.getSubtitleId(s) === id) || null;
  });
  readonly editingSubtitleId = signal<string | null>(null);

  // --- KOPYALA / YAPIŞTIR (CLIPBOARD), GEÇMİŞ & TOAST BİLDİRİM STATE ---
  readonly clipboardSignal = signal<{
    kind: 'overlay' | 'sfx' | 'subtitle' | 'clip' | 'multi';
    data: any;
    items?: { kind: 'overlay' | 'sfx' | 'subtitle' | 'clip'; data: any; offsetSeq: number }[];
    label?: string;
  } | null>(null);
  get clipboardItem() {
    return this.clipboardSignal();
  }
  set clipboardItem(val: {
    kind: 'overlay' | 'sfx' | 'subtitle' | 'clip' | 'multi';
    data: any;
    items?: { kind: 'overlay' | 'sfx' | 'subtitle' | 'clip'; data: any; offsetSeq: number }[];
    label?: string;
  } | null) {
    this.clipboardSignal.set(val);
  }
  readonly historyPendingCount = signal<number>(0);
  readonly editorToast = signal<{ message: string; icon?: string } | null>(null);
  private toastTimeout: any = null;

  // --- AYARLAR & AI SAĞLAYICI (ANTIGRAVITY / OPENROUTER) STATE ---
  readonly settingsService = inject(SettingsService);
  readonly isSettingsModalOpen = signal<boolean>(false);
  readonly activeSettingsTab = signal<'api'>('api');
  readonly activeAiProvider = computed<'antigravity' | 'openrouter'>(() => this.settingsService.activeProvider());
  readonly modalSelectedProvider = signal<'antigravity' | 'openrouter'>('antigravity');
  modalOpenRouterApiKey = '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';
  modalOpenRouterModel = 'google/gemini-3.8-flash';
  readonly showApiKey = signal<boolean>(false);
  readonly isTestingAiProvider = signal<boolean>(false);
  readonly aiTestResult = signal<{ success: boolean; message: string; latencyMs?: number } | null>(null);
  readonly isSavingAiSettings = signal<boolean>(false);

  openSettingsModal(tab: 'api' = 'api'): void {
    this.settingsService.openModal();
  }

  closeSettingsModal(): void {
    this.isSettingsModalOpen.set(false);
    this.aiTestResult.set(null);
  }

  selectAiProvider(provider: 'antigravity' | 'openrouter'): void {
    this.modalSelectedProvider.set(provider);
    this.aiTestResult.set(null);
  }

  testAiConnection(provider?: 'antigravity' | 'openrouter'): void {
    const target = provider || this.modalSelectedProvider();
    this.isTestingAiProvider.set(true);
    this.aiTestResult.set(null);
    this.settingsService.testAiProvider(target).subscribe({
      next: (res) => {
        this.isTestingAiProvider.set(false);
        this.aiTestResult.set(res);
      },
      error: (err) => {
        this.isTestingAiProvider.set(false);
        this.aiTestResult.set({
          success: false,
          message: `Bağlantı hatası: ${err.message || 'Sunucuya ulaşılamadı'}`
        });
      }
    });
  }

  saveAiProviderSettings(): void {
    this.isSavingAiSettings.set(true);
    const selected = this.modalSelectedProvider();
    const payload = {
      activeProvider: selected,
      openRouterApiKey: this.modalOpenRouterApiKey,
      openRouterModel: this.modalOpenRouterModel
    };

    this.settingsService.updateAiProviderSettings(payload).subscribe({
      next: (updated) => {
        this.isSavingAiSettings.set(false);
        this.closeSettingsModal();
        const providerName = selected === 'openrouter' ? 'OpenRouter API' : 'Antigravity Proxy';
        this.showEditorToast(`Aktif AI Sağlayıcı: ${providerName} olarak güncellendi`, '🌐');
      },
      error: (err) => {
        this.isSavingAiSettings.set(false);
        this.closeSettingsModal();
        const providerName = selected === 'openrouter' ? 'OpenRouter API' : 'Antigravity Proxy';
        this.showEditorToast(`Aktif AI Sağlayıcı: ${providerName} olarak seçildi`, '🌐');
      }
    });
  }

  loadAiProviderSettings(): void {
    try {
      const localProv = localStorage.getItem('otoedit_ai_provider') as 'antigravity' | 'openrouter';
      if (localProv === 'antigravity' || localProv === 'openrouter') {
        this.modalSelectedProvider.set(localProv);
      }
      const localKey = localStorage.getItem('otoedit_openrouter_key');
      if (localKey) this.modalOpenRouterApiKey = localKey;
      const localModel = localStorage.getItem('otoedit_openrouter_model');
      if (localModel) this.modalOpenRouterModel = localModel;
    } catch { }

    this.settingsService.getAiProviderSettings().subscribe({
      next: (cfg) => {
        if (cfg) {
          if (cfg.activeProvider === 'antigravity' || cfg.activeProvider === 'openrouter') {
            this.modalSelectedProvider.set(cfg.activeProvider);
          }
          if (cfg.openRouterApiKey) {
            this.modalOpenRouterApiKey = cfg.openRouterApiKey;
          }
          if (cfg.openRouterModel) {
            this.modalOpenRouterModel = cfg.openRouterModel;
          }
        }
      },
      error: (err) => console.warn('AI ayarları servisten alınamadı, yerel ayar kullanılıyor:', err)
    });
  }

  // Subtitle Inspector Data
  subtitleInspectorData: {
    index: number;
    text: string;
    start: number;
    end: number;
    duration: number;
  } = { index: -1, text: '', start: 0, end: 0, duration: 0 };

  // Subtitle Drag & Drop State
  isDraggingSubtitle = false;
  isResizingSubtitle = false;
  subtitleResizeEdge: 'left' | 'right' | null = null;
  dragSubtitleOriginalStart = 0;
  dragSubtitleOriginalEnd = 0;

  // Çok Kanallı (Multi-Track) Katman Mimarisi
  readonly customTrackCount = signal<number>(3);
  readonly overlayTrackNumbers = computed<number[]>(() => {
    const overlays = this.activeEdl()?.overlays || [];
    const maxTrackInOverlays = overlays.reduce((max, o) => Math.max(max, Number(o.trackId) || 1), 1);
    const totalTracks = Math.max(this.customTrackCount(), maxTrackInOverlays);
    
    const tracks: number[] = [];
    for (let i = totalTracks; i >= 1; i--) {
      tracks.push(i);
    }
    return tracks;
  });

  // Viewport Sanallaştırılmış Dinamik Zaman Cetveli İşaretleri (0.04sn kare düzeyinden saat ölçeğine)
  trackByRulerMark(_index: number, m: { time: number }): number {
    return m.time;
  }

  readonly timelineRulerMarks = computed<{ time: number; label: string; percent: number; isMajor: boolean }[]>(() => {
    const dur = this.activeTimelineDuration();
    const zoom = Math.max(1, this.timelineZoom() || 1);
    const vpW = Math.max(400, this.timelineViewportWidth());
    const contentW = vpW * zoom;
    const scrollL = Math.max(0, this.timelineScrollLeft());
    const pps = Math.max(0.5, contentW / dur);

    // En az ~88px aralıkla okunaklı adım seç
    const niceSteps = [0.04, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 180, 300, 600];
    let step = niceSteps[niceSteps.length - 1];
    for (const s of niceSteps) {
      if (s * pps >= 88) {
        step = s;
        break;
      }
    }

    const visStartSec = Math.max(0, (scrollL / contentW) * dur - step * 2);
    const visEndSec = Math.min(dur, ((scrollL + vpW) / contentW) * dur + step * 2);
    const firstTick = Math.max(0, Math.floor(visStartSec / step) * step);

    const marks: { time: number; label: string; percent: number; isMajor: boolean }[] = [];
    for (let t = firstTick; t <= visEndSec + 0.0005 && marks.length < 160; t += step) {
      const clampedT = Math.min(dur, parseFloat(t.toFixed(3)));
      const mins = Math.floor(clampedT / 60);
      const secs = Math.floor(clampedT % 60);
      const baseLabel = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
      let label = baseLabel;
      if (step < 0.1) {
        const cs = Math.round((clampedT % 1) * 100) % 100;
        label = `${baseLabel}.${cs.toString().padStart(2, '0')}`;
      } else if (step < 1) {
        const ds = Math.round((clampedT % 1) * 10) % 10;
        if (ds > 0) label = `${baseLabel}.${ds}`;
      }
      const percent = (clampedT / dur) * 100;
      marks.push({ time: clampedT, label, percent, isMajor: true });
    }
    return marks;
  });

  // Transkript Arama
  readonly transcriptSearchQuery = signal<string>('');
  readonly filteredTranscriptSegments = computed(() => {
    const segs = this.activeEdl()?.transcript?.segments || [];
    const q = this.transcriptSearchQuery().trim().toLowerCase();
    if (!q) return segs;
    return segs.filter(s => s.text.toLowerCase().includes(q));
  });

  // Context Menu State
  readonly contextMenu = signal<ContextMenuState | null>(null);

  // Inspector Data State
  inspectorData: any = {};
  
  // Drag & Drop State
  readonly timelineSnapEnabled = signal<boolean>(true);
  isDraggingOverlay = false;
  isResizingOverlay = false;
  resizeEdge: 'left' | 'right' | null = null;
  dragStartX = 0;
  dragStartY = 0;
  dragOverlayOriginalStart = 0;
  dragOverlayOriginalSeqStart = 0;
  dragOverlayOriginalDuration = 0;
  dragOverlayOriginalSeqDuration = 0;
  dragOverlayOriginalTrack = 1;
  dragSfxOriginalSeqStart = 0;
  dragSfxOriginalSeqDuration = 0;
  
  // Canvas Drag & Drop State
  isCanvasDragging = false;
  canvasDragOverlayId: string | null = null;
  canvasDragStartX = 0;
  canvasDragStartY = 0;
  canvasDragOriginalX = 0;
  canvasDragOriginalY = 0;

  // Canvas Resize State
  isCanvasResizing = false;
  canvasResizeOverlayId: string | null = null;
  canvasResizeStartX = 0;
  canvasResizeStartY = 0;
  canvasResizeOriginalScale = 1;
  canvasResizeOriginalFontSize = 48;
  
  readonly selectedOverlay = computed(() => {
    const id = this.selectedOverlayId();
    if (!id) return null;
    return this.activeEdl()?.overlays?.find(o => o.id === id) || null;
  });

  // Preview Logic & FAZ A Signal Isolation (Reference-Equality Isolated Signals)
  readonly previewEdl = signal<EdlContent | null>(null);
  readonly previewMessageId = signal<string | null>(null);
  readonly activeEdl = computed(() => this.previewEdl() || this.edl());

  // FAZ A: Katman sürüklenirken veya metin düzenlenirken clips() ve visibleSubtitleSegments()'in
  // gereksiz yere yeniden hesaplanmasını önleyen referans eşitlikli izole sinyaller:
  readonly activeCuts = computed<CutItem[]>(
    () => (this.activeEdl()?.cuts || []).filter(c => !c.suppressedByPadding),
    {
      equal: (a, b) => a.length === b.length && a.every((item, idx) => item === b[idx])
    }
  );
  readonly activeVideoClips = computed<VideoClipItem[]>(
    () => this.activeEdl()?.videoClips || this.activeEdl()?.settings?.videoClips || [],
    { equal: (a, b) => a === b }
  );
  readonly activeTranscriptSegments = computed<TranscriptSegment[]>(
    () => this.activeEdl()?.transcript?.segments || [],
    { equal: (a, b) => a === b }
  );
  readonly allOverlaysSignal = computed<OverlayItem[]>(
    () => this.activeEdl()?.overlays || [],
    { equal: (a, b) => a === b }
  );
  readonly overlaysByTrackMap = computed<Map<number, OverlayItem[]>>(() => {
    const map = new Map<number, OverlayItem[]>();
    for (const ov of this.allOverlaysSignal()) {
      const tId = Number(ov.trackId) || 1;
      const list = map.get(tId);
      if (list) list.push(ov);
      else map.set(tId, [ov]);
    }
    return map;
  });

  // TrackBy fonksiyonları (DOM ve Canvas yeniden yaratımını sıfırlar - 120 FPS)
  trackByClipId(_index: number, clip: any): string {
    return clip.id;
  }
  trackBySubtitleId(_index: number, seg: any): string {
    return `sub_${seg.start}_${seg.end}`;
  }
  trackByOverlayId(_index: number, ov: OverlayItem): string {
    return ov.id;
  }
  trackByBoundaryId(_index: number, b: any): string {
    return b.id;
  }
  trackBySfxId(_index: number, sfx: EdlSfxClip): string {
    return sfx.id;
  }

  // Canlı Taslak (Ghost Layer)
  readonly ghostPreview = computed(() => {
    const msgs = this.chatMessages();
    const clarMsg = [...msgs].reverse().find(m => m.patchDurumu === 'clarification' && m.formFields);
    if (!clarMsg) return null;

    const data = clarMsg.formData || {};
    const text = data['content'] || clarMsg.formFields?.find(f => f.id === 'content')?.defaultValue || 'Önizleme Başlığı';
    const color = data['color'] || clarMsg.formFields?.find(f => f.id === 'color')?.defaultValue || '#FACC15';
    const font = data['font'] || clarMsg.formFields?.find(f => f.id === 'font')?.defaultValue || 'Montserrat';

    let posX = 50;
    let posY = 85;

    if (data['positionX'] !== undefined && data['positionY'] !== undefined) {
      posX = Number(data['positionX']);
      posY = Number(data['positionY']);
    } else {
      const pos = data['position'] || clarMsg.formFields?.find(f => f.id === 'position')?.defaultValue || 'bottom-center';
      const coords = this.getPresetCoords(String(pos));
      posX = coords.x;
      posY = coords.y;
    }

    return { text: String(text), color: String(color), font: String(font), posX, posY };
  });

  // O(1) Pre-Computed Clips hesaplaması (FAZ A İzole Sinyal + FAZ E V1 Klip Sıralama & Sıfır Kaymalı Sequence Clock)
  readonly clips = computed(() => {
    const total = Math.max(0.1, this.totalDuration());
    const cuts = this.activeCuts();
    const customVideoClips = this.activeVideoClips();
    const persistedSplits = this.activeEdl()?.settings?.splitPoints || [];
    const splits = [...this.splitMarkers(), ...persistedSplits, total].sort((a,b) => a-b);
    const rAi = this.rippleAi();
    const rMan = this.rippleManual();
    const rRet = this.rippleRetake();
    const rUncertain = this.rippleUncertainRetake();
    const rippleActive = rAi || rMan || rRet || rUncertain;

    // Ana video kliplerini (<= total+1s) ve harici V1 kliplerini (isExternal / sourceUrl) bir arada koru
    const validCustomClips = (customVideoClips || []).filter(
      vc => (vc.isExternal || vc.sourceUrl) ? true : ((Number(vc.end) || 0) <= total + 1.0)
    );
    const hasExternalClips = validCustomClips.some(vc => Boolean(vc.isExternal || vc.sourceUrl));
    let hasReorderedKeepClips = false;
    let prevKeepStart = -1;
    for (const vc of validCustomClips) {
      if (!vc.isCut && !vc.isExternal && !vc.sourceUrl) {
        const s = Number(vc.start) || 0;
        if (s < prevKeepStart - 0.05) {
          hasReorderedKeepClips = true;
          break;
        }
        prevKeepStart = s;
      }
    }

    const rawClips: any[] = [];
    let totalVisDur = 0;

    if ((hasReorderedKeepClips || hasExternalClips) && validCustomClips.length > 0) {
      // FAZ E + Harici V1 Klipler: Kullanıcının V1'de sıraladığı / birleştirdiği klipleri sırasıyla çiz
      for (let i = 0; i < validCustomClips.length; i++) {
        const vc = validCustomClips[i];
        const isExt = Boolean(vc.isExternal || vc.sourceUrl);
        const srcStart = Number(vc.sourceStart ?? vc.start ?? 0);
        const rawEndFallback = vc.sourceEnd ?? vc.end ?? (srcStart + (Number(vc.duration) || 5));
        const start = isExt ? srcStart : (Number(vc.start) || 0);
        const end = isExt ? Number(rawEndFallback) : (Number(vc.end) || (start + (Number(vc.duration) || 5)));
        const duration = Math.max(0.05, Number(vc.duration) || (end - start));
        const mid = (start + end) / 2;
        const matchedCut = isExt ? undefined : cuts.find(c => mid >= c.start && mid <= c.end);
        const isCut = Boolean(vc.isCut) || !!matchedCut;
        const reason = (matchedCut?.reason || vc.cutReason || '').toLowerCase();
        const isUncertain = isCut && (reason.includes('uncertain') || reason.includes('belirsiz'));
        const isRetake = isCut && !isUncertain && (reason.includes('retake') || reason.includes('tekrar'));
        const isManual = isCut && (reason.includes('manuel') || reason.includes('manual') || reason.includes('kullanıcı'));

        let isVisibleClip = true;
        if (isCut) {
          if (isManual) isVisibleClip = !rMan;
          else if (isUncertain) isVisibleClip = !rUncertain;
          else if (isRetake) isVisibleClip = !rRet;
          else isVisibleClip = !rAi;
        }
        if (isVisibleClip) {
          totalVisDur += duration;
        }
        const startStr = start.toFixed(1);
        const endStr = end.toFixed(1);
        const cutObj = matchedCut || (isCut ? { id: vc.id, start, end, reason: vc.cutReason || 'Manuel kesim' } : undefined);
        const tooltip = isExt
          ? `🎬 Harici V1 Klip: ${vc.label || vc.title || 'Klip'} (${duration.toFixed(1)}s) — Sürükleyerek sırala veya sağ tıkla`
          : !isCut
          ? `Klip (${startStr}s - ${endStr}s) - Kesmek için çift tıkla / Sağ tık`
          : isUncertain
          ? `🟠 Belirsiz Tekrar [${startStr}s - ${endStr}s]: ${cutObj?.command || cutObj?.reason || 'Belirsiz Tekrar'} - İptal için çift tıkla`
          : isRetake
          ? `🔁 Hatalı Tekrar [${startStr}s - ${endStr}s]: ${cutObj?.command || cutObj?.reason || 'Tekrar'} - İptal için çift tıkla`
          : isManual
          ? `🖐 Manuel Kesim [${startStr}s - ${endStr}s] - İptal için çift tıkla`
          : `🤖 AI Jump-Cut [${startStr}s - ${endStr}s]: ${cutObj?.reason || 'Sessizlik'} - İptal için çift tıkla`;

        rawClips.push({
          id: vc.id || `vclip_${Math.round(start * 1000)}_${Math.round(end * 1000)}`,
          start,
          end,
          duration,
          isCut,
          isExternal: isExt,
          isUncertainRetake: isUncertain,
          isRetake,
          isManual,
          tooltip,
          cutObj,
          sourceUrl: vc.sourceUrl,
          sourceAssetId: vc.sourceAssetId,
          mediaDuration: vc.mediaDuration ?? duration,
          sourceStart: srcStart,
          sourceEnd: end,
          volume: vc.volume ?? 100,
          label: isExt ? `🎬 ${vc.label || vc.title || 'Harici Klip'}` : (vc.label || 'Klip'),
          title: vc.title || vc.label || 'Klip',
          order: i,
          isVisibleClip,
          visStart: 0,
          visEnd: 0,
          leftPercent: 0,
          widthPercent: 0
        });
      }
    } else {
      let allPoints = new Set<number>();
      allPoints.add(0);
      allPoints.add(total);
      for (const s of splits) {
        if (s > 0 && s < total) allPoints.add(s);
      }
      for (const vc of validCustomClips) {
        const s = Number(vc.start) || 0;
        const e = Number(vc.end) || 0;
        if (s > 0 && s < total) allPoints.add(s);
        if (e > 0 && e < total) allPoints.add(e);
      }
      for (const c of cuts) {
        if (c.start >= 0 && c.start <= total) allPoints.add(c.start);
        if (c.end >= 0 && c.end <= total) allPoints.add(c.end);
      }
      // Sahne geçişi (Transitions) sınırlarını da V1 klip noktalarına dahil et ki
      // kesimsiz (1 kliplik) videolarda bile [⚡] geçiş rozetleri timeline üzerinde görünsün!
      for (const tr of this.transitions()) {
        const bt = Number(tr.boundaryTime ?? tr.boundarySourceTime ?? (tr as any).timestamp ?? 0);
        if (bt > 0.5 && bt < total - 0.5) {
          allPoints.add(Number(bt.toFixed(2)));
        }
      }
      
      const sortedPoints = Array.from(allPoints).sort((a,b) => a-b);
      
      for (let i = 0; i < sortedPoints.length - 1; i++) {
        const start = sortedPoints[i];
        const end = sortedPoints[i+1];
        if (end - start < 0.02) continue;
        
        const mid = (start + end) / 2;
        const cut = cuts.find(c => mid >= c.start && mid <= c.end);
        const isCut = !!cut;
        const reason = (cut?.reason || '').toLowerCase();
        const isUncertain = isCut && (reason.includes('uncertain') || reason.includes('belirsiz'));
        const isRetake = isCut && !isUncertain && (reason.includes('retake') || reason.includes('tekrar'));
        const isManual = isCut && (reason.includes('manuel') || reason.includes('manual') || reason.includes('kullanıcı'));

        let isVisibleClip = true;
        if (isCut) {
          if (isManual) isVisibleClip = !rMan;
          else if (isUncertain) isVisibleClip = !rUncertain;
          else if (isRetake) isVisibleClip = !rRet;
          else isVisibleClip = !rAi;
        }

        const duration = end - start;
        if (isVisibleClip) {
          totalVisDur += duration;
        }

        const startStr = start.toFixed(1);
        const endStr = end.toFixed(1);
        const tooltip = !isCut
          ? `Klip (${startStr}s - ${endStr}s) - Kesmek için çift tıkla / Sağ tık`
          : isUncertain
          ? `🟠 Belirsiz Tekrar [${startStr}s - ${endStr}s]: ${(cut as any)?.command || cut?.reason || 'Belirsiz Tekrar'} - İptal için çift tıkla`
          : isRetake
          ? `🔁 Hatalı Tekrar [${startStr}s - ${endStr}s]: ${(cut as any)?.command || cut?.reason || 'Tekrar'} - İptal için çift tıkla`
          : isManual
          ? `🖐 Manuel Kesim [${startStr}s - ${endStr}s] - İptal için çift tıkla`
          : `🤖 AI Jump-Cut [${startStr}s - ${endStr}s]: ${cut?.reason || 'Sessizlik'} - İptal için çift tıkla`;

        rawClips.push({
          id: `clip_${Math.round(start * 1000)}_${Math.round(end * 1000)}`,
          start,
          end,
          duration,
          isCut,
          isUncertainRetake: isUncertain,
          isRetake,
          isManual,
          tooltip,
          cutObj: cut,
          label: 'Klip',
          order: i,
          isVisibleClip,
          visStart: 0,
          visEnd: 0,
          leftPercent: 0,
          widthPercent: 0
        });
      }
    }

    const visDur = Math.max(0.1, totalVisDur);
    let accVis = 0;
    let keepIndex = 0;
    for (const c of rawClips) {
      if (!c.isCut) {
        c.keepIndex = keepIndex++;
      }
      c.visStart = accVis;
      c.visEnd = c.isVisibleClip ? accVis + c.duration : accVis;
      if (!rippleActive && (!customVideoClips || customVideoClips.length === 0)) {
        c.leftPercent = (c.start / total) * 100;
        c.widthPercent = (c.duration / total) * 100;
      } else {
        c.leftPercent = (accVis / visDur) * 100;
        c.widthPercent = c.isVisibleClip ? (c.duration / visDur) * 100 : 0;
      }
      if (c.isVisibleClip) {
        accVis += c.duration;
      }
    }
    return rawClips;
  });

  readonly hasReorderedClips = computed(() => {
    const vis = this.clips().filter(c => c.isVisibleClip);
    for (let i = 1; i < vis.length; i++) {
      if (vis[i].start < vis[i - 1].start - 0.05) {
        return true;
      }
    }
    return false;
  });
  private activeOrderedClipIdx = -1;

  // O(log M) Binary Search için start zamanına göre kronolojik sıralı görünür aralıklar
  // ÖNEMLİ: V1 klip sıralamasından (customVideoClips) BAĞIMSIZDIR! Böylece V1'de klip yeri
  // değiştirildiğinde T1/T2/T3 üzerindeki yazı/görsel/sticker katmanlarının ve altyazıların yeri ASLA kaymaz!
  readonly visibleClipsSortedByStart = computed(() => {
    const total = Math.max(0.1, this.totalDuration());
    const cuts = this.activeCuts();
    const rAi = this.rippleAi();
    const rMan = this.rippleManual();
    const rRet = this.rippleRetake();
    const rUncertain = this.rippleUncertainRetake();

    const allPoints = new Set<number>([0, total]);
    for (const c of cuts) {
      allPoints.add(c.start);
      allPoints.add(c.end);
    }
    const sortedPoints = Array.from(allPoints).sort((a, b) => a - b);
    const result: Array<{ start: number; end: number; duration: number; visStart: number; visEnd: number }> = [];
    let accVis = 0;

    for (let i = 0; i < sortedPoints.length - 1; i++) {
      const start = sortedPoints[i];
      const end = sortedPoints[i + 1];
      if (end - start < 0.02) continue;

      const mid = (start + end) / 2;
      const cut = cuts.find(c => mid >= c.start && mid <= c.end);
      const isCut = !!cut;
      const reason = (cut?.reason || '').toLowerCase();
      const isUncertain = isCut && (reason.includes('uncertain') || reason.includes('belirsiz'));
      const isRetake = isCut && !isUncertain && (reason.includes('retake') || reason.includes('tekrar'));
      const isManual = isCut && (reason.includes('manuel') || reason.includes('manual') || reason.includes('kullanıcı'));

      let isVisible = true;
      if (isCut) {
        if (isManual) isVisible = !rMan;
        else if (isUncertain) isVisible = !rUncertain;
        else if (isRetake) isVisible = !rRet;
        else isVisible = !rAi;
      }

      if (isVisible) {
        const duration = end - start;
        result.push({
          start,
          end,
          duration,
          visStart: accVis,
          visEnd: accVis + duration
        });
        accVis += duration;
      }
    }
    return result;
  });

  // O(N log M) Pre-Computed Altyazı Segmentleri (İzole Sinyal: Katman sürüklenirken ASLA tetiklenmez!)
  readonly visibleSubtitleSegments = computed(() => {
    const segments = this.activeTranscriptSegments();
    if (!segments || segments.length === 0) return [];
    const total = Math.max(0.1, this.totalDuration());
    const rippleActive = this.isAnyRippleActive();
    const visDur = Math.max(0.1, this.visibleDuration());
    const visClips = this.visibleClipsSortedByStart();

    if (!rippleActive) {
      return segments.map(seg => ({
        ...seg,
        leftPercent: (seg.start / total) * 100,
        widthPercent: Math.max(0.02, ((seg.end - seg.start) / total) * 100)
      }));
    }

    const result: any[] = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      // Binary search ile seg.end > c.start && seg.start < c.end kesişimini O(log M)'de bul
      let lo = 0;
      let hi = visClips.length - 1;
      let matchedClip: any = null;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const c = visClips[mid];
        if (c.end <= seg.start) {
          lo = mid + 1;
        } else if (c.start >= seg.end) {
          hi = mid - 1;
        } else {
          if (Math.min(seg.end, c.end) - Math.max(seg.start, c.start) > 0.03) {
            matchedClip = c;
          }
          break;
        }
      }
      if (!matchedClip) continue;

      const startVis = this.getVisTimeFromRawTime(seg.start);
      const endVis = Math.max(startVis + 0.05, this.getVisTimeFromRawTime(seg.end));
      result.push({
        ...seg,
        leftPercent: (startVis / visDur) * 100,
        widthPercent: Math.max(0.02, ((endVis - startVis) / visDur) * 100)
      });
    }
    return result;
  });

  // V1 Klipleri Arasındaki Sahne Geçiş Noktaları ([⚡] Transition Boundaries)
  readonly clipTransitionBoundaries = computed(() => {
    const visibleKeepClips = this.clips().filter(c => c.isVisibleClip && !c.isCut);
    const transitions = this.transitions();
    const boundaries: Array<{
      id: string;
      boundaryTime: number;
      prevEnd: number;
      visBoundaryTime: number;
      leftPercent: number;
      fromClipId: string;
      toClipId: string;
      existing?: EdlTransition;
    }> = [];

    for (let i = 0; i < visibleKeepClips.length - 1; i++) {
      const prev = visibleKeepClips[i];
      const next = visibleKeepClips[i + 1];
      const boundaryTime = next.start;
      const prevEnd = prev.end;
      const visBoundaryTime = prev.visEnd;
      const leftPercent = prev.leftPercent + prev.widthPercent;
      const existing = transitions.find(tr => {
        const hasSourceBt = tr.boundaryTime !== undefined || tr.boundarySourceTime !== undefined;
        const bt = (tr.boundaryTime ?? tr.boundarySourceTime ?? (tr as any).timestamp) || 0;
        if (hasSourceBt) {
          return Math.abs(bt - boundaryTime) < 0.45 || Math.abs(bt - prevEnd) < 0.45;
        }
        return (
          Math.abs(bt - boundaryTime) < 0.45 ||
          Math.abs(bt - prevEnd) < 0.45 ||
          Math.abs(bt - visBoundaryTime) < 0.45
        );
      });
      boundaries.push({
        id: `tr_bound_${i}_${boundaryTime.toFixed(2)}`,
        boundaryTime,
        prevEnd,
        visBoundaryTime,
        leftPercent,
        fromClipId: prev.id,
        toClipId: next.id,
        existing
      });
    }
    return boundaries;
  });

  // Kesim atlama (Cut Skip), Bölme Sınırı veya "Kaydet ve Uygula" anında 60 FPS Çift Katmanlı (Dual-Layer Canvas A -> Video B) Sahne Geçiş Motoru
  readonly liveTransitionPreview = signal<{ type: string; progress: number; badge: string } | null>(null);
  private liveTransitionTimer: any = null;
  private playbackRafTimer: any = null;
  private lastTriggeredTransitionKey = '';
  private lastTriggeredTransitionAtMs = 0;

  /**
   * Outgoing Clip A karesini <canvas #transitionSnapshotCanvas> üzerine yakalar.
   * Böylece kesim atlaması (seek) yapıldığında bile A karesi üst katmanda kalır ve
   * B karesi (canlı <video>) ile gerçek A->B Wipe / Slide / Crossfade / Iris geçişi yapılır.
   */
  captureTransitionSnapshot(): boolean {
    try {
      const video = this.videoRef?.nativeElement;
      const canvas = this.transitionSnapshotCanvasRef?.nativeElement;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        this.hasTransitionSnapshot.set(false);
        return false;
      }
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        this.hasTransitionSnapshot.set(false);
        return false;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      this.hasTransitionSnapshot.set(true);
      return true;
    } catch {
      this.hasTransitionSnapshot.set(false);
      return false;
    }
  }

  /** Render ile aynı davranış: geçişte video `duration` sn donar (B'nin ilk karesi), konuşma kaybolmaz. */
  private isHoldingTransition = false;

  private cancelTransitionHold(): void {
    if (this.liveTransitionTimer) {
      clearInterval(this.liveTransitionTimer);
      this.liveTransitionTimer = null;
    }
    this.isHoldingTransition = false;
    this.liveTransitionPreview.set(null);
    this.hasTransitionSnapshot.set(false);
    const v = this.videoRef?.nativeElement;
    if (v) {
      v.muted = false;
    }
  }

  /** Duraklatmalı geçiş sırasında tetiklenen geçiş SFX'leri için tekrar çalmayı önleyen soğuma süresi (ms). */
  private recentlyPlayedTransitionSfxUntilMs = new Map<string, number>();

  private isTransitionSfxClip(sfx: EdlSfxClip): boolean {
    if (!sfx) return false;
    if ((sfx as any).isTransitionSfx) return true;
    const cat = String(sfx.category || '').toLowerCase();
    if (cat === 'whoosh' || cat === 'transition') return true;
    const token = `${sfx.presetId || ''} ${sfx.synthPreset || ''} ${sfx.sourceUrl || ''}`.toLowerCase();
    return token.includes('whoosh') || token.includes('swish') || token.includes('swoosh');
  }

  private triggerTransitionSfxForBoundary(boundaryTimes: number[]): void {
    const validTimes = (boundaryTimes || []).filter(t => Number.isFinite(t));
    if (validTimes.length === 0) return;

    const allSfx = this.activeEdl()?.sfxClips || this.sfxClips();
    const nowMs = performance.now();
    for (const sfx of allSfx) {
      if (!this.isTransitionSfxClip(sfx)) continue;
      const sfxStart = Number(sfx.start) || 0;
      if (!validTimes.some(bt => Math.abs(sfxStart - bt) <= 0.65)) continue;
      if ((this.recentlyPlayedTransitionSfxUntilMs.get(sfx.id) || 0) > nowMs) continue;

      this.recentlyPlayedTransitionSfxUntilMs.set(sfx.id, nowMs + 1500);
      this.playedSfxIdsInPass.add(sfx.id);

      const effVol = this.getEffectiveSfxVolume(sfx.volume);
      if (effVol > 0.001) {
        const sfxDur = Math.max(0.25, Number(sfx.duration) || 0.5);
        this.studioEngine.playSynthesizedSfx(sfx.presetId || sfx.synthPreset || 'whoosh-fast', effVol, sfx.sourceUrl, sfxDur);
      }
    }
  }

  triggerLiveTransitionPreview(type: string, duration = 0.5, snapshotAlreadyCaptured = false, hold = false, boundaryTimes?: number[]): void {
    const alreadyHolding = this.isHoldingTransition;
    if (this.liveTransitionTimer) {
      clearInterval(this.liveTransitionTimer);
      this.liveTransitionTimer = null;
    }
    if (!snapshotAlreadyCaptured) {
      this.captureTransitionSnapshot();
    }
    const trMeta = this.studio.transitionLibrary.find(x => x.type === type);
    const badge = trMeta?.name || type;
    const totalMs = hold
      ? Math.round(Math.max(0.2, Math.min(1.0, duration || 0.5)) * 1000)   // render bridge ile aynı sınır
      : Math.max(250, Math.min(2500, Math.round((duration || 0.5) * 1000)));
    const startMs = performance.now();

    const holdVideo = hold ? this.videoRef?.nativeElement : undefined;
    if (!hold && alreadyHolding) {
      this.isHoldingTransition = false;
      const curVideo = this.videoRef?.nativeElement;
      if (curVideo) {
        curVideo.muted = false;
      }
    }
    const wasPlaying = hold && (alreadyHolding || (!!holdVideo && !holdVideo.paused) || this.isPlaying());
    if (holdVideo && wasPlaying) {
      this.isHoldingTransition = true;
      holdVideo.muted = true;
      if (!holdVideo.paused) {
        holdVideo.pause();
      }
      this.bgmAudioRef?.nativeElement?.pause();
    }
    if (wasPlaying && boundaryTimes && boundaryTimes.length > 0) {
      this.triggerTransitionSfxForBoundary(boundaryTimes);
    }
    const endHold = () => {
      if (!this.isHoldingTransition) return;
      this.isHoldingTransition = false;
      const v = this.videoRef?.nativeElement;
      if (v && wasPlaying && this.isPlaying()) {
        v.muted = false;
        this.lastContinuousCheckTime = v.currentTime;
        v.play().catch(() => {});
      }
    };

    this.liveTransitionPreview.set({ type, progress: 0.02, badge });
    this.liveTransitionTimer = setInterval(() => {
      const elapsed = performance.now() - startMs;
      const p = elapsed / totalMs;
      if (p >= 1) {
        this.liveTransitionPreview.set(null);
        this.hasTransitionSnapshot.set(false);
        clearInterval(this.liveTransitionTimer);
        this.liveTransitionTimer = null;
        endHold();
        return;
      }
      this.liveTransitionPreview.set({ type, progress: Math.max(0, Math.min(1, p)), badge });
    }, 16);
  }

  // Canlı Önizleme Monitörü için 45 Geometrik & Sinematik Sahne Geçiş Efekti Motoru (Dual-Layer Canvas A + Live Video B)
  readonly activeTransitionEffect = computed<{
    badge: string;
    overlayStyle: any;
    outgoingCanvasStyle?: any;
    videoScale?: number;
    videoScaleX?: number;
    videoScaleY?: number;
    videoTranslateX?: number;
    videoTranslateY?: number;
    videoSkewX?: number;
    videoOpacity?: number;
    videoClipPath?: string;
    videoFilterExtra?: string;
  } | null>(() => {
    // ÖNEMLİ: Yalnızca aktif 60 FPS geçiş zamanlayıcısı (liveTransitionPreview) çalışırken efekt uygula!
    // Böylece video duraklatıldığında (pause) ekran asla yarısı siyah kesilmiş halde (Screenshot 5 hatası) donup kalmaz!
    const manual = this.liveTransitionPreview();
    if (!manual) return null;

    const matchedType = manual.type;
    const badge = manual.badge;
    const progress = Math.max(0, Math.min(1, manual.progress));
    const hasSnap = this.hasTransitionSnapshot();
    const intensity = 1 - Math.abs(progress - 0.5) * 2; // 0 -> 1 -> 0 peak at boundary
    const type = matchedType;

    // 1. Işık & Kararma Geçişleri (Fade Black / White / Grays / Dissolve / Distance)
    if (type === 'fadeblack') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: progress < 0.5 ? (1 - progress * 2).toFixed(2) : '0' },
        overlayStyle: { backgroundColor: `rgba(0,0,0,${(intensity * 0.96).toFixed(2)})` }
      };
    }
    if (type === 'fadewhite' || type === 'solarflash' || type === 'luminancemelt') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: progress < 0.5 ? (1 - progress * 2).toFixed(2) : '0' },
        overlayStyle: {
          backgroundColor:
            type === 'solarflash'
              ? `rgba(253,224,71,${(intensity * 0.92).toFixed(2)})`
              : `rgba(255,255,255,${(intensity * 0.96).toFixed(2)})`
        },
        videoFilterExtra: `brightness(${(1 + intensity * 1.4).toFixed(2)})`
      };
    }
    if (type === 'fadegrays' || type === 'snowflash') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: (1 - progress).toFixed(2), filter: `grayscale(${(intensity * 100).toFixed(0)}%)` },
        overlayStyle: { backgroundColor: `rgba(148,163,184,${(intensity * 0.35).toFixed(2)})` },
        videoFilterExtra: `grayscale(${(intensity * 100).toFixed(0)}%) contrast(${(1 + intensity * 0.35).toFixed(2)})`
      };
    }
    if (type === 'dissolve' || type === 'clouddissolve') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: (1 - progress).toFixed(2) },
        overlayStyle: { backgroundImage: 'radial-gradient(rgba(255,255,255,0.18) 1px, transparent 0)', backgroundSize: '6px 6px', opacity: (intensity * 0.65).toFixed(2) },
        videoOpacity: hasSnap ? 1.0 : 1 - intensity * 0.45
      };
    }
    if (type === 'distance') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: (1 - progress).toFixed(2), transform: `scale(${(1 + progress * 0.18).toFixed(3)})` },
        overlayStyle: { boxShadow: `inset 0 0 ${Math.round(intensity * 70)}px rgba(56,189,248,0.45)` },
        videoFilterExtra: `contrast(${(1 + intensity * 0.5).toFixed(2)})`
      };
    }

    // 2. Doğrusal Wipe (Silinme) Geçişleri: Outgoing Canvas A silinirken altındaki Incoming Video B tam ekran görünür!
    if (type === 'wipeleft' || type === 'pagecurl' || type === 'directionalwarp') {
      const cutPct = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(0 ${cutPct}% 0 0)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: {
          background: `linear-gradient(90deg, transparent ${Math.max(0, 100 - cutPct - 2)}%, rgba(6,182,212,0.85) ${100 - cutPct}%, transparent ${Math.min(100, 100 - cutPct + 2)}%)`
        },
        videoTranslateX: hasSnap ? 0 : (1 - progress) * 8
      };
    }
    if (type === 'wiperight') {
      const cutPct = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(0 0 0 ${cutPct}%)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: {
          background: `linear-gradient(90deg, transparent ${Math.max(0, cutPct - 2)}%, rgba(6,182,212,0.85) ${cutPct}%, transparent ${Math.min(100, cutPct + 2)}%)`
        },
        videoTranslateX: hasSnap ? 0 : -(1 - progress) * 8
      };
    }
    if (type === 'wipeup' || type === 'reelroll') {
      const cutPct = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(0 0 ${cutPct}% 0)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: {
          background: `linear-gradient(180deg, transparent ${Math.max(0, 100 - cutPct - 2)}%, rgba(6,182,212,0.85) ${100 - cutPct}%, transparent ${Math.min(100, 100 - cutPct + 2)}%)`
        },
        videoTranslateY: hasSnap ? 0 : (1 - progress) * 8
      };
    }
    if (type === 'wipedown' || type === 'windowblinds') {
      const cutPct = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(${cutPct}% 0 0 0)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: {
          background: `linear-gradient(180deg, transparent ${Math.max(0, cutPct - 2)}%, rgba(6,182,212,0.85) ${cutPct}%, transparent ${Math.min(100, cutPct + 2)}%)`
        },
        videoTranslateY: hasSnap ? 0 : -(1 - progress) * 8
      };
    }

    // 3. Köşe & Çapraz Wipe Geçişleri (wipetl, wipetr, wipebl, wipebr, diagtl, diagtr, diagbl, diagbr)
    if (type === 'wipetl' || type === 'diagtl') {
      const c = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: { clipPath: `inset(0 ${c}% ${c}% 0)`, opacity: hasSnap ? '1' : '0' },
        overlayStyle: { background: `linear-gradient(135deg, rgba(6,182,212,${(intensity * 0.4).toFixed(2)}) 0%, transparent 60%)` }
      };
    }
    if (type === 'wipetr' || type === 'diagtr') {
      const c = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: { clipPath: `inset(0 0 ${c}% ${c}%)`, opacity: hasSnap ? '1' : '0' },
        overlayStyle: { background: `linear-gradient(225deg, rgba(6,182,212,${(intensity * 0.4).toFixed(2)}) 0%, transparent 60%)` }
      };
    }
    if (type === 'wipebl' || type === 'diagbl') {
      const c = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: { clipPath: `inset(${c}% ${c}% 0 0)`, opacity: hasSnap ? '1' : '0' },
        overlayStyle: { background: `linear-gradient(45deg, rgba(6,182,212,${(intensity * 0.4).toFixed(2)}) 0%, transparent 60%)` }
      };
    }
    if (type === 'wipebr' || type === 'diagbr') {
      const c = Math.round(progress * 100);
      return {
        badge,
        outgoingCanvasStyle: { clipPath: `inset(${c}% 0 0 ${c}%)`, opacity: hasSnap ? '1' : '0' },
        overlayStyle: { background: `linear-gradient(315deg, rgba(6,182,212,${(intensity * 0.4).toFixed(2)}) 0%, transparent 60%)` }
      };
    }

    // 4. Whip Pan & Slide / Smooth / Cover / Reveal Kaydırma Geçişleri (A karesi dışarı kayarken B karesi içeri kayar!)
    if (type === 'slideleft' || type === 'smoothleft' || type === 'coverleft' || type === 'revealleft') {
      const outShift = -progress * 100;
      const inShift = hasSnap ? (1 - progress) * 100 : (0.5 - progress) * 35;
      const blurPx = type.startsWith('smooth') ? Math.round(intensity * 8) : Math.round(intensity * 2);
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `translateX(${outShift.toFixed(1)}%)`,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { boxShadow: `inset 0 0 24px rgba(6,182,212,${(intensity * 0.3).toFixed(2)})` },
        videoTranslateX: type.startsWith('reveal') && hasSnap ? 0 : inShift,
        videoFilterExtra: blurPx > 0 ? `blur(${blurPx}px)` : undefined
      };
    }
    if (type === 'slideright' || type === 'smoothright' || type === 'coverright' || type === 'revealright') {
      const outShift = progress * 100;
      const inShift = hasSnap ? -(1 - progress) * 100 : (progress - 0.5) * 35;
      const blurPx = type.startsWith('smooth') ? Math.round(intensity * 8) : Math.round(intensity * 2);
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `translateX(${outShift.toFixed(1)}%)`,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { boxShadow: `inset 0 0 24px rgba(6,182,212,${(intensity * 0.3).toFixed(2)})` },
        videoTranslateX: type.startsWith('reveal') && hasSnap ? 0 : inShift,
        videoFilterExtra: blurPx > 0 ? `blur(${blurPx}px)` : undefined
      };
    }
    if (type === 'slideup' || type === 'smoothup' || type === 'coverup' || type === 'revealup') {
      const outShiftY = -progress * 100;
      const inShiftY = hasSnap ? (1 - progress) * 100 : (0.5 - progress) * 32;
      const blurPx = type.startsWith('smooth') ? Math.round(intensity * 7) : 0;
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `translateY(${outShiftY.toFixed(1)}%)`,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { boxShadow: `inset 0 0 24px rgba(6,182,212,${(intensity * 0.3).toFixed(2)})` },
        videoTranslateY: type.startsWith('reveal') && hasSnap ? 0 : inShiftY,
        videoFilterExtra: blurPx > 0 ? `blur(${blurPx}px)` : undefined
      };
    }
    if (type === 'slidedown' || type === 'smoothdown' || type === 'coverdown' || type === 'revealdown') {
      const outShiftY = progress * 100;
      const inShiftY = hasSnap ? -(1 - progress) * 100 : (progress - 0.5) * 32;
      const blurPx = type.startsWith('smooth') ? Math.round(intensity * 7) : 0;
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `translateY(${outShiftY.toFixed(1)}%)`,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { boxShadow: `inset 0 0 24px rgba(6,182,212,${(intensity * 0.3).toFixed(2)})` },
        videoTranslateY: type.startsWith('reveal') && hasSnap ? 0 : inShiftY,
        videoFilterExtra: blurPx > 0 ? `blur(${blurPx}px)` : undefined
      };
    }

    // 5. Dairesel İris & Geometrik Kapı Geçişleri (circleopen, circleclose, circlecrop, rectcrop, vertopen, vertclose, horzopen, horzclose)
    if (type === 'circleopen' || type === 'circlecrop' || type === 'circleclose' || type === 'irisglow' || type === 'burnportal' || type === 'pinwheel') {
      const radius = Math.round((1 - progress) * 75);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `circle(${radius}% at 50% 50%)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: {
          boxShadow:
            type === 'burnportal'
              ? `inset 0 0 ${Math.round(intensity * 55)}px rgba(249,115,22,0.65)`
              : `inset 0 0 ${Math.round(intensity * 40)}px rgba(6,182,212,0.45)`
        },
        videoScale: hasSnap ? 1.0 : 1 + intensity * 0.12
      };
    }
    if (type === 'rectcrop') {
      const insetPct = Math.round(progress * 50);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(${insetPct}% ${insetPct}% ${insetPct}% ${insetPct}% round 16px)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { border: `${Math.round(intensity * 6)}px solid rgba(6,182,212,0.5)` }
      };
    }
    if (type === 'vertopen' || type === 'vertclose' || type === 'doorway') {
      const bar = Math.round(progress * 50);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(0 ${bar}% 0 ${bar}%)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { borderLeft: '2px solid #f59e0b', borderRight: '2px solid #f59e0b' }
      };
    }
    if (type === 'horzopen' || type === 'horzclose') {
      const bar = Math.round(progress * 50);
      return {
        badge,
        outgoingCanvasStyle: {
          clipPath: `inset(${bar}% 0 ${bar}% 0)`,
          opacity: hasSnap ? '1' : '0'
        },
        overlayStyle: { borderTop: '2px solid #f59e0b', borderBottom: '2px solid #f59e0b' }
      };
    }

    // 6. Zoom Crash & Squeeze (Sıkıştırma) Geçişleri
    if (type === 'zoomin' || type === 'zoommorph' || type === 'zoomsnap') {
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `scale(${(1 + progress * 0.85).toFixed(3)})`,
          opacity: (1 - progress).toFixed(2),
          filter: `blur(${Math.round(progress * 6)}px)`
        },
        overlayStyle: { boxShadow: `inset 0 0 ${Math.round(intensity * 75)}px rgba(6,182,212,0.55)` },
        videoScale: 1 + (1 - progress) * 0.28,
        videoFilterExtra: `blur(${Math.round(intensity * 4)}px)`
      };
    }
    if (type === 'squeezeh' || type === 'cubespin') {
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `scaleX(${Math.max(0.02, 1 - progress).toFixed(3)})`,
          opacity: (1 - progress * 0.8).toFixed(2)
        },
        overlayStyle: {},
        videoScaleX: hasSnap ? 1.0 : Math.max(0.25, 1 - intensity * 0.65)
      };
    }
    if (type === 'squeezev') {
      return {
        badge,
        outgoingCanvasStyle: {
          transform: `scaleY(${Math.max(0.02, 1 - progress).toFixed(3)})`,
          opacity: (1 - progress * 0.8).toFixed(2)
        },
        overlayStyle: {},
        videoScaleY: hasSnap ? 1.0 : Math.max(0.25, 1 - intensity * 0.65)
      };
    }

    // 7. Glitch, Pixelize, Blur, Slice & Wind Geçişleri
    if (type === 'hblur' || type === 'vortexblur') {
      return {
        badge,
        outgoingCanvasStyle: {
          opacity: (1 - progress).toFixed(2),
          filter: `blur(${Math.round(intensity * 18)}px)`
        },
        overlayStyle: { backgroundColor: `rgba(15,23,42,${(intensity * 0.2).toFixed(2)})` },
        videoFilterExtra: `blur(${Math.round(intensity * 16)}px) brightness(${(1 + intensity * 0.25).toFixed(2)})`,
        videoScale: 1 + intensity * 0.06
      };
    }
    if (type === 'pixelize' || type === 'hexagonalize') {
      return {
        badge,
        outgoingCanvasStyle: { opacity: (1 - progress).toFixed(2) },
        overlayStyle: {
          backgroundImage: 'linear-gradient(90deg, rgba(6,182,212,0.18) 50%, transparent 50%), linear-gradient(rgba(6,182,212,0.18) 50%, transparent 50%)',
          backgroundSize: `${Math.max(8, Math.round(intensity * 28))}px ${Math.max(8, Math.round(intensity * 28))}px`
        },
        videoFilterExtra: `contrast(${(1 + intensity * 1.4).toFixed(2)}) saturate(${(1 + intensity * 0.8).toFixed(2)}) blur(${Math.round(intensity * 3)}px)`
      };
    }
    if (
      type === 'hlslice' ||
      type === 'hrslice' ||
      type === 'vuslice' ||
      type === 'vdslice' ||
      type === 'glitchmemories' ||
      type === 'blurayscan'
    ) {
      const isVert = type.startsWith('v');
      const deg = isVert ? 90 : 0;
      const jitter = (progress > 0.5 ? 1 : -1) * intensity * 12;
      return {
        badge,
        outgoingCanvasStyle: {
          opacity: (1 - progress).toFixed(2),
          transform: `translate(${isVert ? 0 : -jitter}%, ${isVert ? -jitter : 0}%)`
        },
        overlayStyle: {
          backgroundImage: `repeating-linear-gradient(${deg}deg, rgba(6,182,212,${(intensity * 0.45).toFixed(2)}) 0px, rgba(6,182,212,${(intensity * 0.45).toFixed(2)}) 8px, transparent 8px, transparent 20px)`
        },
        videoTranslateX: isVert ? 0 : jitter,
        videoTranslateY: isVert ? jitter : 0,
        videoSkewX: intensity * 10,
        videoFilterExtra: `hue-rotate(${Math.round(intensity * 90)}deg) contrast(${(1 + intensity * 0.5).toFixed(2)})`
      };
    }
    if (type === 'hlwind' || type === 'hrwind' || type === 'vuwind' || type === 'vdwind') {
      const isVert = type.startsWith('v');
      const dir = (type === 'hrwind' || type === 'vdwind') ? 1 : -1;
      return {
        badge,
        outgoingCanvasStyle: {
          opacity: (1 - progress).toFixed(2),
          transform: `translate(${isVert ? 0 : dir * progress * 45}%, ${isVert ? dir * progress * 45 : 0}%)`,
          filter: `blur(${Math.round(intensity * 10)}px)`
        },
        overlayStyle: {
          background: `linear-gradient(${isVert ? 180 : 90}deg, transparent, rgba(56,189,248,${(intensity * 0.4).toFixed(2)}), transparent)`
        },
        videoTranslateX: isVert ? 0 : -dir * (1 - progress) * 18,
        videoTranslateY: isVert ? -dir * (1 - progress) * 18 : 0,
        videoFilterExtra: `blur(${Math.round(intensity * 9)}px)`
      };
    }

    // 8. Standart Yumuşak Geçiş (Crossfade): Outgoing Canvas A opaklığı 1 -> 0 inerken alttaki Incoming Video B %100 görünür!
    return {
      badge,
      outgoingCanvasStyle: { opacity: (1 - progress).toFixed(2) },
      overlayStyle: { backgroundColor: hasSnap ? 'transparent' : `rgba(15,23,42,${(intensity * 0.38).toFixed(2)})` },
      videoOpacity: hasSnap ? 1.0 : 1 - intensity * 0.5
    };
  });

  readonly videoPreviewTransform = computed<string>(() => {
    const tr = this.activeTransitionEffect();
    const parts: string[] = [];

    if (tr?.videoScale && tr.videoScale !== 1) {
      parts.push(`scale(${tr.videoScale.toFixed(3)})`);
    }
    if (tr?.videoScaleX !== undefined && tr.videoScaleX !== 1) {
      parts.push(`scaleX(${tr.videoScaleX.toFixed(3)})`);
    }
    if (tr?.videoScaleY !== undefined && tr.videoScaleY !== 1) {
      parts.push(`scaleY(${tr.videoScaleY.toFixed(3)})`);
    }
    if (tr?.videoTranslateX) {
      parts.push(`translateX(${tr.videoTranslateX.toFixed(1)}%)`);
    }
    if (tr?.videoTranslateY) {
      parts.push(`translateY(${tr.videoTranslateY.toFixed(1)}%)`);
    }
    if (tr?.videoSkewX) {
      parts.push(`skewX(${tr.videoSkewX.toFixed(1)}deg)`);
    }

    return parts.length > 0 ? parts.join(' ') : 'none';
  });

  readonly videoPreviewClipPath = computed<string>(() => {
    return this.activeTransitionEffect()?.videoClipPath || 'none';
  });

  readonly videoPreviewCombinedFilter = computed<string>(() => {
    const base = this.videoFilterStyle();
    const extra = this.activeTransitionEffect()?.videoFilterExtra;
    return extra ? `${base} ${extra}` : base;
  });

  readonly videoPreviewOpacity = computed<number>(() => {
    const tr = this.activeTransitionEffect();
    return tr?.videoOpacity ?? 1.0;
  });

  isAnyRippleActive(): boolean {
    return this.rippleAi() || this.rippleManual() || this.rippleRetake() || this.rippleUncertainRetake();
  }

  getClipLeft(clip: any): number {
    return clip.leftPercent ?? 0;
  }

  getClipWidth(clip: any): number {
    return clip.widthPercent ?? 0;
  }

  getSubtitleLeft(seg: any): number {
    return seg.leftPercent ?? 0;
  }

  getSubtitleWidth(seg: any): number {
    return seg.widthPercent ?? 0;
  }

  getSubtitleId(seg: any): string {
    return `sub_${seg.start}_${seg.end}`;
  }

  startEditSubtitle(seg: any): void {
    this.editingSubtitleId.set(this.getSubtitleId(seg));
  }

  cancelSubtitleEdit(): void {
    this.editingSubtitleId.set(null);
  }

  saveSubtitleEdit(seg: any, newText: string): void {
    if (!newText || newText.trim() === '') {
       this.cancelSubtitleEdit();
       return;
    }
    const edl = this.activeEdl();
    if (!edl || !edl.transcript || !edl.transcript.segments) {
       this.cancelSubtitleEdit();
       return;
    }
    const segmentIndex = edl.transcript.segments.findIndex((s: any) => this.getSubtitleId(s) === this.getSubtitleId(seg));
    if (segmentIndex !== -1) {
       console.log(`[SUBTITLE:EDIT] Altyazı güncellendi: "${seg.text}" -> "${newText}"`);
       edl.transcript.segments[segmentIndex].text = newText;
       this.edlService.patchEdl(this.projectId, { transcript: edl.transcript } as any).subscribe(() => {
          this.loadEdl();
          this.cancelSubtitleEdit();
       });
    } else {
       this.cancelSubtitleEdit();
    }
  }

  clearAllSelections(): void {
    this.selectedClipIds.set([]);
    this.selectedOverlayId.set(null);
    this.selectedOverlayIds.set([]);
    this.selectedSfxId.set(null);
    this.selectedSfxIds.set([]);
    this.clearSubtitleSelection();
  }

  selectSubtitle(seg: any, index?: number, event?: MouseEvent): void {
    this.focusDockPanel('inspector');
    const segs = this.activeEdl()?.transcript?.segments || [];
    let idx = index;
    if (idx === undefined || idx < 0) {
      idx = segs.findIndex((s: any) => Math.abs(s.start - seg.start) < 0.05 && Math.abs(s.end - seg.end) < 0.05);
    }
    if (idx === -1) {
      idx = segs.indexOf(seg);
    }
    if (idx !== -1) {
      const s = segs[idx];
      const subId = this.getSubtitleId(s);
      const isMultiToggle = !!(event && (event.ctrlKey || event.metaKey || event.shiftKey));
      if (!isMultiToggle) {
        this.selectedOverlayId.set(null);
        this.selectedOverlayIds.set([]);
        this.selectedSfxId.set(null);
        this.selectedSfxIds.set([]);
        this.selectedClipIds.set([]);
        this.selectedSubtitleIds.set([subId]);
        this.selectedSubtitleIndex.set(idx);
        this.selectedSubtitleId.set(subId);
      } else {
        const cur = this.selectedSubtitleIds();
        const next = cur.includes(subId) ? cur.filter(id => id !== subId) : [...cur, subId];
        this.selectedSubtitleIds.set(next);
        if (next.length > 0) {
          const lastId = next[next.length - 1];
          const lastIdx = segs.findIndex((item: any) => this.getSubtitleId(item) === lastId);
          this.selectedSubtitleId.set(lastId);
          this.selectedSubtitleIndex.set(lastIdx >= 0 ? lastIdx : null);
        } else {
          this.selectedSubtitleId.set(null);
          this.selectedSubtitleIndex.set(null);
        }
      }

      this.subtitleInspectorData = {
        index: idx,
        text: s.text,
        start: Number(s.start.toFixed(2)),
        end: Number(s.end.toFixed(2)),
        duration: Number((s.end - s.start).toFixed(2))
      };

      if (!isMultiToggle) {
        const v = this.videoRef?.nativeElement;
        if (v && !v.seeking) {
          v.currentTime = s.start;
        }
        this.currentTime.set(s.start);
      }
      console.log(`%c[SUBTITLE:SELECTED] Segment #${idx}: "${s.text}" [${s.start}s - ${s.end}s]`, 'color: #f59e0b; font-weight: bold;');
    }
  }

  clearSubtitleSelection(): void {
    this.selectedSubtitleIndex.set(null);
    this.selectedSubtitleId.set(null);
    this.selectedSubtitleIds.set([]);
    this.subtitleInspectorData = { index: -1, text: '', start: 0, end: 0, duration: 0 };
  }

  isSelectedSubtitle(seg: any): boolean {
    const id = this.getSubtitleId(seg);
    return this.selectedSubtitleIds().includes(id) || this.selectedSubtitleId() === id;
  }

  onSubtitleTextChange(): void {
    const idx = this.subtitleInspectorData.index;
    const segs = this.activeEdl()?.transcript?.segments;
    if (idx >= 0 && segs && segs[idx]) {
      segs[idx].text = this.subtitleInspectorData.text;
    }
  }

  onSubtitleStartChange(): void {
    const s = Number(this.subtitleInspectorData.start);
    const d = Number(this.subtitleInspectorData.duration);
    if (!isNaN(s) && !isNaN(d)) {
      this.subtitleInspectorData.end = Number((s + d).toFixed(2));
      const idx = this.subtitleInspectorData.index;
      const segs = this.activeEdl()?.transcript?.segments;
      if (idx >= 0 && segs && segs[idx]) {
        segs[idx].start = s;
        segs[idx].end = this.subtitleInspectorData.end;
      }
    }
  }

  onSubtitleEndChange(): void {
    const s = Number(this.subtitleInspectorData.start);
    const e = Number(this.subtitleInspectorData.end);
    if (!isNaN(s) && !isNaN(e) && e > s) {
      this.subtitleInspectorData.duration = Number((e - s).toFixed(2));
      const idx = this.subtitleInspectorData.index;
      const segs = this.activeEdl()?.transcript?.segments;
      if (idx >= 0 && segs && segs[idx]) {
        segs[idx].end = e;
      }
    }
  }

  onSubtitleDurationChange(): void {
    const s = Number(this.subtitleInspectorData.start);
    const d = Number(this.subtitleInspectorData.duration);
    if (!isNaN(s) && !isNaN(d) && d > 0) {
      this.subtitleInspectorData.end = Number((s + d).toFixed(2));
      const idx = this.subtitleInspectorData.index;
      const segs = this.activeEdl()?.transcript?.segments;
      if (idx >= 0 && segs && segs[idx]) {
        segs[idx].end = this.subtitleInspectorData.end;
      }
    }
  }

  applySubtitlePreset(preset: 'tiktok_yellow' | 'cinematic_shadow' | 'opaque_banner' | 'neon_glow'): void {
    this.subtitlePreset.set(preset);
    if (preset === 'tiktok_yellow') {
      this.subtitleFont.set('Montserrat, Inter, sans-serif');
      this.subtitleFontSize.set(36);
      this.subtitleColor.set('#FFFFFF');
      this.subtitleHighlightColor.set('#FFD700');
      this.subtitleStrokeColor.set('#000000');
      this.subtitleStrokeWidth.set(3);
      this.subtitleShadowColor.set('rgba(0,0,0,0.8)');
      this.subtitleShadowBlur.set(2);
      this.subtitleBgColor.set('rgba(0,0,0,0.65)');
      this.subtitleBgPadding.set(8);
      this.subtitleBorderRadius.set(8);
      this.subtitleAllCaps.set(false);
      this.subtitleLetterSpacing.set(0);
      this.subtitlePositionY.set(85);
    } else if (preset === 'cinematic_shadow') {
      this.subtitleFont.set('Cinzel, serif');
      this.subtitleFontSize.set(32);
      this.subtitleColor.set('#F0F0F0');
      this.subtitleHighlightColor.set('#FFCC00');
      this.subtitleStrokeColor.set('#000000');
      this.subtitleStrokeWidth.set(1);
      this.subtitleShadowColor.set('rgba(0,0,0,0.95)');
      this.subtitleShadowBlur.set(5);
      this.subtitleBgColor.set('transparent');
      this.subtitleBgPadding.set(4);
      this.subtitleBorderRadius.set(4);
      this.subtitleAllCaps.set(false);
      this.subtitleLetterSpacing.set(2);
      this.subtitlePositionY.set(88);
    } else if (preset === 'opaque_banner') {
      this.subtitleFont.set('Inter, sans-serif');
      this.subtitleFontSize.set(34);
      this.subtitleColor.set('#FFFFFF');
      this.subtitleHighlightColor.set('#38BDF8');
      this.subtitleStrokeColor.set('#000000');
      this.subtitleStrokeWidth.set(0);
      this.subtitleShadowColor.set('rgba(0,0,0,0.5)');
      this.subtitleShadowBlur.set(1);
      this.subtitleBgColor.set('rgba(0,0,0,0.85)');
      this.subtitleBgPadding.set(12);
      this.subtitleBorderRadius.set(12);
      this.subtitleAllCaps.set(false);
      this.subtitleLetterSpacing.set(0);
      this.subtitlePositionY.set(82);
    } else if (preset === 'neon_glow') {
      this.subtitleFont.set('Bebas Neue, sans-serif');
      this.subtitleFontSize.set(38);
      this.subtitleColor.set('#FFFFFF');
      this.subtitleHighlightColor.set('#00FFFF');
      this.subtitleStrokeColor.set('#FF00FF');
      this.subtitleStrokeWidth.set(2);
      this.subtitleShadowColor.set('rgba(255,0,255,0.7)');
      this.subtitleShadowBlur.set(8);
      this.subtitleBgColor.set('rgba(10,10,25,0.6)');
      this.subtitleBgPadding.set(8);
      this.subtitleBorderRadius.set(6);
      this.subtitleAllCaps.set(true);
      this.subtitleLetterSpacing.set(1);
      this.subtitlePositionY.set(85);
    }
    this.persistSubtitleStyle();
  }

  persistSubtitleStyle(): void {
    const styleCfg: SubtitleStyleConfig = {
      preset: this.subtitlePreset(),
      fontFamily: this.subtitleFont(),
      fontSize: this.subtitleFontSize(),
      textColor: this.subtitleColor(),
      highlightColor: this.subtitleHighlightColor(),
      strokeColor: this.subtitleStrokeColor(),
      strokeWidth: this.subtitleStrokeWidth(),
      shadowColor: this.subtitleShadowColor(),
      shadowDistance: 3.0,
      shadowBlur: this.subtitleShadowBlur(),
      backgroundColor: this.subtitleBgColor(),
      backgroundPadding: this.subtitleBgPadding(),
      borderRadius: this.subtitleBorderRadius(),
      allCaps: this.subtitleAllCaps(),
      letterSpacing: this.subtitleLetterSpacing(),
      verticalPosition: this.subtitlePositionY()
    };

    const edl = this.edl();
    if (edl) {
      if (!edl.settings) edl.settings = {};
      edl.settings.subtitleStyle = styleCfg;
      this.edl.set({ ...edl });
    }

    this.edlService.patchEdl(this.projectId, {
      settings: {
        subtitleStyle: styleCfg,
        subtitlesEnabled: this.showSubtitles()
      }
    }).subscribe({
      next: () => console.log('[SUBTITLE:STYLE] Altyazı stili kaydedildi:', styleCfg),
      error: (err) => console.error('[SUBTITLE:STYLE] Altyazı stili kaydedilemedi:', err)
    });
  }

  initSubtitleStyleFromSettings(cfg?: SubtitleStyleConfig): void {
    if (!cfg) return;
    if (cfg.preset) this.subtitlePreset.set(cfg.preset);
    if (cfg.fontFamily) this.subtitleFont.set(cfg.fontFamily);
    if (cfg.fontSize) this.subtitleFontSize.set(cfg.fontSize);
    if (cfg.textColor) this.subtitleColor.set(cfg.textColor);
    if (cfg.highlightColor) this.subtitleHighlightColor.set(cfg.highlightColor);
    if (cfg.strokeColor) this.subtitleStrokeColor.set(cfg.strokeColor);
    if (cfg.strokeWidth !== undefined) this.subtitleStrokeWidth.set(cfg.strokeWidth);
    if (cfg.shadowColor) this.subtitleShadowColor.set(cfg.shadowColor);
    if (cfg.shadowBlur !== undefined) this.subtitleShadowBlur.set(cfg.shadowBlur);
    if (cfg.backgroundColor) this.subtitleBgColor.set(cfg.backgroundColor);
    if (cfg.backgroundPadding !== undefined) this.subtitleBgPadding.set(cfg.backgroundPadding);
    if (cfg.borderRadius !== undefined) this.subtitleBorderRadius.set(cfg.borderRadius);
    if (cfg.allCaps !== undefined) this.subtitleAllCaps.set(cfg.allCaps);
    if (cfg.letterSpacing !== undefined) this.subtitleLetterSpacing.set(cfg.letterSpacing);
    if (cfg.verticalPosition !== undefined) this.subtitlePositionY.set(cfg.verticalPosition);
  }

  // --- ARKA PLAN MÜZİĞİ & AUTO-DUCKING (B5) ---
  setBgmPreset(url: string, title: string): void {
    this.bgmUrl.set(url);
    this.bgmTitle.set(title);
    this.isBgmSelectorOpen.set(false);
    this.persistBgmSettings();
  }

  removeBgm(): void {
    this.bgmUrl.set('');
    this.bgmTitle.set('Arka Plan Müziği Yok');
    this.persistBgmSettings();
  }

  toggleAutoDucking(): void {
    this.bgmAutoDucking.update(v => !v);
    this.persistBgmSettings();
  }

  persistBgmSettings(): void {
    const bgmCfg: BackgroundMusicConfig = {
      url: this.bgmUrl(),
      title: this.bgmTitle(),
      volume: this.bgmVolume(),
      autoDucking: this.bgmAutoDucking(),
      duckingAmount: this.bgmDuckingAmount(),
      fadeIn: 1.0,
      fadeOut: 2.0,
      loop: true
    };
    const edl = this.edl();
    if (edl) {
      if (!edl.settings) edl.settings = {};
      edl.settings.backgroundMusic = bgmCfg;
      this.edl.set({ ...edl });
    }
    this.edlService.patchEdl(this.projectId, {
      settings: { backgroundMusic: bgmCfg }
    }).subscribe({
      next: () => console.log('[BGM:PERSIST] BGM ayarları kaydedildi:', bgmCfg),
      error: (err) => console.error('[BGM:PERSIST] BGM kaydedilemedi:', err)
    });
  }

  initBgmFromSettings(cfg?: BackgroundMusicConfig): void {
    if (!cfg) return;
    if (cfg.url) this.bgmUrl.set(cfg.url);
    if (cfg.title) this.bgmTitle.set(cfg.title);
    if (cfg.volume !== undefined) this.bgmVolume.set(cfg.volume);
    if (cfg.autoDucking !== undefined) this.bgmAutoDucking.set(cfg.autoDucking);
    if (cfg.duckingAmount !== undefined) this.bgmDuckingAmount.set(cfg.duckingAmount);
  }

  saveSubtitleInspector(): void {
    const idx = this.subtitleInspectorData.index;
    const edl = this.activeEdl();
    if (idx < 0 || !edl?.transcript?.segments || idx >= edl.transcript.segments.length) return;

    const seg = edl.transcript.segments[idx];
    seg.text = this.subtitleInspectorData.text.trim();
    seg.start = Number(this.subtitleInspectorData.start);
    seg.end = Number(this.subtitleInspectorData.end);

    this.edlService.patchEdl(this.projectId, { transcript: edl.transcript } as any).subscribe({
      next: () => {
        console.log('[SUBTITLE] Altyazı kaydedildi:', seg);
        this.loadEdl();
      },
      error: (err) => console.error('[SUBTITLE] Altyazı kaydetme hatası:', err)
    });
  }

  convertSubtitleToOverlay(): void {
    const idx = this.subtitleInspectorData.index;
    const edl = this.activeEdl();
    if (idx < 0 || !edl?.transcript?.segments || idx >= edl.transcript.segments.length) return;

    const seg = edl.transcript.segments[idx];
    const newOverlayId = `ov_sub_${Date.now()}`;
    const start = Number(this.subtitleInspectorData.start);
    const end = Number(this.subtitleInspectorData.end);
    const duration = Math.max(0.5, end - start);

    const newOverlay: OverlayItem = {
      id: newOverlayId,
      type: 'text',
      content: this.subtitleInspectorData.text || seg.text,
      timestamp: start,
      duration: duration,
      color: this.subtitleColor() || '#FFFFFF',
      fontSize: 42,
      font: this.subtitleFont() || 'Montserrat',
      positionX: 50,
      positionY: this.subtitlePositionY() || 85,
      animation: 'pop-up',
      exitAnimation: 'fade',
      trackId: 1
    };

    edl.transcript.segments.splice(idx, 1);
    const overlays = [...(edl.overlays || []), newOverlay];

    this.edlService.patchEdl(this.projectId, {
      transcript: edl.transcript,
      overlays: overlays as any
    } as any).subscribe({
      next: () => {
        this.clearSubtitleSelection();
        this.loadEdl();
        setTimeout(() => {
          this.selectOverlay(newOverlayId);
        }, 300);
      },
      error: (err) => console.error('[SUBTITLE] Katmana dönüştürme hatası:', err)
    });
  }

  deleteSubtitleSegment(): void {
    const idx = this.subtitleInspectorData.index;
    const edl = this.activeEdl();
    if (idx < 0 || !edl?.transcript?.segments || idx >= edl.transcript.segments.length) return;

    if (confirm('Bu altyazı parçasını silmek istediğinize emin misiniz?')) {
      edl.transcript.segments.splice(idx, 1);
      this.edlService.patchEdl(this.projectId, { transcript: edl.transcript } as any).subscribe({
        next: () => {
          this.clearSubtitleSelection();
          this.loadEdl();
        },
        error: (err) => console.error('[SUBTITLE] Altyazı silme hatası:', err)
      });
    }
  }

  onSubtitleDragStart(event: MouseEvent, seg: any): void {
     if (event.button !== 0) return;
     event.stopPropagation();
     this.selectSubtitle(seg);
     this.isDraggingSubtitle = true;
     this.dragStartX = event.clientX;
     this.dragStartY = event.clientY;
     this.dragSubtitleOriginalStart = seg.start;
     this.dragSubtitleOriginalEnd = seg.end;
  }

  onSubtitleResizeStart(event: MouseEvent, seg: any, edge: 'left' | 'right'): void {
     if (event.button !== 0) return;
     event.stopPropagation();
     this.selectSubtitle(seg);
     this.isResizingSubtitle = true;
     this.subtitleResizeEdge = edge;
     this.dragStartX = event.clientX;
     this.dragSubtitleOriginalStart = seg.start;
     this.dragSubtitleOriginalEnd = seg.end;
  }

  getVisibleSubtitleSegments(): any[] {
    const segments = this.activeEdl()?.transcript?.segments || [];
    if (!this.isAnyRippleActive()) return segments;
    
    const visibleClips = this.clips().filter(c => this.isVisible(c));
    const result = segments.filter(seg => {
      // Bir altyazının gösterilmesi için, görünür (kesilmemiş) kliplerden en az biriyle anlamlı bir süre (>30ms) kesişmesi gerekir
      return visibleClips.some(c => (Math.min(seg.end, c.end) - Math.max(seg.start, c.start)) > 0.03);
    });
    // Sadece dizi değiştiyse konsola basmak için ufak bir hack olabilir ama şimdilik sadece timeline render'ı logla
    if (result.length > 0 && Math.random() < 0.05) { // Log spami önlemek için %5 ihtimalle bas
       console.log(`[SUBTITLE:TRACK_RENDER] ${result.length} adet altyazı segmenti render ediliyor.`);
    }
    return result;
  }

  isUncertainRetakeClip(clip: any): boolean {
    if (!clip || !clip.isCut || !clip.cutObj) return false;
    const r = (clip.cutObj.reason || '').toLowerCase();
    return r.includes('uncertain_retake') || r.includes('uncertain') || r.includes('belirsiz');
  }

  isRetakeClip(clip: any): boolean {
    if (!clip || !clip.isCut || !clip.cutObj) return false;
    if (this.isUncertainRetakeClip(clip)) return false;
    const r = (clip.cutObj.reason || '').toLowerCase();
    return r.includes('retake') || r.includes('tekrar');
  }

  isManualClip(clip: any): boolean {
    if (!clip || !clip.isCut || !clip.cutObj) return false;
    const r = (clip.cutObj.reason || '').toLowerCase();
    return r.includes('manuel') || r.includes('manual') || r.includes('kullanıcı');
  }

  getClipTooltip(clip: any): string {
    const startStr = clip.start.toFixed(1);
    const endStr = clip.end.toFixed(1);
    if (!clip.isCut) {
      return `Klip (${startStr}s - ${endStr}s) - Kesmek için çift tıkla / Sağ tık`;
    }
    if (this.isUncertainRetakeClip(clip)) {
      const desc = clip.cutObj?.command || clip.cutObj?.reason || 'Belirsiz Tekrar (3-Tur Doğrulama Sonrası)';
      return `🟠 Belirsiz Tekrar (Uncertain Retake) [${startStr}s - ${endStr}s]: ${desc} - İptal için çift tıkla`;
    }
    if (this.isRetakeClip(clip)) {
      const desc = clip.cutObj?.command || clip.cutObj?.reason || 'Hatalı Tekrar';
      return `🔁 Hatalı Tekrar (Retake) [${startStr}s - ${endStr}s]: ${desc} - İptal için çift tıkla`;
    }
    if (this.isManualClip(clip)) {
      return `🖐 Manuel Kesim [${startStr}s - ${endStr}s] - İptal için çift tıkla`;
    }
    return `🤖 AI Jump-Cut [${startStr}s - ${endStr}s]: ${clip.cutObj?.reason || 'Sessizlik'} - İptal için çift tıkla`;
  }

  isVisible(clip: any): boolean {
    if (!clip.isCut) return true;
    if (this.isManualClip(clip)) {
       return !this.rippleManual();
    }
    if (this.isUncertainRetakeClip(clip)) {
       return !this.rippleUncertainRetake();
    }
    if (this.isRetakeClip(clip)) {
       return !this.rippleRetake();
    }
    return !this.rippleAi();
  }

  deleteRetakeCuts(): void {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return;

    const retakeCuts = edl.cuts.filter(c => {
      const r = (c.reason || '').toLowerCase();
      return (r.includes('retake') || r.includes('tekrar')) && !r.includes('uncertain') && !r.includes('belirsiz');
    });

    if (retakeCuts.length === 0) return;

    if (confirm(`Tespit edilen ${retakeCuts.length} adet hatalı tekrar (Retake) kesimi iptal edilecek ve bu sahneler geri yüklenecektir. Onaylıyor musunuz?`)) {
      const patchPayload = retakeCuts.map(c => ({ id: c.id, start: 0, end: 0, action: 'remove' as const }));
      this.applyOptimisticPatch({ cuts: patchPayload });
      this.edlService.patchEdl(this.projectId, { cuts: patchPayload as any }).subscribe({
        error: (err) => {
          console.error('Retake kesimleri kaldırılamadı:', err);
          this.loadEdl();
        }
      });
    }
  }

  deleteUncertainRetakeCuts(): void {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return;

    const uncertainCuts = edl.cuts.filter(c => {
      const r = (c.reason || '').toLowerCase();
      return r.includes('uncertain_retake') || r.includes('uncertain') || r.includes('belirsiz');
    });

    if (uncertainCuts.length === 0) return;

    if (confirm(`3-Aşamalı doğrulama sonrasında belirsiz (koyu turuncu) olarak işaretlenen ${uncertainCuts.length} adet kesim iptal edilecek ve bu sahneler videoya geri eklenecektir. Onaylıyor musunuz?`)) {
      const patchPayload = uncertainCuts.map(c => ({ id: c.id, start: 0, end: 0, action: 'remove' as const }));
      this.applyOptimisticPatch({ cuts: patchPayload });
      this.edlService.patchEdl(this.projectId, { cuts: patchPayload as any }).subscribe({
        error: (err) => {
          console.error('Belirsiz retake kesimleri kaldırılamadı:', err);
          this.loadEdl();
        }
      });
    }
  }

  openCutAdjustModal(): void {
    const savedPad = this.activeEdl()?.settings?.cutPadding;
    if (savedPad) {
      this.cutStartOffsetMs.set(Number(savedPad.startOffsetMs) || 0);
      this.cutEndOffsetMs.set(Number(savedPad.endOffsetMs) || 0);
    }
    this.showCutAdjustModal.set(true);
    this.showRestoreDropdown.set(false);
  }

  resetCutAdjustOffsets(): void {
    this.cutStartOffsetMs.set(0);
    this.cutEndOffsetMs.set(0);
  }

  onCutStartInput(event: Event): void {
    const val = (event.target as HTMLInputElement).valueAsNumber;
    this.cutStartOffsetMs.set(isNaN(val) ? 0 : Math.round(val));
  }

  onCutEndInput(event: Event): void {
    const val = (event.target as HTMLInputElement).valueAsNumber;
    this.cutEndOffsetMs.set(isNaN(val) ? 0 : Math.round(val));
  }

  getTargetCutsCount(): number {
    const scope = this.cutAdjustScope();
    if (scope === 'short') return this.shortCuts().length;
    if (scope === 'long') return this.longCuts().length;
    return this.autoCuts().length;
  }

  applyBatchCutAdjustment(): void {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return;

    const scope = this.cutAdjustScope();
    let targetCuts = this.autoCuts();
    if (scope === 'short') {
      targetCuts = this.shortCuts();
    } else if (scope === 'long') {
      targetCuts = this.longCuts();
    }

    if (targetCuts.length === 0) {
      alert('Seçilen kapsamda kesim bulunamadı.');
      return;
    }

    const startShiftSec = this.cutStartOffsetMs() / 1000.0;
    const endShiftSec = this.cutEndOffsetMs() / 1000.0;
    const videoDuration = this.totalDuration() || 999999;

    this.cutAdjustLoading.set(true);

    const patchPayload: Array<CutItem & { action?: 'add' | 'update' | 'remove' }> = [];

    for (const c of targetCuts) {
      const originStart =
        typeof c.baseStart === 'number'
          ? c.baseStart
          : typeof c.origStart === 'number'
            ? c.origStart
            : c.start;
      const originEnd =
        typeof c.baseEnd === 'number'
          ? c.baseEnd
          : typeof c.origEnd === 'number'
            ? c.origEnd
            : c.end;

      const newStart = Math.max(0, Math.round((originStart + startShiftSec) * 1000) / 1000);
      const newEnd = Math.min(videoDuration, Math.round((originEnd + endShiftSec) * 1000) / 1000);

      // Süresi 50ms altına düşen kesimleri kalıcı silmek yerine geçici bastır (suppressedByPadding: true)
      // Böylece 0ms'ye döndürüldüğünde veya pay değiştirildiğinde kayıpsız geri gelir!
      if (newEnd - newStart < 0.05) {
        patchPayload.push({
          ...c,
          baseStart: originStart,
          baseEnd: originEnd,
          start: originStart,
          end: Math.min(videoDuration, originStart + 0.01),
          suppressedByPadding: true,
          action: 'update'
        });
      } else {
        patchPayload.push({
          ...c,
          baseStart: originStart,
          baseEnd: originEnd,
          start: newStart,
          end: newEnd,
          suppressedByPadding: false,
          action: 'update'
        });
      }
    }

    const patch: EdlPatchDto = {
      cuts: patchPayload,
      settings: {
        cutPadding: {
          startOffsetMs: this.cutStartOffsetMs(),
          endOffsetMs: this.cutEndOffsetMs(),
          scope: scope as any
        }
      }
    };

    this.applyOptimisticPatch(patch);
    this.cutAdjustLoading.set(false);
    this.showCutAdjustModal.set(false);
    this.showEditorToast(
      `Kesim payı orijinal sınırlara göre uygulandı (Başlangıç: ${this.cutStartOffsetMs()}ms, Bitiş: ${this.cutEndOffsetMs()}ms)`,
      '✂️'
    );

    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => {
        console.error('Toplu kesim ayarlama hatası:', err);
        alert('Kesimler sunucuya kaydedilirken bir hata oluştu.');
        this.loadEdl();
      }
    });
  }

  cyclePlaybackSpeed(): void {
    const speeds = this.previewSpeedOptions;
    const current = this.playbackSpeed();
    const idx = speeds.indexOf(current);
    const next = idx === -1 || idx === speeds.length - 1 ? 1.0 : speeds[idx + 1];
    this.setPlaybackSpeed(next, true);
  }

  stepPlaybackSpeed(direction: 1 | -1): void {
    const speeds = this.previewSpeedOptions;
    const current = this.playbackSpeed();
    let idx = speeds.findIndex(s => Math.abs(s - current) < 0.02);
    if (idx === -1) {
      idx = speeds.findIndex(s => s >= current);
      if (idx === -1) idx = speeds.length - 1;
    }
    const nextIdx = Math.max(0, Math.min(speeds.length - 1, idx + direction));
    this.setPlaybackSpeed(speeds[nextIdx], true);
  }

  setPlaybackSpeed(speed: number, notify = false): void {
    const clamped = Math.max(0.25, Math.min(8.0, Number(speed) || 1.0));
    this.playbackSpeed.set(clamped);
    const v = this.videoRef?.nativeElement;
    if (v) {
      const t = v.currentTime;
      const curClip = this.clips().find(c => t >= c.start && t < c.end);
      const clipBase = curClip ? (this.clipSpeedMap()[curClip.id] || 1.0) : 1.0;
      v.playbackRate = Math.max(0.25, Math.min(8.0, clipBase * clamped));
      (v as any).preservesPitch = true;
      (v as any).mozPreservesPitch = true;
      (v as any).webkitPreservesPitch = true;
    }
    this.syncOverlayVideos(false);
    if (notify) {
      const label = clamped === 1.0
        ? 'Önizleme hızı normal (1x) seviyeye döndü'
        : `Önizleme Hızı: ${clamped}x (Sadece editör önizlemesi — Render'a yansımaz)`;
      this.showEditorToast(label, '⚡');
    }
  }

  shuttleForward(): void {
    const v = this.videoRef?.nativeElement;
    const shuttleSteps = [1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0];
    if (v && v.paused) {
      const target = this.playbackSpeed() < 1.0 ? 1.0 : this.playbackSpeed();
      this.setPlaybackSpeed(target, true);
      v.play().catch(() => {});
      return;
    }
    const cur = this.playbackSpeed();
    const next = shuttleSteps.find(s => s > cur + 0.02) ?? 4.0;
    this.setPlaybackSpeed(next, true);
    if (v && v.paused) {
      v.play().catch(() => {});
    }
  }

  shuttleStopAndReset(): void {
    const v = this.videoRef?.nativeElement;
    if (v && !v.paused) {
      v.pause();
    }
    this.setPlaybackSpeed(1.0, true);
  }

  shuttleRewindAndPlay(): void {
    this.skipSeconds(-3);
    this.setPlaybackSpeed(1.0, false);
    const v = this.videoRef?.nativeElement;
    if (v && v.paused) {
      v.play().catch(() => {});
    }
    this.showEditorToast('3sn geri sarıldı • Normal hızda (1x) oynatılıyor', '⏪');
  }

  resetColorGrading(): void {
    this.videoBrightness.set(100);
    this.videoContrast.set(100);
    this.videoSaturation.set(100);
    this.videoTemperature.set(0);
  }

  applyColorPreset(preset: 'default' | 'vibrant' | 'cinematic' | 'cool' | 'bw'): void {
    switch (preset) {
      case 'default':
        this.resetColorGrading();
        break;
      case 'vibrant':
        this.videoBrightness.set(105);
        this.videoContrast.set(115);
        this.videoSaturation.set(130);
        this.videoTemperature.set(0);
        break;
      case 'cinematic':
        this.videoBrightness.set(95);
        this.videoContrast.set(115);
        this.videoSaturation.set(90);
        this.videoTemperature.set(8);
        break;
      case 'cool':
        this.videoBrightness.set(100);
        this.videoContrast.set(105);
        this.videoSaturation.set(90);
        this.videoTemperature.set(-12);
        break;
      case 'bw':
        this.videoBrightness.set(100);
        this.videoContrast.set(120);
        this.videoSaturation.set(0);
        this.videoTemperature.set(0);
        break;
    }
  }

  saveColorGrading(): void {
    const cg: ColorGradingConfig = {
      brightness: this.videoBrightness(),
      contrast: this.videoContrast(),
      saturation: this.videoSaturation(),
      temperature: this.videoTemperature(),
      scale: 'percent',
    };
    const patch: EdlPatchDto = {
      settings: {
        colorGrading: cg
      }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      next: () => {
        this.colorBypassPreview.set(false);
        this.showColorModal.set(false);
        this.showEditorToast('Renk ayarları kaydedildi ✓', '🎨');
      },
      error: (err) => {
        console.error('Renk ayarları kaydedilemedi:', err);
        this.showColorModal.set(false);
      }
    });
  }

  restoreCutsByScope(scope: 'short' | 'long' | 'all'): void {
    const edl = this.activeEdl();
    if (!edl || !edl.cuts) return;

    let targetCuts = this.autoCuts();
    let scopeDesc = 'tüm otomatik';
    if (scope === 'short') {
      targetCuts = this.shortCuts();
      scopeDesc = '1 saniyeden kısa';
    } else if (scope === 'long') {
      targetCuts = this.longCuts();
      scopeDesc = '1 saniyeden uzun';
    }

    if (targetCuts.length === 0) {
      alert(`Seçilen kategoride (${scopeDesc}) kesim bulunamadı.`);
      return;
    }

    if (confirm(`Tespit edilen ${targetCuts.length} adet ${scopeDesc} kesim iptal edilecek ve bu sahneler videoya geri eklenecektir. Onaylıyor musunuz?`)) {
      const patchPayload = targetCuts.map(c => ({ id: c.id, start: 0, end: 0, action: 'remove' }));
      this.edlService.patchEdl(this.projectId, { cuts: patchPayload as any }).subscribe({
        next: () => this.loadEdl(),
        error: (err) => console.error('Kesimler geri alınamadı:', err)
      });
    }
  }

  readonly visibleDuration = computed(() => {
     const allClips = this.clips(); 
     let totalVisible = 0;
     for (const c of allClips) {
         if (this.isVisible(c)) {
             totalVisible += c.duration;
         }
     }
     return Math.max(0.1, totalVisible);
  });

  // Chat
  readonly chatMessages = signal<ChatMessageDto[]>([]);
  readonly chatLoading = signal<boolean>(false);
  userPrompt = '';

  private sub = new Subscription();

  ngOnInit(): void {
    this.loadNleLayoutPrefs();
    this.projectId = this.route.snapshot.paramMap.get('id') || '';
    if (this.projectId) {
      this.loadProject();
      this.loadVideo();
      this.loadEdl();
      this.loadChatHistory();
      this.loadAssets();
      this.loadRenderHistory();
      this.loadAiProviderSettings();
      this.signalr.joinProjectGroup(this.projectId);
    }
  }

  ngOnDestroy(): void {
    this.playerResizeObserver?.disconnect();
    this.playerResizeObserver = null;
    this.playerStageNode = null;
    if (this.modalPreviewTimer) {
      clearInterval(this.modalPreviewTimer);
      this.modalPreviewTimer = null;
    }
    if (this.liveTransitionTimer) {
      clearInterval(this.liveTransitionTimer);
      this.liveTransitionTimer = null;
    }
    this.isHoldingTransition = false;
    this.recentlyPlayedTransitionSfxUntilMs.clear();
    if (this.playbackRafTimer) {
      clearInterval(this.playbackRafTimer);
      this.playbackRafTimer = null;
    }
    if (this.toastTimeout) {
      clearTimeout(this.toastTimeout);
      this.toastTimeout = null;
    }
    if (this.sfxSearchDebounce) {
      clearTimeout(this.sfxSearchDebounce);
      this.sfxSearchDebounce = null;
    }
    if (this.stickerSearchDebounce) {
      clearTimeout(this.stickerSearchDebounce);
      this.stickerSearchDebounce = null;
    }
    if (this.stockSearchDebounce) {
      clearTimeout(this.stockSearchDebounce);
      this.stockSearchDebounce = null;
    }
    if (this.inspectorAutoSaveTimer) {
      clearTimeout(this.inspectorAutoSaveTimer);
      this.inspectorAutoSaveTimer = null;
    }
    if (this.inspectorSavedResetTimer) {
      clearTimeout(this.inspectorSavedResetTimer);
      this.inspectorSavedResetTimer = null;
    }
    if (this.activeResizeMoveHandler) {
      window.removeEventListener('mousemove', this.activeResizeMoveHandler);
      this.activeResizeMoveHandler = null;
    }
    if (this.activeResizeUpHandler) {
      window.removeEventListener('mouseup', this.activeResizeUpHandler);
      this.activeResizeUpHandler = null;
    }
    if (this.activeFloatMoveHandler) {
      window.removeEventListener('mousemove', this.activeFloatMoveHandler);
      this.activeFloatMoveHandler = null;
    }
    if (this.activeFloatUpHandler) {
      window.removeEventListener('mouseup', this.activeFloatUpHandler);
      this.activeFloatUpHandler = null;
    }
    if (this.projectId) {
      this.signalr.leaveProjectGroup(this.projectId);
    }
    this.sub.unsubscribe();
  }

  loadProject(): void {
    this.projectService.getById(this.projectId).subscribe({
      next: (p) => this.project.set(p),
      error: (err) => console.error('Proje yüklenemedi:', err)
    });
  }

  loadVideo(): void {
    this.videoService.getVideo(this.projectId).subscribe({
      next: (v) => {
        let streamUrl = '';
        if (v.streamUrl) {
          streamUrl = v.streamUrl;
        } else if (v.id) {
          const apiKey = environment.apiKey || 'SUPER_SECRET_OTOEDIT_KEY_123!';
          streamUrl = `${environment.apiUrl}/videos/${v.id}/stream?apiKey=${apiKey}&preferProxy=true`;
        }
        
        if (streamUrl) {
          this.videoUrl.set(streamUrl);
        }
        
        if (v.sure) {
          const parts = v.sure.split(':');
          if (parts.length >= 3) {
            const h = parseInt(parts[0], 10);
            const m = parseInt(parts[1], 10);
            const s = parseFloat(parts[2]);
            this.totalDuration.set((h * 3600) + (m * 60) + s);
          }
        }
      },
      error: () => {
        console.error('Video yüklenemedi.');
      }
    });
  }

  loadEdl(): void {
    this.edlService.getEdl(this.projectId).subscribe({
      next: (res) => this.applyLoadedEdlResponse(res),
      error: (err) => console.error('EDL yüklenemedi:', err)
    });
  }

  private applyLoadedEdlResponse(res: EdlDto, fromHistory = false): void {
    if (!res?.edl) return;
    this.splitMarkers.set([]);
    this.activeOrderedClipIdx = -1;

    // ÖNEMLİ: totalDuration sinyalini her şeyden (ve özellikle seqTimestamp hesabından) ÖNCE güncelle!
    // Aksi halde varsayılan 100sn sınırı nedeniyle 100. saniyeden sonraki tüm katmanlar 01:40'a kırpılır.
    const segs = res.edl.transcript?.segments || [];
    const maxSegEnd = segs.length > 0 ? Math.max(...segs.map((s: any) => Number(s.end) || 0)) : 0;
    const ovs = res.edl.overlays || [];
    const maxOvEnd = ovs.length > 0 ? Math.max(...ovs.map((o: any) => (Number(o.timestamp) || 0) + (Number(o.duration) || 4))) : 0;
    const resolvedDuration = Math.max(
      Number(res.edl.duration) || 0,
      maxSegEnd,
      maxOvEnd
    );
    if (resolvedDuration > 5) {
      this.totalDuration.set(resolvedDuration);
    }

    if (res.edl.overlays && res.edl.overlays.length > 0) {
      let durationFixed = false;
      for (const ov of res.edl.overlays) {
        if (!ov.duration || ov.duration <= 0) {
          ov.duration = ov.sourceDuration && ov.sourceDuration > 0 ? ov.sourceDuration : 5.0;
          durationFixed = true;
        }
      }
      const { overlays, changed } = this.autoAssignOverlayTracks(res.edl.overlays);
      res.edl.overlays = overlays;
      // Geçmiş geri yüklemesinde (Undo/Redo) otomatik patchEdl gönderme — Redo (system_undo) yığınını siler!
      if (!fromHistory && (changed || durationFixed)) {
        this.edlService.patchEdl(this.projectId, {
          overlays: overlays.map(o => ({ id: o.id, trackId: o.trackId, duration: o.duration, action: 'update' } as any))
        }).subscribe({
          error: (err) => console.warn('Katman ayrıştırma kaydedilemedi:', err)
        });
      }
    }
    // Otonom Video Yönetmeni (Faz 6): Eğer henüz proaktif AI önerisi yoksa ilk yüklemede akıllı öneriler üret
    if (!res.edl.suggestions || res.edl.suggestions.length === 0) {
      res.edl.suggestions = this.studio.generateProactiveSuggestions(res.edl);
    }
    this.edl.set(res.edl);
    // Tüm katmanların Canonical Sequence Time (seqTimestamp) değerlerini gerçek totalDuration ve kesim haritasına göre her zaman senkronize et
    if (res.edl.overlays && res.edl.overlays.length > 0) {
      for (const ov of res.edl.overlays) {
        const rawTs = Number(ov.timestamp) || 0;
        ov.seqTimestamp = parseFloat(this.getVisTimeFromRawTime(rawTs).toFixed(2));
      }
    }
    if (res.edl.settings?.subtitlesEnabled !== undefined) {
      this.showSubtitles.set(res.edl.settings.subtitlesEnabled);
    }
    if (res.edl.settings?.normalizeAudio !== undefined) {
      this.normalizeAudio.set(Boolean(res.edl.settings.normalizeAudio));
    }
    // Otomatik tek/çift klip yakınlaştırma (Smart Punch-In ping-pong zoom) hatasını kalıcı olarak devre dışı bırak
    this.smartPunchIn.set(false);
    if (res.edl.settings?.smartPunchIn) {
      res.edl.settings.smartPunchIn = false;
    }
    if (res.edl.settings?.subtitleStyle) {
      this.initSubtitleStyleFromSettings(res.edl.settings.subtitleStyle);
    }
    if (res.edl.settings?.backgroundMusic) {
      this.initBgmFromSettings(res.edl.settings.backgroundMusic);
    } else if (fromHistory) {
      this.bgmUrl.set('');
      this.bgmTitle.set('');
    }
    if (res.edl.settings?.sfxMasterVolume !== undefined && res.edl.settings?.sfxMasterVolume !== null) {
      this.sfxMasterVolume.set(Math.max(0, Math.min(2.0, Number(res.edl.settings.sfxMasterVolume))));
    }
    if (res.edl.settings?.sfxMuted !== undefined) {
      this.sfxMuted.set(Boolean(res.edl.settings.sfxMuted));
    }
    if (res.edl.settings?.colorGrading) {
      const cg = res.edl.settings.colorGrading;
      if (cg.brightness !== undefined) this.videoBrightness.set(cg.brightness);
      if (cg.contrast !== undefined) this.videoContrast.set(cg.contrast);
      if (cg.saturation !== undefined) this.videoSaturation.set(cg.saturation);
      if (cg.temperature !== undefined) this.videoTemperature.set(cg.temperature);
    } else if (fromHistory) {
      this.videoBrightness.set(100);
      this.videoContrast.set(100);
      this.videoSaturation.set(100);
      this.videoTemperature.set(0);
    }
    if (res.edl.duration && res.edl.duration > 5) {
      this.totalDuration.set(res.edl.duration);
    }

    // Seçili overlay / SFX / altyazı / klip ID'lerini güncellenmiş EDL ile uzlaştır (bayat ID bırakma)
    const validOverlayIds = new Set((res.edl.overlays || []).map(o => o.id));
    if (this.selectedOverlayIds().length > 0) {
      const nextOvIds = this.selectedOverlayIds().filter(id => validOverlayIds.has(id));
      if (nextOvIds.length !== this.selectedOverlayIds().length) {
        this.selectedOverlayIds.set(nextOvIds);
      }
    }
    const selId = this.selectedOverlayId();
    if (selId) {
      const ov = res.edl.overlays?.find(o => o.id === selId);
      if (ov) {
        this.inspectorData = {
          ...this.inspectorData,
          ...ov,
          seqTimestamp: this.getOverlaySeqStart(ov)
        };
      } else {
        this.selectedOverlayId.set(null);
      }
    }

    const validSfxIds = new Set((res.edl.sfxClips || []).map(s => s.id));
    if (this.selectedSfxIds().length > 0) {
      const nextSfxIds = this.selectedSfxIds().filter(id => validSfxIds.has(id));
      if (nextSfxIds.length !== this.selectedSfxIds().length) {
        this.selectedSfxIds.set(nextSfxIds);
      }
    }
    const selSfxId = this.selectedSfxId();
    if (selSfxId) {
      const sfx = res.edl.sfxClips?.find(s => s.id === selSfxId);
      if (sfx) {
        const rawStart = Number(sfx.start) || 0;
        const dur = Math.max(0.15, Number(sfx.duration) || 0.5);
        let seqStart = rawStart;
        if (this.isAnyRippleActive()) {
          const range = this.getVisibleRangeFromRawRange(rawStart, dur);
          seqStart = range.visible ? range.seqStart : this.getVisTimeFromRawTime(rawStart);
        } else if (typeof sfx.seqStart === 'number') {
          seqStart = sfx.seqStart;
        }
        this.sfxInspectorData = {
          id: sfx.id,
          name: sfx.name || sfx.title || 'SFX',
          presetId: sfx.presetId || sfx.synthPreset || 'pop-bubble',
          volumePercent: Math.round((sfx.volume ?? 0.85) * 100),
          start: parseFloat(rawStart.toFixed(2)),
          seqStart: parseFloat(seqStart.toFixed(2)),
          duration: parseFloat((sfx.duration || 1.0).toFixed(2))
        };
      } else {
        this.selectedSfxId.set(null);
      }
    }

    const validSubIds = new Set((segs || []).map((s: any) => this.getSubtitleId(s)));
    if (this.selectedSubtitleIds().length > 0) {
      const nextSubIds = this.selectedSubtitleIds().filter(id => validSubIds.has(id));
      if (nextSubIds.length !== this.selectedSubtitleIds().length) {
        this.selectedSubtitleIds.set(nextSubIds);
      }
    }
    const selSubId = this.selectedSubtitleId();
    if (selSubId && !validSubIds.has(selSubId)) {
      this.selectedSubtitleId.set(null);
    }
    if (fromHistory) {
      this.selectedClipIds.set([]);
    }
    // EDL içerisinden gelen gerçek peaks varsa; mevcut dizi ile birebir aynıysa referansı koru ki tüm dalga formları boşuna yeniden çizilmesin
    const incomingPeaks = res.edl.audioPeaks;
    if (incomingPeaks && incomingPeaks.length > 0) {
      const curPeaks = this.audioPeaks();
      const unchanged =
        !!curPeaks &&
        curPeaks.length === incomingPeaks.length &&
        curPeaks[0] === incomingPeaks[0] &&
        curPeaks[Math.floor(curPeaks.length / 2)] === incomingPeaks[Math.floor(incomingPeaks.length / 2)] &&
        curPeaks[curPeaks.length - 1] === incomingPeaks[incomingPeaks.length - 1];
      if (!unchanged) {
        this.audioPeaks.set(incomingPeaks);
      }
    }
    // Eğer eski düşük çözünürlüklü (örn. 1000 noktalı) bir projeyse arka planda otomatik olarak yüksek çözünürlüğe yükselt
    const dur = Math.max(10, res.edl.duration || this.totalDuration() || 60);
    const minHighResPoints = Math.min(24000, Math.max(2000, Math.round(dur * 10)));
    if (!res.edl.audioPeaks || res.edl.audioPeaks.length < minHighResPoints) {
      this.ensureHighResWaveform();
    }
  }

  // --- YÜKSEK ÇÖZÜNÜRLÜKLÜ (ZERO-DRIFT dBFS) GERÇEK SES DALGASI YÜKSELTİCİ ---
  private isUpgradingWaveform = false;

  ensureHighResWaveform(): void {
    if (!this.projectId || this.isUpgradingWaveform) return;
    this.isUpgradingWaveform = true;
    this.isWaveformLoading.set(true);
    console.log('[WAVEFORM:UPGRADE] Eski/Düşük çözünürlüklü dalga formu tespit edildi, yüksek çözünürlüklü (Zero-Drift dBFS) ses verisi talep ediliyor...');

    this.edlService.getHighResWaveform(this.projectId).subscribe({
      next: (peaks) => {
        const dur = Math.max(10, this.totalDuration() || 60);
        const minSafePoints = Math.min(20000, Math.max(1500, Math.round(dur * 8)));
        if (peaks && peaks.length >= minSafePoints && peaks.length > (this.audioPeaks()?.length || 0)) {
          console.log(`[WAVEFORM:UPGRADE_SUCCESS] Yüksek çözünürlüklü dalga formu yüklendi: ${peaks.length} nokta.`);
          this.audioPeaks.set(peaks);
        }
        this.isWaveformLoading.set(false);
        this.isUpgradingWaveform = false;
      },
      error: (err) => {
        console.warn('[WAVEFORM:UPGRADE_WARN] Yüksek çözünürlüklü dalga formu alınamadı:', err);
        this.isWaveformLoading.set(false);
        this.isUpgradingWaveform = false;
      }
    });
  }

  // --- OYNATMA & TRANSPORT İŞLEMLERİ ---
  togglePlayPause(): void {
    const extClip = this.activeExternalV1Clip();
    const extEl = this.extV1PlayerRef?.nativeElement;
    const video = this.videoRef?.nativeElement;

    if (extClip && extEl) {
      if (video && !video.paused) video.pause();
      if (extEl.paused) {
        extEl.muted = (extClip.volume ?? 100) <= 1;
        extEl.volume = Math.max(0, Math.min(1, (extClip.volume ?? 100) / 100));
        const targetExtT = (extClip.sourceStart ?? 0) + Math.max(0, this.activeSeqTime() - extClip.visStart);
        if (Math.abs(extEl.currentTime - targetExtT) > 0.2) {
          try { extEl.currentTime = targetExtT; } catch {}
        }
        extEl.play().then(() => this.isPlaying.set(true)).catch(e => console.warn(e));
      } else {
        extEl.pause();
        this.isPlaying.set(false);
      }
      return;
    }

    if (!video) return;
    if (this.isHoldingTransition) {
      this.cancelTransitionHold();
      video.pause();
      const standby = this.getStandbyVideoElement();
      if (standby && !standby.paused) standby.pause();
      this.isPlaying.set(false);
      return;
    }
    if (video.paused) {
      video.muted = false;
      video.play().then(() => this.isPlaying.set(true)).catch(e => console.warn(e));
    } else {
      video.pause();
      const standby = this.getStandbyVideoElement();
      if (standby && !standby.paused) {
        standby.pause();
      }
      this.isPlaying.set(false);
    }
  }

  onExternalV1LoadedMetadata(event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    const extClip = this.activeExternalV1Clip();
    if (!el || !extClip) return;
    const targetOffset = (extClip.sourceStart ?? 0) + Math.max(0, this.activeSeqTime() - extClip.visStart);
    try {
      el.currentTime = Math.min(Math.max(0, el.duration - 0.05), targetOffset);
    } catch {}
    el.volume = Math.max(0, Math.min(1, (extClip.volume ?? 100) / 100));
    el.muted = (extClip.volume ?? 100) <= 1;
    if (this.isPlaying() && el.paused) {
      el.play().catch(() => {});
    }
  }

  onExternalV1TimeUpdate(): void {
    const extEl = this.extV1PlayerRef?.nativeElement;
    const extClip = this.activeExternalV1Clip();
    if (!extEl || !extClip || this.isScrubbing) return;
    const srcStart = Number(extClip.sourceStart ?? 0);
    const srcEnd = Number(extClip.sourceEnd ?? (srcStart + extClip.duration));
    const localPos = Math.max(0, extEl.currentTime - srcStart);
    const nextSeq = Math.min(extClip.visEnd, extClip.visStart + localPos);
    this.activeSeqTime.set(nextSeq);
    this.syncOverlayVideos(false);

    if (!extEl.paused && extEl.currentTime >= srcEnd - 0.05) {
      const orderedVis = this.clips().filter(c => c.isVisibleClip);
      const curIdx = orderedVis.findIndex(c => c.id === extClip.id);
      const nextClip = curIdx >= 0 && curIdx + 1 < orderedVis.length ? orderedVis[curIdx + 1] : null;
      extEl.pause();
      if (!nextClip) {
        this.isPlaying.set(false);
        return;
      }
      this.activeOrderedClipIdx = curIdx + 1;
      this.activeSeqTime.set(nextClip.visStart);
      if (nextClip.isExternal || nextClip.sourceUrl) {
        setTimeout(() => {
          const el2 = this.extV1PlayerRef?.nativeElement;
          if (el2) {
            el2.currentTime = Number(nextClip.sourceStart ?? 0);
            el2.play().catch(() => {});
          }
        }, 16);
      } else {
        const v = this.videoRef?.nativeElement;
        if (v) {
          v.currentTime = nextClip.start;
          this.currentTime.set(nextClip.start);
          v.play().then(() => this.isPlaying.set(true)).catch(() => {});
        }
      }
    }
  }

  skipSeconds(seconds: number): void {
    const video = this.videoRef?.nativeElement;
    if (!video) return;
    this.recentlyPlayedTransitionSfxUntilMs.clear();
    const shouldResume = this.isHoldingTransition && this.isPlaying();
    if (this.isHoldingTransition) {
      this.cancelTransitionHold();
    }
    let newTime: number;
    if (this.isAnyRippleActive()) {
      const curVis = this.getVisTimeFromRawTime(video.currentTime);
      const targetVis = Math.max(0, Math.min(this.visibleDuration(), curVis + seconds));
      newTime = this.getRawTimeFromVisTime(targetVis, seconds >= 0);
    } else {
      newTime = Math.max(0, Math.min(this.totalDuration(), video.currentTime + seconds));
    }
    video.currentTime = newTime;
    this.currentTime.set(newTime);
    if (shouldResume) {
      video.play().catch(() => {});
    }
  }

  toggleFullscreen(): void {
    const target = this.playerStageNode || this.videoRef?.nativeElement;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(e => console.warn(e));
    } else {
      target.requestFullscreen().catch(e => console.warn(e));
    }
  }

  stepFrames(deltaFrames: number): void {
    const video = this.videoRef?.nativeElement;
    if (video && !video.paused) {
      video.pause();
      this.isPlaying.set(false);
    }
    const deltaSec = deltaFrames / 30;
    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      const targetSeq = Math.max(0, Math.min(this.activeTimelineDuration(), this.getPlayheadSeqTime() + deltaSec));
      this.seekToSequenceTime(targetSeq);
      return;
    }
    this.skipSeconds(deltaSec);
  }

  seekToBoundary(edge: 'start' | 'end'): void {
    this.recentlyPlayedTransitionSfxUntilMs.clear();
    if (this.isHoldingTransition) {
      this.cancelTransitionHold();
    }
    const video = this.videoRef?.nativeElement;
    if (video && !video.paused) {
      video.pause();
      this.isPlaying.set(false);
    }
    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      this.seekToSequenceTime(edge === 'start' ? 0 : Math.max(0, this.activeTimelineDuration() - 0.05));
      return;
    }
    if (this.isAnyRippleActive()) {
      const targetVis = edge === 'start' ? 0 : Math.max(0, this.visibleDuration() - 0.05);
      const rawT = this.getRawTimeFromVisTime(targetVis, edge === 'start');
      if (video) video.currentTime = rawT;
      this.currentTime.set(rawT);
    } else {
      const rawT = edge === 'start' ? 0 : Math.max(0, this.totalDuration() - 0.05);
      if (video) video.currentTime = rawT;
      this.currentTime.set(rawT);
    }
  }

  onMonitorScrubInput(targetTime: number): void {
    const t = Math.max(0, Number(targetTime) || 0);
    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      this.seekToSequenceTime(t);
      return;
    }
    const v = this.videoRef?.nativeElement;
    if (this.isAnyRippleActive()) {
      const rawT = this.getRawTimeFromVisTime(t, true);
      if (v) v.currentTime = rawT;
      this.currentTime.set(rawT);
    } else {
      if (v) v.currentTime = t;
      this.currentTime.set(t);
    }
  }

  toggleTopMenu(menu: 'file' | 'edit' | 'view' | 'ai'): void {
    this.showCutsMenu.set(false);
    this.activeTopMenu.set(this.activeTopMenu() === menu ? null : menu);
  }

  applyWorkspacePreset(preset: 'edit' | 'captions' | 'color' | 'audio'): void {
    this.activeWorkspace.set(preset);
    if (preset === 'edit') {
      this.leftPanelCollapsed.set(false);
      this.rightPanelCollapsed.set(false);
      this.bottomLeftCollapsed.set(false);
      this.focusDockPanel('inspector');
      this.focusDockPanel('color');
      this.focusDockPanel('media');
    } else if (preset === 'captions') {
      this.leftPanelCollapsed.set(false);
      this.rightPanelCollapsed.set(false);
      this.bottomLeftCollapsed.set(false);
      this.showSubtitles.set(true);
      this.focusDockPanel('transcript');
    } else if (preset === 'color') {
      this.rightPanelCollapsed.set(false);
      this.focusDockPanel('color');
    } else if (preset === 'audio') {
      this.bottomLeftCollapsed.set(false);
      this.rightPanelCollapsed.set(false);
      this.focusDockPanel('sfx');
    }
    this.saveNleLayoutPrefs();
  }

  getPanelTemplate(panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): TemplateRef<any> | null {
    switch (panelId) {
      case 'media': return this.panelMediaTpl || null;
      case 'sfx': return this.panelSfxTpl || null;
      case 'ai': return this.panelAiTpl || null;
      case 'transcript': return this.panelTranscriptTpl || null;
      case 'layers': return this.panelLayersTpl || null;
      case 'inspector': return this.panelInspectorTpl || null;
      case 'color': return this.panelColorTpl || null;
    }
  }

  selectZoneTab(zone: 'topLeft' | 'topRight' | 'bottomLeft', panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): void {
    this.activePanel.set(zone);
    this.zoneActivePanel.update(prev => ({ ...prev, [zone]: panelId }));
    if (panelId === 'media' || panelId === 'sfx' || panelId === 'transcript') {
      this.activeTab.set(panelId);
    } else if (panelId === 'ai') {
      this.activeTab.set('chat');
    } else if (panelId === 'layers') {
      this.activeTab.set('overlays');
    }
    this.saveNleLayoutPrefs();
  }

  focusDockPanel(panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): void {
    const zones = this.dockZones();
    (['topLeft', 'topRight', 'bottomLeft'] as const).forEach(z => {
      if (zones[z].includes(panelId)) {
        if (z === 'topLeft') this.leftPanelCollapsed.set(false);
        if (z === 'topRight') this.rightPanelCollapsed.set(false);
        if (z === 'bottomLeft') this.bottomLeftCollapsed.set(false);
        this.selectZoneTab(z, panelId);
      }
    });
    const fp = this.floatingPanels().find(f => f.id === panelId);
    if (fp) {
      this.bringFloatingPanelToFront(panelId);
    }
  }

  onPanelTabDragStart(event: DragEvent, panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): void {
    this.draggingPanelId.set(panelId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', panelId);
    }
  }

  onPanelTabDragEnd(): void {
    this.draggingPanelId.set(null);
    this.dragOverZone.set(null);
  }

  onDockZoneDragOver(event: DragEvent, zone: 'topLeft' | 'topRight' | 'bottomLeft'): void {
    if (!this.draggingPanelId()) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.dragOverZone() !== zone) {
      this.dragOverZone.set(zone);
    }
  }

  onDockZoneDragLeave(zone: 'topLeft' | 'topRight' | 'bottomLeft'): void {
    if (this.dragOverZone() === zone) {
      this.dragOverZone.set(null);
    }
  }

  onDockZoneDrop(event: DragEvent, targetZone: 'topLeft' | 'topRight' | 'bottomLeft', beforePanelId?: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): void {
    event.preventDefault();
    event.stopPropagation();
    const pid = (this.draggingPanelId() || event.dataTransfer?.getData('text/plain')) as any;
    this.draggingPanelId.set(null);
    this.dragOverZone.set(null);
    if (!pid || !this.panelMeta[pid as keyof typeof this.panelMeta]) return;

    this.floatingPanels.update(list => list.filter(f => f.id !== pid));
    const current = this.dockZones();
    const nextZones: Record<'topLeft' | 'topRight' | 'bottomLeft', any[]> = {
      topLeft: current.topLeft.filter(x => x !== pid),
      topRight: current.topRight.filter(x => x !== pid),
      bottomLeft: current.bottomLeft.filter(x => x !== pid),
    };
    if (beforePanelId && nextZones[targetZone].includes(beforePanelId)) {
      const idx = nextZones[targetZone].indexOf(beforePanelId);
      nextZones[targetZone].splice(idx, 0, pid);
    } else {
      nextZones[targetZone].push(pid);
    }
    this.dockZones.set(nextZones);

    const nextActive = { ...this.zoneActivePanel() };
    (['topLeft', 'topRight', 'bottomLeft'] as const).forEach(z => {
      if (!nextZones[z].includes(nextActive[z]) && nextZones[z].length > 0) {
        nextActive[z] = nextZones[z][0];
      }
    });
    nextActive[targetZone] = pid;
    this.zoneActivePanel.set(nextActive);

    if (targetZone === 'topLeft') this.leftPanelCollapsed.set(false);
    if (targetZone === 'topRight') this.rightPanelCollapsed.set(false);
    if (targetZone === 'bottomLeft') this.bottomLeftCollapsed.set(false);
    this.activePanel.set(targetZone);
    this.saveNleLayoutPrefs();
  }

  floatPanel(panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx'): void {
    if (this.floatingPanels().some(f => f.id === panelId)) {
      this.bringFloatingPanelToFront(panelId);
      return;
    }
    const zones = this.dockZones();
    const nextZones = {
      topLeft: zones.topLeft.filter(x => x !== panelId),
      topRight: zones.topRight.filter(x => x !== panelId),
      bottomLeft: zones.bottomLeft.filter(x => x !== panelId),
    };
    this.dockZones.set(nextZones);
    const nextActive = { ...this.zoneActivePanel() };
    (['topLeft', 'topRight', 'bottomLeft'] as const).forEach(z => {
      if (!nextZones[z].includes(nextActive[z]) && nextZones[z].length > 0) {
        nextActive[z] = nextZones[z][0];
      }
    });
    this.zoneActivePanel.set(nextActive);

    const offset = this.floatingPanels().length * 24;
    this.floatingZCounter += 1;
    this.floatingPanels.update(list => [
      ...list,
      {
        id: panelId,
        x: Math.max(40, Math.round(window.innerWidth * 0.34) + offset),
        y: Math.max(44, 68 + offset),
        width: 340,
        height: 480,
        zIndex: this.floatingZCounter,
      },
    ]);
    this.saveNleLayoutPrefs();
  }

  dockPanelBack(panelId: 'inspector' | 'ai' | 'transcript' | 'color' | 'layers' | 'media' | 'sfx', targetZone: 'topLeft' | 'topRight' | 'bottomLeft' = 'topRight'): void {
    this.floatingPanels.update(list => list.filter(f => f.id !== panelId));
    const zones = this.dockZones();
    const nextZones = {
      topLeft: zones.topLeft.filter(x => x !== panelId),
      topRight: zones.topRight.filter(x => x !== panelId),
      bottomLeft: zones.bottomLeft.filter(x => x !== panelId),
    };
    nextZones[targetZone].push(panelId);
    this.dockZones.set(nextZones);
    this.selectZoneTab(targetZone, panelId);
    if (targetZone === 'topLeft') this.leftPanelCollapsed.set(false);
    if (targetZone === 'topRight') this.rightPanelCollapsed.set(false);
    if (targetZone === 'bottomLeft') this.bottomLeftCollapsed.set(false);
    this.saveNleLayoutPrefs();
  }

  bringFloatingPanelToFront(panelId: string): void {
    this.floatingZCounter += 1;
    const topZ = this.floatingZCounter;
    this.floatingPanels.update(list => list.map(f => f.id === panelId ? { ...f, zIndex: topZ } : f));
  }

  startFloatingPanelDrag(event: MouseEvent, panelId: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.bringFloatingPanelToFront(panelId);
    const startX = event.clientX;
    const startY = event.clientY;
    const target = this.floatingPanels().find(f => f.id === panelId);
    if (!target) return;
    const origX = target.x;
    const origY = target.y;

    const onMove = (mv: MouseEvent) => {
      const nx = Math.max(0, Math.min(window.innerWidth - 160, origX + (mv.clientX - startX)));
      const ny = Math.max(32, Math.min(window.innerHeight - 80, origY + (mv.clientY - startY)));
      this.floatingPanels.update(list => list.map(f => f.id === panelId ? { ...f, x: nx, y: ny } : f));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.activeFloatMoveHandler = null;
      this.activeFloatUpHandler = null;
      this.saveNleLayoutPrefs();
    };
    if (this.activeFloatMoveHandler) window.removeEventListener('mousemove', this.activeFloatMoveHandler);
    if (this.activeFloatUpHandler) window.removeEventListener('mouseup', this.activeFloatUpHandler);
    this.activeFloatMoveHandler = onMove;
    this.activeFloatUpHandler = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  startFloatingPanelResize(event: MouseEvent, panelId: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.bringFloatingPanelToFront(panelId);
    const startX = event.clientX;
    const startY = event.clientY;
    const target = this.floatingPanels().find(f => f.id === panelId);
    if (!target) return;
    const origW = target.width;
    const origH = target.height;

    const onMove = (mv: MouseEvent) => {
      const nw = Math.max(260, Math.min(720, origW + (mv.clientX - startX)));
      const nh = Math.max(240, Math.min(window.innerHeight - 60, origH + (mv.clientY - startY)));
      this.floatingPanels.update(list => list.map(f => f.id === panelId ? { ...f, width: nw, height: nh } : f));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.activeFloatMoveHandler = null;
      this.activeFloatUpHandler = null;
      this.saveNleLayoutPrefs();
    };
    if (this.activeFloatMoveHandler) window.removeEventListener('mousemove', this.activeFloatMoveHandler);
    if (this.activeFloatUpHandler) window.removeEventListener('mouseup', this.activeFloatUpHandler);
    this.activeFloatMoveHandler = onMove;
    this.activeFloatUpHandler = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  loadNleLayoutPrefs(): void {
    try {
      const raw = localStorage.getItem('otoedit_filmcraft_dock_v4');
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.leftPanelWidth === 'number') this.leftPanelWidth.set(Math.max(220, Math.min(480, p.leftPanelWidth)));
      if (typeof p.rightPanelWidth === 'number') this.rightPanelWidth.set(Math.max(240, Math.min(460, p.rightPanelWidth)));
      if (typeof p.bottomLeftWidth === 'number') this.bottomLeftWidth.set(Math.max(200, Math.min(480, p.bottomLeftWidth)));
      if (typeof p.topAreaPercent === 'number') this.topAreaPercent.set(Math.max(32, Math.min(72, p.topAreaPercent)));
      if (typeof p.leftPanelCollapsed === 'boolean') this.leftPanelCollapsed.set(p.leftPanelCollapsed);
      if (typeof p.rightPanelCollapsed === 'boolean') this.rightPanelCollapsed.set(p.rightPanelCollapsed);
      if (typeof p.bottomLeftCollapsed === 'boolean') this.bottomLeftCollapsed.set(p.bottomLeftCollapsed);
      if (p.dockZones && p.dockZones.topLeft && p.dockZones.topRight && p.dockZones.bottomLeft) {
        this.dockZones.set(p.dockZones);
      }
      if (p.zoneActivePanel) {
        this.zoneActivePanel.set(p.zoneActivePanel);
      }
      if (Array.isArray(p.floatingPanels)) {
        this.floatingPanels.set(p.floatingPanels);
      }
    } catch {
      // ignore invalid stored prefs
    }
  }

  saveNleLayoutPrefs(): void {
    try {
      localStorage.setItem('otoedit_filmcraft_dock_v4', JSON.stringify({
        leftPanelWidth: this.leftPanelWidth(),
        rightPanelWidth: this.rightPanelWidth(),
        bottomLeftWidth: this.bottomLeftWidth(),
        topAreaPercent: this.topAreaPercent(),
        leftPanelCollapsed: this.leftPanelCollapsed(),
        rightPanelCollapsed: this.rightPanelCollapsed(),
        bottomLeftCollapsed: this.bottomLeftCollapsed(),
        dockZones: this.dockZones(),
        zoneActivePanel: this.zoneActivePanel(),
        floatingPanels: this.floatingPanels(),
      }));
    } catch {
      // ignore storage quota errors
    }
  }

  resetNleLayout(): void {
    this.leftPanelWidth.set(276);
    this.rightPanelWidth.set(276);
    this.bottomLeftWidth.set(276);
    this.topAreaPercent.set(52);
    this.leftPanelCollapsed.set(false);
    this.rightPanelCollapsed.set(false);
    this.bottomLeftCollapsed.set(false);
    this.floatingPanels.set([]);
    this.dockZones.set({
      topLeft: ['inspector', 'ai', 'transcript'],
      topRight: ['color', 'layers'],
      bottomLeft: ['media', 'sfx'],
    });
    this.zoneActivePanel.set({
      topLeft: 'inspector',
      topRight: 'color',
      bottomLeft: 'media',
    });
    this.saveNleLayoutPrefs();
    this.showEditorToast('Çalışma alanı FilmCraft varsayılanına sıfırlandı');
  }

  startLayoutResize(event: MouseEvent, axis: 'left' | 'right' | 'bottomLeft' | 'horizontal'): void {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeftW = this.leftPanelWidth();
    const startRightW = this.rightPanelWidth();
    const startBottomLeftW = this.bottomLeftWidth();
    const startTopPct = this.topAreaPercent();
    const viewH = Math.max(400, window.innerHeight - 54);

    if (axis === 'left' && this.leftPanelCollapsed()) this.leftPanelCollapsed.set(false);
    if (axis === 'right' && this.rightPanelCollapsed()) this.rightPanelCollapsed.set(false);
    if (axis === 'bottomLeft' && this.bottomLeftCollapsed()) this.bottomLeftCollapsed.set(false);

    const onMove = (mv: MouseEvent) => {
      if (axis === 'left') {
        this.leftPanelWidth.set(Math.round(Math.max(220, Math.min(480, startLeftW + (mv.clientX - startX)))));
      } else if (axis === 'right') {
        this.rightPanelWidth.set(Math.round(Math.max(240, Math.min(460, startRightW - (mv.clientX - startX)))));
      } else if (axis === 'bottomLeft') {
        this.bottomLeftWidth.set(Math.round(Math.max(200, Math.min(480, startBottomLeftW + (mv.clientX - startX)))));
      } else {
        const deltaPct = ((mv.clientY - startY) / viewH) * 100;
        this.topAreaPercent.set(parseFloat(Math.max(32, Math.min(72, startTopPct + deltaPct)).toFixed(1)));
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.activeResizeMoveHandler = null;
      this.activeResizeUpHandler = null;
      this.saveNleLayoutPrefs();
    };

    if (this.activeResizeMoveHandler) window.removeEventListener('mousemove', this.activeResizeMoveHandler);
    if (this.activeResizeUpHandler) window.removeEventListener('mouseup', this.activeResizeUpHandler);
    this.activeResizeMoveHandler = onMove;
    this.activeResizeUpHandler = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  seekToTranscript(time: number): void {
    console.log(`[TRANSCRIPT:SEEK] Transkript üzerinden süreye atlandı: ${time.toFixed(2)}s`);
    this.recentlyPlayedTransitionSfxUntilMs.clear();
    const shouldResume = this.isHoldingTransition && this.isPlaying();
    if (this.isHoldingTransition) {
      this.cancelTransitionHold();
    }
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = time;
      if (shouldResume) {
        this.videoRef.nativeElement.play().catch(() => {});
      }
    }
    this.currentTime.set(time);
  }

  // --- GERİ AL & İLERİ AL (UNDO / REDO) ---
  private flushPendingAutoSavesBeforeHistory(): void {
    if (this.inspectorAutoSaveTimer) {
      clearTimeout(this.inspectorAutoSaveTimer);
      this.inspectorAutoSaveTimer = null;
      this.saveInspector();
    }
    if (this.inspectorSavedResetTimer) {
      clearTimeout(this.inspectorSavedResetTimer);
      this.inspectorSavedResetTimer = null;
    }
    this.inspectorSaveState.set('idle');
  }

  undo(): void {
    if (!this.projectId) return;
    this.flushPendingAutoSavesBeforeHistory();
    this.historyPendingCount.update(c => c + 1);
    this.edlService.undoEdl(this.projectId).subscribe({
      next: (res) => {
        this.historyPendingCount.update(c => Math.max(0, c - 1));
        if (res?.edl) {
          this.applyLoadedEdlResponse(res, true);
        } else {
          this.loadEdl();
        }
        this.showEditorToast('İşlem geri alındı (Ctrl+Z)', '↩️');
      },
      error: (err) => {
        this.historyPendingCount.update(c => Math.max(0, c - 1));
        const msg = (err?.error?.message || err?.message || '').toLowerCase();
        if (err?.status === 400 || err?.status === 404 || msg.includes('bulunamad')) {
          this.showEditorToast('Geri alınacak işlem kalmadı', 'ℹ️');
        } else {
          console.warn('Undo hatası:', err);
          this.showEditorToast('Geri alma başarısız oldu', '⚠️');
        }
      }
    });
  }

  redo(): void {
    if (!this.projectId) return;
    if (this.inspectorAutoSaveTimer) {
      clearTimeout(this.inspectorAutoSaveTimer);
      this.inspectorAutoSaveTimer = null;
    }
    this.historyPendingCount.update(c => c + 1);
    this.edlService.redoEdl(this.projectId).subscribe({
      next: (res) => {
        this.historyPendingCount.update(c => Math.max(0, c - 1));
        if (res?.edl) {
          this.applyLoadedEdlResponse(res, true);
        } else {
          this.loadEdl();
        }
        this.showEditorToast('İşlem ileri alındı (Ctrl+Y)', '↪️');
      },
      error: (err) => {
        this.historyPendingCount.update(c => Math.max(0, c - 1));
        const msg = (err?.error?.message || err?.message || '').toLowerCase();
        if (err?.status === 400 || err?.status === 404 || msg.includes('bulunamad')) {
          this.showEditorToast('İleri alınacak işlem kalmadı', 'ℹ️');
        } else {
          console.warn('Redo hatası:', err);
          this.showEditorToast('İleri alma başarısız oldu', '⚠️');
        }
      }
    });
  }

  private setContextMenuClamped(state: ContextMenuState): void {
    const initialX = Math.max(8, Math.min(window.innerWidth - 240, state.x));
    const initialY = Math.max(8, Math.min(window.innerHeight - 360, state.y));
    this.contextMenu.set({ ...state, x: initialX, y: initialY });
    requestAnimationFrame(() => {
      const el = this.contextMenuElRef?.nativeElement;
      const cur = this.contextMenu();
      if (!el || !cur) return;
      const rect = el.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 12);
      const maxY = Math.max(8, window.innerHeight - rect.height - 12);
      const clampedX = Math.max(8, Math.min(maxX, state.x));
      const clampedY = Math.max(8, Math.min(maxY, state.y));
      if (Math.abs(clampedX - cur.x) > 1 || Math.abs(clampedY - cur.y) > 1) {
        this.contextMenu.set({ ...cur, x: clampedX, y: clampedY });
      }
    });
  }

  // --- SAĞ TIK BAĞLAM MENÜSÜ (CONTEXT MENU) ---
  openClipContextMenu(event: MouseEvent, clip: any): void {
    event.preventDefault();
    event.stopPropagation();
    const seekTime = this.getTimeAtClientX(event.clientX);
    if (!this.selectedClipIds().includes(clip.id)) {
      this.clearSubtitleSelection();
      this.selectedOverlayId.set(null);
      this.selectedOverlayIds.set([]);
      this.selectedSfxId.set(null);
      this.selectedSfxIds.set([]);
      this.selectedClipIds.set([clip.id]);
    }
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'clip',
      targetClip: clip,
      seekTime
    });
  }

  openOverlayContextMenu(event: MouseEvent, ov: OverlayItem): void {
    event.preventDefault();
    event.stopPropagation();
    const seekTime = this.getTimeAtClientX(event.clientX);
    this.selectOverlay(ov.id);
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'overlay',
      targetOverlay: ov,
      seekTime
    });
  }

  openSubtitleContextMenu(event: MouseEvent, seg: any): void {
    event.preventDefault();
    event.stopPropagation();
    const seekTime = this.getTimeAtClientX(event.clientX);
    this.selectSubtitle(seg);
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'subtitle',
      targetSubtitle: seg,
      seekTime
    });
  }

  openBgmContextMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'bgm',
      seekTime: this.getTimeAtClientX(event.clientX)
    });
  }

  openTimelineContextMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const time = this.getTimeAtClientX(event.clientX);
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'timeline',
      seekTime: time
    });
  }

  closeContextMenu(): void {
    this.contextMenu.set(null);
    if (this.showSpeedMenu()) {
      this.showSpeedMenu.set(false);
    }
    if (this.activeTopMenu()) {
      this.activeTopMenu.set(null);
    }
    if (this.showCutsMenu()) {
      this.showCutsMenu.set(false);
    }
  }

  splitClipAtPlayhead(clip?: any): void {
    this.performPersistentClipSplit(this.currentTime(), clip);
    this.closeContextMenu();
  }

  splitClipAtTarget(clip?: any, targetRawTime?: number): void {
    const t = typeof targetRawTime === 'number' && !isNaN(targetRawTime) ? targetRawTime : this.currentTime();
    this.performPersistentClipSplit(t, clip);
    this.closeContextMenu();
  }

  private performPersistentClipSplit(splitTime: number, targetClip?: any): void {
    const t = parseFloat(splitTime.toFixed(3));
    const allClips = this.clips();
    const clipToSplit = targetClip || allClips.find(c => !c.isCut && t > c.start + 0.02 && t < c.end - 0.02);

    if (!clipToSplit || clipToSplit.isCut || t <= clipToSplit.start + 0.02 || t >= clipToSplit.end - 0.02) {
      if (clipToSplit && !clipToSplit.isCut) {
        this.showEditorToast('Klip en az 1 kare (0.02 sn) genişlikte bölünebilir.', '✂️');
      }
      return;
    }

    this.splitMarkers.update(m => (m.some(x => Math.abs(x - t) < 0.02) ? m : [...m, t]));

    // Kliplerin sırası değiştirilmediyse (standart kronolojik timeline), 400 klibi klonlamak yerine
    // yalnızca hafif splitPoints dizisini güncelle -> O(1) anlık bölme, sıfır timeline yenilenmesi!
    const customClips = this.activeVideoClips().filter(vc => !vc.sourceUrl);
    let hasReordered = false;
    let prevStart = -1;
    for (const vc of customClips) {
      if (!vc.isCut) {
        const s = Number(vc.start) || 0;
        if (s < prevStart - 0.05) {
          hasReordered = true;
          break;
        }
        prevStart = s;
      }
    }

    if (!hasReordered) {
      const existingPoints = this.activeEdl()?.settings?.splitPoints || [];
      if (!existingPoints.some(x => Math.abs(x - t) < 0.02)) {
        const nextPoints = [...existingPoints, t].sort((a, b) => a - b);
        const patch: EdlPatchDto = { settings: { splitPoints: nextPoints } };
        this.applyOptimisticPatch(patch);
        this.edlService.patchEdl(this.projectId, patch).subscribe();
      } else {
        this.showEditorToast('Klip en az 1 kare (0.02 sn) genişlikte bölünebilir.', '✂️');
        return;
      }
      const rightPartId = `clip_${Math.round(t * 1000)}_${Math.round(clipToSplit.end * 1000)}`;
      this.selectedClipIds.set([rightPartId]);
      return;
    }

    const currentSnapshot = this.buildCurrentVideoClipsSnapshot();
    const idx = currentSnapshot.findIndex(c => c.id === clipToSplit.id);
    if (idx === -1) return;

    const orig = currentSnapshot[idx];
    const dur1 = parseFloat((t - orig.start).toFixed(3));
    const dur2 = parseFloat((orig.end - t).toFixed(3));
    if (dur1 < 0.02 || dur2 < 0.02) {
      this.showEditorToast('Klip en az 1 kare (0.02 sn) genişlikte bölünebilir.', '✂️');
      return;
    }

    const part1: VideoClipItem = {
      ...orig,
      id: `vclip_${Math.round(orig.start * 1000)}_${Math.round(t * 1000)}`,
      end: t,
      duration: dur1
    };
    const part2: VideoClipItem = {
      ...orig,
      id: `vclip_${Math.round(t * 1000)}_${Math.round(orig.end * 1000)}`,
      start: t,
      duration: dur2
    };

    const nextList = [...currentSnapshot];
    nextList.splice(idx, 1, part1, part2);
    nextList.forEach((item, i) => {
      item.order = i;
      item.title = `Sahne ${i + 1}`;
      if (!item.sourceUrl) {
        item.label = `Klip ${i + 1}`;
      }
    });

    const patch: EdlPatchDto = {
      videoClips: nextList,
      settings: { videoClips: nextList }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
    this.selectedClipIds.set([part2.id]);
  }

  deleteClip(clip: any): void {
    const newCut = { 
      id: `manual_cut_${Date.now()}`, 
      start: clip.start, 
      end: clip.end, 
      reason: 'Manuel kesim',
      action: 'add' as const
    };
    this.applyOptimisticPatch({ cuts: [newCut as any] });
    this.selectedClipIds.set([]);
    this.closeContextMenu();
    this.advancePlayheadPastCut(clip.start, clip.end);
    this.edlService.patchEdl(this.projectId, {
      cuts: [newCut as any]
    }).subscribe({
      error: () => this.loadEdl()
    });
  }

  private advancePlayheadPastCut(cutStart: number, cutEnd: number): void {
    const cur = this.currentTime();
    if (cur < cutStart || cur >= cutEnd) return;
    const nextKeep = this.clips().find(c => !c.isCut && c.start >= cutEnd - 0.02);
    const target = nextKeep ? nextKeep.start : Math.max(0, cutStart);
    this.currentTime.set(target);
    if (this.videoRef?.nativeElement && !this.videoRef.nativeElement.seeking) {
      try { this.videoRef.nativeElement.currentTime = target; } catch {}
    }
  }

  restoreClip(clip: any): void {
    if (clip.cutObj?.id) {
      const removeAction = { id: clip.cutObj.id, start: 0, end: 0, action: 'remove' as const } as any;
      this.applyOptimisticPatch({ cuts: [removeAction] });
      this.closeContextMenu();
      this.edlService.patchEdl(this.projectId, {
        cuts: [removeAction]
      }).subscribe({
        error: () => this.loadEdl()
      });
    }
  }

  duplicateOverlay(overlayId: string): void {
    const currentOverlays = this.activeEdl()?.overlays || [];
    const ov = currentOverlays.find(o => o.id === overlayId);
    if (!ov) return;
    if (this.isTrackLocked(Number(ov.trackId) || 1)) {
      this.showEditorToast(`T${ov.trackId || 1} katmanı kilitli`, '🔒');
      return;
    }
    
    const newId = `ov_${ov.type}_${Date.now()}`;
    const origSeqStart = this.getOverlaySeqStart(ov);
    const seqDur = Math.max(0.2, this.getOverlaySeqDuration(ov) || ov.duration || 3.0);
    const preferredUpperTrack = (Number(ov.trackId) || 1) + 1;
    const targetTrack = this.findFirstAvailableTrackAtSeqRange(newId, origSeqStart, seqDur, preferredUpperTrack);
    const rawProjected = this.projectSeqRangeToRaw(origSeqStart, seqDur);
    
    const duplicated: any = {
      ...ov,
      id: newId,
      timestamp: rawProjected.rawStart,
      seqTimestamp: parseFloat(origSeqStart.toFixed(2)),
      seqDuration: parseFloat(seqDur.toFixed(2)),
      duration: rawProjected.rawDuration,
      trackId: targetTrack,
      content: ov.type === 'text' ? `${ov.content || 'Metin'} (Kopya)` : ov.content,
      action: 'add'
    };
    
    this.applyOptimisticPatch({ overlays: [duplicated] });
    this.selectOverlay(newId);
    this.edlService.patchEdl(this.projectId, {
      overlays: [duplicated]
    }).subscribe({
      error: (err) => console.error('Katman kopyalanamadı:', err)
    });
  }

  duplicateSelectedItems(): void {
    const ovIds = Array.from(new Set([
      ...this.selectedOverlayIds(),
      ...(this.selectedOverlayId() ? [this.selectedOverlayId()!] : [])
    ]));
    const sfxIds = Array.from(new Set([
      ...this.selectedSfxIds(),
      ...(this.selectedSfxId() ? [this.selectedSfxId()!] : [])
    ]));

    const addedOverlays: OverlayItem[] = [];
    const addedSfx: EdlSfxClip[] = [];
    const baseTs = Date.now();

    if (ovIds.length > 0) {
      const currentOverlays = this.activeEdl()?.overlays || [];
      for (let i = 0; i < ovIds.length; i++) {
        const ov = currentOverlays.find(o => o.id === ovIds[i]);
        if (!ov) continue;
        if (this.isTrackLocked(Number(ov.trackId) || 1)) {
          this.showEditorToast(`T${ov.trackId || 1} katmanı kilitli`, '🔒');
          continue;
        }
        const newId = `ov_${ov.type}_${baseTs}_${i}`;
        const origSeqStart = this.getOverlaySeqStart(ov);
        const seqDur = Math.max(0.2, this.getOverlaySeqDuration(ov) || ov.duration || 3.0);
        const preferredUpperTrack = (Number(ov.trackId) || 1) + 1;
        const targetTrack = this.findFirstAvailableTrackAtSeqRange(newId, origSeqStart, seqDur, preferredUpperTrack, addedOverlays);
        const rawProjected = this.projectSeqRangeToRaw(origSeqStart, seqDur);
        addedOverlays.push({
          ...JSON.parse(JSON.stringify(ov)),
          id: newId,
          timestamp: rawProjected.rawStart,
          seqTimestamp: parseFloat(origSeqStart.toFixed(2)),
          seqDuration: parseFloat(seqDur.toFixed(2)),
          duration: rawProjected.rawDuration,
          trackId: targetTrack,
          content: ov.type === 'text' ? `${ov.content || 'Metin'} (Kopya)` : ov.content,
          action: 'add'
        });
      }
    }

    if (sfxIds.length > 0) {
      const currentSfx = this.sfxClips();
      for (let i = 0; i < sfxIds.length; i++) {
        const sfx = currentSfx.find(s => s.id === sfxIds[i]);
        if (!sfx) continue;
        const dur = Math.max(0.15, Number(sfx.duration) || 0.8);
        const rawStart = parseFloat(((Number(sfx.start) || 0) + 0.15).toFixed(2));
        const seqStart = this.isAnyRippleActive()
          ? this.getVisTimeFromRawTime(rawStart)
          : parseFloat(((Number(sfx.seqStart ?? sfx.start) || 0) + 0.15).toFixed(2));
        addedSfx.push({
          ...JSON.parse(JSON.stringify(sfx)),
          id: `sfx_${baseTs}_${i}`,
          start: rawStart,
          seqStart: parseFloat(seqStart.toFixed(2)),
          duration: parseFloat(dur.toFixed(2)),
          action: 'add'
        });
      }
    }

    if (addedOverlays.length === 0 && addedSfx.length === 0) {
      if (this.canCopySelected()) {
        if (this.copySelectedItem(true)) {
          this.pasteCopiedItem();
        }
      } else {
        this.showEditorToast('Çoğaltılacak bir öğe seçin', 'ℹ️');
      }
      return;
    }

    const patch: EdlPatchDto = {};
    if (addedOverlays.length > 0) patch.overlays = addedOverlays;
    if (addedSfx.length > 0) patch.sfxClips = addedSfx;

    this.applyOptimisticPatch(patch);
    if (addedOverlays.length > 0) {
      this.selectedOverlayIds.set(addedOverlays.map(o => o.id));
      this.selectOverlay(addedOverlays[addedOverlays.length - 1].id);
    }
    if (addedSfx.length > 0) {
      this.selectedSfxIds.set(addedSfx.map(s => s.id));
      if (addedOverlays.length === 0) {
        this.selectSfx(addedSfx[addedSfx.length - 1], false);
      }
    }
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => console.error('Öğeler çoğaltılamadı:', err)
    });
    const total = addedOverlays.length + addedSfx.length;
    this.showEditorToast(`${total} öğe çoğaltıldı (Ctrl+D)`, '📋');
  }

  // --- KOPYALA / KES / YAPIŞTIR (CLIPBOARD) & TOAST FONKSİYONLARI ---
  showEditorToast(message: string, icon = '💡'): void {
    if (this.toastTimeout) {
      clearTimeout(this.toastTimeout);
    }
    this.editorToast.set({ message, icon });
    this.toastTimeout = setTimeout(() => {
      this.editorToast.set(null);
    }, 2400);
  }

  canCopySelected(): boolean {
    return !!(
      this.selectedOverlayId() ||
      this.selectedOverlayIds().length > 0 ||
      this.selectedSfxId() ||
      this.selectedSfxIds().length > 0 ||
      this.selectedClipIds().length > 0 ||
      this.selectedSubtitle() ||
      this.selectedSubtitleIds().length > 0
    );
  }

  copySelectedItem(silent = false): boolean {
    const ovIds = Array.from(new Set([
      ...this.selectedOverlayIds(),
      ...(this.selectedOverlayId() ? [this.selectedOverlayId()!] : [])
    ]));
    const sfxIds = Array.from(new Set([
      ...this.selectedSfxIds(),
      ...(this.selectedSfxId() ? [this.selectedSfxId()!] : [])
    ]));
    const clipIds = this.selectedClipIds();
    const subIds = Array.from(new Set([
      ...this.selectedSubtitleIds(),
      ...(this.selectedSubtitleId() ? [this.selectedSubtitleId()!] : [])
    ]));

    const entries: { kind: 'overlay' | 'sfx' | 'subtitle' | 'clip'; data: any; seqStart: number }[] = [];

    for (const id of ovIds) {
      const ov = this.allOverlaysSignal().find(o => o.id === id);
      if (ov) {
        entries.push({ kind: 'overlay', data: JSON.parse(JSON.stringify(ov)), seqStart: this.getOverlaySeqStart(ov) });
      }
    }
    for (const id of sfxIds) {
      const sfx = this.sfxClips().find(s => s.id === id);
      if (sfx) {
        const sSeq = typeof sfx.seqStart === 'number' ? sfx.seqStart : this.getVisTimeFromRawTime(Number(sfx.start) || 0);
        entries.push({ kind: 'sfx', data: JSON.parse(JSON.stringify(sfx)), seqStart: sSeq });
      }
    }
    for (const cid of clipIds) {
      const clip = this.clips().find(c => c.id === cid);
      if (clip && !clip.isCut) {
        const cSeq = this.isAnyRippleActive() ? this.getVisTimeFromRawTime(Number(clip.start) || 0) : (Number(clip.start) || 0);
        entries.push({ kind: 'clip', data: JSON.parse(JSON.stringify(clip)), seqStart: cSeq });
      }
    }
    const segs = this.activeEdl()?.transcript?.segments || [];
    for (const sid of subIds) {
      const sub = segs.find((s: any) => this.getSubtitleId(s) === sid);
      if (sub) {
        const subSeq = this.isAnyRippleActive() ? this.getVisTimeFromRawTime(Number(sub.start) || 0) : (Number(sub.start) || 0);
        entries.push({ kind: 'subtitle', data: JSON.parse(JSON.stringify(sub)), seqStart: subSeq });
      }
    }

    if (entries.length === 0) {
      if (clipIds.length > 0) {
        if (!silent) this.showEditorToast('Kesilmiş klip kopyalanamaz (Önce kesimi geri alın)', '⚠️');
        return false;
      }
      if (!silent) this.showEditorToast('Kopyalanacak bir öğe (metin, görsel, ses efekti veya klip) seçin', 'ℹ️');
      return false;
    }

    if (entries.length === 1) {
      const only = entries[0];
      if (only.kind === 'overlay') this.copyOverlay(only.data, silent);
      else if (only.kind === 'sfx') this.copySfx(only.data, silent);
      else if (only.kind === 'clip') this.copyClip(only.data, silent);
      else if (only.kind === 'subtitle') this.copySubtitle(only.data, silent);
      return true;
    }

    const anchorSeq = Math.min(...entries.map(e => e.seqStart));
    const label = `${entries.length} Öğe`;
    this.clipboardItem = {
      kind: 'multi',
      data: null,
      items: entries.map(e => ({
        kind: e.kind,
        data: e.data,
        offsetSeq: parseFloat(Math.max(0, e.seqStart - anchorSeq).toFixed(2))
      })),
      label
    };
    if (!silent) {
      this.showEditorToast(`${label} kopyalandı (Ctrl+V ile yapıştırın)`, '📋');
    }
    return true;
  }

  cutSelectedItem(): void {
    const copied = this.copySelectedItem(true);
    if (!copied) return;
    const label = this.clipboardItem?.label || 'Seçili öğe';
    this.deleteSelectedItems(true);
    this.showEditorToast(`${label} kesildi (Ctrl+V ile yapıştırın)`, '✂️');
  }

  copyOverlay(ov: OverlayItem, silent = false): void {
    if (!ov) return;
    const cloned = JSON.parse(JSON.stringify(ov));
    const label = ov.type === 'text' 
      ? `Metin ("${(ov.content || '').slice(0, 18)}${(ov.content || '').length > 18 ? '...' : ''}")`
      : `${ov.type.toUpperCase()} Katmanı`;
    
    this.clipboardItem = {
      kind: 'overlay',
      data: cloned,
      label
    };
    if (!silent) {
      this.showEditorToast(`${label} kopyalandı`, '📋');
    }
  }

  copySfx(sfx: EdlSfxClip, silent = false): void {
    if (!sfx) return;
    const cloned = JSON.parse(JSON.stringify(sfx));
    const label = `Ses Efekti (${sfx.name || sfx.title || 'SFX'})`;
    
    this.clipboardItem = {
      kind: 'sfx',
      data: cloned,
      label
    };
    if (!silent) {
      this.showEditorToast(`${label} kopyalandı`, '🔊');
    }
  }

  copyClip(clip: any, silent = false): void {
    if (!clip) return;
    if (clip.isCut) {
      if (!silent) this.showEditorToast('Kesilmiş klip kopyalanamaz (Önce kesimi geri alın)', '⚠️');
      return;
    }
    const cloned = JSON.parse(JSON.stringify(clip));
    const startSec = Number(clip.start || 0).toFixed(1);
    const endSec = Number(clip.end || 0).toFixed(1);
    const label = `${clip.label || clip.title || 'Sahne'} (${startSec}s-${endSec}s)`;
    this.clipboardItem = {
      kind: 'clip',
      data: cloned,
      label
    };
    if (!silent) {
      this.showEditorToast(`${label} B-Roll olarak kopyalandı`, '🎬');
    }
  }

  copySubtitle(sub: any, silent = false): void {
    if (!sub) return;
    const cloned = JSON.parse(JSON.stringify(sub));
    const label = `Altyazı ("${(sub.text || '').slice(0, 18)}...")`;
    this.clipboardItem = {
      kind: 'subtitle',
      data: cloned,
      label
    };
    if (!silent) {
      this.showEditorToast(`${label} kopyalandı`, '💬');
    }
  }

  pasteCopiedItem(targetTime?: number, isRawTime = false): void {
    const clipState = this.clipboardSignal();
    if (!clipState) {
      this.showEditorToast('Panoda kopyalanmış bir öğe bulunmuyor (Önce Ctrl+C yapın)', '⚠️');
      return;
    }

    const rippleActive = this.isAnyRippleActive();
    let rawFromTarget: number | null = null;
    let baseSeq = this.getPlayheadSeqTime();
    if (typeof targetTime === 'number' && !isNaN(targetTime)) {
      if (isRawTime) {
        rawFromTarget = targetTime;
        baseSeq = rippleActive ? this.getVisTimeFromRawTime(targetTime) : targetTime;
      } else {
        baseSeq = targetTime;
      }
    }

    const entries = clipState.kind === 'multi' && Array.isArray(clipState.items)
      ? clipState.items
      : [{ kind: clipState.kind as 'overlay' | 'sfx' | 'subtitle' | 'clip', data: clipState.data, offsetSeq: 0 }];

    const pastedOverlays: OverlayItem[] = [];
    const pastedSfx: EdlSfxClip[] = [];
    const stamp = Date.now();

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const itemSeq = parseFloat((baseSeq + (Number(entry.offsetSeq) || 0)).toFixed(2));
      const uidSuffix = `${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`;

      if (entry.kind === 'overlay') {
        const data = entry.data;
        const newOvId = `ov_${data.type || 'text'}_${uidSuffix}`;
        const seqDur = Math.max(0.2, Number(data.seqDuration) || this.getOverlaySeqDuration(data) || Number(data.duration) || 3.0);
        const preferredTrack = Number(data.trackId) || 1;
        const targetTrack = this.findFirstAvailableTrackAtSeqRange(newOvId, itemSeq, seqDur, preferredTrack, pastedOverlays);
        const rawProjected = this.projectSeqRangeToRaw(itemSeq, seqDur);

        pastedOverlays.push({
          ...JSON.parse(JSON.stringify(data)),
          id: newOvId,
          timestamp: rawProjected.rawStart,
          seqTimestamp: itemSeq,
          seqDuration: parseFloat(seqDur.toFixed(2)),
          duration: rawProjected.rawDuration,
          trackId: targetTrack,
          action: 'add'
        });
      } else if (entry.kind === 'sfx') {
        const data = entry.data;
        const newSfxId = `sfx_${uidSuffix}`;
        const duration = parseFloat((Number(data.duration) || 0.8).toFixed(2));
        let rawStart = idx === 0 && rawFromTarget !== null
          ? rawFromTarget
          : (rippleActive
            ? this.getRawTimeFromVisTime(itemSeq, true)
            : itemSeq);

        if (rippleActive) {
          const cuts = this.activeCuts();
          const activeCut = cuts.find(c => rawStart >= c.start - 0.05 && rawStart < c.end);
          if (activeCut) {
            rawStart = activeCut.end;
          } else {
            const upcomingCut = cuts.find(c => c.start > rawStart && (c.start - rawStart) < Math.min(0.25, duration * 0.5));
            if (upcomingCut) {
              rawStart = upcomingCut.end;
            }
          }
        }

        pastedSfx.push({
          ...JSON.parse(JSON.stringify(data)),
          id: newSfxId,
          start: parseFloat(rawStart.toFixed(2)),
          seqStart: itemSeq,
          duration,
          action: 'add'
        });
      } else if (entry.kind === 'subtitle') {
        const sub = entry.data;
        const text = sub.text || '';
        const dur = Math.max(1.5, parseFloat((Number(sub.end || 0) - Number(sub.start || 0)).toFixed(2)) || 2.5);
        const newOvId = `ov_text_${uidSuffix}`;
        const targetTrack = this.findFirstAvailableTrackAtSeqRange(newOvId, itemSeq, dur, 1, pastedOverlays);
        const rawProjected = this.projectSeqRangeToRaw(itemSeq, dur);

        pastedOverlays.push({
          id: newOvId,
          type: 'text',
          content: text,
          timestamp: rawProjected.rawStart,
          seqTimestamp: itemSeq,
          seqDuration: parseFloat(dur.toFixed(2)),
          duration: rawProjected.rawDuration,
          trackId: targetTrack,
          positionX: 50,
          positionY: 82,
          scale: 1,
          fontSize: 34,
          font: 'Inter, sans-serif',
          fontWeight: 'bold',
          color: '#FFFFFF',
          strokeColor: '#000000',
          strokeWidth: 3,
          textAlign: 'center',
          action: 'add'
        } as any);
      } else if (entry.kind === 'clip') {
        const clip = entry.data;
        const dur = Math.max(1.0, parseFloat((Number(clip.end || 0) - Number(clip.start || 0)).toFixed(2)) || 3.0);
        const newOvId = `ov_video_${uidSuffix}`;
        const targetTrack = this.findFirstAvailableTrackAtSeqRange(newOvId, itemSeq, dur, 1, pastedOverlays);
        const rawProjected = this.projectSeqRangeToRaw(itemSeq, dur);

        pastedOverlays.push({
          id: newOvId,
          type: 'video',
          content: `B-Roll Kopya (${dur.toFixed(1)}s)`,
          source: clip.sourceUrl || this.videoUrl() || '',
          trimStart: parseFloat((clip.start || 0).toFixed(2)),
          timestamp: rawProjected.rawStart,
          seqTimestamp: itemSeq,
          seqDuration: parseFloat(dur.toFixed(2)),
          duration: rawProjected.rawDuration,
          trackId: targetTrack,
          positionX: 50,
          positionY: 50,
          scale: 1,
          volume: 100,
          action: 'add'
        } as any);
      }
    }

    if (pastedOverlays.length === 0 && pastedSfx.length === 0) return;

    const patch: EdlPatchDto = {};
    if (pastedOverlays.length > 0) patch.overlays = pastedOverlays;
    if (pastedSfx.length > 0) patch.sfxClips = pastedSfx;

    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => console.error('Pano öğeleri yapıştırılamadı:', err)
    });

    if (pastedOverlays.length > 0) {
      this.selectedOverlayIds.set(pastedOverlays.map(o => o.id));
      this.selectOverlay(pastedOverlays[pastedOverlays.length - 1].id);
    }
    if (pastedSfx.length > 0) {
      this.selectedSfxIds.set(pastedSfx.map(s => s.id));
      if (pastedOverlays.length === 0) {
        const lastSfx = pastedSfx[pastedSfx.length - 1];
        this.selectSfx(lastSfx, false);
        if (lastSfx.presetId || lastSfx.sourceUrl) {
          this.studioEngine.playSynthesizedSfx(lastSfx.presetId || 'pop-bubble', lastSfx.volume || 0.85, lastSfx.sourceUrl, lastSfx.duration);
        }
      }
    }

    const totalPasted = pastedOverlays.length + pastedSfx.length;
    if (totalPasted > 1) {
      this.showEditorToast(`${totalPasted} öğe ${baseSeq.toFixed(1)}. sn'ye yapıştırıldı`, '📋');
    } else if (pastedOverlays.length === 1) {
      this.showEditorToast(`Katman ${baseSeq.toFixed(1)}. sn'de T${pastedOverlays[0].trackId} katmanına yapıştırıldı`, '📋');
    } else {
      this.showEditorToast(`Ses efekti yapıştırıldı: ${clipState.label || 'SFX'}`, '🔊');
    }
  }

  splitOverlayAtPlayhead(ov: OverlayItem, targetRawTime?: number): void {
    if (!ov) return;
    if (this.isTrackLocked(Number(ov.trackId) || 1)) {
      this.showEditorToast(`T${ov.trackId || 1} katmanı kilitli`, '🔒');
      return;
    }
    const rippleActive = this.isAnyRippleActive();
    const splitSeq = typeof targetRawTime === 'number' && !isNaN(targetRawTime)
      ? (rippleActive ? this.getVisTimeFromRawTime(targetRawTime) : targetRawTime)
      : this.getPlayheadSeqTime();
    const ovSeqStart = this.getOverlaySeqStart(ov);
    const ovSeqDur = Math.max(0.4, this.getOverlaySeqDuration(ov));
    if (splitSeq <= ovSeqStart + 0.15 || splitSeq >= (ovSeqStart + ovSeqDur - 0.15)) {
      this.showEditorToast('Bölme noktası katmanın sınırları içinde olmalıdır.', '⚠️');
      return;
    }
    const part1SeqDur = parseFloat((splitSeq - ovSeqStart).toFixed(2));
    const part2SeqDur = parseFloat(((ovSeqStart + ovSeqDur) - splitSeq).toFixed(2));
    const proj1 = this.projectSeqRangeToRaw(ovSeqStart, part1SeqDur);
    const proj2 = this.projectSeqRangeToRaw(splitSeq, part2SeqDur);

    const kfs = Array.isArray(ov.keyframes) ? ov.keyframes : undefined;
    const part1Kfs = kfs ? kfs.filter(k => k.timeOffset < part1SeqDur).map(k => ({ ...k })) : undefined;
    const part2Kfs = kfs
      ? kfs.filter(k => k.timeOffset >= part1SeqDur).map(k => ({
          ...k,
          id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timeOffset: parseFloat(Math.max(0, k.timeOffset - part1SeqDur).toFixed(2))
        }))
      : undefined;

    const updatedPart1: OverlayItem = {
      ...ov,
      timestamp: proj1.rawStart,
      seqTimestamp: parseFloat(ovSeqStart.toFixed(2)),
      seqDuration: part1SeqDur,
      duration: proj1.rawDuration,
      ...(part1Kfs ? { keyframes: part1Kfs } : {}),
      action: 'update'
    };
    const newPart2: OverlayItem = {
      ...ov,
      id: `ov_${ov.type}_${Date.now()}`,
      timestamp: proj2.rawStart,
      seqTimestamp: parseFloat(splitSeq.toFixed(2)),
      seqDuration: part2SeqDur,
      duration: proj2.rawDuration,
      trimStart: ov.type === 'video' ? parseFloat(((ov.trimStart || 0) + part1SeqDur).toFixed(2)) : ov.trimStart,
      ...(part2Kfs ? { keyframes: part2Kfs } : {}),
      action: 'add'
    };

    const patch: EdlPatchDto = { overlays: [updatedPart1, newPart2] };
    this.applyOptimisticPatch(patch);
    this.selectOverlay(newPart2.id);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: () => this.loadEdl()
    });
    this.showEditorToast(`Katman ${splitSeq.toFixed(1)}. sn noktasından bölündü`, '✂️');
  }

  splitSubtitleAtTime(seg: any, targetRawTime?: number): void {
    const edl = this.activeEdl();
    const segs = edl?.transcript?.segments;
    if (!seg || !edl?.transcript || !segs) return;
    const idx = segs.findIndex((s: any) => Math.abs(s.start - seg.start) < 0.05 && Math.abs(s.end - seg.end) < 0.05);
    if (idx === -1) return;

    const splitT = typeof targetRawTime === 'number' && !isNaN(targetRawTime) ? targetRawTime : this.currentTime();
    const s = segs[idx];
    if (splitT <= s.start + 0.15 || splitT >= s.end - 0.15) {
      this.showEditorToast('Bölme noktası altyazının sınırları içinde olmalıdır.', '⚠️');
      return;
    }

    const ratio = (splitT - s.start) / Math.max(0.1, s.end - s.start);
    const words = String(s.text || '').trim().split(/\s+/).filter(Boolean);
    const splitWordIdx = words.length > 1 ? Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio))) : words.length;
    const firstText = words.length > 1 ? words.slice(0, splitWordIdx).join(' ') : (s.text || '');
    const secondText = words.length > 1 ? words.slice(splitWordIdx).join(' ') : (s.text || '');

    const tRound = parseFloat(splitT.toFixed(2));
    const part1 = { ...s, end: tRound, text: firstText };
    const part2 = { ...s, start: tRound, text: secondText };
    const nextSegs = [...segs.slice(0, idx), part1, part2, ...segs.slice(idx + 1)];
    const nextTranscript = { ...edl.transcript, segments: nextSegs };

    this.edl.update(e => e ? { ...e, transcript: nextTranscript } : null);
    this.selectSubtitle(part2, idx + 1);
    this.edlService.patchEdl(this.projectId, { transcript: nextTranscript } as any).subscribe();
    this.showEditorToast('Altyazı bölündü', '✂️');
  }

  deleteSelectedItems(silent = false): void {
    const sfxToDelete = Array.from(new Set([
      ...this.selectedSfxIds(),
      ...(this.selectedSfxId() ? [this.selectedSfxId()!] : [])
    ]));
    const ovToDelete = Array.from(new Set([
      ...this.selectedOverlayIds(),
      ...(this.selectedOverlayId() ? [this.selectedOverlayId()!] : [])
    ])).filter(id => {
      const ov = this.activeEdl()?.overlays?.find(o => o.id === id);
      return ov && !this.isTrackLocked(Number(ov.trackId) || 1);
    });
    const subToDelete = Array.from(new Set([
      ...this.selectedSubtitleIds(),
      ...(this.selectedSubtitleId() ? [this.selectedSubtitleId()!] : [])
    ]));
    const clipsToDeleteIds = this.selectedClipIds();
    const keepClipsToCut = clipsToDeleteIds.length > 0
      ? this.clips().filter(c => clipsToDeleteIds.includes(c.id) && !c.isCut)
      : [];

    const combinedPatch: EdlPatchDto = {};
    let deletedAny = false;

    if (sfxToDelete.length > 0) {
      combinedPatch.sfxClips = sfxToDelete.map(id => ({ id, name: '', start: 0, duration: 0, action: 'remove' }));
      this.selectedSfxId.set(null);
      this.selectedSfxIds.set([]);
      deletedAny = true;
    }

    if (ovToDelete.length > 0) {
      combinedPatch.overlays = ovToDelete.map(id => ({ id, timestamp: 0, duration: 0, type: 'text', action: 'remove' }));
      this.selectedOverlayId.set(null);
      this.selectedOverlayIds.set([]);
      deletedAny = true;
    }

    if (subToDelete.length > 0) {
      const edl = this.activeEdl();
      if (edl?.transcript?.segments) {
        const nextSegs = edl.transcript.segments.filter((s: any) => !subToDelete.includes(this.getSubtitleId(s)));
        if (nextSegs.length !== edl.transcript.segments.length) {
          const nextTranscript = { ...edl.transcript, segments: nextSegs };
          (combinedPatch as any).transcript = nextTranscript;
          this.edl.update(e => e ? { ...e, transcript: nextTranscript } : null);
          this.clearSubtitleSelection();
          deletedAny = true;
        }
      }
    }

    if (keepClipsToCut.length > 0) {
      const newCuts = keepClipsToCut.map((clip, idx) => ({
        id: `manual_cut_${Date.now()}_${idx}`,
        start: clip.start,
        end: clip.end,
        reason: 'Manuel kesim',
        action: 'add'
      }));
      combinedPatch.cuts = newCuts as any;
      this.selectedClipIds.set([]);
      const cur = this.currentTime();
      const hitCut = newCuts.find(nc => cur >= nc.start && cur < nc.end);
      if (hitCut) {
        this.advancePlayheadPastCut(hitCut.start, hitCut.end);
      }
      deletedAny = true;
    }

    if (deletedAny) {
      this.applyOptimisticPatch(combinedPatch);
      this.edlService.patchEdl(this.projectId, combinedPatch).subscribe({
        error: () => this.loadEdl()
      });
      if (!silent) {
        this.showEditorToast('Seçili öğeler silindi', '🗑️');
      }
    }
  }

  onTimelineScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el) return;
    if (this.leftTrackHeadersBodyRef?.nativeElement) {
      this.leftTrackHeadersBodyRef.nativeElement.scrollTop = el.scrollTop;
    }
    this.timelineScrollLeft.set(el.scrollLeft);
    if (el.clientWidth > 0 && Math.abs(this.timelineViewportWidth() - el.clientWidth) > 2) {
      this.timelineViewportWidth.set(el.clientWidth);
    }
  }

  // --- MOUSE TEKERLEĞİ İLE İMLEÇ ODAKLI ZOOM & KORUMALI SCROLL ---
  onTimelineWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.lastCtrlWheelZoomAt = performance.now();
      const cur = this.timelineZoom();
      if (event.deltaY < 0) {
        const nextZ = cur * 1.24;
        this.setTimelineZoomAnchored(nextZ, event.clientX);
      } else if (event.deltaY > 0) {
        const nextZ = cur / 1.22;
        this.setTimelineZoomAnchored(nextZ, event.clientX);
      }
    } else {
      event.preventDefault();
      // Ctrl + Tekerlek sonrası parmak Ctrl'den çekildiğinde tekerlek ataletinin en başa (00:00) savurmasını önle!
      if (performance.now() - this.lastCtrlWheelZoomAt < 240) {
        return;
      }
      const container = this.timelineScrollContainerRef?.nativeElement;
      if (container) {
        const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        const scrollAmount = event.shiftKey ? delta : delta * 1.35;
        container.scrollLeft += scrollAmount;
      }
    }
  }

  scrollTimelineLeft(): void {
    const container = this.timelineScrollContainerRef?.nativeElement;
    if (container) {
      container.scrollBy({ left: -200, behavior: 'smooth' });
    }
  }

  scrollTimelineRight(): void {
    const container = this.timelineScrollContainerRef?.nativeElement;
    if (container) {
      container.scrollBy({ left: 200, behavior: 'smooth' });
    }
  }

  scrollTimelineToPlayhead(): void {
    const container = this.timelineScrollContainerRef?.nativeElement;
    if (!container) return;
    
    const playheadPercent = this.getPlayheadPosition() / 100;
    const targetScrollLeft = (playheadPercent * container.scrollWidth) - (container.clientWidth / 2);
    
    container.scrollTo({
      left: Math.max(0, targetScrollLeft),
      behavior: 'smooth'
    });
  }

  formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  // --- KLAVYE KISAYOLLARI (HOSTLISTENER) ---
  @HostListener('window:keydown', ['$event'])
  onGlobalKeyDown(event: KeyboardEvent): void {
    // Açık bir tam ekran modal (Kapak/Foto Stüdyo, Ayarlar, Geçiş vb.) varken editör kısayollarını tetikleme
    if (
      this.showYoutubePackageModal() ||
      this.showPhotoStudioModal() ||
      this.showPreRenderModal() ||
      this.showRenderHistoryModal() ||
      this.isBgmSelectorOpen() ||
      this.showTransitionModal() ||
      this.showColorModal() ||
      this.showCutAdjustModal() ||
      this.isSettingsModalOpen() ||
      this.showScenarioModal()
    ) {
      return;
    }

    const target = event.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() || '';
    const inputType = tag === 'input' ? ((target as HTMLInputElement).type || 'text').toLowerCase() : '';
    // Range slider, checkbox, radio veya color picker odağı kısayolları (Ctrl+Z / Space vb.) engellemesin!
    const isNonTextInput = tag === 'input' && ['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(inputType);
    const isTypingTarget = !isNonTextInput && (tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable);
    if (isTypingTarget) {
      return;
    }

    const key = (event.key || '').toLowerCase();
    // Windows Türkçe klavyede AltGr (ctrlKey + altKey birlikte gelir) kısayol sanılmasın
    const isCtrlOrMeta = (event.ctrlKey || event.metaKey) && !event.altKey;

    if (event.code === 'Escape') {
      if (this.activeTopMenu()) {
        this.activeTopMenu.set(null);
        return;
      }
      if (this.showCutsMenu()) {
        this.showCutsMenu.set(false);
        return;
      }
      if (this.isPendingMarquee || this.isMarqueeDragging) {
        this.isPendingMarquee = false;
        this.isMarqueeDragging = false;
        this.wasDragging = false;
        this.marqueeRect.set(null);
        this.selectedClipIds.set(this.marqueeBaseClips);
        this.selectedOverlayIds.set(this.marqueeBaseOverlays);
        this.selectedSfxIds.set(this.marqueeBaseSfx);
        this.selectedSubtitleIds.set(this.marqueeBaseSubtitles);
        return;
      }
      if (this.showSpeedMenu()) {
        this.showSpeedMenu.set(false);
        return;
      }
      if (this.contextMenu()) {
        this.closeContextMenu();
        return;
      }
      if (
        this.selectedSfxId() || this.selectedSfxIds().length > 0 ||
        this.selectedOverlayId() || this.selectedOverlayIds().length > 0 ||
        this.selectedClipIds().length > 0 ||
        this.selectedSubtitleId() || this.selectedSubtitleIds().length > 0
      ) {
        this.clearAllSelections();
        return;
      }
    }

    // Geri Al: Ctrl+Z / Cmd+Z
    if (isCtrlOrMeta && !event.shiftKey && (key === 'z' || event.code === 'KeyZ')) {
      event.preventDefault();
      this.undo();
      return;
    }

    // İleri Al: Ctrl+Y / Cmd+Y / Ctrl+Shift+Z / Cmd+Shift+Z
    if (isCtrlOrMeta && ((key === 'y' || event.code === 'KeyY') || (event.shiftKey && (key === 'z' || event.code === 'KeyZ')))) {
      event.preventDefault();
      this.redo();
      return;
    }

    // Kes: Ctrl+X / Cmd+X
    if (isCtrlOrMeta && !event.shiftKey && (key === 'x' || event.code === 'KeyX')) {
      event.preventDefault();
      this.cutSelectedItem();
      return;
    }

    // Kopyala: Ctrl+C / Cmd+C (Eğer kullanıcı sohbet/transkriptten metin seçtiyse ve aktif NLE seçimi yoksa tarayıcı kopyalamasına izin ver)
    if (isCtrlOrMeta && !event.shiftKey && (key === 'c' || event.code === 'KeyC')) {
      const selectedText = window.getSelection()?.toString()?.trim();
      if (selectedText && !this.canCopySelected()) {
        return;
      }
      event.preventDefault();
      this.copySelectedItem();
      return;
    }

    // Yapıştır: Ctrl+V / Cmd+V
    if (isCtrlOrMeta && !event.shiftKey && (key === 'v' || event.code === 'KeyV')) {
      event.preventDefault();
      this.pasteCopiedItem();
      return;
    }

    // Çoğalt: Ctrl+D / Cmd+D
    if (isCtrlOrMeta && !event.shiftKey && (key === 'd' || event.code === 'KeyD')) {
      event.preventDefault();
      this.duplicateSelectedItems();
      return;
    }

    // Profesyonel NLE Önizleme Hızı Kısayolları (J / K / L ve [ / ] — Sadece Önizleme, Render'a Yansımaz)
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.code === 'KeyL') {
        event.preventDefault();
        this.shuttleForward();
        return;
      }
      if (event.code === 'KeyK') {
        event.preventDefault();
        this.shuttleStopAndReset();
        return;
      }
      if (event.code === 'KeyJ') {
        event.preventDefault();
        this.shuttleRewindAndPlay();
        return;
      }
      if (event.code === 'BracketRight' || (event.shiftKey && event.code === 'Period') || event.key === ']') {
        event.preventDefault();
        this.stepPlaybackSpeed(1);
        return;
      }
      if (event.code === 'BracketLeft' || (event.shiftKey && event.code === 'Comma') || event.key === '[') {
        event.preventDefault();
        this.stepPlaybackSpeed(-1);
        return;
      }
    }

    if (event.code === 'Space') {
      event.preventDefault();
      if (tag === 'button' && target) {
        target.blur();
      }
      this.togglePlayPause();
      return;
    }

    if (event.code === 'KeyB' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (event.shiftKey && this.selectedOverlay()) {
        this.splitOverlayAtPlayhead(this.selectedOverlay()!);
      } else {
        this.addSplitMarker();
      }
      return;
    }

    // Pro NLE Kare Adımı, Baş/Son, Mıknatıs ve Zoom Kısayolları
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.code === 'ArrowLeft') {
        event.preventDefault();
        this.stepFrames(event.shiftKey ? -5 : -1);
        return;
      }
      if (event.code === 'ArrowRight') {
        event.preventDefault();
        this.stepFrames(event.shiftKey ? 5 : 1);
        return;
      }
      if (event.code === 'Home') {
        event.preventDefault();
        this.seekToBoundary('start');
        return;
      }
      if (event.code === 'End') {
        event.preventDefault();
        this.seekToBoundary('end');
        return;
      }
      if (event.code === 'KeyS') {
        event.preventDefault();
        this.timelineSnapEnabled.set(!this.timelineSnapEnabled());
        this.showEditorToast(this.timelineSnapEnabled() ? 'Mıknatıs açıldı (S)' : 'Mıknatıs kapatıldı (S)');
        return;
      }
      if (event.code === 'KeyF') {
        event.preventDefault();
        this.setTimelineZoomAnchored(1);
        this.showEditorToast('Zaman çizelgesi ekrana sığdırıldı (F)');
        return;
      }
      if (event.code === 'Equal' || event.code === 'NumpadAdd') {
        event.preventDefault();
        this.zoomIn();
        return;
      }
      if (event.code === 'Minus' || event.code === 'NumpadSubtract') {
        event.preventDefault();
        this.zoomOut();
        return;
      }
    }

    // Soldakini Kırp & Birleştir: X Tuşu (Ctrl/Meta/Alt basılı değilken)
    if ((event.code === 'KeyX' || key === 'x') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.rippleDeleteLeft();
      return;
    }

    // Sağdakini Kırp & Birleştir: N Tuşu (Ctrl/Meta/Alt basılı değilken)
    if ((event.code === 'KeyN' || key === 'n') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.rippleDeleteRight();
      return;
    }

    if (event.code === 'Delete' || event.code === 'Backspace') {
      event.preventDefault();
      this.deleteSelectedItems();
      return;
    }

    if (event.code === 'KeyM' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (this.selectedClipIds().length > 1) {
        event.preventDefault();
        this.mergeSelectedClips();
        return;
      }
    }

    // Altyazı Aç/Kapat: C Tuşu (Ctrl/Meta/Alt basılı DEĞİLKEN)
    if ((event.code === 'KeyC' || key === 'c') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.toggleSubtitles();
      return;
    }

    if (event.code === 'KeyT' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.addTextOverlay();
      return;
    }
  }

  // --- MEDYA YÖNETİMİ ---
  loadChatHistory(): void {
    this.chatService.getHistory(this.projectId).subscribe({
      next: (msgs) => this.chatMessages.set(msgs),
      error: (err) => console.error('Chat geçmişi alınamadı:', err)
    });
  }

  loadAssets(): void {
    if (!this.projectId) return;
    this.assetService.getAssets(this.projectId).subscribe({
      next: (assets) => this.assets.set(assets),
      error: (err) => console.error('Medya varlıkları yüklenemedi:', err)
    });
  }

  private pendingUploadMode: 'default' | 'broll' | 'pip' | 'v1' = 'default';
  private assetDurationMap = new Map<string, number>();
  readonly assetDurationTick = signal<number>(0);

  onMediaAssetMetadataLoaded(asset: ProjectAssetDto, event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    if (!el || !asset?.id) return;
    const dur = el.duration;
    if (dur && isFinite(dur) && dur > 0.1) {
      const rounded = parseFloat(dur.toFixed(2));
      if (this.assetDurationMap.get(asset.id) !== rounded) {
        this.assetDurationMap.set(asset.id, rounded);
        this.assetDurationTick.update(n => n + 1);
      }
    }
  }

  getAssetDurationSec(asset: ProjectAssetDto): number | null {
    this.assetDurationTick();
    if (!asset?.id) return null;
    const dur = this.assetDurationMap.get(asset.id);
    return dur && dur > 0 ? dur : null;
  }

  formatAssetDuration(sec: number): string {
    const s = Math.max(0, Math.round(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  }

  triggerAssetUpload(mode: 'default' | 'broll' | 'pip' | 'v1' = 'default'): void {
    this.pendingUploadMode = mode;
    const input = this.assetFileInput?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  isImageAsset(asset: ProjectAssetDto): boolean {
    const mime = (asset.mimeTuru || '').toLowerCase();
    const ext = (asset.dosyaAdi || '').toLowerCase();
    return (
      mime.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(ext)
    );
  }

  isVideoAsset(asset: ProjectAssetDto): boolean {
    const mime = (asset.mimeTuru || '').toLowerCase();
    const ext = (asset.dosyaAdi || '').toLowerCase();
    return (
      mime.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|avi|m4v|flv|wmv)$/i.test(ext)
    );
  }

  isAudioAsset(asset: ProjectAssetDto): boolean {
    const mime = (asset.mimeTuru || '').toLowerCase();
    const ext = (asset.dosyaAdi || '').toLowerCase();
    return (
      mime.startsWith('audio/') ||
      /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(ext)
    );
  }

  private probeMediaDuration(file: File): Promise<number> {
    return new Promise((resolve) => {
      const isVid = file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name);
      const isAud = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
      if (!isVid && !isAud) {
        resolve(5.0);
        return;
      }
      const url = URL.createObjectURL(file);
      const el = document.createElement(isVid ? 'video' : 'audio');
      el.preload = 'metadata';
      const cleanup = (dur: number) => {
        URL.revokeObjectURL(url);
        resolve(dur > 0.2 && isFinite(dur) ? parseFloat(dur.toFixed(2)) : 6.0);
      };
      const timer = setTimeout(() => cleanup(6.0), 3000);
      el.onloadedmetadata = () => {
        clearTimeout(timer);
        cleanup(el.duration);
      };
      el.onerror = () => {
        clearTimeout(timer);
        cleanup(6.0);
      };
      el.src = url;
    });
  }

  onAssetFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.uploadFile(input.files[0]);
      input.value = '';
    }
  }

  onAssetDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  onAssetDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
  }

  onAssetDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.uploadFile(event.dataTransfer.files[0]);
    }
  }

  async uploadFile(file: File): Promise<void> {
    if (!this.projectId) return;
    const mode = this.pendingUploadMode;
    this.pendingUploadMode = 'default';
    this.isUploadingAsset.set(true);

    const probedDuration = await this.probeMediaDuration(file);

    const handleUploadedAsset = (newAsset: ProjectAssetDto) => {
      this.assetDurationMap.set(newAsset.id, probedDuration);
      this.assets.update(list => [newAsset, ...list]);
      this.focusDockPanel('media');

      if (this.isVideoAsset(newAsset)) {
        if (mode === 'v1') {
          this.appendAssetVideoToMainTrack(newAsset, 'end', probedDuration);
        } else {
          const videoMode: 'broll' | 'pip' = mode === 'pip' ? 'pip' : 'broll';
          this.addAssetOverlay(newAsset, probedDuration, videoMode);
        }
      } else if (this.isImageAsset(newAsset)) {
        this.addAssetOverlay(newAsset, 5.0);
      } else if (this.isAudioAsset(newAsset)) {
        this.addAssetAudioToSfxTrack(newAsset, probedDuration);
      }
    };

    this.assetService.uploadAsset(this.projectId, file).subscribe({
      next: (newAsset) => {
        this.isUploadingAsset.set(false);
        handleUploadedAsset(newAsset);
      },
      error: (err) => {
        console.warn('Sunucu medya yükleme uyarısı, yerel Blob URL ile devam ediliyor:', err);
        this.isUploadingAsset.set(false);
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        let fallbackMime = file.type;
        if (!fallbackMime || fallbackMime === 'application/octet-stream') {
          if (['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'].includes(ext)) fallbackMime = 'video/mp4';
          else if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) fallbackMime = 'audio/mpeg';
          else fallbackMime = 'image/png';
        }
        const localAsset: ProjectAssetDto = {
          id: `local_asset_${Date.now()}`,
          projectId: this.projectId,
          dosyaAdi: file.name,
          mimeTuru: fallbackMime,
          boyutByte: file.size,
          url: URL.createObjectURL(file),
          yuklemeTarihi: new Date().toISOString()
        };
        handleUploadedAsset(localAsset);
      }
    });
  }

  deleteAsset(assetId: string): void {
    if (!confirm('Bu medya dosyasını silmek istediğinize emin misiniz?')) return;
    if (assetId.startsWith('local_asset_')) {
      this.assets.update(list => list.filter(a => a.id !== assetId));
      return;
    }
    this.assetService.deleteAsset(this.projectId, assetId).subscribe({
      next: () => {
        this.assets.update(list => list.filter(a => a.id !== assetId));
      },
      error: (err) => alert('Medya silinemedi: ' + err.message)
    });
  }

  addAssetOverlay(asset: ProjectAssetDto, customDuration?: number, videoMode: 'broll' | 'pip' | boolean = 'broll', targetRawTime?: number): void {
    const isImage = this.isImageAsset(asset);
    const isVideo = this.isVideoAsset(asset);
    const seqClockActive = this.hasExternalV1Clips() || this.hasReorderedClips();
    const rippleActive = this.isAnyRippleActive() || seqClockActive;
    const realDur = Math.max(0.5, customDuration || this.assetDurationMap.get(asset.id) || 5.0);
    const seqStartInput = typeof targetRawTime === 'number' && !isNaN(targetRawTime)
      ? (rippleActive ? this.getVisTimeFromRawTime(targetRawTime) : targetRawTime)
      : this.getPlayheadSeqTime();
    const desiredRawStart = typeof targetRawTime === 'number' && !isNaN(targetRawTime)
      ? Math.max(0, targetRawTime)
      : Math.max(0, this.currentTime());
    const newOvId = `asset_${Date.now()}`;
    const resolved = this.resolveOverlayPlacement(newOvId, desiredRawStart, realDur, 1, seqStartInput);
    const projected = this.projectSeqRangeToRaw(resolved.seqStart, realDur);
    const onExternalClip = this.clips().some(
      c => (c.isExternal || c.sourceUrl) && resolved.seqStart >= c.visStart - 0.05 && resolved.seqStart <= c.visEnd + 0.05
    );
    const isFullBroll = isVideo && (videoMode === 'broll' || videoMode === true);

    const newOverlay: any = {
      id: newOvId,
      type: isImage ? 'image' : (isVideo ? 'video' : 'text'),
      content: asset.dosyaAdi,
      source: asset.url,
      timestamp: projected.rawStart,
      seqTimestamp: parseFloat(resolved.seqStart.toFixed(2)),
      seqDuration: parseFloat(realDur.toFixed(2)),
      duration: projected.rawDuration,
      positionX: 50,
      positionY: 50,
      scale: isVideo ? (isFullBroll ? 1.0 : 0.65) : 1.0,
      fullScreen: isFullBroll,
      volume: isVideo ? 100 : undefined,
      trimStart: isVideo ? 0 : undefined,
      trimEnd: isVideo ? parseFloat(realDur.toFixed(2)) : undefined,
      sourceDuration: isVideo ? parseFloat(realDur.toFixed(2)) : undefined,
      anchorSeq: onExternalClip || undefined,
      trackId: resolved.trackId,
      animation: 'fade',
      exitAnimation: 'fade',
      action: 'add'
    };

    this.applyOptimisticPatch({ overlays: [newOverlay] });
    this.selectOverlay(newOvId);
    setTimeout(() => this.syncOverlayVideos(true), 40);
    this.edlService.patchEdl(this.projectId, {
      overlays: [newOverlay]
    }).subscribe({
      error: (err) => console.error('Medya katmanı kaydedilemedi:', err)
    });
  }

  /**
   * Aktif video katmanlarını (B-Roll / PiP <video class="overlay-video-el">)
   * ana zaman çizelgesi (Playhead Sequence Time) ile milisaniye hassasiyetinde senkronize eder.
   */
  syncOverlayVideos(forceSeek = false): void {
    const mainVideo = this.videoRef?.nativeElement;
    const isMainPlaying = Boolean(mainVideo && !mainVideo.paused && !this.isScrubbing);
    const playheadSeq = this.getPlayheadSeqTime();
    const activeVidOverlays = this.activeOverlays().filter(o => o.type === 'video');
    const vidElements = document.querySelectorAll<HTMLVideoElement>('video.overlay-video-el');

    vidElements.forEach((el) => {
      const ovId = el.getAttribute('data-overlay-id');
      const ov = activeVidOverlays.find(x => x.id === ovId);
      if (!ov) {
        if (!el.paused) el.pause();
        return;
      }
      const startSeq = this.getOverlaySeqStart(ov);
      const trimOffset = Math.max(0, Number(ov.trimStart) || 0);
      const rawTargetTime = Math.max(0, (playheadSeq - startSeq) + trimOffset);
      const maxDur = el.duration && isFinite(el.duration) && el.duration > 0.2 ? el.duration : 9999;
      const targetTime = Math.min(maxDur - 0.02, rawTargetTime);

      const vol = Math.max(0, Math.min(1, (ov.volume ?? 100) / 100));
      el.volume = vol;
      el.muted = vol <= 0.01;
      const desiredRate = mainVideo?.playbackRate || this.playbackSpeed() || 1.0;
      if (Math.abs((el.playbackRate || 1.0) - desiredRate) > 0.03) {
        el.playbackRate = desiredRate;
      }

      const driftTolerance = Math.max(0.22, 0.16 * desiredRate);
      const drift = Math.abs((el.currentTime || 0) - targetTime);
      if (forceSeek || drift > driftTolerance || !isMainPlaying) {
        try {
          el.currentTime = Math.max(0, targetTime);
        } catch {}
      }

      if (isMainPlaying) {
        if (el.paused) {
          el.play().catch(() => {});
        }
      } else {
        if (!el.paused) {
          el.pause();
        }
      }
    });
  }

  isSkippingCut = false;
  private playedSfxIdsInPass = new Set<string>();
  private lastContinuousCheckTime = 0;

  onSlotTimeUpdate(slot: 'A' | 'B'): void {
    if (slot !== this.activeVideoSlot()) return;
    this.onTimeUpdate();
  }

  onSlotVideoSeeked(slot: 'A' | 'B'): void {
    if (slot !== this.activeVideoSlot()) return;
    this.onVideoSeeked();
  }

  onSlotMetadataLoaded(slot: 'A' | 'B'): void {
    if (slot !== this.activeVideoSlot()) {
      const standby = slot === 'B' ? this.videoPlayerBRef?.nativeElement : this.videoPlayerARef?.nativeElement;
      if (standby) standby.muted = true;
      return;
    }
    this.onMetadataLoaded();
  }

  onSlotVideoPlay(slot: 'A' | 'B'): void {
    if (slot !== this.activeVideoSlot()) return;
    this.isPlaying.set(true);
    this.onVideoPlay();
  }

  onSlotVideoPause(slot: 'A' | 'B'): void {
    if (slot !== this.activeVideoSlot() || this.isSwappingVideoSlot || this.isHoldingTransition) return;
    this.isPlaying.set(false);
    this.onVideoPause();
  }

  onVideoSeeked(): void {
    this.isSkippingCut = false;
    this.standbyPreseekTarget = null;
    this.playedSfxIdsInPass.clear();
    const bgm = this.bgmAudioRef?.nativeElement;
    const video = this.videoRef?.nativeElement;
    if (video) {
      this.lastContinuousCheckTime = video.currentTime;
    }
    if (bgm && video && this.bgmUrl()) {
      bgm.currentTime = video.currentTime % Math.max(1, bgm.duration || 60);
    }
    this.syncOverlayVideos(true);
  }

  onVideoPlay(): void {
    const bgm = this.bgmAudioRef?.nativeElement;
    const video = this.videoRef?.nativeElement;
    if (video) {
      video.muted = false;
      const t = video.currentTime;
      const curClip = this.clips().find(c => t >= c.start && t < c.end);
      const clipBase = curClip ? (this.clipSpeedMap()[curClip.id] || 1.0) : 1.0;
      video.playbackRate = Math.max(0.25, Math.min(8.0, clipBase * this.playbackSpeed()));
      (video as any).preservesPitch = true;
      (video as any).mozPreservesPitch = true;
      (video as any).webkitPreservesPitch = true;
    }
    if (bgm && this.bgmUrl()) {
      bgm.currentTime = (video?.currentTime || 0) % Math.max(1, bgm.duration || 60);
      bgm.volume = (this.edl()?.settings?.bgmVolume ?? 15) / 100;
      bgm.play().catch(() => {});
    }
    this.syncOverlayVideos(true);
    if (this.playbackRafTimer) {
      clearInterval(this.playbackRafTimer);
    }
    this.playbackRafTimer = setInterval(() => {
      const v = this.videoRef?.nativeElement;
      if (!v || v.paused || this.isScrubbing) return;
      this.onTimeUpdate();
    }, 16);
  }

  onVideoPause(): void {
    if (this.isSwappingVideoSlot) return;
    if (this.playbackRafTimer) {
      clearInterval(this.playbackRafTimer);
      this.playbackRafTimer = null;
    }
    const bgm = this.bgmAudioRef?.nativeElement;
    if (bgm) {
      bgm.pause();
    }
    this.syncOverlayVideos(false);
  }

  /**
   * Verilen klibin (veya kesim bloğunun) bittiği noktadan sonraki ilk görünür hedef zamanı hesaplar.
   */
  private resolveNextVisibleJumpTarget(
    sortedClips: any[],
    startClipIdx: number
  ): { cutEntryStart: number; targetJumpTime: number; nextVisibleClip: any | null } | null {
    if (startClipIdx < 0 || startClipIdx >= sortedClips.length) return null;
    const baseClip = sortedClips[startClipIdx];
    let cutStartIdx = startClipIdx;
    if (this.isVisible(baseClip)) {
      if (startClipIdx + 1 >= sortedClips.length) return null;
      const following = sortedClips[startClipIdx + 1];
      if (this.isVisible(following)) return null;
      cutStartIdx = startClipIdx + 1;
    }

    const firstCut = sortedClips[cutStartIdx];
    const cutEntryStart = firstCut.start;
    let targetJumpTime = firstCut.end;
    let nextVisibleClip: any | null = null;

    for (let i = cutStartIdx + 1; i < sortedClips.length; i++) {
      const cand = sortedClips[i];
      if (!this.isVisible(cand) && Math.abs(cand.start - targetJumpTime) < 0.05) {
        targetJumpTime = cand.end;
      } else if (this.isVisible(cand)) {
        nextVisibleClip = cand;
        targetJumpTime = cand.start;
        break;
      } else {
        break;
      }
    }

    return { cutEntryStart, targetJumpTime, nextVisibleClip };
  }

  /**
   * Aktif klip oynatılırken yaklaşan kesim sınırından önce yedek <video> yuvasını
   * sessizce hedef kareye sarar; böylece H.264 GOP çözme işlemi arka planda tamamlanır.
   */
  private prepareStandbyVideoForUpcomingCut(
    sortedClips: any[],
    currIdx: number,
    currentTimeSec: number,
    effectiveRate: number
  ): void {
    const standby = this.getStandbyVideoElement();
    if (!standby) return;

    const currClip = sortedClips[currIdx];
    if (!currClip || !this.isVisible(currClip)) return;

    const upcoming = this.resolveNextVisibleJumpTarget(sortedClips, currIdx);
    if (!upcoming || upcoming.targetJumpTime >= this.totalDuration() - 0.05) return;

    const timeRemainingInClip = currClip.end - currentTimeSec;
    const preseekWindowSec = Math.max(1.6, 1.2 * effectiveRate);
    if (timeRemainingInClip > preseekWindowSec) return;

    const finalJumpTime = Math.min(this.totalDuration(), upcoming.targetJumpTime + 0.02);
    if (this.standbyPreseekTarget !== null && Math.abs(this.standbyPreseekTarget - finalJumpTime) < 0.08) {
      return;
    }

    this.standbyPreseekTarget = finalJumpTime;
    try {
      standby.muted = true;
      if (!standby.paused) {
        standby.pause();
      }
      const nextBaseSpeed = upcoming.nextVisibleClip
        ? (this.clipSpeedMap()[upcoming.nextVisibleClip.id] || 1.0)
        : 1.0;
      const nextRate = Math.max(0.25, Math.min(8.0, nextBaseSpeed * this.playbackSpeed()));
      standby.playbackRate = nextRate;
      (standby as any).preservesPitch = true;
      (standby as any).mozPreservesPitch = true;
      (standby as any).webkitPreservesPitch = true;
      standby.currentTime = finalJumpTime;
    } catch {}
  }

  /**
   * Kesim sınırında yedek video hedef kareyi çözmüşse 0ms A/B yuva takası yapar;
   * henüz hazır değilse güvenli doğrudan atlamaya (fallback) düşer.
   */
  private executeInstantCutJump(
    activeVideo: HTMLVideoElement,
    cutEntryStart: number,
    targetJumpTime: number,
    nextVisibleClip: any | null
  ): void {
    const matchedTr =
      this.getTransitionAtBoundary(targetJumpTime) ||
      this.getTransitionAtBoundary(cutEntryStart) ||
      this.clipTransitionBoundaries().find(
        b => Math.abs(b.boundaryTime - targetJumpTime) < 0.45 || Math.abs(b.prevEnd - cutEntryStart) < 0.45
      )?.existing;

    if (matchedTr) {
      this.lastTriggeredTransitionKey = `${matchedTr.id || targetJumpTime.toFixed(2)}`;
      this.lastTriggeredTransitionAtMs = performance.now();
      this.captureTransitionSnapshot();
    }

    const finalJumpTime = Math.min(this.totalDuration(), targetJumpTime + 0.02);
    if (finalJumpTime >= this.totalDuration() - 0.03) {
      activeVideo.pause();
      this.currentTime.set(this.totalDuration());
      return;
    }

    const standby = this.getStandbyVideoElement();
    const standbyReady =
      !!standby &&
      !activeVideo.paused &&
      this.standbyPreseekTarget !== null &&
      Math.abs(this.standbyPreseekTarget - finalJumpTime) < 0.25 &&
      !standby.seeking &&
      standby.readyState >= 2 &&
      Math.abs(standby.currentTime - finalJumpTime) < 0.35;

    if (standbyReady && standby) {
      const nextSlot: 'A' | 'B' = this.activeVideoSlot() === 'A' ? 'B' : 'A';
      const nextBaseSpeed = nextVisibleClip ? (this.clipSpeedMap()[nextVisibleClip.id] || 1.0) : 1.0;
      const nextRate = Math.max(0.25, Math.min(8.0, nextBaseSpeed * this.playbackSpeed()));

      this.isSwappingVideoSlot = true;
      standby.playbackRate = nextRate;
      (standby as any).preservesPitch = true;
      (standby as any).mozPreservesPitch = true;
      (standby as any).webkitPreservesPitch = true;
      standby.volume = activeVideo.volume;
      standby.muted = false;

      this.activeVideoSlot.set(nextSlot);
      this.standbyPreseekTarget = null;
      this.isSkippingCut = false;
      this.playedSfxIdsInPass.clear();

      standby.play().catch(() => {});
      activeVideo.muted = true;
      activeVideo.pause();

      const landedTime = standby.currentTime || finalJumpTime;
      this.lastContinuousCheckTime = landedTime;
      this.currentTime.set(landedTime);
      this.syncOverlayVideos(true);
      this.isSwappingVideoSlot = false;

      if (matchedTr) {
        const trBt = matchedTr.boundaryTime ?? matchedTr.boundarySourceTime ?? targetJumpTime;
        this.triggerLiveTransitionPreview(matchedTr.type, matchedTr.duration || 0.5, true, true, [trBt, targetJumpTime, cutEntryStart]);
      }
      return;
    }

    // Fallback: Kullanıcı imleci doğrudan kesim üstüne bıraktıysa veya çok kısa aralıkta yedek henüz dolmadıysa
    this.isSkippingCut = true;
    this.standbyPreseekTarget = null;
    const safeDirectJump = Math.min(this.totalDuration(), targetJumpTime + 0.04);
    activeVideo.currentTime = safeDirectJump;
    this.currentTime.set(safeDirectJump);

    if (matchedTr) {
      const trBt = matchedTr.boundaryTime ?? matchedTr.boundarySourceTime ?? targetJumpTime;
      this.triggerLiveTransitionPreview(matchedTr.type, matchedTr.duration || 0.5, true, true, [trBt, targetJumpTime, cutEntryStart]);
    }
  }

  // --- CANLI EDL SİMÜLASYONU (Cut Skip + Çift Katmanlı Sahne Geçişi + B-Roll Video Senkronu + BGM Auto-Ducking + Canlı SFX + Klip Hızı) ---
  onTimeUpdate(): void {
    if (this.isScrubbing || this.isHoldingTransition) return;
    
    const video = this.videoRef?.nativeElement;
    if (!video) return;

    const t = video.currentTime;
    this.currentTime.set(t);

    if (video.seeking || this.isSkippingCut) return;

    // 0. Aktif B-Roll / PiP Video Katmanlarını Senkronize Et
    this.syncOverlayVideos(false);

    // 1. Canlı BGM Auto-Ducking ([E2])
    const bgm = this.bgmAudioRef?.nativeElement;
    if (bgm && this.bgmUrl() && !video.paused) {
      const settingsObj = this.edl()?.settings as any;
      const rawBgmVol =
        settingsObj?.backgroundMusic?.volume !== undefined
          ? Number(settingsObj.backgroundMusic.volume) * (Number(settingsObj.backgroundMusic.volume) <= 1 ? 100 : 1)
          : (settingsObj?.bgmVolume ?? 15);
      const baseVol = Math.max(0, Math.min(1, rawBgmVol / 100));
      const autoDuck = settingsObj?.backgroundMusic?.autoDucking ?? settingsObj?.bgmAutoDuck ?? true;
      const isSpeaking = autoDuck && this.visibleSubtitleSegments().some((seg: any) => t >= seg.start && t <= seg.end);
      const targetVol = isSpeaking ? Math.max(0.02, baseVol * 0.25) : baseVol;
      bgm.volume = bgm.volume + (targetVol - bgm.volume) * 0.35;
    }

    // 2. Kesintisiz Bölme Sınırlarındaki (Continuous Split Boundaries) Sahne Geçişlerini Tetikle
    if (!video.paused && !this.liveTransitionPreview()) {
      const nowMs = performance.now();
      for (const tr of this.transitions()) {
        const bTime = tr.boundaryTime ?? tr.boundarySourceTime ?? 0;
        const trKey = `${tr.id || bTime.toFixed(2)}`;
        const crossedBoundary = this.lastContinuousCheckTime < bTime && t >= bTime && (t - bTime) <= 0.35;
        if ((crossedBoundary || Math.abs(t - bTime) <= 0.12) && (this.lastTriggeredTransitionKey !== trKey || nowMs - this.lastTriggeredTransitionAtMs > 1200)) {
          this.lastTriggeredTransitionKey = trKey;
          this.lastTriggeredTransitionAtMs = nowMs;
          this.captureTransitionSnapshot();
          this.triggerLiveTransitionPreview(tr.type, tr.duration || 0.5, true, true, [bTime, t]);
          this.lastContinuousCheckTime = t;
          return;
        }
      }
    }
    this.lastContinuousCheckTime = t;

    // 3. Klip Hızı * Editör Önizleme Hızı (playbackSpeed YALNIZCA önizlemeyi hızlandırır, EDL/Render'a dokunmaz!)
    const orderedVis = (this.hasReorderedClips() || this.hasExternalV1Clips()) ? this.clips().filter(c => c.isVisibleClip) : null;
    if (orderedVis && orderedVis.length > 0) {
      let currIdx = this.activeOrderedClipIdx;
      const cand = currIdx >= 0 && currIdx < orderedVis.length ? orderedVis[currIdx] : null;
      if (cand && (cand.isExternal || cand.sourceUrl)) {
        // Harici V1 klip oynatılırken ana videoyu durdurup kontrolü onExternalV1TimeUpdate'e bırak
        if (!video.paused) video.pause();
        return;
      }
      if (!cand || t < cand.start - 0.12 || t > cand.end + 0.12) {
        currIdx = orderedVis.findIndex(c => !c.isExternal && !c.sourceUrl && t >= c.start - 0.05 && t < c.end + 0.05);
        if (currIdx === -1) {
          currIdx = orderedVis.findIndex(c => !c.isExternal && !c.sourceUrl && t < c.start);
          if (currIdx === -1) currIdx = Math.max(0, orderedVis.findIndex(c => !c.isExternal && !c.sourceUrl));
        }
        this.activeOrderedClipIdx = currIdx;
      }
      const currentClip = currIdx >= 0 ? orderedVis[currIdx] : null;
      if (currentClip && !currentClip.isExternal && !currentClip.sourceUrl) {
        this.activeSeqTime.set(currentClip.visStart + Math.max(0, Math.min(currentClip.duration, t - currentClip.start)));
        const clipBaseSpeed = this.clipSpeedMap()[currentClip.id] || 1.0;
        const targetSpeed = Math.max(0.25, Math.min(8.0, clipBaseSpeed * this.playbackSpeed()));
        if (Math.abs(video.playbackRate - targetSpeed) > 0.03) {
          video.playbackRate = targetSpeed;
          (video as any).preservesPitch = true;
          (video as any).mozPreservesPitch = true;
          (video as any).webkitPreservesPitch = true;
        }
        if (!video.paused) {
          const swapLeadSec = Math.min(0.06, 0.02 * targetSpeed);
          if (t < currentClip.start - 0.12) {
            this.executeInstantCutJump(video, t, currentClip.start, currentClip);
            return;
          }
          if (t >= currentClip.end - swapLeadSec) {
            const nextClip = currIdx + 1 < orderedVis.length ? orderedVis[currIdx + 1] : null;
            if (nextClip) {
              this.activeOrderedClipIdx = currIdx + 1;
              if (nextClip.isExternal || nextClip.sourceUrl) {
                video.pause();
                this.activeSeqTime.set(nextClip.visStart);
                setTimeout(() => {
                  const extEl = this.extV1PlayerRef?.nativeElement;
                  if (extEl) {
                    extEl.currentTime = Number(nextClip.sourceStart ?? 0);
                    extEl.play().then(() => this.isPlaying.set(true)).catch(() => {});
                  }
                }, 16);
                return;
              }
              if (Math.abs(nextClip.start - currentClip.end) > 0.05) {
                this.executeInstantCutJump(video, currentClip.end, nextClip.start, nextClip);
                return;
              }
            } else {
              video.pause();
              this.isPlaying.set(false);
              return;
            }
          }
        }
      }
    } else {
      const sortedClips = this.clips().slice().sort((a, b) => a.start - b.start);
      const currIdx = sortedClips.findIndex(c => t >= c.start && t < c.end);
      const currentClip = currIdx >= 0 ? sortedClips[currIdx] : undefined;
      const clipBaseSpeed = currentClip ? (this.clipSpeedMap()[currentClip.id] || 1.0) : 1.0;
      const targetSpeed = Math.max(0.25, Math.min(8.0, clipBaseSpeed * this.playbackSpeed()));
      if (Math.abs(video.playbackRate - targetSpeed) > 0.03) {
        video.playbackRate = targetSpeed;
        (video as any).preservesPitch = true;
        (video as any).mozPreservesPitch = true;
        (video as any).webkitPreservesPitch = true;
      }

      // 3A. Görünür klipteyken yaklaşan kesim varsa yedek <video> yuvasını önceden hazırla ve sınırda 0ms takas yap
      if (currentClip && this.isVisible(currentClip) && !video.paused) {
        this.prepareStandbyVideoForUpcomingCut(sortedClips, currIdx, t, targetSpeed);
        const swapLeadSec = Math.min(0.055, 0.018 * targetSpeed);
        const hasImmediateCut = currIdx + 1 < sortedClips.length && !this.isVisible(sortedClips[currIdx + 1]);
        if (hasImmediateCut && (currentClip.end - t) <= swapLeadSec) {
          const upcoming = this.resolveNextVisibleJumpTarget(sortedClips, currIdx);
          if (upcoming) {
            this.executeInstantCutJump(video, upcoming.cutEntryStart, upcoming.targetJumpTime, upcoming.nextVisibleClip);
            return;
          }
        }
      }

      if (currentClip && !this.isVisible(currentClip)) {
        const jumpInfo = this.resolveNextVisibleJumpTarget(sortedClips, currIdx);
        if (jumpInfo) {
          this.executeInstantCutJump(video, jumpInfo.cutEntryStart, jumpInfo.targetJumpTime, jumpInfo.nextVisibleClip);
          return;
        }
      }
    }

    // 4. Canlı SFX Tetikleme (A2 SFX Kanalı — Yalnızca görünür/kesilmemiş kliplerde ve kendi süresince tetiklenir!)
    if (!video.paused) {
      const sfxList = this.sfxClips();
      const nowMs = performance.now();
      const activeTransitions = this.transitions();
      for (const sfx of sfxList) {
        if ((this.recentlyPlayedTransitionSfxUntilMs.get(sfx.id) || 0) > nowMs) {
          continue;
        }
        if (this.isTransitionSfxClip(sfx)) {
          const sfxStart = Number(sfx.start) || 0;
          const waitForUpcomingHold = activeTransitions.some(tr => {
            const bTime = tr.boundaryTime ?? tr.boundarySourceTime ?? 0;
            return Math.abs(sfxStart - bTime) <= 0.65 && (bTime - t) > 0.04 && (bTime - t) <= 0.55;
          });
          if (waitForUpcomingHold) {
            continue;
          }
        }
        const sfxDur = Math.max(0.25, Number(sfx.duration) || 0.5);
        const triggerWindow = Math.max(0.55, sfxDur);
        if (t >= sfx.start - 0.06 && t <= sfx.start + triggerWindow) {
          if (!this.playedSfxIdsInPass.has(sfx.id)) {
            this.playedSfxIdsInPass.add(sfx.id);
            const effVol = this.getEffectiveSfxVolume(sfx.volume);
            if (effVol > 0.001) {
              this.studioEngine.playSynthesizedSfx(sfx.presetId || sfx.synthPreset || 'whoosh-fast', effVol, sfx.sourceUrl, sfxDur);
            }
          }
        } else if (t < sfx.start - 0.12 || t > sfx.start + triggerWindow + 0.15) {
          this.playedSfxIdsInPass.delete(sfx.id);
        }
      }
    }
  }

  onMetadataLoaded(): void {
    const video = this.videoRef?.nativeElement;
    if (video && video.duration && !isNaN(video.duration)) {
      this.totalDuration.set(video.duration);
      const curEdl = this.edl();
      if (curEdl?.overlays && curEdl.overlays.length > 0 && (curEdl.cuts?.length || 0) === 0) {
        for (const ov of curEdl.overlays) {
          ov.seqTimestamp = parseFloat((Number(ov.timestamp) || 0).toFixed(2));
        }
      }
    }
    if (video && video.videoWidth && video.videoHeight) {
      const ratio = `${video.videoWidth} / ${video.videoHeight}`;
      this.videoAspectRatio.set(ratio);
      this.diagnostics.logTrace('GEOMETRY', 'Video Metadatası Yüklendi', {
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        aspectRatio: ratio,
        duration: video.duration
      });
    }
    if (!this.audioPeaks() || this.audioPeaks()!.length === 0) {
      this.ensureHighResWaveform();
    }
  }

  getRawTimeFromVisTime(visTime: number, preferNextClip = true): number {
    if (this.hasReorderedClips()) {
      const ordered = this.clips().filter(c => c.isVisibleClip);
      if (ordered.length === 0) return 0;
      if (visTime <= ordered[0].visStart) return ordered[0].start;
      const last = ordered[ordered.length - 1];
      if (visTime >= last.visEnd) return last.end;
      for (let i = 0; i < ordered.length; i++) {
        const c = ordered[i];
        if (visTime >= c.visStart && visTime <= c.visEnd) {
          if (preferNextClip && Math.abs(visTime - c.visEnd) < 0.005 && i + 1 < ordered.length) {
            return ordered[i + 1].start;
          }
          return c.start + (visTime - c.visStart);
        }
      }
    }
    if (!this.isAnyRippleActive()) {
      return Math.max(0, Math.min(this.totalDuration(), visTime));
    }
    const visClips = this.visibleClipsSortedByStart();
    if (visClips.length === 0) return 0;

    if (visTime <= visClips[0].visStart) return visClips[0].start;
    const lastClip = visClips[visClips.length - 1];
    if (visTime >= lastClip.visEnd) return lastClip.end;

    let lo = 0;
    let hi = visClips.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const c = visClips[mid];
      if (visTime < c.visStart) {
        hi = mid - 1;
      } else if (visTime > c.visEnd) {
        lo = mid + 1;
      } else {
        // Eğer visTime tam sınırda (visEnd) ise ve preferNextClip true ise sonraki klibin başına git
        if (preferNextClip && Math.abs(visTime - c.visEnd) < 0.005 && mid + 1 < visClips.length) {
          return visClips[mid + 1].start;
        }
        return c.start + (visTime - c.visStart);
      }
    }
    return this.totalDuration();
  }

  getVisTimeFromRawTime(rawTime: number): number {
    if (this.hasReorderedClips()) {
      const ordered = this.clips().filter(c => c.isVisibleClip);
      if (ordered.length === 0) return 0;
      const activeIdx = this.activeOrderedClipIdx;
      if (activeIdx >= 0 && activeIdx < ordered.length) {
        const cur = ordered[activeIdx];
        if (rawTime >= cur.start - 0.05 && rawTime <= cur.end + 0.05) {
          return cur.visStart + Math.max(0, Math.min(cur.duration, rawTime - cur.start));
        }
      }
      const match = ordered.find(c => rawTime >= c.start - 0.02 && rawTime <= c.end + 0.02);
      if (match) {
        return match.visStart + Math.max(0, Math.min(match.duration, rawTime - match.start));
      }
    }
    if (!this.isAnyRippleActive()) {
      return Math.max(0, Math.min(this.totalDuration(), rawTime));
    }
    const visClips = this.visibleClipsSortedByStart();
    if (visClips.length === 0) return 0;

    let lo = 0;
    let hi = visClips.length - 1;
    let bestIdx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const c = visClips[mid];
      if (rawTime >= c.start && rawTime <= c.end) {
        return c.visStart + (rawTime - c.start);
      }
      if (c.start < rawTime) {
        bestIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return bestIdx >= 0 ? visClips[bestIdx].visEnd : 0;
  }

  /**
   * Canonical Sequence Time: Aktif zaman çizelgesi moduna (Ripple / Ham) göre imlecin tam saniyesi.
   * Cetvel, Playhead, Katman kutuları ve Canlı Önizleme Monitörü %100 bu saati paylaşır.
   */
  getPlayheadSeqTime(): number {
    if (this.hasExternalV1Clips()) {
      return this.activeSeqTime();
    }
    const rawT = this.currentTime();
    return this.isAnyRippleActive() ? this.getVisTimeFromRawTime(rawT) : rawT;
  }

  /**
   * Ham zaman aralığını [rawStart, rawStart + rawDuration] aktif görünür klipler üzerinden
   * sekans (görünür timeline) uzayına projekte eder.
   * Eğer öğe tamamen kesilmiş (cut) bir bölgedeyse `visible: false` döner.
   * Kısmen kesilmişse süresini kesim kadar otomatik kırpar; kesimden sonraysa kesim süresi kadar sola kaydırır.
   */
  getVisibleRangeFromRawRange(
    rawStart: number,
    rawDuration: number
  ): { visible: boolean; seqStart: number; seqDuration: number; effectiveRawStart: number } {
    const safeStart = Math.max(0, Number(rawStart) || 0);
    const safeDur = Math.max(0.05, Number(rawDuration) || 0.2);
    const rawEnd = safeStart + safeDur;

    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return { visible: true, seqStart: safeStart, seqDuration: safeDur, effectiveRawStart: safeStart };
    }

    const visClips = this.visibleClipsSortedByStart();
    if (!visClips.length) {
      return { visible: true, seqStart: safeStart, seqDuration: safeDur, effectiveRawStart: safeStart };
    }

    let firstSeqStart: number | null = null;
    let firstEffectiveRawStart = safeStart;
    let totalVisibleDuration = 0;

    for (const clip of visClips) {
      const overlapStart = Math.max(safeStart, clip.start);
      const overlapEnd = Math.min(rawEnd, clip.end);

      if (overlapEnd > overlapStart + 0.005) {
        if (firstSeqStart === null) {
          firstSeqStart = clip.visStart + (overlapStart - clip.start);
          firstEffectiveRawStart = overlapStart;
        }
        totalVisibleDuration += overlapEnd - overlapStart;
      }
    }

    const lastClip = visClips[visClips.length - 1];
    if (safeStart >= lastClip.end) {
      return {
        visible: true,
        seqStart: lastClip.visEnd + (safeStart - lastClip.end),
        seqDuration: safeDur,
        effectiveRawStart: safeStart
      };
    }

    if (firstSeqStart === null || totalVisibleDuration < 0.04) {
      return {
        visible: false,
        seqStart: this.getVisTimeFromRawTime(safeStart),
        seqDuration: 0,
        effectiveRawStart: safeStart
      };
    }

    return {
      visible: true,
      seqStart: Math.max(0, firstSeqStart),
      seqDuration: Math.max(0.1, totalVisibleDuration),
      effectiveRawStart: firstEffectiveRawStart
    };
  }

  /**
   * Katmanın (OverlayItem) aktif zaman çizelgesindeki (Sequence Time) kesin başlangıç saniyesini döndürür.
   * Her zaman `ov.timestamp` (ham kaynak zamanı) üzerinden aktif kesimleri hesaba katarak dinamik hesaplar.
   */
  getOverlaySeqStart(ov: OverlayItem | any): number {
    if (!ov) return 0;
    const hasRawTs = ov.timestamp !== undefined && ov.timestamp !== null && !isNaN(Number(ov.timestamp));
    const rawTs = hasRawTs ? Math.max(0, Number(ov.timestamp)) : Math.max(0, Number(ov.seqTimestamp) || 0);
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return rawTs;
    }
    const range = this.getVisibleRangeFromRawRange(rawTs, Number(ov.duration) || 3);
    return Math.max(0, range.seqStart);
  }

  getOverlaySeqDuration(ov: OverlayItem | any): number {
    if (!ov) return 0.2;
    const rawDur = Math.max(0.2, Number(ov.duration) || 3);
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return rawDur;
    }
    const hasRawTs = ov.timestamp !== undefined && ov.timestamp !== null && !isNaN(Number(ov.timestamp));
    const rawTs = hasRawTs ? Math.max(0, Number(ov.timestamp)) : Math.max(0, Number(ov.seqTimestamp) || 0);
    const range = this.getVisibleRangeFromRawRange(rawTs, rawDur);
    return range.visible ? range.seqDuration : 0;
  }

  isOverlayVisibleInTimeline(ov: OverlayItem | any): boolean {
    if (!ov) return false;
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return true;
    }
    const hasRawTs = ov.timestamp !== undefined && ov.timestamp !== null && !isNaN(Number(ov.timestamp));
    const rawTs = hasRawTs ? Math.max(0, Number(ov.timestamp)) : Math.max(0, Number(ov.seqTimestamp) || 0);
    return this.getVisibleRangeFromRawRange(rawTs, Number(ov.duration) || 3).visible;
  }

  getTimeAtClientX(clientX: number): number {
    const track = this.timelineTrackRef?.nativeElement;
    if (!track) {
      console.warn('[SCRUB:WARN] timelineTrackRef referansı DOM üzerinde bulunamadı!');
      return 0;
    }
    const rect = track.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, clickX / Math.max(1, rect.width)));
    
    let resultTime: number;
    if (this.hasReorderedClips()) {
       const targetVisDuration = percentage * this.visibleDuration();
       const ordered = this.clips().filter(c => c.isVisibleClip);
       const matchedIdx = ordered.findIndex(c => targetVisDuration >= c.visStart && targetVisDuration <= c.visEnd);
       if (matchedIdx !== -1) {
         this.activeOrderedClipIdx = matchedIdx;
       }
       resultTime = this.getRawTimeFromVisTime(targetVisDuration);
    } else if (!this.isAnyRippleActive()) {
       resultTime = percentage * this.totalDuration();
    } else {
       const targetVisDuration = percentage * this.visibleDuration();
       resultTime = this.getRawTimeFromVisTime(targetVisDuration);
    }

    if (isNaN(resultTime) || resultTime < 0) {
      console.error('[SCRUB:TIME_NAN_ERROR]', { clientX, rectLeft: rect.left, rectWidth: rect.width, clickX, percentage, resultTime });
      return 0;
    }
    return resultTime;
  }

  getPlayheadPosition(): number {
    const useSeq = this.isAnyRippleActive() || this.hasExternalV1Clips();
    const activeDur = useSeq ? this.visibleDuration() : this.totalDuration();
    if (activeDur <= 0) return 0;
    const pos = (this.getPlayheadSeqTime() / Math.max(0.001, activeDur)) * 100;
    if (isNaN(pos)) {
      return 0;
    }
    return Math.max(0, Math.min(100, pos));
  }

  getTimelineTime(event: MouseEvent): number {
    return this.getTimeAtClientX(event.clientX);
  }

  seekTimeline(event: MouseEvent): void {
    if (this.wasDragging) {
      console.log('[SEEK:SKIP_BECAUSE_DRAGGED]');
      this.wasDragging = false;
      return;
    }
    const target = event.target as HTMLElement;
    if (target && (
      target.closest('button') || 
      target.closest('input') || 
      target.closest('.timeline-clip') || 
      target.closest('.overlay-item') || 
      target.closest('.sfx-clip') ||
      target.closest('.subtitle-segment') ||
      target.closest('#playhead')
    )) {
      return;
    }

    // Boş timeline alanına tıklandığında seçili klip, katman, altyazı ve SFX'leri temizle
    this.clearAllSelections();

    const targetTime = this.getTimeAtClientX(event.clientX);
    console.log(`%c[SEEK:CLICK] clientX=${event.clientX} -> targetTime=${targetTime.toFixed(2)}s`, 'color: #ec4899; font-weight: bold;');
    if (this.hasExternalV1Clips() || this.hasReorderedClips()) {
      const track = this.timelineTrackRef?.nativeElement;
      if (track) {
        const rect = track.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
        const targetSeq = pct * this.activeTimelineDuration();
        this.seekToSequenceTime(targetSeq);
        return;
      }
    }
    const v = this.videoRef?.nativeElement;
    if (v && !v.seeking) {
      v.currentTime = targetTime;
    }
    this.currentTime.set(targetTime);
    this.activeSeqTime.set(this.isAnyRippleActive() ? this.getVisTimeFromRawTime(targetTime) : targetTime);
  }

  private seekToSequenceTime(targetSeq: number): void {
    const ordered = this.clips().filter(c => c.isVisibleClip);
    if (ordered.length === 0) return;
    const clampedSeq = Math.max(0, Math.min(this.visibleDuration(), targetSeq));
    let idx = ordered.findIndex(c => clampedSeq >= c.visStart - 0.01 && clampedSeq <= c.visEnd + 0.01);
    if (idx === -1) idx = clampedSeq <= ordered[0].visStart ? 0 : ordered.length - 1;
    const clip = ordered[idx];
    this.activeOrderedClipIdx = idx;
    this.activeSeqTime.set(clampedSeq);
    const localOffset = Math.max(0, Math.min(clip.duration, clampedSeq - clip.visStart));
    const v = this.videoRef?.nativeElement;
    const extEl = this.extV1PlayerRef?.nativeElement;

    if (clip.isExternal || clip.sourceUrl) {
      if (v && !v.paused) v.pause();
      const targetExtT = Number(clip.sourceStart ?? 0) + localOffset;
      if (extEl) {
        try { extEl.currentTime = targetExtT; } catch {}
      }
    } else {
      if (extEl && !extEl.paused) extEl.pause();
      const targetRaw = clip.start + localOffset;
      if (v && !v.seeking) {
        try { v.currentTime = targetRaw; } catch {}
      }
      this.currentTime.set(targetRaw);
    }
    this.syncOverlayVideos(true);
  }

  selectClip(clipId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.focusDockPanel('inspector');
    this.clearSubtitleSelection();
    this.selectedOverlayId.set(null);
    this.selectedOverlayIds.set([]);
    this.selectedSfxId.set(null);
    this.selectedSfxIds.set([]);
    const current = this.selectedClipIds();
    
    if (event.ctrlKey || event.metaKey) {
       if (current.includes(clipId)) {
          this.selectedClipIds.set(current.filter(id => id !== clipId));
       } else {
          this.selectedClipIds.set([...current, clipId]);
       }
    } else if (event.shiftKey && current.length > 0) {
       const allClips = this.clips();
       const lastSelectedId = current[current.length - 1];
       const lastIdx = allClips.findIndex(c => c.id === lastSelectedId);
       const curIdx = allClips.findIndex(c => c.id === clipId);
       
       if (lastIdx !== -1 && curIdx !== -1) {
          const start = Math.min(lastIdx, curIdx);
          const end = Math.max(lastIdx, curIdx);
          const rangeIds = allClips.slice(start, end + 1).map(c => c.id);
          this.selectedClipIds.set(Array.from(new Set([...current, ...rangeIds])));
       } else {
          this.selectedClipIds.set([clipId]);
       }
    } else {
       this.selectedClipIds.set([clipId]);
    }
    console.log(`%c[CLIP:SELECTED] clipId=${clipId}, totalSelected=${this.selectedClipIds().length}`, 'color: #10b981; font-weight: bold;');
  }

  toggleClip(clip: any, event: MouseEvent): void {
     event.stopPropagation();
     if (clip.isCut) {
        if (confirm('Bu kesimi iptal edip sahneyi geri getirmek istiyor musunuz?')) {
           const patch: EdlPatchDto = {
             cuts: [{ id: clip.cutObj.id, start: 0, end: 0, action: 'remove' } as any]
           };
           this.applyOptimisticPatch(patch);
           this.edlService.patchEdl(this.projectId, patch).subscribe();
        }
     } else {
        const newCut = { 
          id: `manual_cut_${Date.now()}`, 
          start: clip.start, 
          end: clip.end, 
          reason: 'Manuel kesim',
          action: 'add' as const
        };
        const patch: EdlPatchDto = { cuts: [newCut as any] };
        this.selectedClipIds.set(this.selectedClipIds().filter(id => id !== clip.id));
        this.applyOptimisticPatch(patch);
        this.edlService.patchEdl(this.projectId, patch).subscribe();
     }
  }

  deleteSelectedClips(): void {
    const selIds = this.selectedClipIds();
    if (!selIds.length) return;
    
    const selectedClips = this.clips().filter(c => selIds.includes(c.id) && !c.isCut);
    if (!selectedClips.length) return;

    const newCuts = selectedClips.map((clip, idx) => ({
      id: `manual_cut_${Date.now()}_${idx}`,
      start: clip.start,
      end: clip.end,
      reason: 'Manuel kesim',
      action: 'add'
    }));

    const patch: EdlPatchDto = { cuts: newCuts as any };
    this.selectedClipIds.set([]);
    this.applyOptimisticPatch(patch);
    const cur = this.currentTime();
    const hitCut = newCuts.find(nc => cur >= nc.start && cur < nc.end);
    if (hitCut) {
      this.advancePlayheadPastCut(hitCut.start, hitCut.end);
    }
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  restoreSelectedCuts(): void {
    const selIds = this.selectedClipIds();
    if (!selIds.length) return;

    const selectedCutClips = this.clips().filter(c => selIds.includes(c.id) && c.isCut && c.cutObj);
    if (!selectedCutClips.length) return;

    const patchCuts = selectedCutClips.map(clip => ({
      id: clip.cutObj.id,
      start: 0,
      end: 0,
      action: 'remove'
    }));

    const patch: EdlPatchDto = { cuts: patchCuts as any };
    this.selectedClipIds.set([]);
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  mergeSelectedClips(): void {
    const selIds = this.selectedClipIds();
    if (selIds.length < 2) return;

    const allClips = this.clips();
    const selectedClips = allClips.filter(c => selIds.includes(c.id)).sort((a, b) => a.start - b.start);
    if (selectedClips.length < 2) return;

    const startRange = selectedClips[0].start;
    const endRange = selectedClips[selectedClips.length - 1].end;

    const edl = this.activeEdl();
    if (!edl) return;

    const cutsToRemove = (edl.cuts || []).filter(c => c.start >= (startRange - 0.05) && c.end <= (endRange + 0.05));
    const currentSplits = ((edl.settings as any)?.splitPoints || []) as number[];
    const remainingSplits = currentSplits.filter(sp => !(sp > startRange + 0.04 && sp < endRange - 0.04));
    const removedSplitCount = currentSplits.length - remainingSplits.length;
    const removedMarkerCount = this.splitMarkers().filter(sp => sp > startRange + 0.04 && sp < endRange - 0.04).length;

    if (cutsToRemove.length === 0 && removedSplitCount === 0 && removedMarkerCount === 0) {
      this.showEditorToast('Seçilen klipler arasında birleştirilecek bir kesim veya bölme noktası yok.', '⚠️');
      return;
    }

    const patch: EdlPatchDto = {};
    if (cutsToRemove.length > 0) {
      patch.cuts = cutsToRemove.map(c => ({ id: c.id, start: 0, end: 0, action: 'remove' })) as any;
    }
    if (removedSplitCount > 0) {
      patch.settings = { ...(patch.settings || {}), splitPoints: remainingSplits } as any;
    }
    if (removedMarkerCount > 0) {
      this.splitMarkers.update(m => m.filter(sp => !(sp > startRange + 0.04 && sp < endRange - 0.04)));
    }

    this.selectedClipIds.set([]);
    if (patch.cuts || patch.settings) {
      this.applyOptimisticPatch(patch);
      this.edlService.patchEdl(this.projectId, patch).subscribe();
    }
    this.showEditorToast('Seçili klipler birleştirildi', '🔗');
  }

  setTimelineZoomAnchored(rawNextZoom: number, anchorClientX?: number): void {
    const maxZ = this.maxTimelineZoom();
    const nextZoom = Math.max(1, Math.min(maxZ, parseFloat((Number(rawNextZoom) || 1).toFixed(2))));
    const prevZoom = this.timelineZoom();
    if (Math.abs(nextZoom - prevZoom) < 0.001) return;

    const container = this.timelineScrollContainerRef?.nativeElement;
    if (!container) {
      this.timelineZoom.set(nextZoom);
      return;
    }

    const vpRect = container.getBoundingClientRect();
    const clientW = Math.max(1, container.clientWidth);
    if (Math.abs(this.timelineViewportWidth() - clientW) > 2) {
      this.timelineViewportWidth.set(clientW);
    }
    const oldScrollLeft = container.scrollLeft;
    const oldContentW = Math.max(clientW, clientW * prevZoom);

    let anchorRatio = 0;
    let anchorViewportOffsetPx = clientW * 0.5;
    if (typeof anchorClientX === 'number') {
      const offsetInVp = Math.max(0, Math.min(clientW, anchorClientX - vpRect.left));
      anchorRatio = Math.max(0, Math.min(1, (oldScrollLeft + offsetInVp) / oldContentW));
      anchorViewportOffsetPx = offsetInVp;
    } else {
      const playheadRatio = Math.max(0, Math.min(1, this.getPlayheadPosition() / 100));
      const playheadOldPx = playheadRatio * oldContentW;
      const isPlayheadInView =
        playheadOldPx >= oldScrollLeft - 12 && playheadOldPx <= oldScrollLeft + clientW + 12;
      anchorRatio = playheadRatio;
      anchorViewportOffsetPx = isPlayheadInView ? playheadOldPx - oldScrollLeft : clientW * 0.5;
    }

    this.timelineZoom.set(nextZoom);

    requestAnimationFrame(() => {
      const newContentW = clientW * nextZoom;
      const maxScroll = Math.max(0, newContentW - clientW);
      const targetScrollLeft = Math.max(
        0,
        Math.min(maxScroll, anchorRatio * newContentW - anchorViewportOffsetPx)
      );
      container.scrollLeft = targetScrollLeft;
      this.timelineScrollLeft.set(container.scrollLeft);
    });
  }

  zoomIn(): void {
    this.setTimelineZoomAnchored(this.timelineZoom() * 1.35);
  }

  zoomOut(): void {
    this.setTimelineZoomAnchored(this.timelineZoom() / 1.35);
  }

  addSplitMarker(): void {
    this.performPersistentClipSplit(this.currentTime());
  }

  rippleDeleteLeft(targetRawTime?: number, targetClipArg?: any): void {
    const t = typeof targetRawTime === 'number' && !isNaN(targetRawTime) ? targetRawTime : this.currentTime();
    const allClips = this.clips();
    
    const targetClip = targetClipArg && !targetClipArg.isCut && t > targetClipArg.start + 0.02 && t < targetClipArg.end
      ? targetClipArg
      : allClips.find(c => !c.isCut && t >= c.start && t < c.end);
    if (!targetClip || targetClip.isCut) return; 

    const cutStart = targetClip.start;
    const cutEnd = t;

    if (cutEnd - cutStart < 0.02) {
      this.showEditorToast('Kesim alanı en az 1 kare (0.02 sn) olmalıdır.', '✂️');
      return;
    } 

    const edl = this.activeEdl();
    if (!edl) return;

    const newCut = {
      id: `manual_cut_${Date.now()}`,
      start: cutStart,
      end: cutEnd,
      reason: 'manual',
      source: 'user',
      command: 'Ripple Delete Left',
      action: 'add' as const
    };

    const patch: EdlPatchDto = { cuts: [newCut as any] };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  rippleDeleteRight(targetRawTime?: number, targetClipArg?: any): void {
    const t = typeof targetRawTime === 'number' && !isNaN(targetRawTime) ? targetRawTime : this.currentTime();
    const allClips = this.clips();

    const targetClip = targetClipArg && !targetClipArg.isCut && t >= targetClipArg.start && t < targetClipArg.end - 0.02
      ? targetClipArg
      : allClips.find(c => !c.isCut && t >= c.start && t < c.end);
    if (!targetClip || targetClip.isCut) return;

    const cutStart = t;
    const cutEnd = targetClip.end;

    if (cutEnd - cutStart < 0.02) {
      this.showEditorToast('Kesim alanı en az 1 kare (0.02 sn) olmalıdır.', '✂️');
      return;
    }

    const edl = this.activeEdl();
    if (!edl) return;

    const newCut = {
      id: `manual_cut_${Date.now()}`,
      start: cutStart,
      end: cutEnd,
      reason: 'manual',
      source: 'user',
      command: 'Ripple Delete Right',
      action: 'add' as const
    };

    const patch: EdlPatchDto = { cuts: [newCut as any] };
    this.applyOptimisticPatch(patch);
    this.advancePlayheadPastCut(cutStart, cutEnd);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  getOverlayTop(ov: OverlayItem): string {
    if (ov.type === 'video' && ov.fullScreen) return '50%';
    if (ov.keyframes && ov.keyframes.length >= 2) {
      const relT = Math.max(0, this.getPlayheadSeqTime() - this.getOverlaySeqStart(ov));
      const sorted = [...ov.keyframes].sort((a, b) => a.timeOffset - b.timeOffset);
      if (relT <= sorted[0].timeOffset) return `${sorted[0].y}%`;
      if (relT >= sorted[sorted.length - 1].timeOffset) return `${sorted[sorted.length - 1].y}%`;
      for (let i = 0; i < sorted.length - 1; i++) {
        if (relT >= sorted[i].timeOffset && relT <= sorted[i + 1].timeOffset) {
          const span = Math.max(0.01, sorted[i + 1].timeOffset - sorted[i].timeOffset);
          const ratio = (relT - sorted[i].timeOffset) / span;
          const y = sorted[i].y + (sorted[i + 1].y - sorted[i].y) * ratio;
          return `${y.toFixed(2)}%`;
        }
      }
    }
    if (ov.positionY !== undefined && ov.positionY !== null) return `${ov.positionY}%`;
    const vPos = ov.position?.[1] || 'bottom';
    if (vPos === 'top') return '10%';
    if (vPos === 'center') return '45%';
    return '80%';
  }

  getOverlayLeft(ov: OverlayItem): string {
    if (ov.type === 'video' && ov.fullScreen) return '50%';
    if (ov.keyframes && ov.keyframes.length >= 2) {
      const relT = Math.max(0, this.getPlayheadSeqTime() - this.getOverlaySeqStart(ov));
      const sorted = [...ov.keyframes].sort((a, b) => a.timeOffset - b.timeOffset);
      if (relT <= sorted[0].timeOffset) return `${sorted[0].x}%`;
      if (relT >= sorted[sorted.length - 1].timeOffset) return `${sorted[sorted.length - 1].x}%`;
      for (let i = 0; i < sorted.length - 1; i++) {
        if (relT >= sorted[i].timeOffset && relT <= sorted[i + 1].timeOffset) {
          const span = Math.max(0.01, sorted[i + 1].timeOffset - sorted[i].timeOffset);
          const ratio = (relT - sorted[i].timeOffset) / span;
          const x = sorted[i].x + (sorted[i + 1].x - sorted[i].x) * ratio;
          return `${x.toFixed(2)}%`;
        }
      }
    }
    if (ov.positionX !== undefined && ov.positionX !== null) return `${ov.positionX}%`;
    const hPos = ov.position?.[0] || 'center';
    if (hPos === 'left') return '10%';
    if (hPos === 'right') return '90%';
    return '50%';
  }

  getOverlayZIndex(ov: OverlayItem): number {
    return 20 + (Number(ov.trackId) || 1);
  }

  getOverlayAnimationClass(ov: OverlayItem): string {
    const playheadSeq = this.getPlayheadSeqTime();
    const startSeq = this.getOverlaySeqStart(ov);
    const dur = Math.max(0.1, ov.duration || 3);
    const endSeq = startSeq + dur;

    const anim = ov.animation || 'fade';
    const exitAnim = ov.exitAnimation || 'fade';
    const loopAnim = ov.loopAnimation || 'none';
    const classes: string[] = [];

    if (playheadSeq < startSeq + 0.35) {
      if (anim === 'fade' || anim === 'typewriter') classes.push('animate-fade-in');
      else if (anim === 'pop-up') classes.push('animate-scale-in');
      else if (anim === 'bounce') classes.push('animate-bounce-in');
      else if (anim === 'zoom-crash') classes.push('animate-zoom-crash');
      else if (anim === 'slide-up') classes.push('animate-slide-up-forwards');
      else if (anim === 'slide-down') classes.push('animate-slide-down-in');
      else if (anim === 'slide-left') classes.push('animate-slide-left-in');
      else if (anim === 'slide-right') classes.push('animate-slide-right-in');
      else if (anim === 'glitch') classes.push('animate-glitch-in');
      else if (anim === 'blur-in') classes.push('animate-blur-in');
    } else if (this.isPlaying() && playheadSeq > (endSeq - 0.25)) {
      if (exitAnim === 'fade') classes.push('animate-fade-out');
      else if (exitAnim === 'scale-out') classes.push('animate-scale-out');
      else if (exitAnim === 'slide-down') classes.push('animate-slide-down-out');
      else if (exitAnim === 'blur-out') classes.push('animate-blur-out');
    } else if (loopAnim !== 'none') {
      if (loopAnim === 'pulse') classes.push('anim-loop-pulse');
      else if (loopAnim === 'float') classes.push('anim-loop-float');
      else if (loopAnim === 'wiggle') classes.push('anim-loop-wiggle');
      else if (loopAnim === 'shake') classes.push('anim-loop-shake');
      else if (loopAnim === 'neon-flicker') classes.push('anim-loop-neon');
      else if (loopAnim === 'pendulum') classes.push('anim-loop-pendulum');
    }

    return classes.join(' ');
  }

  autoAssignOverlayTracks(overlays: OverlayItem[]): { overlays: OverlayItem[]; changed: boolean } {
    if (!overlays || overlays.length === 0) return { overlays: [], changed: false };
    
    let changed = false;
    const sorted = [...overlays].sort((a, b) => a.timestamp - b.timestamp);
    const trackIntervals = new Map<number, { start: number; end: number }[]>();
    
    for (const ov of sorted) {
      const ovStart = ov.timestamp;
      const ovEnd = ov.timestamp + Math.max(0.5, ov.duration || 3);
      
      const hasCollision = (tId: number) => {
        const intervals = trackIntervals.get(tId) || [];
        return intervals.some(inv => ovStart < inv.end && ovEnd > inv.start);
      };
      
      let targetTrack = Number(ov.trackId);
      if (!targetTrack || targetTrack < 1) {
        targetTrack = 1;
      }
      
      if (hasCollision(targetTrack)) {
        let candidate = 1;
        while (hasCollision(candidate)) {
          candidate++;
        }
        targetTrack = candidate;
      }
      
      if (ov.trackId !== targetTrack) {
        ov.trackId = targetTrack;
        changed = true;
      }
      
      if (!trackIntervals.has(targetTrack)) {
        trackIntervals.set(targetTrack, []);
      }
      trackIntervals.get(targetTrack)!.push({ start: ovStart, end: ovEnd });
    }
    
    return { overlays: sorted, changed };
  }

  addTrackLane(): void {
    const currentMax = this.overlayTrackNumbers()[0] || 1;
    this.customTrackCount.set(currentMax + 1);
  }

  removeTrackLane(): void {
    const currentMax = this.overlayTrackNumbers()[0] || 1;
    if (currentMax > 1) {
      this.deleteTrackLane(currentMax);
    }
  }

  deleteTrackLane(trackNum: number): void {
    const edl = this.activeEdl();
    if (!edl) return;

    const overlays = edl.overlays || [];
    const removedOverlays = overlays.filter(o => (Number(o.trackId) || 1) === trackNum);
    // 1. O katmandaki overlay'leri temizle ve üst katmanları 1 numara kaydır
    const remainingOverlays = overlays
      .filter(o => (Number(o.trackId) || 1) !== trackNum)
      .map(o => {
        const tId = Number(o.trackId) || 1;
        if (tId > trackNum) {
          return { ...o, trackId: tId - 1 };
        }
        return o;
      });

    // Eğer seçili overlay silinen katmandaysa seçimi kaldır
    const selId = this.selectedOverlayId();
    if (selId && !remainingOverlays.some(o => o.id === selId)) {
      this.selectedOverlayId.set(null);
    }

    this.edl.update((curr: any) => curr ? { ...curr, overlays: remainingOverlays } : null);

    // 2. Gizli ve kilitli katman indekslerini kaydır
    const nextHidden = new Set<number>();
    for (const h of this.hiddenTracks()) {
      if (h < trackNum) nextHidden.add(h);
      else if (h > trackNum) nextHidden.add(h - 1);
    }
    this.hiddenTracks.set(nextHidden);

    const nextLocked = new Set<number>();
    for (const l of this.lockedTracks()) {
      if (l < trackNum) nextLocked.add(l);
      else if (l > trackNum) nextLocked.add(l - 1);
    }
    this.lockedTracks.set(nextLocked);

    // 3. customTrackCount'u güncelle
    const curCount = this.customTrackCount();
    if (curCount > 1) {
      this.customTrackCount.set(curCount - 1);
    }

    // 4. Backend'e senkronize et
    const patchPayload: any[] = [
      ...removedOverlays.map(o => ({ id: o.id, action: 'remove' })),
      ...remainingOverlays.map(o => ({ id: o.id, trackId: o.trackId, action: 'update' }))
    ];
    if (patchPayload.length > 0) {
      this.edlService.patchEdl(this.projectId, { overlays: patchPayload }).subscribe({
        error: (err: any) => console.warn('Patch error on delete track:', err)
      });
    }
  }


  isTrackHidden(trackNum: number): boolean {
    return this.hiddenTracks().has(trackNum);
  }

  isTrackLocked(trackNum: number): boolean {
    return this.lockedTracks().has(trackNum);
  }

  toggleTrackVisibility(trackNum: number): void {
    const current = new Set(this.hiddenTracks());
    if (current.has(trackNum)) {
      current.delete(trackNum);
    } else {
      current.add(trackNum);
    }
    this.hiddenTracks.set(current);
  }

  toggleTrackLock(trackNum: number): void {
    const current = new Set(this.lockedTracks());
    if (current.has(trackNum)) {
      current.delete(trackNum);
    } else {
      current.add(trackNum);
    }
    this.lockedTracks.set(current);
  }

  assignAssetToSelectedOverlay(asset: ProjectAssetDto): void {
    const selId = this.selectedOverlayId();
    if (!selId) return;
    const ov = this.activeEdl()?.overlays?.find(o => o.id === selId);
    if (ov) {
      ov.source = asset.url;
      ov.content = asset.dosyaAdi;
      if (this.inspectorData && this.inspectorData.id === selId) {
        this.inspectorData.source = asset.url;
        this.inspectorData.content = asset.dosyaAdi;
      }
      this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
      this.edlService.patchEdl(this.projectId, {
        overlays: [{ id: selId, source: asset.url, content: asset.dosyaAdi, action: 'update' } as any]
      }).subscribe();
    }
  }

  assignUrlToSelectedOverlay(url: string, name: string): void {
    const selId = this.selectedOverlayId();
    if (!selId) return;
    const ov = this.activeEdl()?.overlays?.find(o => o.id === selId);
    if (ov) {
      ov.source = url;
      ov.content = name;
      if (this.inspectorData && this.inspectorData.id === selId) {
        this.inspectorData.source = url;
        this.inspectorData.content = name;
      }
      this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
      this.edlService.patchEdl(this.projectId, {
        overlays: [{ id: selId, source: url, content: name, action: 'update' } as any]
      }).subscribe();
    }
  }
  
  onCanvasDragStart(event: MouseEvent, overlayId: string): void {
     event.preventDefault();
     event.stopPropagation();
     const ov = this.activeEdl()?.overlays?.find(o => o.id === overlayId);
     if (ov && this.isTrackLocked(Number(ov.trackId) || 1)) {
        return;
     }
     if (this.selectedOverlayId() !== overlayId) {
        this.selectOverlay(overlayId);
     }
     if (ov && ov.fullScreen) {
        ov.fullScreen = false;
        ov.positionX = ov.positionX ?? 50;
        ov.positionY = ov.positionY ?? 50;
        ov.scale = (!ov.scale || ov.scale === 1) ? 3.5 : ov.scale;
        if (this.inspectorData && this.inspectorData.id === ov.id) {
          this.inspectorData.fullScreen = false;
          this.inspectorData.scale = ov.scale;
          this.inspectorData.positionX = ov.positionX;
          this.inspectorData.positionY = ov.positionY;
        }
        this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
     }
     this.isCanvasDragging = true;
     this.canvasDragOverlayId = overlayId;
     this.canvasDragStartX = event.clientX;
     this.canvasDragStartY = event.clientY;
     
     if (ov) {
        if (ov.positionX !== undefined && ov.positionX !== null) {
           this.canvasDragOriginalX = ov.positionX;
        } else {
           this.canvasDragOriginalX = parseFloat(this.getOverlayLeft(ov));
        }
        
        if (ov.positionY !== undefined && ov.positionY !== null) {
           this.canvasDragOriginalY = ov.positionY;
        } else {
           this.canvasDragOriginalY = parseFloat(this.getOverlayTop(ov));
        }
     }
  }

  getOverlayStyle(ov: any): any {
     const totalDur = Math.max(0.5, this.totalDuration());
     if (!this.isAnyRippleActive() && !this.hasExternalV1Clips()) {
        return {
           left: `${(ov.timestamp / totalDur) * 100}%`,
           width: `${Math.max(0.001, (ov.duration / totalDur) * 100)}%`
        };
     }

     const startVis = this.getOverlaySeqStart(ov);
     const durVis = this.getOverlaySeqDuration(ov);
     const visDur = Math.max(0.1, this.visibleDuration());
     const leftPct = Math.max(0, Math.min(99.95, (startVis / visDur) * 100));
     const widthPct = Math.max(0.001, Math.min(100 - leftPct, (durVis / visDur) * 100));
     
     return {
        left: `${leftPct}%`,
        width: `${widthPct}%`
     };
  }

  addTextOverlay(targetRawTime?: number): void {
    const hasExplicitTime = typeof targetRawTime === 'number' && !isNaN(targetRawTime);
    let start = hasExplicitTime ? Math.max(0, targetRawTime!) : this.currentTime();
    let duration = 3.0;
    
    if (!hasExplicitTime) {
      const selIds = this.selectedClipIds();
      if (selIds.length > 0) {
        const selectedClips = this.clips().filter(c => selIds.includes(c.id)).sort((a,b) => a.start - b.start);
        if (selectedClips.length > 0) {
          start = selectedClips[0].start;
          const end = selectedClips[selectedClips.length - 1].end;
          duration = Math.max(1.0, end - start);
        }
      }
    }
    
    const newOvId = `ov_txt_${Date.now()}`;
    const startSeq = this.isAnyRippleActive() ? this.getVisTimeFromRawTime(start) : start;
    const currentOverlays = this.activeEdl()?.overlays || [];
    const overlapping = currentOverlays.filter(ov => {
       const ovSeq = this.getOverlaySeqStart(ov);
       const ovEnd = ovSeq + (ov.duration || 3);
       return (startSeq < ovEnd && (startSeq + duration) > ovSeq);
    });
    let nextTrack = 1;
    if (overlapping.length > 0) {
       const usedTracks = overlapping.map(o => Number(o.trackId) || 1);
       nextTrack = Math.max(...usedTracks) + 1;
    }

    const newOverlay: any = {
      id: newOvId,
      type: 'text',
      content: 'Yeni Metin',
      timestamp: parseFloat(start.toFixed(2)),
      seqTimestamp: parseFloat(startSeq.toFixed(2)),
      duration: parseFloat(duration.toFixed(2)),
      color: '#FFFFFF',
      fontSize: 54,
      font: 'Inter',
      fontWeight: '900',
      boxStyle: 'none',
      backgroundColor: 'transparent',
      glowEnabled: false,
      glowRadius: 0,
      strokeWidth: 0,
      positionX: 50,
      positionY: 80,
      trackId: nextTrack,
      animation: 'fade',
      exitAnimation: 'fade',
      action: 'add'
    };

    // Anında (0ms) yerel EDL'e ekle ve sağdaki Stüdyo Denetçisini aç
    this.edl.update(curr => curr ? { ...curr, overlays: [...(curr.overlays || []), newOverlay] } : null);
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = start;
      this.currentTime.set(start);
    }
    this.selectOverlay(newOvId);

    this.edlService.patchEdl(this.projectId, {
      overlays: [newOverlay]
    }).subscribe({
      error: (err) => console.error('Metin eklenemedi:', err)
    });
  }

  addImageOverlay(targetRawTime?: number): void {
    const imgAssets = this.assets().filter(a => a.mimeTuru?.startsWith('image/'));
    if (imgAssets.length > 0) {
      const latestAsset = imgAssets[0];
      this.addAssetOverlay(latestAsset, undefined, 'broll', targetRawTime);
      return;
    }
    this.focusDockPanel('media');
    this.showEditorToast('Lütfen önce Medya sekmesinden bir görsel yükleyin', '🖼️');
  }

  addImageOverlayFromUrl(url: string, contentName = 'Stok Görsel'): void {
    let start = this.currentTime();
    let duration = 4.0;
    
    const selIds = this.selectedClipIds();
    if (selIds.length > 0) {
      const selectedClips = this.clips().filter(c => selIds.includes(c.id)).sort((a,b) => a.start - b.start);
      if (selectedClips.length > 0) {
        start = selectedClips[0].start;
        const end = selectedClips[selectedClips.length - 1].end;
        duration = Math.max(1.0, end - start);
      }
    }
    
    const newOvId = `ov_img_${Date.now()}`;
    const startSeq = this.isAnyRippleActive() ? this.getVisTimeFromRawTime(start) : start;
    const currentOverlays = this.activeEdl()?.overlays || [];
    const overlapping = currentOverlays.filter(ov => {
       const ovSeq = this.getOverlaySeqStart(ov);
       const ovEnd = ovSeq + (ov.duration || 3);
       return (startSeq < ovEnd && (startSeq + duration) > ovSeq);
    });
    let nextTrack = 1;
    if (overlapping.length > 0) {
       const usedTracks = overlapping.map(o => Number(o.trackId) || 1);
       nextTrack = Math.max(...usedTracks) + 1;
    }

    const newOverlay: any = {
      id: newOvId,
      type: 'image',
      content: contentName,
      source: url,
      timestamp: parseFloat(start.toFixed(2)),
      seqTimestamp: parseFloat(startSeq.toFixed(2)),
      duration: parseFloat(duration.toFixed(2)),
      positionX: 50,
      positionY: 45,
      scale: 1.0,
      trackId: nextTrack,
      animation: 'fade',
      exitAnimation: 'fade',
      action: 'add'
    };

    // Anında (0ms) yerel EDL'e ekle ve sağdaki Görsel/Photoshop Denetçisini aç
    this.edl.update(curr => curr ? { ...curr, overlays: [...(curr.overlays || []), newOverlay] } : null);
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = start;
      this.currentTime.set(start);
    }
    this.selectOverlay(newOvId);

    this.edlService.patchEdl(this.projectId, {
      overlays: [newOverlay]
    }).subscribe({
      error: (err) => console.error('Görsel eklenemedi:', err)
    });
  }

  addOverlayToSelected(): void {
    this.addTextOverlay();
  }

  addImageOverlayToSelected(): void {
    this.addImageOverlay();
  }

  selectOverlay(id: string, event?: MouseEvent): void {
     this.focusDockPanel('inspector');
     const isMultiToggle = !!(event && (event.ctrlKey || event.metaKey || event.shiftKey));
     if (isMultiToggle) {
       const cur = this.selectedOverlayIds();
       const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
       this.selectedOverlayIds.set(next);
       const primaryId = next.length > 0 ? next[next.length - 1] : null;
       this.selectedOverlayId.set(primaryId);
       if (!primaryId) return;
       id = primaryId;
     } else {
       this.clearSubtitleSelection();
       this.selectedClipIds.set([]);
       this.selectedSfxId.set(null);
       this.selectedSfxIds.set([]);
       this.selectedOverlayId.set(id);
       this.selectedOverlayIds.set([id]);
     }
     const ov = this.activeEdl()?.overlays?.find(o => o.id === id);
     if (ov) {
        if (ov.type === 'video') {
          this.imageInspectorTab.set('transform');
        }
        const seqStart = this.getOverlaySeqStart(ov);
        this.inspectorData = {
          id: ov.id,
          type: ov.type || 'text',
          content: ov.content || '',
          source: ov.source || '',
          originalSource: ov.originalSource || ov.source || '',
          timestamp: ov.timestamp ?? 0,
          seqTimestamp: parseFloat(seqStart.toFixed(2)),
          seqDuration: parseFloat(Math.max(0.2, this.getOverlaySeqDuration(ov)).toFixed(2)),
          duration: ov.duration ?? 3,
          fullScreen: Boolean(ov.fullScreen),
          volume: ov.volume ?? 100,
          trimStart: ov.trimStart ?? 0,
          trimEnd: ov.trimEnd,
          sourceDuration: ov.sourceDuration,
          fontSize: ov.fontSize ?? 48,
          font: ov.font || 'Inter',
          fontWeight: ov.fontWeight || '900',
          lineHeight: ov.lineHeight ?? 1.2,
          textAlign: ov.textAlign || 'center',
          color: ov.color || '#FFFFFF',
          fillType: ov.fillType || 'solid',
          gradientStart: ov.gradientStart || '#FACC15',
          gradientEnd: ov.gradientEnd || '#EF4444',
          gradientAngle: ov.gradientAngle ?? 90,
          positionX: ov.positionX ?? 50,
          positionY: ov.positionY ?? 50,
          animation: ov.animation || 'none',
          exitAnimation: ov.exitAnimation || 'fade',
          loopAnimation: ov.loopAnimation || 'none',
          keyframes: ov.keyframes ? [...ov.keyframes] : [],
          scale: ov.scale ?? 1.0,
          trackId: ov.trackId ?? 1,
          // Tipografi & Efektler
          strokeColor: ov.strokeColor || '#000000',
          strokeWidth: ov.strokeWidth ?? 0,
          outerStrokeColor: ov.outerStrokeColor || '#EF4444',
          outerStrokeWidth: ov.outerStrokeWidth ?? 0,
          glowEnabled: ov.glowEnabled ?? false,
          glowColor: ov.glowColor || '#22D3EE',
          glowRadius: ov.glowRadius ?? 18,
          shadowColor: ov.shadowColor || 'rgba(0,0,0,0.8)',
          shadowBlur: ov.shadowBlur ?? 2,
          shadowDistance: ov.shadowDistance ?? 4,
          shadowAngle: ov.shadowAngle ?? 45,
          boxStyle: ov.boxStyle || 'none',
          boxBgColor: ov.boxBgColor || '#1E293B',
          boxPadding: ov.boxPadding ?? 14,
          borderRadius: ov.borderRadius ?? 20,
          allCaps: ov.allCaps ?? false,
          letterSpacing: ov.letterSpacing ?? 0,
          curveBend: ov.curveBend ?? 0,
          rotateX: ov.rotateX ?? 0,
          rotateY: ov.rotateY ?? 0,
          skewX: ov.skewX ?? 0,
          skewY: ov.skewY ?? 0,
          // Görsel, Photoshop & AI Sticker
          removeBg: ov.removeBg ?? false,
          stickerBorder: ov.stickerBorder ?? false,
          stickerBorderWidth: ov.stickerBorderWidth ?? 6,
          stickerBorderColor: ov.stickerBorderColor || '#FFFFFF',
          rotation: ov.rotation ?? 0,
          maskShape: ov.maskShape || 'rect',
          feather: ov.feather ?? 0,
          chromaKeyColor: ov.chromaKeyColor || '',
          brightness: ov.brightness ?? 0,
          contrast: ov.contrast ?? 0,
          saturation: ov.saturation ?? 0,
          warmth: ov.warmth ?? 0,
          hue: ov.hue ?? 0,
          blur: ov.blur ?? 0,
          sharpen: ov.sharpen ?? 0,
          opacity: ov.opacity ?? 100,
          flipH: ov.flipH ?? false,
          flipV: ov.flipV ?? false,
          blendMode: ov.blendMode || 'normal',
          dropShadow: ov.dropShadow ?? false
        };
        
        const playheadSeq = this.getPlayheadSeqTime();
        if (playheadSeq < seqStart || playheadSeq > (seqStart + (ov.duration || 3))) {
           const targetRaw = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(seqStart + 0.05) : (ov.timestamp + 0.05);
           if (this.videoRef?.nativeElement) {
              this.videoRef.nativeElement.currentTime = targetRaw;
              this.currentTime.set(targetRaw);
           }
        }
     }
  }

  onInspectorSeqStartChange(): void {
    if (!this.inspectorData) return;
    const seqVal = Math.max(0, Number(this.inspectorData.seqTimestamp) || 0);
    const seqDur = Math.max(0.2, Number(this.inspectorData.seqDuration) || 3);
    this.inspectorData.seqTimestamp = parseFloat(seqVal.toFixed(2));
    const projected = this.projectSeqRangeToRaw(seqVal, seqDur);
    this.inspectorData.timestamp = projected.rawStart;
    this.inspectorData.duration = projected.rawDuration;
    this.onInspectorChange();
  }

  onInspectorSeqDurationChange(): void {
    if (!this.inspectorData) return;
    const seqStart = Math.max(0, Number(this.inspectorData.seqTimestamp) || 0);
    const seqDur = Math.max(0.2, Number(this.inspectorData.seqDuration) || 0.2);
    this.inspectorData.seqDuration = parseFloat(seqDur.toFixed(2));
    const projected = this.projectSeqRangeToRaw(seqStart, seqDur);
    this.inspectorData.timestamp = projected.rawStart;
    this.inspectorData.duration = projected.rawDuration;
    this.onInspectorChange();
  }

  exitFullscreenForTransform(): void {
    if (!this.inspectorData) return;
    if (this.inspectorData.fullScreen) {
      this.inspectorData.fullScreen = false;
      if (!this.inspectorData.scale || this.inspectorData.scale === 1.0) {
        this.inspectorData.scale = 3.5;
      }
      this.inspectorData.positionX = this.inspectorData.positionX ?? 50;
      this.inspectorData.positionY = this.inspectorData.positionY ?? 50;
    }
  }

  onInspectorChange(): void {
    const selId = this.selectedOverlayId();
    if (!selId) return;
    const ov = this.activeEdl()?.overlays?.find(o => o.id === selId);
    if (ov) {
      ov.content = this.inspectorData.content;
      ov.source = this.inspectorData.source;
      ov.originalSource = this.inspectorData.originalSource || ov.originalSource;
      ov.color = this.inspectorData.color;
      ov.fontSize = Number(this.inspectorData.fontSize) || 48;
      ov.font = this.inspectorData.font;
      if (ov.font) {
        this.studio.ensureFontLoaded(ov.font);
      }
      ov.fontWeight = this.inspectorData.fontWeight || '900';
      ov.lineHeight = Number(this.inspectorData.lineHeight) || 1.2;
      ov.textAlign = this.inspectorData.textAlign || 'center';
      ov.fillType = this.inspectorData.fillType || 'solid';
      ov.gradientStart = this.inspectorData.gradientStart || '#FACC15';
      ov.gradientEnd = this.inspectorData.gradientEnd || '#EF4444';
      ov.gradientAngle = Number(this.inspectorData.gradientAngle) ?? 90;
      ov.scale = Number(this.inspectorData.scale) || 1.0;
      ov.fullScreen = Boolean(this.inspectorData.fullScreen);
      ov.volume = this.inspectorData.volume !== undefined ? Number(this.inspectorData.volume) : 100;
      ov.trimStart = this.inspectorData.trimStart !== undefined ? Number(this.inspectorData.trimStart) : 0;
      ov.animation = this.inspectorData.animation;
      ov.exitAnimation = this.inspectorData.exitAnimation || 'fade';
      ov.loopAnimation = this.inspectorData.loopAnimation || 'none';
      ov.keyframes = this.inspectorData.keyframes || [];
      ov.positionX = Number(this.inspectorData.positionX);
      ov.positionY = Number(this.inspectorData.positionY);
      ov.timestamp = Number(this.inspectorData.timestamp);
      if (this.inspectorData.seqTimestamp !== undefined) {
        ov.seqTimestamp = Number(this.inspectorData.seqTimestamp);
      } else {
        ov.seqTimestamp = parseFloat(this.getVisTimeFromRawTime(ov.timestamp).toFixed(2));
      }
      if (this.inspectorData.seqDuration !== undefined) {
        ov.seqDuration = Number(this.inspectorData.seqDuration);
      }
      ov.duration = Number(this.inspectorData.duration);
      ov.trackId = Number(this.inspectorData.trackId) || 1;

      // Tipografi & Rozet & 3D
      ov.strokeColor = this.inspectorData.strokeColor;
      ov.strokeWidth = Number(this.inspectorData.strokeWidth) || 0;
      ov.outerStrokeColor = this.inspectorData.outerStrokeColor || '#EF4444';
      ov.outerStrokeWidth = Number(this.inspectorData.outerStrokeWidth) || 0;
      ov.glowEnabled = Boolean(this.inspectorData.glowEnabled);
      ov.glowColor = this.inspectorData.glowColor || '#22D3EE';
      ov.glowRadius = Number(this.inspectorData.glowRadius) || 18;
      ov.shadowColor = this.inspectorData.shadowColor;
      ov.shadowBlur = Number(this.inspectorData.shadowBlur) || 0;
      ov.shadowDistance = Number(this.inspectorData.shadowDistance) || 0;
      ov.shadowAngle = Number(this.inspectorData.shadowAngle) || 45;
      ov.boxStyle = this.inspectorData.boxStyle || 'none';
      ov.boxBgColor = this.inspectorData.boxBgColor;
      ov.boxPadding = Number(this.inspectorData.boxPadding) || 14;
      ov.borderRadius = Number(this.inspectorData.borderRadius) || 20;
      ov.allCaps = Boolean(this.inspectorData.allCaps);
      ov.letterSpacing = Number(this.inspectorData.letterSpacing) || 0;
      ov.curveBend = Number(this.inspectorData.curveBend) || 0;
      ov.rotateX = Number(this.inspectorData.rotateX) || 0;
      ov.rotateY = Number(this.inspectorData.rotateY) || 0;
      ov.skewX = Number(this.inspectorData.skewX) || 0;
      ov.skewY = Number(this.inspectorData.skewY) || 0;

      // Görsel, Photoshop & AI
      ov.removeBg = Boolean(this.inspectorData.removeBg);
      ov.stickerBorder = Boolean(this.inspectorData.stickerBorder);
      ov.stickerBorderWidth = Number(this.inspectorData.stickerBorderWidth) || 6;
      ov.stickerBorderColor = this.inspectorData.stickerBorderColor || '#FFFFFF';
      ov.rotation = Number(this.inspectorData.rotation) || 0;
      ov.maskShape = this.inspectorData.maskShape || 'rect';
      ov.feather = Number(this.inspectorData.feather) || 0;
      ov.chromaKeyColor = this.inspectorData.chromaKeyColor || '';
      ov.brightness = Number(this.inspectorData.brightness) || 0;
      ov.contrast = Number(this.inspectorData.contrast) || 0;
      ov.saturation = Number(this.inspectorData.saturation) || 0;
      ov.warmth = Number(this.inspectorData.warmth) || 0;
      ov.hue = Number(this.inspectorData.hue) || 0;
      ov.blur = Number(this.inspectorData.blur) || 0;
      ov.sharpen = Number(this.inspectorData.sharpen) || 0;
      ov.opacity = Number(this.inspectorData.opacity ?? 100);
      ov.flipH = Boolean(this.inspectorData.flipH);
      ov.flipV = Boolean(this.inspectorData.flipV);
      ov.blendMode = this.inspectorData.blendMode || 'normal';
      ov.dropShadow = Boolean(this.inspectorData.dropShadow);
      
      this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
      if (ov.type === 'video') {
        this.syncOverlayVideos(false);
      }
      this.diagnostics.logTrace('INSPECTOR', 'Overlay Değiştirildi', {
        id: selId,
        type: ov.type,
        font: ov.font,
        scale: ov.scale,
        posX: ov.positionX,
        posY: ov.positionY
      });

      this.inspectorSaveState.set('saving');
      if (this.inspectorAutoSaveTimer) {
        clearTimeout(this.inspectorAutoSaveTimer);
      }
      this.inspectorAutoSaveTimer = setTimeout(() => {
        this.inspectorAutoSaveTimer = null;
        this.saveInspector();
        this.inspectorSaveState.set('saved');
        if (this.inspectorSavedResetTimer) {
          clearTimeout(this.inspectorSavedResetTimer);
        }
        this.inspectorSavedResetTimer = setTimeout(() => {
          this.inspectorSaveState.set('idle');
        }, 2000);
      }, 650);
    }
  }

  saveInspector(): void {
     const selId = this.selectedOverlayId();
     if (!selId || !this.inspectorData) return;
     
     const patch: EdlPatchDto = {
        overlays: [{
          ...this.inspectorData,
          id: selId,
          type: this.inspectorData.type || 'text',
          timestamp: Number(this.inspectorData.timestamp),
          seqTimestamp: Number(this.inspectorData.seqTimestamp ?? this.getVisTimeFromRawTime(Number(this.inspectorData.timestamp) || 0)),
          duration: Number(this.inspectorData.duration),
          fullScreen: Boolean(this.inspectorData.fullScreen),
          volume: this.inspectorData.volume !== undefined ? Number(this.inspectorData.volume) : 100,
          trimStart: this.inspectorData.trimStart !== undefined ? Number(this.inspectorData.trimStart) : 0,
          positionX: Number(this.inspectorData.positionX),
          positionY: Number(this.inspectorData.positionY),
          fontSize: Number(this.inspectorData.fontSize),
          scale: Number(this.inspectorData.scale),
          trackId: Number(this.inspectorData.trackId) || 1,
          action: 'update'
        } as any]
     };
     this.applyOptimisticPatch(patch);
     this.edlService.patchEdl(this.projectId, patch).subscribe({
        error: (err) => console.error('Katman kaydedilemedi:', err)
     });
  }

  cancelInspector(): void {
     this.selectedOverlayId.set(null);
     this.loadEdl();
  }

  setPrompt(p: string): void {
    this.userPrompt = p;
  }

  sendChatMessage(): void {
    if (!this.userPrompt.trim() || this.chatLoading()) return;

    let msgText = this.userPrompt.trim();
    
    const selIds = this.selectedClipIds();
    if (selIds.length > 0) {
       const selectedClips = this.clips().filter(c => selIds.includes(c.id)).sort((a,b) => a.start - b.start);
       if (selectedClips.length > 0) {
          const startRange = selectedClips[0].start;
          const endRange = selectedClips[selectedClips.length - 1].end;
          msgText = `[Seçili Aralık: ${startRange.toFixed(1)}s - ${endRange.toFixed(1)}s] ` + msgText;
       }
    }

    this.userPrompt = '';

    this.chatMessages.update(msgs => [
      ...msgs,
      {
        projectId: this.projectId,
        rol: 'user',
        mesaj: msgText,
        olusturulmaZamani: new Date().toISOString()
      }
    ]);

    this.chatLoading.set(true);

    this.chatService.sendMessage(this.projectId, msgText, this.activeAiProvider()).subscribe({
      next: (res) => {
        this.chatLoading.set(false);
        this.chatMessages.update(msgs => [
          ...msgs,
          {
            projectId: this.projectId,
            rol: 'assistant',
            mesaj: res.mesaj,
            olusturulmaZamani: new Date().toISOString(),
            edlPatch: res.edlPatch,
            pendingEdlPatch: res.pendingEdlPatch,
            patchDurumu: res.patchDurumu,
            intent: res.intent,
            formFields: res.formFields,
            id: res.id
          }
        ]);
        this.loadEdl();
      },
      error: (err) => {
        this.chatLoading.set(false);
        alert('AI yanıt verirken hata oluştu: ' + (err.error?.detail || err.message));
      }
    });
  }

  // --- FAZ 1: METİN STÜDYOSU & PHOTOSHOP TİPOGRAFİ METOTLARI ---
  getFontsByCategory(category: string): FontOption[] {
    return this.studioEngine.fonts.filter(f => f.category === category);
  }

  applyTextPreset(preset: TextTemplatePreset): void {
    if (!this.inspectorData) return;
    const p = preset.props;
    Object.assign(this.inspectorData, {
      font: p.font ?? this.inspectorData.font,
      fontSize: p.fontSize ?? this.inspectorData.fontSize,
      fontWeight: p.fontWeight ?? '900',
      color: p.color ?? '#FFFFFF',
      fillType: p.fillType ?? 'solid',
      gradientStart: p.gradientStart ?? '#FACC15',
      gradientEnd: p.gradientEnd ?? '#EF4444',
      gradientAngle: p.gradientAngle ?? 90,
      strokeColor: p.strokeColor ?? '#000000',
      strokeWidth: p.strokeWidth ?? 0,
      outerStrokeColor: p.outerStrokeColor ?? '#EF4444',
      outerStrokeWidth: p.outerStrokeWidth ?? 0,
      glowEnabled: p.glowEnabled ?? false,
      glowColor: p.glowColor ?? '#22D3EE',
      glowRadius: p.glowRadius ?? 18,
      shadowColor: p.shadowColor ?? 'rgba(0,0,0,0.85)',
      shadowBlur: p.shadowBlur ?? 4,
      shadowDistance: p.shadowDistance ?? 4,
      shadowAngle: p.shadowAngle ?? 45,
      boxStyle: p.boxStyle ?? 'none',
      boxBgColor: p.boxBgColor ?? '#1E293B',
      boxPadding: p.boxPadding ?? 14,
      borderRadius: p.borderRadius ?? 20,
      allCaps: p.allCaps ?? false,
      letterSpacing: p.letterSpacing ?? 0,
      curveBend: p.curveBend ?? 0,
      rotateX: p.rotateX ?? 0,
      rotateY: p.rotateY ?? 0,
      skewX: p.skewX ?? 0,
      animation: p.animation ?? this.inspectorData.animation,
      loopAnimation: p.loopAnimation ?? 'none'
    });
    this.onInspectorChange();
  }

  getCurvedTextPath(bend: number): string {
    const clamped = Math.max(-100, Math.min(100, bend || 0));
    const ctrlY = 90 - (clamped * 0.75);
    return `M 20,90 Q 250,${ctrlY.toFixed(1)} 480,90`;
  }

  private _textMeasureCtx: CanvasRenderingContext2D | null = null;

  /** Monitördeki gerçek oynatıcı sahnesinin piksel genişliği ve yüksekliği — cqi ve 1080p WYSIWYG altyazı ölçeklemesi için. */
  readonly playerWidthPx = signal(818);
  readonly playerHeightPx = signal(460);
  readonly subtitleScaleFactor = computed(() => Math.max(0.22, this.playerHeightPx() / 1080));
  /** Web fontları yüklendiğinde metin ölçümlerini yeniden tetiklemek için sayaç. */
  readonly fontsReadyTick = signal(0);
  private playerResizeObserver: ResizeObserver | null = null;
  private fontsReadyHooked = false;

  @ViewChild('playerStage') set playerStageEl(el: ElementRef<HTMLDivElement> | undefined) {
    this.playerResizeObserver?.disconnect();
    this.playerResizeObserver = null;
    const node = el?.nativeElement;
    this.playerStageNode = node || null;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const rect0 = node.getBoundingClientRect();
    if (rect0.width > 50) this.playerWidthPx.set(rect0.width);
    if (rect0.height > 50) this.playerHeightPx.set(rect0.height);
    this.playerResizeObserver = new ResizeObserver(entries => {
      const cr = entries[0]?.contentRect;
      const w = cr?.width || 0;
      const h = cr?.height || 0;
      if (w > 50 && Math.abs(w - this.playerWidthPx()) > 0.5) {
        this.playerWidthPx.set(w);
      }
      if (h > 50 && Math.abs(h - this.playerHeightPx()) > 0.5) {
        this.playerHeightPx.set(h);
      }
    });
    this.playerResizeObserver.observe(node);

    if (!this.fontsReadyHooked && typeof document !== 'undefined' && (document as any).fonts?.ready) {
      this.fontsReadyHooked = true;
      (document as any).fonts.ready.then(() => this.fontsReadyTick.update(v => v + 1));
      (document as any).fonts.addEventListener?.('loadingdone', () => this.fontsReadyTick.update(v => v + 1));
    }
  }

  /**
   * Kaplama arka plan rengi. Worker (Pydantic OverlayItem) otomatik yönetmen yazılarına
   * varsayılan olarak yarı saydam siyah (#00000080) kutu verir; bu alan herhangi bir nedenle
   * eksik kalsa bile otomatik yönetmen yazılarının kutusu kaybolmaz.
   */
  getOverlayBackgroundColor(ov: OverlayItem): string {
    if (ov.backgroundColor) return ov.backgroundColor;
    const isAutoDirectorText = ov.type === 'text' && (String(ov.id || '').startsWith('ad_') || !!(ov as any).subThemeRole);
    return isAutoDirectorText ? '#00000080' : 'transparent';
  }

  private measureOverlayTextPx(text: string, fontSpec: string, letterSpacingPx: number = 0): number {
    if (!text) return 0;
    const cacheKey = `${this.fontsReadyTick()}|${fontSpec}|${letterSpacingPx}|${text}`;
    const cached = this._textMeasureCache.get(cacheKey);
    if (cached !== undefined) return cached;
    if (!this._textMeasureCtx && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      this._textMeasureCtx = canvas.getContext('2d');
    }
    if (!this._textMeasureCtx) {
      return text.length * 11.5;
    }
    this._textMeasureCtx.font = fontSpec;
    const baseWidth = this._textMeasureCtx.measureText(text).width;
    const extraSpacing = Math.max(0, text.length - 1) * (letterSpacingPx || 0);
    const result = baseWidth + extraSpacing;
    if (this._textMeasureCache.size > 4000) this._textMeasureCache.clear();
    this._textMeasureCache.set(cacheKey, result);
    return result;
  }
  private _textMeasureCache = new Map<string, number>();

  /**
   * Metin tek satırda yan koridor sınırını (maxWidthCqi) aşıyorsa, kelimeleri
   * en uzun satırın piksel genişliğini minimize edecek şekilde (\n ile) 2 dengeli satıra böler.
   * Böylece CSS `white-space: pre-line` + `width: max-content` ile arka plan kutusu
   * 30cqi'ye yayılmak yerine en uzun satırı sıfır fazla boşlukla (0.58em padding) sarar.
   */
  getTightWrappedFullText(ov: OverlayItem): string {
    const raw = ov.allCaps ? (ov.content || '').toLocaleUpperCase('tr-TR') : (ov.content || '');
    if (!raw) return '';
    if (raw.includes('\n')) return raw;

    const words = raw.trim().split(/\s+/);
    if (words.length <= 1) return raw;

    const scale = ov.scale || 1;
    const rawFontSize = ov.fontSize || 48;
    const fSize = Math.max(14, (rawFontSize * 0.46) * scale);
    const fontWeight = ov.fontWeight || '900';
    const fontFamily = (ov.font || 'Inter').split(',')[0].trim();
    const fontSpec = `${fontWeight} ${fSize.toFixed(1)}px ${fontFamily}, sans-serif`;
    const letterSpacing = ov.letterSpacing || 0;

    const posX = ov.positionX ?? 50;
    const isSideColumn = posX <= 34 || posX >= 66;
    const maxCqi = isSideColumn ? ((ov as any).maxWidthCqi || 30) : 64;

    // Gerçek monitör sahnesi genişliği (cqi -> px). Font yüklemesi tamamlanınca yeniden ölç.
    this.fontsReadyTick();
    const stageWidthPx = this.playerWidthPx();
    const maxBoxWidthPx = stageWidthPx * (maxCqi / 100);
    const isBox = ov.boxStyle && ov.boxStyle !== 'none';
    const padXPx = isBox ? (fSize * 0.58) : 4;
    const maxLineTextPx = Math.max(fSize * 4, maxBoxWidthPx - (padXPx * 2));

    const singleLineWidth = this.measureOverlayTextPx(raw, fontSpec, letterSpacing);
    if (singleLineWidth <= maxLineTextPx) {
      return raw;
    }

    // En az satır sayısıyla sığan, en uzun satırı en kısa olan dengeli bölmeyi bul (k = 2..n).
    const n = words.length;
    const lineW = (a: number, b: number) => this.measureOverlayTextPx(words.slice(a, b).join(' '), fontSpec, letterSpacing);
    let bestLines: string[] = [raw];
    for (let k = 2; k <= Math.min(n, 4); k++) {
      // dp[j][i]: ilk i kelimeyi j satıra bölmenin minimum "en uzun satır" değeri
      const dp: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Number.POSITIVE_INFINITY));
      const cut: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
      dp[0][0] = 0;
      for (let j = 1; j <= k; j++) {
        for (let i = j; i <= n; i++) {
          for (let p = j - 1; p < i; p++) {
            if (!isFinite(dp[j - 1][p])) continue;
            const cand = Math.max(dp[j - 1][p], lineW(p, i));
            if (cand < dp[j][i]) {
              dp[j][i] = cand;
              cut[j][i] = p;
            }
          }
        }
      }
      const lines: string[] = [];
      let end = n;
      for (let j = k; j >= 1; j--) {
        const start = cut[j][end];
        lines.unshift(words.slice(start, end).join(' '));
        end = start;
      }
      bestLines = lines;
      if (dp[k][n] <= maxLineTextPx) break;
    }
    return bestLines.join('\n');
  }

  getRenderedOverlayText(ov: OverlayItem): string {
    const wrappedFull = this.getTightWrappedFullText(ov);
    if (!wrappedFull) return '';
    if (ov.animation !== 'typewriter') return wrappedFull;

    const playheadSeq = this.getPlayheadSeqTime();
    const startSeq = this.getOverlaySeqStart(ov);
    const elapsed = Math.max(0, playheadSeq - startSeq);
    const typeDur = Math.min(0.55, Math.max(0.28, wrappedFull.length * 0.032));
    if (elapsed >= typeDur) return wrappedFull;

    const progress = Math.max(0.08, Math.min(1, elapsed / typeDur));
    const charCount = Math.max(1, Math.ceil(wrappedFull.length * progress));
    return wrappedFull.slice(0, charCount);
  }

  getTextOverlayStyle(ov: OverlayItem): any {
    const scale = ov.scale || 1;
    const rawFontSize = ov.fontSize || 48;
    const fSize = Math.max(14, (rawFontSize * 0.46) * scale);
    const angleRad = ((ov.shadowAngle ?? 45) * Math.PI) / 180;
    const dist = ov.shadowDistance ?? 4;
    const dx = Math.round(Math.cos(angleRad) * dist);
    const dy = Math.round(Math.sin(angleRad) * dist);
    const blur = ov.shadowBlur ?? 2;
    const sColor = ov.shadowColor || 'rgba(0,0,0,0.85)';

    const shadows: string[] = [];
    if (blur > 0 || dist > 0) {
      shadows.push(`${dx}px ${dy}px ${blur}px ${sColor}`);
    }
    if (ov.glowEnabled) {
      const gCol = ov.glowColor || '#22D3EE';
      const gRad = ov.glowRadius || 18;
      shadows.push(`0 0 ${Math.round(gRad * 0.5)}px ${gCol}`, `0 0 ${gRad}px ${gCol}`);
    }

    const isBox = ov.boxStyle && ov.boxStyle !== 'none';
    const isGrad = ov.fillType === 'gradient' || ov.fillType === 'radial';
    const gradBg = ov.fillType === 'radial'
      ? `radial-gradient(circle, ${ov.gradientStart || '#FACC15'}, ${ov.gradientEnd || '#EF4444'})`
      : `linear-gradient(${ov.gradientAngle ?? 90}deg, ${ov.gradientStart || '#FACC15'}, ${ov.gradientEnd || '#EF4444'})`;

    const style: any = {
      'font-size.px': fSize,
      'font-family': ov.font || 'Inter',
      'font-weight': ov.fontWeight || '900',
      'line-height': ov.lineHeight || 1.15,
      'text-align': ov.textAlign || 'center',
      'text-transform': ov.allCaps ? 'uppercase' : 'none',
      'letter-spacing.px': ov.letterSpacing || 0,
      // Satır kırma tamamen getTightWrappedFullText() tarafından (\n ile) yapılır; tarayıcının
      // kendi kendine kaydırması engellenir. Böylece kutu genişliği = en uzun satır + padding olur
      // ve 2 satıra geçen yazılarda sağda/solda boş siyah alan kalmaz.
      'width': 'max-content',
      'max-width': 'none',
      'white-space': 'pre',
      'word-break': 'normal',
      'overflow-wrap': 'normal',
      'box-sizing': 'border-box',
      'paint-order': 'stroke fill',
      '-webkit-text-stroke': ov.strokeWidth ? `${(ov.strokeWidth * 0.45).toFixed(1)}px ${ov.strokeColor || '#000'}` : 'none',
      'text-shadow': shadows.length > 0 ? shadows.join(', ') : 'none'
    };

    if (isGrad && !isBox) {
      style['background-image'] = gradBg;
      style['-webkit-background-clip'] = 'text';
      style['background-clip'] = 'text';
      style['color'] = 'transparent';
    } else {
      style['color'] = ov.color || '#FFFFFF';
    }

    if (isBox) {
      style['background-color'] = ov.boxBgColor || '#1E293B';
      style['padding'] = ov.boxStyle === 'highlight-marker'
        ? '0.18em 0.58em'
        : (ov.boxPadding && ov.boxPadding !== 14
            ? `${(ov.boxPadding * 0.42).toFixed(1)}px ${(ov.boxPadding * 0.82).toFixed(1)}px`
            : '0.22em 0.58em');
      style['border-radius'] = ov.boxStyle === 'pill'
        ? '9999px'
        : (ov.boxStyle === 'rounded' ? `${ov.borderRadius || 12}px` : '6px');
      if (ov.boxStyle === 'highlight-marker') {
        style['transform'] = 'skewX(-8deg)';
      }
    }

    return style;
  }

  getTextOverlayFilter(ov: OverlayItem): string {
    const filters: string[] = [];
    if (ov.outerStrokeWidth && ov.outerStrokeWidth > 0) {
      const w = Math.max(1, Math.round(ov.outerStrokeWidth * 0.45));
      const c = ov.outerStrokeColor || '#EF4444';
      filters.push(
        `drop-shadow(${w}px 0 0 ${c})`,
        `drop-shadow(-${w}px 0 0 ${c})`,
        `drop-shadow(0 ${w}px 0 ${c})`,
        `drop-shadow(0 -${w}px 0 ${c})`
      );
    }
    return filters.length > 0 ? filters.join(' ') : 'none';
  }

  getOverlay3DTransform(ov: OverlayItem): string {
    const parts: string[] = [];
    if (ov.rotateX || ov.rotateY) {
      parts.push('perspective(600px)');
    }
    if (ov.rotation) parts.push(`rotate(${ov.rotation}deg)`);
    if (ov.rotateX) parts.push(`rotateX(${ov.rotateX}deg)`);
    if (ov.rotateY) parts.push(`rotateY(${ov.rotateY}deg)`);
    if (ov.skewX || ov.skewY) parts.push(`skew(${ov.skewX || 0}deg, ${ov.skewY || 0}deg)`);
    if (ov.flipH) parts.push('scaleX(-1)');
    if (ov.flipV) parts.push('scaleY(-1)');
    return parts.length > 0 ? parts.join(' ') : 'none';
  }

  // --- FAZ 2: PHOTOSHOP GÖRSEL DÜZENLEME & CANLI REMBG AI STICKER METOTLARI ---
  getImageOverlayFilter(ov: OverlayItem): string {
    const filters: string[] = [];
    // Gerçek Silüet Sticker Konturu (SVG feMorphology dilate filtresi)
    if (ov.stickerBorder) {
      filters.push(`url(#sticker-outline-${ov.id})`);
    }
    if (ov.brightness) {
      filters.push(`brightness(${Math.max(0.1, 1 + ov.brightness / 100).toFixed(2)})`);
    }
    if (ov.contrast) {
      filters.push(`contrast(${Math.max(0.1, 1 + ov.contrast / 100).toFixed(2)})`);
    }
    if (ov.saturation) {
      filters.push(`saturate(${Math.max(0, 1 + ov.saturation / 100).toFixed(2)})`);
    }
    if (ov.warmth && ov.warmth > 0) {
      filters.push(`sepia(${(ov.warmth / 160).toFixed(2)})`);
    }
    if (ov.hue) {
      filters.push(`hue-rotate(${ov.hue}deg)`);
    }
    if (ov.blur && ov.blur > 0) {
      filters.push(`blur(${ov.blur}px)`);
    }
    if (ov.dropShadow) {
      filters.push(`drop-shadow(0 8px 16px rgba(0,0,0,0.65))`);
    }
    return filters.length > 0 ? filters.join(' ') : 'none';
  }

  getImageClipPath(ov: OverlayItem): string {
    const shape = ov.maskShape || 'rect';
    if (shape === 'circle') return 'circle(50% at 50% 50%)';
    if (shape === 'diamond') return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    if (shape === 'hexagon') return 'polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0% 50%)';
    if (shape === 'star') return 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
    if (shape === 'heart') return 'polygon(50% 20%, 65% 5%, 85% 5%, 100% 25%, 100% 50%, 50% 95%, 0% 50%, 0% 25%, 15% 5%, 35% 5%)';
    return 'none';
  }

  async removeBackgroundNow(): Promise<void> {
    if (!this.inspectorData || !this.inspectorData.source) return;
    this.bgRemovalProcessing.set(true);
    try {
      const origUrl = this.inspectorData.originalSource || this.inspectorData.source;
      this.inspectorData.originalSource = origUrl;
      const transparentDataUrl = await this.studioEngine.removeImageBackgroundInstant(
        origUrl,
        this.inspectorData.chromaKeyColor || undefined
      );
      this.inspectorData.source = transparentDataUrl;
      this.inspectorData.removeBg = true;
      this.inspectorData.stickerBorder = true;
      this.onInspectorChange();
      this.saveInspector();
    } catch (err) {
      console.error('Canlı arka plan kaldırma hatası:', err);
    } finally {
      this.bgRemovalProcessing.set(false);
    }
  }

  restoreOriginalBackground(): void {
    if (!this.inspectorData || !this.inspectorData.originalSource) return;
    this.inspectorData.source = this.inspectorData.originalSource;
    this.inspectorData.removeBg = false;
    this.onInspectorChange();
    this.saveInspector();
  }

  resetImageAdjustments(): void {
    if (!this.inspectorData) return;
    Object.assign(this.inspectorData, {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      hue: 0,
      blur: 0,
      sharpen: 0,
      opacity: 100,
      flipH: false,
      flipV: false,
      blendMode: 'normal',
      dropShadow: false,
      feather: 0
    });
    this.onInspectorChange();
  }

  // --- FAZ 3: SES EFEKTLERİ (SFX), CANLI BGM & -14 LUFS METOTLARI ---
  getEffectiveSfxVolume(baseVolume?: number): number {
    if (this.sfxMuted()) return 0;
    const base = baseVolume !== undefined && baseVolume !== null ? Number(baseVolume) : 0.85;
    return Math.max(0, Math.min(2.5, base * this.sfxMasterVolume()));
  }

  onSfxMasterVolumePercentInput(rawPercent: number | string): void {
    const pct = Math.max(0, Math.min(200, Number(rawPercent) || 0));
    this.sfxMasterVolume.set(parseFloat((pct / 100).toFixed(2)));
    if (pct > 0 && this.sfxMuted()) {
      this.sfxMuted.set(false);
    }
  }

  toggleSfxMute(event?: MouseEvent): void {
    event?.stopPropagation();
    const nextMuted = !this.sfxMuted();
    this.sfxMuted.set(nextMuted);
    if (!nextMuted && this.sfxMasterVolume() <= 0.01) {
      this.sfxMasterVolume.set(0.3);
    }
    this.persistSfxMasterSettings();
  }

  persistSfxMasterSettings(): void {
    const patch: EdlPatchDto = {
      settings: {
        sfxMasterVolume: this.sfxMasterVolume(),
        sfxMuted: this.sfxMuted()
      }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => console.error('Genel SFX ses ayarı kaydedilemedi:', err)
    });
  }

  setSingleSfxVolumeQuick(percent: number): void {
    this.sfxInspectorData.volumePercent = Math.max(0, Math.min(200, Math.round(percent)));
    this.onSfxInspectorChange();
    this.saveSfxInspector();
    const cur = this.selectedSfx();
    if (cur && percent > 0) {
      const sfxDur = Math.max(0.15, Number(cur.duration) || 0.5);
      this.studioEngine.playSynthesizedSfx(
        cur.presetId || cur.synthPreset || 'whoosh-fast',
        this.getEffectiveSfxVolume(cur.volume),
        cur.sourceUrl,
        sfxDur
      );
    }
  }

  applyVolumeToAllSfx(percent: number): void {
    const sfxList = this.activeEdl()?.sfxClips || [];
    if (!sfxList.length) return;
    const normVol = parseFloat((Math.max(0, Math.min(200, Number(percent) || 0)) / 100).toFixed(2));
    const updatedList = sfxList.map(s => ({
      ...s,
      volume: normVol,
      userVolumeEdited: true
    }));
    this.edl.update(e => e ? { ...e, sfxClips: updatedList } : null);
    const patch: EdlPatchDto = {
      sfxClips: updatedList.map(s => ({ ...s, action: 'update' as const }))
    };
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => console.error('Toplu SFX ses güncelleme hatası:', err)
    });
  }

  previewSfxItem(sfx: SfxLibraryItem, event?: MouseEvent): void {
    event?.stopPropagation();
    this.activePreviewSfx.set(sfx);
    this.studioEngine.playSynthesizedSfx(sfx.id, this.getEffectiveSfxVolume(0.85), sfx.sourceUrl);
  }

  previewSfxClip(sfx: EdlSfxClip): void {
    const sfxDur = Math.max(0.15, Number(sfx.duration) || 0.5);
    const effVol = this.getEffectiveSfxVolume(sfx.volume);
    if (effVol > 0.001) {
      this.studioEngine.playSynthesizedSfx(sfx.presetId || sfx.synthPreset || 'whoosh-fast', effVol, sfx.sourceUrl, sfxDur);
    }
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = sfx.start;
      this.currentTime.set(sfx.start);
    }
  }

  addSfxToTimeline(sfx: SfxLibraryItem): void {
    const rippleActive = this.isAnyRippleActive();
    const playheadSeq = this.getPlayheadSeqTime();
    let rawStart = rippleActive
      ? this.getRawTimeFromVisTime(playheadSeq, true)
      : parseFloat(this.currentTime().toFixed(2));

    // Kesim / Ripple Koruması:
    // Eğer ham başlangıç noktası bir kesim bölgesinin içindeyse veya kesimin hemen sınırındaysa,
    // görüntünün/sesin devam ettiği sonraki klibin başlangıç noktasına (activeCut.end) taşı!
    if (rippleActive) {
      const cuts = this.activeCuts();
      const activeCut = cuts.find(c => rawStart >= c.start - 0.05 && rawStart < c.end);
      if (activeCut) {
        rawStart = activeCut.end;
      } else {
        // Kesim içinde değil ama hemen peşinden (0.25s içinde) bir kesim başlıyorsa
        // ve ses efektinin büyük kısmı kesimde kaybolacaksa sonraki klibin başına taşı:
        const upcomingCut = cuts.find(c => c.start > rawStart && (c.start - rawStart) < Math.min(0.25, (sfx.duration || 0.8) * 0.5));
        if (upcomingCut) {
          rawStart = upcomingCut.end;
        }
      }
    }

    const duration = parseFloat((sfx.duration || 0.8).toFixed(2));
    const sourceUrl = sfx.sourceUrl || this.studioEngine.generateSfxWavDataUri(sfx.id, duration);
    const newClip: EdlSfxClip = {
      id: `sfx_${Date.now()}`,
      name: sfx.name,
      title: sfx.name,
      category: sfx.category,
      presetId: sfx.id,
      synthPreset: sfx.synthPreset || sfx.id,
      sourceUrl,
      start: parseFloat(rawStart.toFixed(2)),
      seqStart: parseFloat(playheadSeq.toFixed(2)),
      duration,
      volume: 0.85,
      action: 'add'
    };

    // 1. EDL'e ekle (Optimistik + Backend patch)
    const patch: EdlPatchDto = { sfxClips: [newClip] };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      error: (err) => console.error('SFX patch hatası:', err)
    });

    // 2. Klibi hemen seç ve sağ denetçi panelini aç
    this.selectSfx(newClip, false);

    // 3. Anında sesli geri bildirim ver
    this.activePreviewSfx.set(sfx);
    this.studioEngine.playSynthesizedSfx(sfx.id, 0.85, sfx.sourceUrl, duration);
  }

  selectSfx(sfx: EdlSfxClip, playPreview = true, event?: MouseEvent): void {
    this.focusDockPanel('inspector');
    const isMultiToggle = !!(event && (event.ctrlKey || event.metaKey || event.shiftKey));
    if (isMultiToggle) {
      const cur = this.selectedSfxIds();
      const next = cur.includes(sfx.id) ? cur.filter(id => id !== sfx.id) : [...cur, sfx.id];
      this.selectedSfxIds.set(next);
      const primaryId = next.length > 0 ? next[next.length - 1] : null;
      this.selectedSfxId.set(primaryId);
      if (!primaryId) return;
      const found = this.sfxClips().find(s => s.id === primaryId);
      if (found) sfx = found;
    } else {
      this.clearSubtitleSelection();
      this.selectedOverlayId.set(null);
      this.selectedOverlayIds.set([]);
      this.selectedClipIds.set([]);
      this.selectedSfxId.set(sfx.id);
      this.selectedSfxIds.set([sfx.id]);
    }
    const rawStart = Number(sfx.start) || 0;
    const dur = Math.max(0.15, Number(sfx.duration) || 0.5);
    let seqStart = rawStart;
    if (this.isAnyRippleActive()) {
      const range = this.getVisibleRangeFromRawRange(rawStart, dur);
      seqStart = range.visible ? range.seqStart : this.getVisTimeFromRawTime(rawStart);
    } else if (typeof sfx.seqStart === 'number') {
      seqStart = sfx.seqStart;
    }
    this.sfxInspectorData = {
      id: sfx.id,
      name: sfx.name || sfx.title || 'SFX',
      presetId: sfx.presetId || sfx.synthPreset || 'pop-bubble',
      volumePercent: Math.round((sfx.volume ?? 0.85) * 100),
      start: parseFloat(rawStart.toFixed(2)),
      seqStart: parseFloat(seqStart.toFixed(2)),
      duration: parseFloat((sfx.duration || 1.0).toFixed(2))
    };
    if (playPreview) {
      this.previewSfxClip(sfx);
    }
  }

  onSfxInspectorChange(): void {
    const sfxId = this.selectedSfxId();
    if (!sfxId) return;
    const sfxList = this.activeEdl()?.sfxClips || [];
    const sfx = sfxList.find(s => s.id === sfxId);
    if (!sfx) return;

    const seqStart = Math.max(0, Number(this.sfxInspectorData.seqStart) || 0);
    let rawStart = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(seqStart, true) : seqStart;
    if (this.isAnyRippleActive()) {
      const cuts = this.activeCuts();
      const activeCut = cuts.find(c => rawStart >= c.start - 0.05 && rawStart < c.end);
      if (activeCut) {
        rawStart = activeCut.end;
      }
    }

    sfx.name = this.sfxInspectorData.name || 'SFX';
    sfx.title = sfx.name;
    sfx.presetId = this.sfxInspectorData.presetId;
    sfx.synthPreset = this.sfxInspectorData.presetId;
    const newVol = parseFloat((Math.max(0, Math.min(200, Number(this.sfxInspectorData.volumePercent) ?? 0)) / 100).toFixed(2));
    if (Math.abs((sfx.volume ?? 0.85) - newVol) > 0.004) {
      sfx.userVolumeEdited = true;
    }
    sfx.volume = newVol;
    sfx.start = parseFloat(rawStart.toFixed(2));
    sfx.seqStart = parseFloat(seqStart.toFixed(2));
    sfx.duration = Math.max(0.2, parseFloat((Number(this.sfxInspectorData.duration) || 1.0).toFixed(2)));
    this.sfxInspectorData.start = sfx.start;
    this.edl.update(e => e ? { ...e, sfxClips: [...sfxList] } : null);
  }

  saveSfxInspector(): void {
    const sfxId = this.selectedSfxId();
    if (!sfxId) return;
    const sfx = (this.activeEdl()?.sfxClips || []).find(s => s.id === sfxId);
    if (!sfx) return;
    this.edlService.patchEdl(this.projectId, {
      sfxClips: [{ ...sfx, action: 'update' }]
    }).subscribe();
  }

  onSfxPresetSelectChange(presetId: string): void {
    const libItem = this.studio.sfxLibrary.find(i => i.id === presetId);
    if (libItem) {
      this.sfxInspectorData.name = libItem.name;
      this.sfxInspectorData.duration = libItem.duration || this.sfxInspectorData.duration;
      const sfx = (this.activeEdl()?.sfxClips || []).find(s => s.id === this.selectedSfxId());
      if (sfx) {
        sfx.sourceUrl = libItem.sourceUrl || `/assets/sfx/${libItem.id}.wav`;
      }
    }
    this.onSfxInspectorChange();
    this.saveSfxInspector();
    const updated = this.selectedSfx();
    if (updated) {
      this.studioEngine.playSynthesizedSfx(updated.presetId || presetId, this.getEffectiveSfxVolume(updated.volume), updated.sourceUrl);
    }
  }

  duplicateSfxClip(sfx: EdlSfxClip): void {
    const dur = Math.max(0.15, Number(sfx.duration) || 1.0);
    const activeDur = Math.max(dur, this.isAnyRippleActive() ? this.visibleDuration() : this.totalDuration());
    const origSeq = typeof sfx.seqStart === 'number'
      ? sfx.seqStart
      : (this.isAnyRippleActive() ? this.getVisTimeFromRawTime(sfx.start) : (sfx.start || 0));
    const maxSeqStart = Math.max(0, activeDur - dur);
    const newSeq = Math.max(0, Math.min(maxSeqStart, origSeq + Math.max(0.5, dur) + 0.2));
    let newRaw = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(newSeq, true) : newSeq;
    if (this.isAnyRippleActive()) {
      const cuts = this.activeCuts();
      const activeCut = cuts.find(c => newRaw >= c.start - 0.05 && newRaw < c.end);
      if (activeCut) newRaw = activeCut.end;
    }
    const maxRawStart = Math.max(0, this.totalDuration() - dur);
    newRaw = Math.max(0, Math.min(maxRawStart, newRaw));
    const newClip: EdlSfxClip = {
      ...sfx,
      id: `sfx_${Date.now()}`,
      start: parseFloat(newRaw.toFixed(2)),
      seqStart: parseFloat(newSeq.toFixed(2)),
      action: 'add'
    };
    const patch: EdlPatchDto = { sfxClips: [newClip] };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
    this.selectSfx(newClip, false);
  }

  openSfxContextMenu(event: MouseEvent, sfx: EdlSfxClip): void {
    event.preventDefault();
    event.stopPropagation();
    const seekTime = this.getTimeAtClientX(event.clientX);
    this.selectSfx(sfx, false);
    this.setContextMenuClamped({
      visible: true,
      x: event.clientX,
      y: event.clientY,
      type: 'sfx',
      targetSfx: sfx,
      seekTime
    });
  }

  removeSfxClip(sfxId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    if (this.selectedSfxId() === sfxId) {
      this.selectedSfxId.set(null);
    }
    this.selectedSfxIds.update(ids => ids.filter(id => id !== sfxId));
    const patch: EdlPatchDto = {
      sfxClips: [{ id: sfxId, name: '', start: 0, duration: 0, action: 'remove' }]
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  getSfxClipStyle(sfx: EdlSfxClip): any {
    const totalDur = Math.max(0.5, this.totalDuration());
    const start = Math.max(0, Number(sfx.start) || 0);
    const dur = Math.max(0.15, Number(sfx.duration) || 0.5);
    if (!this.isAnyRippleActive()) {
      return {
        left: `${(start / totalDur) * 100}%`,
        width: `${Math.max(0.001, (dur / totalDur) * 100)}%`
      };
    }
    const range = this.getVisibleRangeFromRawRange(start, dur);
    const visDur = Math.max(0.1, this.visibleDuration());
    const seqStart = range.visible ? range.seqStart : (typeof sfx.seqStart === 'number' ? sfx.seqStart : this.getVisTimeFromRawTime(start));
    const seqDur = range.visible ? range.seqDuration : dur;
    const leftPct = Math.max(0, Math.min(99.95, (seqStart / visDur) * 100));
    return {
      left: `${leftPct}%`,
      width: `${Math.max(0.001, Math.min(100 - leftPct, (seqDur / visDur) * 100))}%`
    };
  }

  toggleNormalizeAudio(enabled: boolean): void {
    this.normalizeAudio.set(enabled);
    const patch: EdlPatchDto = { settings: { normalizeAudio: enabled } };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  toggleSmartPunchIn(enabled: boolean): void {
    this.smartPunchIn.set(enabled);
    const patch: EdlPatchDto = { settings: { smartPunchIn: enabled } };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  // --- FAZ 4: SAHNE GEÇİŞ EFEKTLERİ (XFADE TRANSITIONS) METOTLARI ---
  getTransitionAtBoundary(boundaryTime: number): EdlTransition | undefined {
    const bounds = this.clipTransitionBoundaries();
    const matchedBound = bounds.find(b =>
      Math.abs(b.boundaryTime - boundaryTime) < 0.45 ||
      Math.abs(b.prevEnd - boundaryTime) < 0.45 ||
      Math.abs(b.visBoundaryTime - boundaryTime) < 0.45
    );
    if (matchedBound?.existing) return matchedBound.existing;
    return this.transitions().find(tr => Math.abs(((tr.boundaryTime ?? tr.boundarySourceTime ?? (tr as any).timestamp) || 0) - boundaryTime) < 0.45);
  }

  getTransitionMeta(type: string): TransitionLibraryItem | undefined {
    return this.studio.transitionLibrary.find(x => x.type === type);
  }

  private startModalPreviewTicker(): void {
    if (this.modalPreviewTimer) {
      clearInterval(this.modalPreviewTimer);
    }
    this.modalPreviewPhase.set(0);
    this.modalPreviewTimer = setInterval(() => {
      if (!this.showTransitionModal()) {
        clearInterval(this.modalPreviewTimer);
        this.modalPreviewTimer = null;
        return;
      }
      this.modalPreviewPhase.update(p => (p + 0.05) % 1.0);
    }, 50);
  }

  onSelectTransitionTypeInModal(type: string): void {
    this.selectedTransitionType.set(type);
    this.modalPreviewPhase.set(0.15);
  }

  getModalTransitionPreviewStyle(type: string): any {
    const p = this.modalPreviewPhase(); // 0..1
    const intensity = 1 - Math.abs(p - 0.5) * 2;
    if (type === 'fadeblack') {
      return { opacity: p.toFixed(2), filter: `brightness(${(1 - intensity * 0.9).toFixed(2)})` };
    }
    if (type === 'fadewhite' || type === 'solarflash' || type === 'luminancemelt') {
      return { opacity: p.toFixed(2), filter: `brightness(${(1 + intensity * 1.8).toFixed(2)})` };
    }
    if (type === 'fadegrays' || type === 'snowflash' || type === 'clouddissolve') {
      return { opacity: p.toFixed(2), filter: `grayscale(${(intensity * 100).toFixed(0)}%) contrast(1.25)` };
    }
    if (type === 'wipeleft' || type === 'pagecurl' || type === 'directionalwarp') {
      return { clipPath: `inset(0 ${Math.round((1 - p) * 100)}% 0 0)` };
    }
    if (type === 'wiperight') {
      return { clipPath: `inset(0 0 0 ${Math.round((1 - p) * 100)}%)` };
    }
    if (type === 'wipeup' || type === 'reelroll') {
      return { clipPath: `inset(0 0 ${Math.round((1 - p) * 100)}% 0)` };
    }
    if (type === 'wipedown' || type === 'windowblinds') {
      return { clipPath: `inset(${Math.round((1 - p) * 100)}% 0 0 0)` };
    }
    if (type === 'circleopen' || type === 'circlecrop' || type === 'irisglow' || type === 'burnportal' || type === 'pinwheel') {
      return { clipPath: `circle(${Math.round(p * 75)}% at 50% 50%)` };
    }
    if (type === 'circleclose') {
      return { clipPath: `circle(${Math.round((1 - p) * 75)}% at 50% 50%)` };
    }
    if (type === 'vertopen' || type === 'vertclose' || type === 'doorway') {
      const bar = Math.round((1 - p) * 50);
      return { clipPath: `inset(0 ${bar}% 0 ${bar}%)` };
    }
    if (type === 'horzopen' || type === 'horzclose') {
      const bar = Math.round((1 - p) * 50);
      return { clipPath: `inset(${bar}% 0 ${bar}% 0)` };
    }
    if (type === 'rectcrop') {
      const ins = Math.round((1 - p) * 45);
      return { clipPath: `inset(${ins}% ${ins}% ${ins}% ${ins}% round 8px)` };
    }
    if (type === 'slideleft' || type === 'smoothleft' || type === 'coverleft' || type === 'revealleft') {
      return { transform: `translateX(${Math.round((1 - p) * 100)}%)` };
    }
    if (type === 'slideright' || type === 'smoothright' || type === 'coverright' || type === 'revealright') {
      return { transform: `translateX(${Math.round((p - 1) * 100)}%)` };
    }
    if (type === 'slideup' || type === 'smoothup' || type === 'coverup' || type === 'revealup') {
      return { transform: `translateY(${Math.round((1 - p) * 100)}%)` };
    }
    if (type === 'slidedown' || type === 'smoothdown' || type === 'coverdown' || type === 'revealdown') {
      return { transform: `translateY(${Math.round((p - 1) * 100)}%)` };
    }
    if (type === 'zoomin' || type === 'zoommorph' || type === 'zoomsnap') {
      return { transform: `scale(${(0.5 + p * 0.5).toFixed(2)})`, opacity: p.toFixed(2) };
    }
    if (type === 'squeezeh' || type === 'cubespin') {
      return { transform: `scaleX(${p.toFixed(2)})` };
    }
    if (type === 'squeezev') {
      return { transform: `scaleY(${p.toFixed(2)})` };
    }
    if (
      type === 'pixelize' ||
      type === 'hexagonalize' ||
      type === 'glitchmemories' ||
      type === 'blurayscan' ||
      type === 'hlslice' ||
      type === 'hrslice' ||
      type === 'vuslice' ||
      type === 'vdslice'
    ) {
      return {
        opacity: p.toFixed(2),
        transform: `skewX(${Math.round(intensity * 16)}deg)`,
        filter: `hue-rotate(${Math.round(intensity * 110)}deg) contrast(1.4)`
      };
    }
    if (type === 'hblur' || type === 'vortexblur' || type.endsWith('wind')) {
      return {
        opacity: p.toFixed(2),
        filter: `blur(${Math.round(intensity * 6)}px)`
      };
    }
    return { opacity: p.toFixed(2) };
  }

  openTransitionModal(clipOrBound: any, event?: MouseEvent): void {
    event?.stopPropagation();
    const bTime = clipOrBound.boundaryTime ?? clipOrBound.end ?? 0;
    const existing = this.getTransitionAtBoundary(bTime);
    this.activeTransitionBoundary.set(clipOrBound);
    this.editingTransitionBoundaryTime.set(parseFloat(Number(bTime).toFixed(2)));
    this.editingTransitionType.set(existing?.type || 'fade');
    this.editingTransitionDuration.set(existing?.duration || 0.5);
    this.transitionModalOpen.set(true);
    this.startModalPreviewTicker();
  }

  openTransitionModalForSelectedClip(): void {
    const selIds = this.selectedClipIds();
    if (!selIds.length) return;
    const clip = this.clips().find(c => c.id === selIds[0]);
    if (!clip) return;
    const existing = this.getTransitionAtBoundary(clip.end);
    this.activeTransitionBoundary.set({ boundaryTime: clip.end, existing });
    this.editingTransitionBoundaryTime.set(parseFloat(clip.end.toFixed(2)));
    this.editingTransitionType.set(existing?.type || 'fade');
    this.editingTransitionDuration.set(existing?.duration || 0.5);
    this.transitionModalOpen.set(true);
    this.startModalPreviewTicker();
  }

  saveCurrentTransition(): void {
    const bTime = this.editingTransitionBoundaryTime();
    const dur = this.editingTransitionDuration();
    const trType = this.editingTransitionType();
    const existing = this.getTransitionAtBoundary(bTime);
    const trObj: EdlTransition = {
      id: existing?.id || `tr_${Date.now()}`,
      boundaryTime: bTime,
      boundarySourceTime: bTime,
      type: trType,
      duration: dur,
      action: existing ? 'update' : 'add'
    };
    const patch: EdlPatchDto = { transitions: [trObj] };
    this.transitionModalOpen.set(false);
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();

    // Geçiş efektini kullanıcıya hemen 60 FPS canlı monitörde göster
    this.triggerLiveTransitionPreview(trType, dur);
    this.currentTime.set(bTime);
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = bTime;
    }
  }

  applyTransitionToAllCuts(): void {
    const bounds = this.clipTransitionBoundaries();
    const trType = this.editingTransitionType();
    const dur = this.editingTransitionDuration();
    const patches: EdlTransition[] = [];

    if (bounds.length > 0) {
      for (let i = 0; i < bounds.length; i++) {
        const b = bounds[i];
        const bTime = parseFloat(b.boundaryTime.toFixed(2));
        const existing = b.existing || this.getTransitionAtBoundary(bTime);
        patches.push({
          id: existing?.id || `tr_all_${Date.now()}_${i}`,
          boundaryTime: bTime,
          boundarySourceTime: bTime,
          type: trType,
          duration: dur,
          action: existing ? 'update' : 'add'
        });
      }
    } else {
      const allClips = this.clips().filter(c => !c.isCut);
      for (let i = 0; i < allClips.length - 1; i++) {
        const bTime = parseFloat(allClips[i + 1].start.toFixed(2));
        const existing = this.getTransitionAtBoundary(bTime);
        patches.push({
          id: existing?.id || `tr_all_${Date.now()}_${i}`,
          boundaryTime: bTime,
          boundarySourceTime: bTime,
          type: trType,
          duration: dur,
          action: existing ? 'update' : 'add'
        });
      }
    }

    if (patches.length > 0) {
      const patch: EdlPatchDto = { transitions: patches };
      this.transitionModalOpen.set(false);
      this.applyOptimisticPatch(patch);
      this.edlService.patchEdl(this.projectId, patch).subscribe();
      this.triggerLiveTransitionPreview(trType, dur);
    }
  }

  removeCurrentTransition(): void {
    const existing = this.getTransitionAtBoundary(this.editingTransitionBoundaryTime());
    if (!existing) {
      this.transitionModalOpen.set(false);
      return;
    }
    const patch: EdlPatchDto = { transitions: [{ ...existing, action: 'remove' }] };
    this.transitionModalOpen.set(false);
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  setSelectedClipSpeed(speed: number): void {
    const selIds = this.selectedClipIds();
    if (!selIds.length) return;
    const map = { ...this.clipSpeedMap() };
    for (const id of selIds) {
      map[id] = speed;
    }
    this.clipSpeedMap.set(map);
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.playbackRate = speed;
    }
  }

  // --- FAZ 5: STICKER, GIF & KEYFRAME METOTLARI ---
  addStickerOverlay(sticker: StickerLibraryItem): void {
    this.addImageOverlayFromUrl(sticker.dataUrl || sticker.dataUri || '', sticker.name);
  }

  addCustomGifFromInput(): void {
    const url = this.customGifUrl.trim();
    if (!url) return;
    this.addImageOverlayFromUrl(url, 'Hareketli GIF');
    this.customGifUrl = '';
  }

  addKeyFrameToSelectedOverlay(): void {
    if (!this.inspectorData) return;
    const ov = this.activeEdl()?.overlays?.find(o => o.id === this.selectedOverlayId());
    const relTime = ov
      ? Math.max(0, parseFloat((this.getPlayheadSeqTime() - this.getOverlaySeqStart(ov)).toFixed(2)))
      : Math.max(0, parseFloat((this.currentTime() - (this.inspectorData.timestamp || 0)).toFixed(2)));
    const kfList: OverlayKeyframe[] = [...(this.inspectorData.keyframes || [])];
    kfList.push({
      id: `kf_${Date.now()}`,
      timeOffset: relTime,
      x: Number(this.inspectorData.positionX ?? 50),
      y: Number(this.inspectorData.positionY ?? 50),
      scale: Number(this.inspectorData.scale ?? 1),
      rotation: Number(this.inspectorData.rotation ?? 0),
      opacity: Number(this.inspectorData.opacity ?? 100)
    });
    kfList.sort((a, b) => a.timeOffset - b.timeOffset);
    this.inspectorData.keyframes = kfList;
    this.onInspectorChange();
  }

  removeKeyframeFromSelectedOverlay(index: number): void {
    if (!this.inspectorData || !this.inspectorData.keyframes) return;
    this.inspectorData.keyframes.splice(index, 1);
    this.onInspectorChange();
  }

  // --- FAZ 6: OTONOM VİDEO YÖNETMENİ (PROAKTİF AI ÖNERİLERİ [E1]) ---
  generateAiDirectorSuggestions(): void {
    const edl = this.activeEdl();
    if (!edl) return;
    const generated = this.studioEngine.generateProactiveSuggestions(edl, this.totalDuration());
    if (generated.length === 0) return;

    const patch: EdlPatchDto = {
      suggestions: generated.map((s: SuggestionItem) => ({ ...s, action: 'add' as const }))
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  previewSuggestion(sug: SuggestionItem): void {
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = Math.max(0, sug.timestamp);
      this.currentTime.set(Math.max(0, sug.timestamp));
    }
    const sfxId = sug.sfxPreset || sug.sfxPayload?.presetId;
    if (sfxId) {
      this.studioEngine.playSynthesizedSfx(sfxId, sug.sfxPayload?.volume ?? 0.85);
    }
  }

  acceptSuggestion(sug: SuggestionItem): void {
    const patch: EdlPatchDto = {
      suggestions: [{ ...sug, status: 'accepted', action: 'update' }]
    };

    const sType = String(sug.type || '');
    const presetKey = sug.templatePreset || sug.presetId;

    // 1. Eğer öneri bir metin şablonu veya sticker/görsel içeriyorsa:
    if (
      sType === 'viral_hook' ||
      sType === 'text_highlight' ||
      sType === 'text_template' ||
      sType === 'text_overlay' ||
      sType === 'sticker_callout' ||
      sType === 'sticker' ||
      sType === 'image_broll'
    ) {
      const preset = this.studioEngine.textPresets.find((p: TextTemplatePreset) => p.id === presetKey);
      const isImg = sType === 'image_broll' || sType === 'sticker' || sType === 'sticker_callout';
      const dur = sug.duration || 3.5;
      const newOvId = `ov_${sug.id}`;
      const resolved = this.resolveOverlayPlacement(newOvId, sug.timestamp, dur, isImg ? 3 : 2);
      const ov: OverlayItem = {
        id: newOvId,
        type: isImg ? 'image' : 'text',
        content: sug.content,
        source: sug.sourceUrl,
        timestamp: resolved.start,
        seqTimestamp: resolved.seqStart,
        duration: dur,
        trackId: resolved.trackId,
        positionX: 50,
        positionY: isImg ? 82 : 78,
        scale: 1.0,
        stickerBorder: sType === 'sticker_callout',
        stickerBorderWidth: 6,
        stickerBorderColor: '#FFFFFF',
        ...(preset?.props || {}),
        ...(sug.overlayPayload || {}),
        action: 'add'
      };
      patch.overlays = [ov];
    }

    // 2. Eğer öneri bir sahne geçişi (Transition) içeriyorsa:
    if (sug.transitionPayload || sug.transitionType) {
      const bTime = sug.transitionPayload?.boundaryTime ?? sug.transitionPayload?.boundarySourceTime ?? sug.timestamp;
      patch.transitions = [{
        id: sug.transitionPayload?.id || `tr_${sug.id}`,
        boundaryTime: bTime,
        boundarySourceTime: bTime,
        type: sug.transitionPayload?.type || sug.transitionType || 'slideleft',
        duration: sug.transitionPayload?.duration || sug.duration || 0.45,
        action: 'add'
      }];
    }

    // 3. Eğer öneri bir ses efekti (SFX) içeriyorsa:
    const sfxPreset = sug.sfxPreset || sug.sfxPayload?.presetId;
    if (sfxPreset || sug.sfxPayload) {
      const pId = sfxPreset || 'whoosh-fast';
      const sfxLibItem = this.studioEngine.sfxLibrary.find(x => x.id === pId);
      const wavUri = this.studioEngine.generateSfxWavDataUri(pId, sfxLibItem?.duration || 0.8);
      patch.sfxClips = [{
        id: sug.sfxPayload?.id || `sfx_${sug.id}`,
        name: sug.sfxPayload?.name || sfxLibItem?.name || 'Stüdyo SFX',
        title: sug.sfxPayload?.name || sfxLibItem?.name || 'Stüdyo SFX',
        category: sug.sfxPayload?.category || sfxLibItem?.category || 'whoosh',
        presetId: pId,
        synthPreset: pId,
        sourceUrl: wavUri,
        start: sug.sfxPayload?.start ?? sug.timestamp,
        duration: sug.sfxPayload?.duration ?? sfxLibItem?.duration ?? 0.8,
        volume: 0.85,
        action: 'add'
      }];
      this.studioEngine.playSynthesizedSfx(pId, 0.85);
    }

    // 4. Eğer öneri ses dengeleme içeriyorsa (Smart Punch-In otomatik yakınlaştırmayı AÇMA!):
    if (sType === 'audio_master' || sType === 'audio_enhance' || sType === 'smart_zoom') {
      this.normalizeAudio.set(true);
      this.smartPunchIn.set(false);
      patch.settings = {
        normalizeAudio: true,
        smartPunchIn: false
      };
    }

    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  rejectSuggestion(sug: SuggestionItem): void {
    const patch: EdlPatchDto = {
      suggestions: [{ ...sug, status: 'rejected', action: 'update' }]
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  removeOverlay(overlayId: string): void {
    const ov = this.activeEdl()?.overlays?.find(o => o.id === overlayId);
    if (ov && this.isTrackLocked(Number(ov.trackId) || 1)) {
      this.showEditorToast(`T${ov.trackId || 1} katmanı kilitli`, '🔒');
      return;
    }
    const remainingIds = this.selectedOverlayIds().filter(id => id !== overlayId);
    this.selectedOverlayIds.set(remainingIds);
    if (this.selectedOverlayId() === overlayId) {
      this.selectedOverlayId.set(remainingIds.length > 0 ? remainingIds[remainingIds.length - 1] : null);
    }
    const patch: EdlPatchDto = {
      overlays: [{ id: overlayId, timestamp: 0, duration: 0, type: 'text', action: 'remove' }]
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  onInsertStudioImageToTimeline(evt: { dataUrl: string; assetKey?: string; name: string }): void {
    if (!evt?.dataUrl || !this.projectId) return;
    fetch(evt.dataUrl)
      .then((r) => r.blob())
      .then((blob) => {
        const file = new File([blob], `studio_${Date.now()}.png`, { type: 'image/png' });
        this.youtubeService.uploadCoverImage(this.projectId, file, false).subscribe({
          next: (res) => {
            const url = this.youtubeService.buildCoverAssetUrl(this.projectId, res.assetKey);
            this.addImageOverlayFromUrl(url, evt.name || 'AI Stüdyo Görseli');
            this.showPhotoStudioModal.set(false);
          },
          error: () => {
            this.addImageOverlayFromUrl(evt.dataUrl, evt.name || 'AI Stüdyo Görseli');
            this.showPhotoStudioModal.set(false);
          }
        });
      })
      .catch(() => {
        this.addImageOverlayFromUrl(evt.dataUrl, evt.name || 'AI Stüdyo Görseli');
        this.showPhotoStudioModal.set(false);
      });
  }

  loadRenderHistory(): void {
    if (!this.projectId) return;
    this.loadingRenderHistory.set(true);
    this.renderService.getProjectRenders(this.projectId).subscribe({
      next: (list) => {
        this.loadingRenderHistory.set(false);
        this.renderHistory.set(list || []);
      },
      error: () => {
        this.loadingRenderHistory.set(false);
      }
    });
  }

  openRenderHistoryModal(): void {
    this.showRenderHistoryModal.set(true);
    this.loadRenderHistory();
  }

  openRenderJobResult(jobId: string): void {
    if (!this.projectId || !jobId) return;
    this.showRenderHistoryModal.set(false);
    this.router.navigate(['/project', this.projectId, 'render', jobId]);
  }

  downloadRenderJob(jobId: string): void {
    if (!this.projectId || !jobId) return;
    this.renderService.getDownloadUrl(this.projectId, jobId).subscribe({
      next: (res) => {
        if (res?.downloadUrl) {
          window.open(res.downloadUrl, '_blank');
        }
      },
      error: (err) => {
        console.error('Render indirme URL alınamadı:', err);
      }
    });
  }

  formatRenderDate(iso?: string): string {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatRenderDuration(job: RenderStatusDto): string {
    const ms = job.sureMs ?? 0;
    if (ms <= 0 || ms > 86_400_000) return 'Hazır';
    const totalSec = Math.round(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return mins > 0 ? `${mins} dk ${secs} sn` : `${secs} sn`;
  }

  readonly RenderDurumuEnum = RenderDurumu;

  openPreRenderModal(): void {
    const savedTitle = (this.activeEdl() as any)?.youtubePackage?.coverDesign?.videoTitle || this.project()?.ad || '';
    this.preRenderVideoTitle.set(savedTitle);
    const existingSugs = (this.activeEdl() as any)?.youtubePackage?.coverDesign?.headlineSuggestions || [];
    if (existingSugs.length && this.preRenderSuggestions().length === 0) {
      this.preRenderSuggestions.set(existingSugs);
    }
    this.showPreRenderModal.set(true);
  }

  runPreRenderAiSuggestions(): void {
    if (!this.projectId || this.preRenderAiLoading()) return;
    this.preRenderAiLoading.set(true);
    this.youtubeService
      .generateCoverConcept(this.projectId, undefined, this.preRenderVideoTitle().trim() || undefined)
      .subscribe({
        next: (res) => {
          this.preRenderAiLoading.set(false);
          this.preRenderSuggestions.set(res.headlines || []);
          if (res.headlines?.length) {
            this.selectPreRenderSuggestion(res.headlines[0], 0);
          }
        },
        error: () => {
          this.preRenderAiLoading.set(false);
        }
      });
  }

  selectPreRenderSuggestion(sug: CoverHeadlineSuggestion, idx: number): void {
    this.selectedPreRenderIdx.set(idx);
    if (sug.videoTitle) {
      this.preRenderVideoTitle.set(sug.videoTitle);
    }
  }

  openCoverFromPreRender(): void {
    this.showPreRenderModal.set(false);
    this.youtubePackageInitialTab.set('cover');
    this.showYoutubePackageModal.set(true);
  }

  confirmPreRenderAndExport(): void {
    const title = this.preRenderVideoTitle().trim();
    const selIdx = this.selectedPreRenderIdx();
    const chosenSug = selIdx !== null ? this.preRenderSuggestions()[selIdx] : null;
    const applyToCover = this.preRenderApplyToCover();

    if (!applyToCover || (!title && !chosenSug)) {
      this.showPreRenderModal.set(false);
      this.requestExport();
      return;
    }

    this.youtubeService.getPackage(this.projectId).subscribe({
      next: (pkg) => {
        const existingCover: CoverDesign | null = pkg?.coverDesign || null;
        if (!existingCover?.layers?.length) {
          this.showPreRenderModal.set(false);
          this.requestExport();
          return;
        }
        const badgeText = (chosenSug?.bottomRedBadge || title || this.project()?.ad || 'ARAYIŞ')
          .toLocaleUpperCase('tr-TR')
          .slice(0, 26);

        const updatedLayers = autoLayoutSignatureTypography(
          existingCover.layers.map((l) => {
            if (chosenSug && (l.id === 'layer_headline_white' || l.id === 'txt_top')) {
              return { ...l, text: chosenSug.topWhiteLine };
            }
            if (chosenSug && (l.id === 'layer_headline_yellow' || l.id === 'txt_mid')) {
              return { ...l, text: chosenSug.middleYellowLine };
            }
            if (l.id === 'layer_badge_text' || l.id === 'badge_txt') {
              return { ...l, text: badgeText };
            }
            return l;
          })
        );

        this.youtubeService
          .saveCoverDesign(this.projectId, {
            ...existingCover,
            videoTitle: title || existingCover.videoTitle,
            layers: updatedLayers
          })
          .subscribe({
            next: () => {
              this.showPreRenderModal.set(false);
              this.requestExport();
            },
            error: () => {
              this.showPreRenderModal.set(false);
              this.requestExport();
            }
          });
      },
      error: () => {
        this.showPreRenderModal.set(false);
        this.requestExport();
      }
    });
  }

  requestExport(): void {
    this.rendering.set(true);
    const isSubActive = this.showSubtitles();
    // Render öncesi güncel altyazı tercihini EDL'e garantile
    this.edlService.patchEdl(this.projectId, {
      settings: { subtitlesEnabled: isSubActive }
    }).subscribe({
      next: () => {
        this.renderService.requestRender(this.projectId).subscribe({
          next: (res) => {
            this.rendering.set(false);
            this.router.navigate(['/project', this.projectId, 'render', res.renderJobId]);
          },
          error: (err) => {
            this.rendering.set(false);
            alert('Render talebi başlatılamadı: ' + (err.error?.detail || err.message));
          }
        });
      },
      error: () => {
        this.renderService.requestRender(this.projectId).subscribe({
          next: (res) => {
            this.rendering.set(false);
            this.router.navigate(['/project', this.projectId, 'render', res.renderJobId]);
          },
          error: (err) => {
            this.rendering.set(false);
            alert('Render talebi başlatılamadı: ' + (err.error?.detail || err.message));
          }
        });
      }
    });
  }

  previewPatch(msg: ChatMessageDto): void {
    if (!msg.pendingEdlPatch) return;
    if (this.previewMessageId() === msg.id) {
       this.previewEdl.set(null);
       this.previewMessageId.set(null);
       return;
    }

    const currentEdlStr = JSON.stringify(this.edl());
    if (!currentEdlStr) return;
    const simulated = JSON.parse(currentEdlStr) as EdlContent;
    
    const patch = msg.pendingEdlPatch;
    
    if (patch.cuts) {
       simulated.cuts = simulated.cuts || [];
       for (const c of patch.cuts) {
          if (c.action === 'add') simulated.cuts.push(c as any);
          if (c.action === 'remove') simulated.cuts = simulated.cuts.filter(x => x.id !== c.id);
       }
    }
    if (patch.overlays) {
       simulated.overlays = simulated.overlays || [];
       for (const o of patch.overlays) {
          if (o.action === 'add') simulated.overlays.push(o as any);
          if (o.action === 'remove') simulated.overlays = simulated.overlays.filter(x => x.id !== o.id);
       }
    }

    this.previewEdl.set(simulated);
    this.previewMessageId.set(msg.id || null);
    
    if (this.videoRef?.nativeElement) {
      let seekTo = 0;
      if (patch.cuts && patch.cuts.length > 0) {
        seekTo = Math.max(0, patch.cuts[0].start - 2);
      } else if (patch.overlays && patch.overlays.length > 0) {
        seekTo = Math.max(0, patch.overlays[0].timestamp - 2);
      }
      if (seekTo > 0) this.videoRef.nativeElement.currentTime = seekTo;
      this.videoRef.nativeElement.play();
    }
  }

  applyPatch(msg: ChatMessageDto): void {
    if (!msg.id) return;
    this.previewEdl.set(null);
    this.previewMessageId.set(null);
    this.chatService.applyPendingPatch(this.projectId, msg.id).subscribe({
      next: () => {
        msg.patchDurumu = 'applied';
        this.loadEdl();
      },
      error: (err) => alert('Patch uygulanamadı: ' + err.message)
    });
  }

  cancelPatch(msg: ChatMessageDto): void {
    msg.patchDurumu = 'rejected';
    if (this.previewMessageId() === msg.id) {
       this.previewEdl.set(null);
       this.previewMessageId.set(null);
    }
  }

  // --- Dynamic Clarification Form & 16:9 Stage Methods ---
  readonly colorPalette = [
    '#FFFFFF',
    '#FACC15',
    '#06B6D4',
    '#EF4444',
    '#10B981',
    '#8B5CF6',
    '#F97316',
    '#EC4899',
    '#000000'
  ];

  getMarkerPosition(msg: ChatMessageDto, field: FormFieldDto): { x: number; y: number } {
     const data = msg.formData || {};
     if (data['positionX'] !== undefined && data['positionY'] !== undefined) {
        return { x: Number(data['positionX']), y: Number(data['positionY']) };
     }
     const posVal = data[field.id] || field.defaultValue || 'bottom-center';
     return this.getPresetCoords(String(posVal));
  }

  onMiniStageClick(event: MouseEvent, msg: ChatMessageDto, fieldId: string): void {
     const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
     const x = Math.round(((event.clientX - rect.left) / rect.width) * 100);
     const y = Math.round(((event.clientY - rect.top) / rect.height) * 100);
     
     msg.formData = msg.formData || {};
     msg.formData['positionX'] = x;
     msg.formData['positionY'] = y;
     msg.formData[fieldId] = 'custom';
  }

  setPresetPosition(msg: ChatMessageDto, fieldId: string, preset: string): void {
     msg.formData = msg.formData || {};
     const coords = this.getPresetCoords(preset);
     msg.formData['positionX'] = coords.x;
     msg.formData['positionY'] = coords.y;
     msg.formData[fieldId] = preset;
  }

  getPresetCoords(preset: string): { x: number; y: number } {
     switch (preset) {
        case 'top-left': return { x: 15, y: 15 };
        case 'top-center': return { x: 50, y: 15 };
        case 'top-right': return { x: 85, y: 15 };
        case 'center-left': return { x: 15, y: 50 };
        case 'center': return { x: 50, y: 50 };
        case 'center-right': return { x: 85, y: 50 };
        case 'bottom-left': return { x: 15, y: 85 };
        case 'bottom-center': return { x: 50, y: 85 };
        case 'bottom-right': return { x: 85, y: 85 };
        default: return { x: 50, y: 85 };
     }
  }

  updateFormData(msg: ChatMessageDto, fieldId: string, val: any): void {
     msg.formData = msg.formData || {};
     msg.formData[fieldId] = val;
  }

  getOptValue(opt: any): string {
     return typeof opt === 'string' ? opt : (opt.value || opt.label || '');
  }

  getOptLabel(opt: any): string {
     return typeof opt === 'string' ? opt : (opt.label || opt.value || '');
  }

  submitForm(msg: ChatMessageDto): void {
    if (!msg.formFields) return;
    
    const requiredEmpty = msg.formFields.some(f => f.required && !msg.formData?.[f.id]);
    if (requiredEmpty) {
       alert('Lütfen tüm zorunlu alanları doldurunuz.');
       return;
    }
    
    const params: { [key: string]: string } = {};
    for (const key of Object.keys(msg.formData || {})) {
       params[key] = String(msg.formData![key]);
    }
    
    this.chatLoading.set(true);
    this.chatService.submitForm(this.projectId, msg.id!, params).subscribe({
       next: (res: any) => {
          this.chatLoading.set(false);
          msg.patchDurumu = res.patchDurumu || 'applied';
          this.loadEdl();
       },
       error: (err: any) => {
          this.chatLoading.set(false);
          alert('Form gönderilemedi: ' + (err.error?.detail || err.message));
       }
    });
  }

  /**
   * Görünür sekans aralığını [seqStart, seqStart + seqDuration] kesim haritasından geçirerek
   * ham kaynak zamanına (rawStart, rawDuration) 1:1 ters projekte eder.
   * Böylece ortasında 45 saniyelik kesim olan bir katman bile ekranda fareyi 1:1 piksel takip eder.
   */
  projectSeqRangeToRaw(seqStart: number, seqDur: number): { rawStart: number; rawDuration: number } {
    const safeSeqStart = Math.max(0, seqStart);
    const safeSeqDur = Math.max(0.15, seqDur);
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return {
        rawStart: parseFloat(safeSeqStart.toFixed(3)),
        rawDuration: parseFloat(safeSeqDur.toFixed(3))
      };
    }
    const rawStart = this.getRawTimeFromVisTime(safeSeqStart, true);
    const rawEnd = Math.max(rawStart + 0.15, this.getRawTimeFromVisTime(safeSeqStart + safeSeqDur, false));
    return {
      rawStart: parseFloat(Math.max(0, rawStart).toFixed(3)),
      rawDuration: parseFloat(Math.max(0.15, rawEnd - rawStart).toFixed(3))
    };
  }

  /**
   * Verilen görünür sekans aralığında [seqStart, seqStart + seqDur] zamanı ASLA kaydırmadan,
   * preferredTrack ve üzerindeki ilk boş (ve kilitli olmayan) katman numarasını döndürür.
   */
  findFirstAvailableTrackAtSeqRange(
    movingId: string,
    seqStart: number,
    seqDur: number,
    preferredTrack: number,
    extraPendingOverlays: OverlayItem[] = []
  ): number {
    const startTrack = Math.max(1, Math.round(preferredTrack || 1));
    const allOverlays = [...this.allOverlaysSignal(), ...extraPendingOverlays].filter(o => o.id !== movingId);
    const candidateEnd = seqStart + Math.max(0.15, seqDur);

    for (let t = startTrack; t <= startTrack + 25; t++) {
      if (this.isTrackLocked(t)) continue;
      const itemsOnTrack = allOverlays.filter(o => (Number(o.trackId) || 1) === t);
      const hasConflict = itemsOnTrack.some(other => {
        const oStart = this.getOverlaySeqStart(other);
        const oEnd = oStart + Math.max(0.15, this.getOverlaySeqDuration(other));
        return seqStart < (oEnd - 0.015) && candidateEnd > (oStart + 0.015);
      });
      if (!hasConflict) {
        if (t > this.customTrackCount()) {
          this.customTrackCount.set(t);
        }
        return t;
      }
    }
    const fallback = startTrack + 1;
    if (fallback > this.customTrackCount()) {
      this.customTrackCount.set(fallback);
    }
    return fallback;
  }

  // --- TIMELINE ÇAKIŞMA ÖNLEYİCİ & KONTROL EDİLEBİLİR MANYETİK SNAP MOTORU ---
  resolveOverlayPlacement(
    movingId: string,
    desiredStart: number,
    duration: number,
    desiredTrack: number,
    desiredSeqOverride?: number,
    options?: { allowSnap?: boolean; pixelsPerSec?: number; pushOnOverlap?: boolean }
  ): { start: number; seqStart: number; trackId: number; snappedToEdge: boolean; snapTime: number | null } {
    const allOverlays = this.allOverlaysSignal().filter(
      o => o.id !== movingId && (Number(o.trackId) || 1) === desiredTrack
    );
    const rippleActive = this.isAnyRippleActive();
    const toPos = (rawT: number) => (rippleActive ? this.getVisTimeFromRawTime(rawT) : rawT);
    const toRaw = (posT: number) => (rippleActive ? this.getRawTimeFromVisTime(posT, true) : posT);

    const maxPosDur = Math.max(2, (rippleActive ? this.visibleDuration() : this.totalDuration()) || 60);
    const desiredPos = desiredSeqOverride !== undefined ? desiredSeqOverride : toPos(desiredStart);
    let candidatePos = Math.max(0, Math.min(maxPosDur - 0.2, desiredPos));
    let snapped = false;
    let snapPos: number | null = null;

    const allowSnap = options?.allowSnap ?? this.timelineSnapEnabled();
    const snapThresholdSec = options?.pixelsPerSec
      ? Math.min(0.25, 7.0 / Math.max(1, options.pixelsPerSec))
      : 0.1;
    const pushOnOverlap = options?.pushOnOverlap ?? false;

    const otherRanges = allOverlays
      .map(o => {
        const s = this.getOverlaySeqStart(o);
        const d = Math.max(0.2, this.getOverlaySeqDuration(o));
        return { id: o.id, start: s, end: s + d };
      })
      .sort((a, b) => a.start - b.start);

    // 1. Manyetik Uç Yakalama (Yalnızca Mıknatıs açıkken ve Alt tuşuna basılmıyorken 7px mesafede çalışır)
    if (allowSnap) {
      const playheadPos = this.getPlayheadSeqTime();
      if (Math.abs(candidatePos - playheadPos) <= snapThresholdSec) {
        candidatePos = playheadPos;
        snapped = true;
        snapPos = playheadPos;
      } else if (Math.abs((candidatePos + duration) - playheadPos) <= snapThresholdSec) {
        candidatePos = Math.max(0, playheadPos - duration);
        snapped = true;
        snapPos = playheadPos;
      }

      if (!snapped) {
        for (const other of otherRanges) {
          if (Math.abs(candidatePos - other.end) <= snapThresholdSec) {
            candidatePos = other.end;
            snapped = true;
            snapPos = other.end;
            break;
          }
          if (Math.abs((candidatePos + duration) - other.start) <= snapThresholdSec) {
            candidatePos = Math.max(0, other.start - duration);
            snapped = true;
            snapPos = other.start;
            break;
          }
        }
      }
    }

    // 2. Sürükleme sırasında (pushOnOverlap === false) öğe ASLA fırlatılmaz!
    // Yalnızca açıkça istenen otomatik yerleşim senaryolarında (pushOnOverlap === true) boşluğa kaydırır.
    if (pushOnOverlap) {
      let safetyCounter = 0;
      while (safetyCounter < 20) {
        const hit = otherRanges.find(
          b => candidatePos < (b.end - 0.01) && (candidatePos + duration) > (b.start + 0.01)
        );
        if (!hit) break;
        candidatePos = hit.end;
        safetyCounter++;
      }
    }

    const finalSeqStart = parseFloat(Math.max(0, candidatePos).toFixed(2));
    const finalRawStart = toRaw(finalSeqStart);
    const finalSnapRaw = snapPos !== null ? toRaw(snapPos) : null;

    return {
      start: parseFloat(Math.max(0, finalRawStart).toFixed(3)),
      seqStart: finalSeqStart,
      trackId: desiredTrack,
      snappedToEdge: snapped,
      snapTime: finalSnapRaw
    };
  }

  private getTimelinePercentForRawTime(rawTime: number): number {
    if (!this.isAnyRippleActive()) {
      const total = Math.max(0.1, this.totalDuration());
      return Math.max(0, Math.min(100, (rawTime / total) * 100));
    }
    const vis = this.getVisTimeFromRawTime(rawTime);
    const visTotal = Math.max(0.1, this.visibleDuration());
    return Math.max(0, Math.min(100, (vis / visTotal) * 100));
  }

  private getTimelineSpanStyleForRawRange(startRaw: number, durationRaw: number): { leftPercent: number; widthPercent: number } {
    if (!this.isAnyRippleActive()) {
      const total = Math.max(0.1, this.totalDuration());
      return {
        leftPercent: Math.max(0, (startRaw / total) * 100),
        widthPercent: Math.max(0.001, (durationRaw / total) * 100)
      };
    }
    const sVis = this.getVisTimeFromRawTime(startRaw);
    const visTotal = Math.max(0.1, this.visibleDuration());
    const leftPercent = Math.max(0, Math.min(99.95, (sVis / visTotal) * 100));
    const widthPercent = Math.max(0.001, Math.min(100 - leftPercent, (durationRaw / visTotal) * 100));
    return {
      leftPercent,
      widthPercent
    };
  }

  private getTimelineSpanStyleForSeqRange(startSeq: number, durationSeq: number): { leftPercent: number; widthPercent: number } {
    const activeDur = Math.max(0.1, this.isAnyRippleActive() ? this.visibleDuration() : this.totalDuration());
    const leftPercent = Math.max(0, Math.min(99.95, (startSeq / activeDur) * 100));
    const widthPercent = Math.max(0.001, Math.min(100 - leftPercent, (durationSeq / activeDur) * 100));
    return { leftPercent, widthPercent };
  }

  // --- TIMELINE & CANVAS DRAG & RESIZE ---
  onOverlayDragStart(event: MouseEvent, overlayId: string): void {
     if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
     event.stopPropagation();
     const overlays = this.activeEdl()?.overlays || [];
     const ov = overlays.find(o => o.id === overlayId);
     if (ov && this.isTrackLocked(Number(ov.trackId) || 1)) {
        return;
     }
     if (!this.selectedOverlayIds().includes(overlayId)) {
       this.selectOverlay(overlayId);
     } else {
       this.selectedOverlayId.set(overlayId);
     }
     this.isDraggingOverlay = true;
     this.dragStartX = event.clientX;
     this.dragStartY = event.clientY;
     this.groupOverlayDragBaselines = {};
     if (this.selectedOverlayIds().length > 1) {
       for (const id of this.selectedOverlayIds()) {
         const item = overlays.find(o => o.id === id);
         if (item && !this.isTrackLocked(Number(item.trackId) || 1)) {
           this.groupOverlayDragBaselines[id] = {
             seqStart: this.getOverlaySeqStart(item),
             seqDur: Math.max(0.2, this.getOverlaySeqDuration(item))
           };
         }
       }
     }
     
     if (ov) {
        this.dragOverlayOriginalStart = ov.timestamp;
        this.dragOverlayOriginalSeqStart = this.getOverlaySeqStart(ov);
        this.dragOverlayOriginalDuration = ov.duration;
        this.dragOverlayOriginalSeqDuration = Math.max(0.2, this.getOverlaySeqDuration(ov));
        this.dragOverlayOriginalTrack = Number(ov.trackId) || 1;
        const origSpan = this.getTimelineSpanStyleForSeqRange(this.dragOverlayOriginalSeqStart, this.dragOverlayOriginalSeqDuration);
        this.overlayOriginGhost.set({
          trackId: this.dragOverlayOriginalTrack,
          leftPercent: origSpan.leftPercent,
          widthPercent: origSpan.widthPercent,
          label: ov.type === 'text' ? (ov.content || 'Metin') : (ov.content || 'Görsel')
        });
     }
  }

  onOverlayResizeStart(event: MouseEvent, overlayId: string, edge: 'left' | 'right'): void {
     event.stopPropagation();
     const ov = this.activeEdl()?.overlays?.find(o => o.id === overlayId);
     if (ov && this.isTrackLocked(Number(ov.trackId) || 1)) {
        return;
     }
     this.selectOverlay(overlayId);
     this.isResizingOverlay = true;
     this.resizeEdge = edge;
     this.dragStartX = event.clientX;
     
     if (ov) {
        this.dragOverlayOriginalStart = ov.timestamp;
        this.dragOverlayOriginalSeqStart = this.getOverlaySeqStart(ov);
        this.dragOverlayOriginalDuration = ov.duration;
        this.dragOverlayOriginalSeqDuration = Math.max(0.2, this.getOverlaySeqDuration(ov));
        this.dragOverlayOriginalTrack = Number(ov.trackId) || 1;
        this.dragOverlayOriginalTrimStart = Number(ov.trimStart) || 0;
        this.dragOverlayOriginalTrimEnd = Number(ov.trimEnd) || (this.dragOverlayOriginalTrimStart + Math.max(0.25, ov.duration || 5));
     }
  }

  onSfxDragStart(event: MouseEvent, sfx: EdlSfxClip): void {
     if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
     event.stopPropagation();
     if (!this.selectedSfxIds().includes(sfx.id)) {
       this.selectSfx(sfx, false);
     } else {
       this.selectedSfxId.set(sfx.id);
     }
     this.isDraggingSfx = true;
     this.isResizingSfx = false;
     this.dragSfxClipId = sfx.id;
     this.dragStartX = event.clientX;
     this.dragSfxOriginalStart = sfx.start || 0;
     this.dragSfxOriginalDuration = Math.max(0.3, sfx.duration || 1.0);
     if (this.isAnyRippleActive() && this.activeCuts().length > 0) {
        const r = this.getVisibleRangeFromRawRange(this.dragSfxOriginalStart, this.dragSfxOriginalDuration);
        this.dragSfxOriginalSeqStart = r.visible ? r.seqStart : this.getVisTimeFromRawTime(this.dragSfxOriginalStart);
        this.dragSfxOriginalSeqDuration = r.visible ? Math.max(0.15, r.seqDuration) : this.dragSfxOriginalDuration;
     } else {
        this.dragSfxOriginalSeqStart = this.dragSfxOriginalStart;
        this.dragSfxOriginalSeqDuration = this.dragSfxOriginalDuration;
     }
     this.groupSfxDragBaselines = {};
     if (this.selectedSfxIds().length > 1) {
       for (const item of (this.activeEdl()?.sfxClips || [])) {
         if (this.selectedSfxIds().includes(item.id)) {
           const rawS = Number(item.start) || 0;
           const rawD = Math.max(0.15, Number(item.duration) || 1.0);
           if (this.isAnyRippleActive() && this.activeCuts().length > 0) {
             const rr = this.getVisibleRangeFromRawRange(rawS, rawD);
             this.groupSfxDragBaselines[item.id] = {
               seqStart: rr.visible ? rr.seqStart : this.getVisTimeFromRawTime(rawS),
               seqDur: rr.visible ? Math.max(0.15, rr.seqDuration) : rawD
             };
           } else {
             this.groupSfxDragBaselines[item.id] = { seqStart: rawS, seqDur: rawD };
           }
         }
       }
     }
  }

  onSfxResizeStart(event: MouseEvent, sfx: EdlSfxClip, edge: 'left' | 'right'): void {
     event.preventDefault();
     event.stopPropagation();
     this.selectSfx(sfx, false);
     this.isResizingSfx = true;
     this.isDraggingSfx = false;
     this.sfxResizeEdge = edge;
     this.dragSfxClipId = sfx.id;
     this.dragStartX = event.clientX;
     this.dragSfxOriginalStart = sfx.start || 0;
     this.dragSfxOriginalDuration = Math.max(0.2, sfx.duration || 1.0);
     if (this.isAnyRippleActive() && this.activeCuts().length > 0) {
        const r = this.getVisibleRangeFromRawRange(this.dragSfxOriginalStart, this.dragSfxOriginalDuration);
        this.dragSfxOriginalSeqStart = r.visible ? r.seqStart : this.getVisTimeFromRawTime(this.dragSfxOriginalStart);
        this.dragSfxOriginalSeqDuration = r.visible ? Math.max(0.15, r.seqDuration) : this.dragSfxOriginalDuration;
     } else {
        this.dragSfxOriginalSeqStart = this.dragSfxOriginalStart;
        this.dragSfxOriginalSeqDuration = this.dragSfxOriginalDuration;
     }
  }

  private dragOverlayOriginalTrimStart = 0;
  private dragOverlayOriginalTrimEnd = 0;
  private canvasResizeCorner: 'nw' | 'ne' | 'sw' | 'se' = 'se';

  onCanvasResizeStart(event: MouseEvent, overlayId: string, corner: 'nw' | 'ne' | 'sw' | 'se' = 'se'): void {
     event.preventDefault();
     event.stopPropagation();
     const ov = this.activeEdl()?.overlays?.find(o => o.id === overlayId);
     if (ov && this.isTrackLocked(Number(ov.trackId) || 1)) {
        return;
     }
     this.canvasResizeCorner = corner;
     this.isCanvasResizing = true;
     this.canvasResizeOverlayId = overlayId;
     this.canvasResizeStartX = event.clientX;
     this.canvasResizeStartY = event.clientY;
     if (ov) {
        if (ov.fullScreen) {
           ov.fullScreen = false;
           ov.positionX = ov.positionX ?? 50;
           ov.positionY = ov.positionY ?? 50;
           ov.scale = 3.5;
           if (this.inspectorData && this.inspectorData.id === ov.id) {
             this.inspectorData.fullScreen = false;
             this.inspectorData.scale = ov.scale;
           }
           this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
        }
        this.canvasResizeOriginalScale = ov.scale || 1.0;
        this.canvasResizeOriginalFontSize = ov.fontSize || 48;
     }
  }

  bringOverlayForward(overlayId: string): void {
    const overlays = this.activeEdl()?.overlays || [];
    const ov = overlays.find(o => o.id === overlayId);
    if (!ov) return;
    const currentTrack = Number(ov.trackId) || 1;
    if (this.isTrackLocked(currentTrack)) {
      this.showEditorToast(`T${currentTrack} katmanı kilitli`, '🔒');
      return;
    }

    const seqStart = this.getOverlaySeqStart(ov);
    const seqDur = Math.max(0.2, this.getOverlaySeqDuration(ov));
    const safeTrack = this.findFirstAvailableTrackAtSeqRange(ov.id, seqStart, seqDur, currentTrack + 1);
    if (safeTrack === currentTrack) return;

    ov.trackId = safeTrack;
    if (this.inspectorData && this.inspectorData.id === overlayId) {
      this.inspectorData.trackId = safeTrack;
    }
    this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
    this.edlService.patchEdl(this.projectId, {
      overlays: [{ id: ov.id, trackId: safeTrack, timestamp: ov.timestamp, seqTimestamp: seqStart, action: 'update' } as any]
    }).subscribe();
    this.showEditorToast(`Katman T${safeTrack} kanalına taşındı`, '🔼');
  }

  sendOverlayBackward(overlayId: string): void {
    const overlays = this.activeEdl()?.overlays || [];
    const ov = overlays.find(o => o.id === overlayId);
    if (!ov) return;
    const currentTrack = Number(ov.trackId) || 1;
    if (currentTrack <= 1) return;
    if (this.isTrackLocked(currentTrack)) {
      this.showEditorToast(`T${currentTrack} katmanı kilitli`, '🔒');
      return;
    }

    const seqStart = this.getOverlaySeqStart(ov);
    const seqDur = Math.max(0.2, this.getOverlaySeqDuration(ov));
    let targetTrack = currentTrack - 1;
    while (targetTrack >= 1) {
      const candidate = this.findFirstAvailableTrackAtSeqRange(ov.id, seqStart, seqDur, targetTrack);
      if (candidate === targetTrack && !this.isTrackLocked(targetTrack)) {
        break;
      }
      targetTrack--;
    }
    if (targetTrack < 1 || targetTrack === currentTrack) {
      this.showEditorToast('Alt katmanlarda boş alan bulunamadı', '⚠️');
      return;
    }

    ov.trackId = targetTrack;
    if (this.inspectorData && this.inspectorData.id === overlayId) {
      this.inspectorData.trackId = targetTrack;
    }
    this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
    this.edlService.patchEdl(this.projectId, {
      overlays: [{ id: ov.id, trackId: targetTrack, timestamp: ov.timestamp, seqTimestamp: seqStart, action: 'update' } as any]
    }).subscribe();
    this.showEditorToast(`Katman T${targetTrack} kanalına indirildi`, '🔽');
  }

  setOverlayTrack(overlayId: string, trackId: number): void {
    const overlays = this.activeEdl()?.overlays || [];
    const ov = overlays.find(o => o.id === overlayId);
    if (!ov) return;
    
    const resolved = this.resolveOverlayPlacement(ov.id, ov.timestamp, ov.duration, trackId, this.getOverlaySeqStart(ov));
    ov.trackId = resolved.trackId;
    ov.timestamp = resolved.start;
    ov.seqTimestamp = resolved.seqStart;
    if (this.inspectorData && this.inspectorData.id === overlayId) {
       this.inspectorData.trackId = resolved.trackId;
       this.inspectorData.timestamp = resolved.start;
       this.inspectorData.seqTimestamp = resolved.seqStart;
    }
    this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
    this.edlService.patchEdl(this.projectId, {
       overlays: [{ id: ov.id, trackId: resolved.trackId, timestamp: resolved.start, seqTimestamp: resolved.seqStart, action: 'update' } as any]
    }).subscribe();
  }

  getOverlaysForTrack(trackNum: number): OverlayItem[] {
    const rawTrackItems = this.overlaysByTrackMap().get(trackNum) || [];
    if (!this.isAnyRippleActive() || this.activeCuts().length === 0) {
      return rawTrackItems;
    }
    return rawTrackItems.filter(ov => this.isOverlayVisibleInTimeline(ov));
  }

  @HostListener('window:mousemove', ['$event'])
  onGlobalMouseMove(event: MouseEvent): void {
     if (this.isScrubbing) {
        this.handleScrubMouseMove(event.clientX);
        return;
     }

     if (this.isPendingMarquee) {
        const dist = Math.hypot(event.clientX - this.marqueeStartClientX, event.clientY - this.marqueeStartClientY);
        if (!this.isMarqueeDragging && dist < 4) {
           return;
        }
        const track = this.timelineTrackRef?.nativeElement;
        if (!track) return;
        this.isMarqueeDragging = true;
        this.wasDragging = true;
        const rect = track.getBoundingClientRect();
        const curX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
        const curY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
        const box = {
          left: Math.min(this.marqueeStartX, curX),
          top: Math.min(this.marqueeStartY, curY),
          width: Math.abs(curX - this.marqueeStartX),
          height: Math.abs(curY - this.marqueeStartY)
        };
        this.marqueeRect.set(box);

        const boxClientLeft = rect.left + box.left;
        const boxClientRight = boxClientLeft + box.width;
        const boxClientTop = rect.top + box.top;
        const boxClientBottom = boxClientTop + box.height;

        const hitClips = new Set<string>(this.marqueeBaseClips);
        const hitOverlays = new Set<string>(this.marqueeBaseOverlays);
        const hitSfx = new Set<string>(this.marqueeBaseSfx);
        const hitSubtitles = new Set<string>(this.marqueeBaseSubtitles);

        const items = track.querySelectorAll<HTMLElement>('[data-marquee-kind][data-marquee-id]');
        items.forEach(el => {
          const trackRow = el.closest('[data-track-kind]') as HTMLElement | null;
          if (trackRow) {
            if (trackRow.getAttribute('data-track-locked') === 'true' || trackRow.getAttribute('data-track-hidden') === 'true') {
              return;
            }
          }
          const ir = el.getBoundingClientRect();
          if (ir.width <= 0 || ir.height <= 0) return;
          const overlaps = !(ir.right < boxClientLeft || ir.left > boxClientRight || ir.bottom < boxClientTop || ir.top > boxClientBottom);
          if (!overlaps) return;
          const kind = el.getAttribute('data-marquee-kind');
          const id = el.getAttribute('data-marquee-id');
          if (!kind || !id) return;
          if (kind === 'clip') hitClips.add(id);
          else if (kind === 'overlay') hitOverlays.add(id);
          else if (kind === 'sfx') hitSfx.add(id);
          else if (kind === 'subtitle') hitSubtitles.add(id);
        });

        const nextClips = Array.from(hitClips);
        const nextOverlays = Array.from(hitOverlays);
        const nextSfx = Array.from(hitSfx);
        const nextSubs = Array.from(hitSubtitles);

        this.selectedClipIds.set(nextClips);
        this.selectedOverlayIds.set(nextOverlays);
        this.selectedSfxIds.set(nextSfx);
        this.selectedSubtitleIds.set(nextSubs);

        this.selectedOverlayId.set(nextOverlays.length > 0 ? nextOverlays[nextOverlays.length - 1] : null);
        this.selectedSfxId.set(nextSfx.length > 0 ? nextSfx[nextSfx.length - 1] : null);
        const lastSubId = nextSubs.length > 0 ? nextSubs[nextSubs.length - 1] : null;
        this.selectedSubtitleId.set(lastSubId);
        if (lastSubId) {
          const segs = this.activeEdl()?.transcript?.segments || [];
          const foundIdx = segs.findIndex((s: any) => this.getSubtitleId(s) === lastSubId);
          this.selectedSubtitleIndex.set(foundIdx >= 0 ? foundIdx : null);
        } else {
          this.selectedSubtitleIndex.set(null);
        }
        return;
     }

     if (this.isResizingTrack) {
        event.preventDefault();
        const delta = event.clientY - this.resizeStartY;
        const kind = this.resizingTrackKind;
        const maxH = kind === 'v1' ? 360 : 200;
        const minH = kind === 'v1' ? 40 : 28;
        const newHeight = Math.round(Math.max(minH, Math.min(maxH, this.resizeStartHeight + delta)));
        this.trackHeights.update(cur => {
          if (kind === 'overlay' && this.resizingOverlayTrackNum !== null) {
            return { ...cur, overlays: { ...cur.overlays, [this.resizingOverlayTrackNum]: newHeight } };
          }
          if (kind === 'subtitle') return { ...cur, subtitle: newHeight };
          if (kind === 'bgm') return { ...cur, bgm: newHeight };
          if (kind === 'sfx') return { ...cur, sfx: newHeight };
          return { ...cur, v1: newHeight };
        });
        return;
     }

     if (this.isCanvasDragging) {
         const video = this.videoRef?.nativeElement;
         if (!video) return;
         
         const rect = video.getBoundingClientRect();
         const deltaX = event.clientX - this.canvasDragStartX;
         const deltaY = event.clientY - this.canvasDragStartY;
         
         const deltaXPercent = (deltaX / rect.width) * 100;
         const deltaYPercent = (deltaY / rect.height) * 100;
         
         const ov = this.activeEdl()?.overlays?.find(o => o.id === this.canvasDragOverlayId);
         if (ov) {
             let newX = this.canvasDragOriginalX + deltaXPercent;
             let newY = this.canvasDragOriginalY + deltaYPercent;
             
             if (newX < 0) newX = 0; if (newX > 100) newX = 100;
             if (newY < 0) newY = 0; if (newY > 100) newY = 100;
             
             ov.positionX = newX;
             ov.positionY = newY;
             
             if (this.inspectorData && this.inspectorData.id === ov.id) {
                 this.inspectorData.positionX = parseFloat(newX.toFixed(2));
                 this.inspectorData.positionY = parseFloat(newY.toFixed(2));
             }
             this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
         }
         return;
     }

     if (this.isCanvasResizing) {
         const rawDx = event.clientX - this.canvasResizeStartX;
         const rawDy = event.clientY - this.canvasResizeStartY;
         const signX = (this.canvasResizeCorner === 'nw' || this.canvasResizeCorner === 'sw') ? -1 : 1;
         const signY = (this.canvasResizeCorner === 'nw' || this.canvasResizeCorner === 'ne') ? -1 : 1;
         const delta = (rawDx * signX + rawDy * signY) / 2;

         const ov = this.activeEdl()?.overlays?.find(o => o.id === this.canvasResizeOverlayId);
         if (ov) {
             ov.fullScreen = false;
             if (ov.type !== 'text') {
                 let newScale = this.canvasResizeOriginalScale + (delta / 120);
                 if (newScale < 0.2) newScale = 0.2;
                 if (newScale > 5.0) newScale = 5.0;
                 ov.scale = parseFloat(newScale.toFixed(2));
                 if (this.inspectorData && this.inspectorData.id === ov.id) {
                     this.inspectorData.fullScreen = false;
                     this.inspectorData.scale = ov.scale;
                 }
             } else if (ov.type === 'text') {
                 let newSize = this.canvasResizeOriginalFontSize + delta;
                 if (newSize < 10) newSize = 10;
                 if (newSize > 400) newSize = 400;
                 ov.fontSize = Math.round(newSize);
                 if (this.inspectorData && this.inspectorData.id === ov.id) {
                     this.inspectorData.fontSize = ov.fontSize;
                 }
             }
             this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
         }
         return;
     }

     // SFX Sürükleme, Boyutlandırma & Hayalet Önizleme (A2 Ses Efektleri Katmanı — 1:1 Fare Takipli & Sequence Time Uyumlu)
     if ((this.isDraggingSfx || this.isResizingSfx) && this.dragSfxClipId) {
        const sfxList = this.activeEdl()?.sfxClips || [];
        const sfx = sfxList.find(s => s.id === this.dragSfxClipId);
        if (!sfx) return;

        const track = this.timelineTrackRef?.nativeElement;
        if (!track) return;
        const rect = track.getBoundingClientRect();
        const rippleActive = this.isAnyRippleActive();
        const activeTimelineDur = Math.max(0.5, rippleActive ? this.visibleDuration() : this.totalDuration());
        const pixelsPerSec = Math.max(1, rect.width / activeTimelineDur);
        const deltaSec = (event.clientX - this.dragStartX) / pixelsPerSec;
        const allowSnap = this.timelineSnapEnabled() && !event.altKey;
        const snapThresholdSec = Math.min(0.22, 7.0 / pixelsPerSec);

        const toSeq = (rawT: number) => (rippleActive ? this.getVisTimeFromRawTime(rawT) : rawT);
        const toRaw = (seqT: number) => (rippleActive ? this.getRawTimeFromVisTime(seqT, true) : seqT);

        const origSeqStart = this.dragSfxOriginalSeqStart;
        const origSeqDur = Math.max(0.15, this.dragSfxOriginalSeqDuration);
        const otherSfxRanges = sfxList
          .filter(other => other.id !== sfx.id)
          .map(other => {
            const oRawStart = Number(other.start) || 0;
            const oRawDur = Math.max(0.15, Number(other.duration) || 0.5);
            if (rippleActive && this.activeCuts().length > 0) {
              const r = this.getVisibleRangeFromRawRange(oRawStart, oRawDur);
              const s = r.visible ? r.seqStart : toSeq(oRawStart);
              const d = r.visible ? Math.max(0.15, r.seqDuration) : oRawDur;
              return { id: other.id, start: s, end: s + d };
            }
            return { id: other.id, start: oRawStart, end: oRawStart + oRawDur };
          })
          .sort((a, b) => a.start - b.start);

        let snapped = false;
        let snapTime: number | null = null;
        let dispStart = origSeqStart;
        let dispDur = origSeqDur;

        if (this.isResizingSfx) {
           if (this.sfxResizeEdge === 'left') {
              const origSeqEnd = origSeqStart + origSeqDur;
              let newSeqStart = Math.max(0, Math.min(origSeqEnd - 0.15, origSeqStart + deltaSec));
              if (allowSnap) {
                 const playheadSeq = this.getPlayheadSeqTime();
                 if (Math.abs(newSeqStart - playheadSeq) <= snapThresholdSec && playheadSeq < origSeqEnd - 0.15) {
                    newSeqStart = playheadSeq;
                    snapped = true;
                    snapTime = toRaw(playheadSeq);
                 }
              }
              dispStart = newSeqStart;
              dispDur = Math.max(0.15, origSeqEnd - newSeqStart);
           } else {
              dispStart = origSeqStart;
              let newSeqEnd = dispStart + Math.max(0.15, Math.min(30.0, origSeqDur + deltaSec));
              if (allowSnap) {
                 const playheadSeq = this.getPlayheadSeqTime();
                 if (Math.abs(newSeqEnd - playheadSeq) <= snapThresholdSec && playheadSeq > dispStart + 0.15) {
                    newSeqEnd = playheadSeq;
                    snapped = true;
                    snapTime = toRaw(playheadSeq);
                 }
              }
              dispDur = Math.max(0.15, newSeqEnd - dispStart);
           }
           const projected = this.projectSeqRangeToRaw(dispStart, dispDur);
           sfx.start = projected.rawStart;
           sfx.duration = projected.rawDuration;
           sfx.seqStart = parseFloat(dispStart.toFixed(2));
           sfx.seqDuration = parseFloat(dispDur.toFixed(2));
        } else {
           let candidateSeq = Math.max(0, Math.min(activeTimelineDur - 0.15, origSeqStart + deltaSec));
           if (allowSnap) {
              const playheadSeq = this.getPlayheadSeqTime();
              if (Math.abs(candidateSeq - playheadSeq) <= snapThresholdSec) {
                 candidateSeq = playheadSeq;
                 snapped = true;
                 snapTime = toRaw(playheadSeq);
              } else {
                 for (const other of otherSfxRanges) {
                    if (Math.abs(candidateSeq - other.end) <= snapThresholdSec) {
                       candidateSeq = other.end;
                       snapped = true;
                       snapTime = toRaw(other.end);
                       break;
                    }
                    if (Math.abs((candidateSeq + origSeqDur) - other.start) <= snapThresholdSec) {
                       candidateSeq = Math.max(0, other.start - origSeqDur);
                       snapped = true;
                       snapTime = toRaw(other.start);
                       break;
                    }
                 }
              }
           }

           dispStart = candidateSeq;
           dispDur = origSeqDur;
           const projected = this.projectSeqRangeToRaw(dispStart, dispDur);
           sfx.start = projected.rawStart;
           sfx.duration = projected.rawDuration;
           sfx.seqStart = parseFloat(dispStart.toFixed(2));
           sfx.seqDuration = parseFloat(dispDur.toFixed(2));

           const groupKeys = Object.keys(this.groupSfxDragBaselines);
           if (groupKeys.length > 1) {
             const seqDelta = dispStart - origSeqStart;
             for (const gid of groupKeys) {
               if (gid === sfx.id) continue;
               const gBase = this.groupSfxDragBaselines[gid];
               const gSfx = sfxList.find(item => item.id === gid);
               if (!gBase || !gSfx) continue;
               const gSeqStart = Math.max(0, Math.min(activeTimelineDur - 0.15, gBase.seqStart + seqDelta));
               const gProj = this.projectSeqRangeToRaw(gSeqStart, gBase.seqDur);
               gSfx.start = gProj.rawStart;
               gSfx.duration = gProj.rawDuration;
               gSfx.seqStart = parseFloat(gSeqStart.toFixed(2));
               gSfx.seqDuration = parseFloat(gBase.seqDur.toFixed(2));
             }
           }
        }

        if (this.sfxInspectorData && this.sfxInspectorData.id === sfx.id) {
           this.sfxInspectorData.start = sfx.start;
           this.sfxInspectorData.seqStart = parseFloat(dispStart.toFixed(2));
           this.sfxInspectorData.duration = parseFloat(dispDur.toFixed(2));
        }
        const endSec = parseFloat((dispStart + dispDur).toFixed(2));
        const span = this.getTimelineSpanStyleForSeqRange(dispStart, dispDur);
        this.timelineGhostPreview.set({
           kind: 'sfx',
           trackId: -2,
           leftPercent: span.leftPercent,
           widthPercent: span.widthPercent,
           label: sfx.name || 'SFX',
           timeLabel: `${dispStart.toFixed(1)}s - ${endSec.toFixed(1)}s`,
           snapped
        });
        this.activeSnapLinePercent.set(snapTime !== null ? this.getTimelinePercentForRawTime(snapTime) : null);
        this.edl.update(e => e ? { ...e, sfxClips: [...sfxList] } : null);
        return;
     }
     
     if (this.isDraggingSubtitle || this.isResizingSubtitle) {
        const seg = this.selectedSubtitle();
        if (!seg) return;

        const track = this.timelineTrackRef?.nativeElement;
        if (!track) return;
        const rect = track.getBoundingClientRect();
        const activeTimelineDur = Math.max(0.5, this.isAnyRippleActive() ? this.visibleDuration() : this.totalDuration());
        const pixelsPerSec = rect.width / activeTimelineDur;
        const deltaSec = (event.clientX - this.dragStartX) / pixelsPerSec;

        if (this.isDraggingSubtitle) {
           const dur = this.dragSubtitleOriginalEnd - this.dragSubtitleOriginalStart;
           let newStart = Math.max(0, this.dragSubtitleOriginalStart + deltaSec);
           let newEnd = newStart + dur;
           seg.start = parseFloat(newStart.toFixed(2));
           seg.end = parseFloat(newEnd.toFixed(2));
           this.subtitleInspectorData.start = seg.start;
           this.subtitleInspectorData.end = seg.end;
        } else if (this.isResizingSubtitle) {
           if (this.subtitleResizeEdge === 'left') {
              let newStart = Math.max(0, Math.min(this.dragSubtitleOriginalEnd - 0.2, this.dragSubtitleOriginalStart + deltaSec));
              seg.start = parseFloat(newStart.toFixed(2));
              this.subtitleInspectorData.start = seg.start;
              this.subtitleInspectorData.duration = parseFloat((seg.end - seg.start).toFixed(2));
           } else {
              let newEnd = Math.max(this.dragSubtitleOriginalStart + 0.2, this.dragSubtitleOriginalEnd + deltaSec);
              seg.end = parseFloat(newEnd.toFixed(2));
              this.subtitleInspectorData.end = seg.end;
              this.subtitleInspectorData.duration = parseFloat((seg.end - seg.start).toFixed(2));
           }
        }

        const subSpan = this.getTimelineSpanStyleForRawRange(seg.start, Math.max(0.2, seg.end - seg.start));
        this.timelineGhostPreview.set({
           kind: 'subtitle',
           trackId: 0,
           leftPercent: subSpan.leftPercent,
           widthPercent: subSpan.widthPercent,
           label: seg.text || 'Altyazı',
           timeLabel: `${seg.start.toFixed(1)}s - ${seg.end.toFixed(1)}s`,
           snapped: false
        });
        return;
     }

     if (!this.isDraggingOverlay && !this.isResizingOverlay) return;
     
     const ovId = this.selectedOverlayId();
     if (!ovId) return;
     
     const overlays = this.activeEdl()?.overlays || [];
     const ov = overlays.find(o => o.id === ovId);
     if (!ov) return;
     
     const track = this.timelineTrackRef?.nativeElement;
     if (!track) return;
     const rect = track.getBoundingClientRect();
     const activeTimelineDur = Math.max(0.5, this.isAnyRippleActive() ? this.visibleDuration() : this.totalDuration());
     const pixelsPerSec = Math.max(1, rect.width / activeTimelineDur);
     const deltaSec = (event.clientX - this.dragStartX) / pixelsPerSec;
     const allowSnap = this.timelineSnapEnabled() && !event.altKey;

     if (this.isDraggingOverlay) {
        const desiredSeqStart = Math.max(0, this.dragOverlayOriginalSeqStart + deltaSec);
        const desiredRawStart = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(desiredSeqStart, true) : desiredSeqStart;
        const seqDur = Math.max(0.2, this.dragOverlayOriginalSeqDuration || this.getOverlaySeqDuration(ov));
        
        const desiredTrack = this.resolveHoveredOverlayTrack(event.clientY, this.dragOverlayOriginalTrack);

        // 1:1 Fare Takipli Yerleşim (Sürükleme esnasında zorla fırlatma KAPALI, yalnızca opsiyonel 7px mıknatıs)
        const resolved = this.resolveOverlayPlacement(
           ov.id,
           desiredRawStart,
           seqDur,
           desiredTrack,
           desiredSeqStart,
           { allowSnap, pixelsPerSec, pushOnOverlap: false }
        );
        const projected = this.projectSeqRangeToRaw(resolved.seqStart, seqDur);
        ov.timestamp = projected.rawStart;
        ov.duration = projected.rawDuration;
        ov.seqTimestamp = resolved.seqStart;
        ov.seqDuration = parseFloat(seqDur.toFixed(2));
        ov.trackId = resolved.trackId;

        const groupKeys = Object.keys(this.groupOverlayDragBaselines);
        if (groupKeys.length > 1) {
          const deltaSeq = resolved.seqStart - this.dragOverlayOriginalSeqStart;
          for (const gid of groupKeys) {
            if (gid === ov.id) continue;
            const gBase = this.groupOverlayDragBaselines[gid];
            const gOv = overlays.find(o => o.id === gid);
            if (!gBase || !gOv) continue;
            const gSeqStart = Math.max(0, gBase.seqStart + deltaSeq);
            const gProj = this.projectSeqRangeToRaw(gSeqStart, gBase.seqDur);
            gOv.timestamp = gProj.rawStart;
            gOv.duration = gProj.rawDuration;
            gOv.seqTimestamp = parseFloat(gSeqStart.toFixed(2));
            gOv.seqDuration = parseFloat(gBase.seqDur.toFixed(2));
          }
        }

        const endSeqSec = parseFloat((resolved.seqStart + seqDur).toFixed(2));
        const span = this.getTimelineSpanStyleForSeqRange(resolved.seqStart, seqDur);
        this.timelineGhostPreview.set({
           kind: 'overlay',
           trackId: ov.trackId,
           leftPercent: span.leftPercent,
           widthPercent: span.widthPercent,
           label: ov.type === 'text' ? (ov.content || 'Metin') : (ov.content || 'Görsel'),
           timeLabel: `${resolved.seqStart.toFixed(1)}s - ${endSeqSec.toFixed(1)}s`,
           snapped: resolved.snappedToEdge
        });
        this.activeSnapLinePercent.set(
           resolved.snapTime !== null ? this.getTimelinePercentForRawTime(resolved.snapTime) : null
        );

        if (this.inspectorData && this.inspectorData.id === ovId) {
            this.inspectorData.timestamp = ov.timestamp;
            this.inspectorData.duration = ov.duration;
            this.inspectorData.seqTimestamp = ov.seqTimestamp;
            this.inspectorData.seqDuration = ov.seqDuration;
            this.inspectorData.trackId = ov.trackId;
        }
        this.edl.update(e => e ? { ...e, overlays: [...overlays] } : null);
     } else if (this.isResizingOverlay) {
        const trackNum = Number(ov.trackId) || 1;
        const otherOnTrack = this.allOverlaysSignal().filter(
           o => o.id !== ov.id && (Number(o.trackId) || 1) === trackNum
        );
        const snapThresholdSec = Math.min(0.22, 7.0 / pixelsPerSec);
        const playheadSeq = this.getPlayheadSeqTime();
        let snapped = false;
        let snapRawTime: number | null = null;
        let newSeqStart = this.dragOverlayOriginalSeqStart;
        let newSeqDur = Math.max(0.25, this.dragOverlayOriginalSeqDuration);

        if (this.resizeEdge === 'left') {
           const originalSeqEnd = this.dragOverlayOriginalSeqStart + Math.max(0.25, this.dragOverlayOriginalSeqDuration);
           newSeqStart = Math.max(0, Math.min(originalSeqEnd - 0.25, this.dragOverlayOriginalSeqStart + deltaSec));
           if (allowSnap) {
              if (Math.abs(newSeqStart - playheadSeq) <= snapThresholdSec && playheadSeq < originalSeqEnd - 0.25) {
                 newSeqStart = playheadSeq;
                 snapped = true;
                 snapRawTime = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(playheadSeq, true) : playheadSeq;
              } else {
                 for (const other of otherOnTrack) {
                    const oSeqEnd = this.getOverlaySeqStart(other) + Math.max(0.2, this.getOverlaySeqDuration(other));
                    if (Math.abs(newSeqStart - oSeqEnd) <= snapThresholdSec && oSeqEnd < originalSeqEnd - 0.25) {
                       newSeqStart = oSeqEnd;
                       snapped = true;
                       snapRawTime = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(oSeqEnd, true) : oSeqEnd;
                       break;
                    }
                 }
              }
           }
           newSeqDur = Math.max(0.25, originalSeqEnd - newSeqStart);
           if (ov.type === 'video') {
             const maxEndBound = ov.sourceDuration && ov.sourceDuration > 0 ? Math.min(ov.sourceDuration, this.dragOverlayOriginalTrimEnd) : this.dragOverlayOriginalTrimEnd;
             const deltaTrim = newSeqStart - this.dragOverlayOriginalSeqStart;
             const newTrimStart = Math.max(0, Math.min(maxEndBound - 0.25, this.dragOverlayOriginalTrimStart + deltaTrim));
             ov.trimStart = parseFloat(newTrimStart.toFixed(2));
             const clampedDur = Math.max(0.25, maxEndBound - newTrimStart);
             if (newSeqDur > clampedDur) {
               newSeqDur = clampedDur;
               newSeqStart = parseFloat((originalSeqEnd - newSeqDur).toFixed(2));
             }
             ov.trimEnd = parseFloat((newTrimStart + newSeqDur).toFixed(2));
           }
        } else if (this.resizeEdge === 'right') {
           newSeqStart = this.dragOverlayOriginalSeqStart;
           let newSeqEnd = newSeqStart + Math.max(0.25, this.dragOverlayOriginalSeqDuration + deltaSec);
           newSeqEnd = Math.min(activeTimelineDur, newSeqEnd);
           if (ov.type === 'video' && ov.sourceDuration && ov.sourceDuration > 0) {
             const maxDurFromTrim = Math.max(0.25, ov.sourceDuration - (Number(ov.trimStart) || 0));
             newSeqEnd = Math.min(newSeqEnd, newSeqStart + maxDurFromTrim);
           }
           if (allowSnap) {
              if (Math.abs(newSeqEnd - playheadSeq) <= snapThresholdSec && playheadSeq > newSeqStart + 0.25) {
                 newSeqEnd = playheadSeq;
                 snapped = true;
                 snapRawTime = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(playheadSeq, false) : playheadSeq;
              } else {
                 for (const other of otherOnTrack) {
                    const oSeqStart = this.getOverlaySeqStart(other);
                    if (Math.abs(newSeqEnd - oSeqStart) <= snapThresholdSec && oSeqStart > newSeqStart + 0.25) {
                       newSeqEnd = oSeqStart;
                       snapped = true;
                       snapRawTime = this.isAnyRippleActive() ? this.getRawTimeFromVisTime(oSeqStart, false) : oSeqStart;
                       break;
                    }
                 }
              }
           }
           newSeqDur = Math.max(0.25, newSeqEnd - newSeqStart);
           if (ov.type === 'video') {
             ov.trimEnd = parseFloat(((Number(ov.trimStart) || 0) + newSeqDur).toFixed(2));
           }
        }

        const projected = this.projectSeqRangeToRaw(newSeqStart, newSeqDur);
        ov.timestamp = projected.rawStart;
        ov.duration = projected.rawDuration;
        ov.seqTimestamp = parseFloat(newSeqStart.toFixed(2));
        ov.seqDuration = parseFloat(newSeqDur.toFixed(2));

        if (this.inspectorData && this.inspectorData.id === ovId) {
           this.inspectorData.timestamp = ov.timestamp;
           this.inspectorData.duration = ov.duration;
           this.inspectorData.seqTimestamp = ov.seqTimestamp;
           this.inspectorData.seqDuration = ov.seqDuration;
        }

        const endSeqSec = parseFloat((newSeqStart + newSeqDur).toFixed(2));
        const span = this.getTimelineSpanStyleForSeqRange(newSeqStart, newSeqDur);
        this.timelineGhostPreview.set({
           kind: 'overlay',
           trackId: trackNum,
           leftPercent: span.leftPercent,
           widthPercent: span.widthPercent,
           label: `${newSeqDur.toFixed(1)}sn`,
           timeLabel: `${newSeqStart.toFixed(1)}s - ${endSeqSec.toFixed(1)}s`,
           snapped
        });
        this.activeSnapLinePercent.set(
           snapRawTime !== null ? this.getTimelinePercentForRawTime(snapRawTime) : null
        );
        this.edl.update(e => e ? { ...e, overlays: [...overlays] } : null);
     }
  }

  @HostListener('window:mouseup', ['$event'])
  onGlobalMouseUp(event: MouseEvent): void {
     this.timelineGhostPreview.set(null);
     this.overlayOriginGhost.set(null);
     this.activeSnapLinePercent.set(null);

     if (this.isPendingMarquee) {
        const didMarqueeDrag = this.isMarqueeDragging;
        this.isPendingMarquee = false;
        this.isMarqueeDragging = false;
        this.marqueeRect.set(null);
        if (didMarqueeDrag) {
           this.wasDragging = true;
           setTimeout(() => { this.wasDragging = false; }, 60);
           return;
        }
     }

     if (this.isScrubbing) {
        this.handleScrubMouseUp();
     }

     if (this.isResizingTrack) {
        this.isResizingTrack = false;
        this.saveTrackHeights();
     }

     if (this.isDraggingSfx || this.isResizingSfx) {
        this.isDraggingSfx = false;
        this.isResizingSfx = false;
        this.sfxResizeEdge = null;
        const sfxId = this.dragSfxClipId;
        this.dragSfxClipId = null;
        const groupIds = Object.keys(this.groupSfxDragBaselines);
        this.groupSfxDragBaselines = {};
        const sfxList = this.activeEdl()?.sfxClips || [];
        if (groupIds.length > 1) {
           const updates = sfxList
             .filter(s => groupIds.includes(s.id))
             .map(s => ({ ...s, action: 'update' as const }));
           if (updates.length > 0) {
              this.edlService.patchEdl(this.projectId, { sfxClips: updates }).subscribe();
           }
        } else if (sfxId) {
           const sfx = sfxList.find(s => s.id === sfxId);
           if (sfx) {
              this.edlService.patchEdl(this.projectId, {
                 sfxClips: [{ ...sfx, action: 'update' }]
              }).subscribe();
           }
        }
        return;
     }

     if (this.isCanvasDragging) {
         this.isCanvasDragging = false;
         const ovId = this.canvasDragOverlayId;
         this.canvasDragOverlayId = null;
         
         const moved = Math.abs(event.clientX - this.canvasDragStartX) > 2 || 
                       Math.abs(event.clientY - this.canvasDragStartY) > 2;
                       
         if (ovId && moved) {
             const ov = this.activeEdl()?.overlays?.find(o => o.id === ovId);
             if (ov) {
                 this.edlService.patchEdl(this.projectId, {
                     overlays: [{ ...ov, action: 'update' } as any]
                 }).subscribe();
             }
         }
         return;
     }
     
     if (this.isCanvasResizing) {
         this.isCanvasResizing = false;
         const ovId = this.canvasResizeOverlayId;
         this.canvasResizeOverlayId = null;
         if (ovId) {
            const ov = this.activeEdl()?.overlays?.find(o => o.id === ovId);
            if (ov) {
                this.edlService.patchEdl(this.projectId, {
                    overlays: [{ ...ov, action: 'update' } as any]
                }).subscribe();
            }
         }
         return;
     }
     
     if (this.isDraggingSubtitle || this.isResizingSubtitle) {
         this.isDraggingSubtitle = false;
         this.isResizingSubtitle = false;
         this.subtitleResizeEdge = null;

         const edl = this.activeEdl();
         if (edl?.transcript) {
            this.edl.update(e => e ? { ...e, transcript: { ...edl.transcript!, segments: [...(edl.transcript!.segments || [])] } } : null);
            this.edlService.patchEdl(this.projectId, {
               transcript: edl.transcript
            } as any).subscribe();
         }
         return;
     }

     if (this.isDraggingOverlay || this.isResizingOverlay) {
         this.isDraggingOverlay = false;
         this.isResizingOverlay = false;
         this.resizeEdge = null;
         const groupIds = Object.keys(this.groupOverlayDragBaselines);
         this.groupOverlayDragBaselines = {};
         const overlays = this.activeEdl()?.overlays || [];
         
         if (groupIds.length > 1) {
            const movedUpdates = overlays
               .filter(o => groupIds.includes(o.id))
               .map(o => ({ ...o, action: 'update' } as any));
            if (movedUpdates.length > 0) {
               this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
               this.edlService.patchEdl(this.projectId, { overlays: movedUpdates }).subscribe();
            }
            return;
         }

         const ovId = this.selectedOverlayId();
         if (ovId) {
            const ov = this.activeEdl()?.overlays?.find(o => o.id === ovId);
            if (ov) {
               // Bırakılan saniyeyi (seqStart) ASLA değiştirmeden, aynı katmanda çakışma varsa ilk boş üst katmana (T+1) terfi ettir!
               const currentTrack = Number(ov.trackId) || 1;
               const seqStart = this.getOverlaySeqStart(ov);
               const seqDur = Math.max(0.2, this.getOverlaySeqDuration(ov));
               const safeTrack = this.findFirstAvailableTrackAtSeqRange(ov.id, seqStart, seqDur, currentTrack);
               if (safeTrack !== currentTrack) {
                  ov.trackId = safeTrack;
                  if (this.inspectorData && this.inspectorData.id === ov.id) {
                     this.inspectorData.trackId = safeTrack;
                  }
                  this.showEditorToast(`Aynı saniye korunarak T${safeTrack} katmanına yerleştirildi`, '📐');
               }

               this.edl.update(e => e ? { ...e, overlays: [...(e.overlays || [])] } : null);
               this.edlService.patchEdl(this.projectId, {
                  overlays: [{ ...ov, action: 'update' } as any]
               }).subscribe();
            }
         }
     }
  }

  onTrackResizeStart(event: MouseEvent): void {
     this.onAnyTrackResizeStart(event, 'v1');
  }

  onAnyTrackResizeStart(
    event: MouseEvent,
    kind: 'subtitle' | 'overlay' | 'v1' | 'bgm' | 'sfx',
    overlayTrackNum?: number
  ): void {
     if (event.button !== 0) return;
     event.preventDefault();
     event.stopPropagation();
     this.isResizingTrack = true;
     this.resizingTrackKind = kind;
     this.resizingOverlayTrackNum = overlayTrackNum ?? null;
     this.resizeStartY = event.clientY;
     const cur = this.trackHeights();
     if (kind === 'overlay' && overlayTrackNum !== undefined) {
       this.resizeStartHeight = this.getOverlayTrackHeight(overlayTrackNum);
     } else if (kind === 'subtitle') {
       this.resizeStartHeight = cur.subtitle;
     } else if (kind === 'bgm') {
       this.resizeStartHeight = cur.bgm;
     } else if (kind === 'sfx') {
       this.resizeStartHeight = cur.sfx;
     } else {
       this.resizeStartHeight = cur.v1;
     }
  }

  toggleTrackHeight(kind: 'subtitle' | 'overlay' | 'v1' | 'bgm' | 'sfx', overlayTrackNum?: number): void {
     this.trackHeights.update(cur => {
       if (kind === 'overlay' && overlayTrackNum !== undefined) {
         const h = this.getOverlayTrackHeight(overlayTrackNum);
         return { ...cur, overlays: { ...cur.overlays, [overlayTrackNum]: h > 52 ? 32 : 84 } };
       }
       if (kind === 'subtitle') return { ...cur, subtitle: cur.subtitle > 52 ? 32 : 84 };
       if (kind === 'bgm') return { ...cur, bgm: cur.bgm > 56 ? 34 : 84 };
       if (kind === 'sfx') return { ...cur, sfx: cur.sfx > 52 ? 32 : 84 };
       return { ...cur, v1: cur.v1 > 90 ? 48 : 120 };
     });
     this.saveTrackHeights();
  }

  private resolveHoveredOverlayTrack(clientY: number, originalTrack: number): number {
     const trackEl = this.timelineTrackRef?.nativeElement;
     const maxTrack = Math.max(3, ...this.overlayTrackNumbers());
     if (trackEl) {
       const rows = Array.from(trackEl.querySelectorAll('[data-overlay-track]')) as HTMLElement[];
       for (const row of rows) {
         const r = row.getBoundingClientRect();
         if (clientY >= r.top && clientY <= r.bottom) {
           const tNum = Number(row.getAttribute('data-overlay-track'));
           if (!Number.isNaN(tNum) && tNum >= 1) return tNum;
         }
       }
       if (rows.length > 0 && clientY < rows[0].getBoundingClientRect().top) {
         return Math.min(maxTrack + 1, Number(rows[0].getAttribute('data-overlay-track')) + 1);
       }
     }
     const deltaTrack = Math.round((this.dragStartY - clientY) / 40);
     return Math.max(1, Math.min(maxTrack + 1, originalTrack + deltaTrack));
  }

  isWordActive(word: TranscriptWord): boolean {
    const t = this.currentTime();
    // 50ms akustik ve kare geçiş toleransı ile kelime tam telaffuz edilirken sarı parlar
    return t >= (word.start - 0.05) && t <= (word.end + 0.05);
  }

  toggleSubtitles(): void {
    const nextVal = !this.showSubtitles();
    this.showSubtitles.set(nextVal);

    // EDL yerel nesnesini güncelle
    const edl = this.edl();
    if (edl) {
      if (!edl.settings) edl.settings = {};
      edl.settings.subtitlesEnabled = nextVal;
      this.edl.set({ ...edl });
    }

    // Backend'e kaydet (böylece render motoru subtitlesEnabled ayarını okur)
    this.edlService.patchEdl(this.projectId, {
      settings: { subtitlesEnabled: nextVal }
    }).subscribe({
      next: () => console.log(`[SUBTITLE:TOGGLE] Altyazı ayarı kaydedildi: subtitlesEnabled=${nextVal}`),
      error: (err) => console.error('[SUBTITLE:TOGGLE] Altyazı ayarı kaydedilemedi:', err)
    });
  }

  // --- FAZ A/B/C/D/E: SIFIR GECİKMELİ OPTİMİSTİK EDL GÜNCELLEYİCİ & YENİ STÜDYO METOTLARI ---
  applyOptimisticPatch(patch: EdlPatchDto): void {
    this.edl.update(current => {
      if (!current) return null;
      const next: EdlContent = { ...current };

      if (patch.cuts && patch.cuts.length > 0) {
        let cuts = [...(next.cuts || [])];
        for (const c of patch.cuts) {
          if (c.action === 'remove') {
            cuts = cuts.filter(x => x.id !== c.id);
          } else if (c.action === 'add') {
            cuts.push({ ...c } as any);
          } else {
            const idx = cuts.findIndex(x => x.id === c.id);
            if (idx !== -1) cuts[idx] = { ...cuts[idx], ...c };
            else cuts.push({ ...c } as any);
          }
        }
        next.cuts = cuts;
      }

      if (patch.overlays && patch.overlays.length > 0) {
        let overlays = [...(next.overlays || [])];
        for (const o of patch.overlays) {
          if (o.action === 'remove') {
            overlays = overlays.filter(x => x.id !== o.id);
          } else if (o.action === 'add') {
            overlays.push({ ...o } as any);
          } else {
            const idx = overlays.findIndex(x => x.id === o.id);
            if (idx !== -1) overlays[idx] = { ...overlays[idx], ...o };
            else overlays.push({ ...o } as any);
          }
        }
        next.overlays = overlays;
      }

      if (patch.transitions && patch.transitions.length > 0) {
        let transitions = [...(next.transitions || [])];
        for (const tr of patch.transitions) {
          if (tr.action === 'remove') {
            transitions = transitions.filter(x => x.id !== tr.id);
          } else if (tr.action === 'add') {
            transitions.push({ ...tr });
          } else {
            const idx = transitions.findIndex(x => x.id === tr.id);
            if (idx !== -1) transitions[idx] = { ...transitions[idx], ...tr };
            else transitions.push({ ...tr });
          }
        }
        next.transitions = transitions;
      }

      if (patch.sfxClips && patch.sfxClips.length > 0) {
        let sfxClips = [...(next.sfxClips || [])];
        for (const sfx of patch.sfxClips) {
          if (sfx.action === 'remove') {
            sfxClips = sfxClips.filter(x => x.id !== sfx.id);
          } else if (sfx.action === 'add') {
            sfxClips.push({ ...sfx });
          } else {
            const idx = sfxClips.findIndex(x => x.id === sfx.id);
            if (idx !== -1) sfxClips[idx] = { ...sfxClips[idx], ...sfx };
            else sfxClips.push({ ...sfx });
          }
        }
        next.sfxClips = sfxClips;
      }

      if (patch.suggestions && patch.suggestions.length > 0) {
        let suggestions = [...(next.suggestions || [])];
        for (const sug of patch.suggestions) {
          if (sug.action === 'remove') {
            suggestions = suggestions.filter(x => x.id !== sug.id);
          } else if (sug.action === 'add') {
            if (!suggestions.some(x => x.id === sug.id)) {
              suggestions.push({ ...sug });
            }
          } else {
            const idx = suggestions.findIndex(x => x.id === sug.id);
            if (idx !== -1) suggestions[idx] = { ...suggestions[idx], ...sug };
            else suggestions.push({ ...sug });
          }
        }
        next.suggestions = suggestions;
      }

      if (patch.videoClips) {
        next.videoClips = [...patch.videoClips];
        next.settings = { ...(next.settings || {}), videoClips: [...patch.videoClips] };
      }

      if (patch.settings) {
        next.settings = { ...(next.settings || {}), ...patch.settings };
      }

      return next;
    });
  }

  setStickerSource(source: 'all' | 'giphy_stickers' | 'giphy_gifs' | 'noto_animated' | 'iconify'): void {
    this.selectedStickerSource.set(source);
    const q = this.stickerSearchQuery().trim();
    if (q.length >= 2) {
      this.onStickerSearchInput(q);
    } else if (source === 'giphy_stickers' || source === 'giphy_gifs') {
      // GIPHY sekmesine tıklandığında arama kutusu boşsa otomatik trend GIF/Sticker getir
      this.onStickerSearchInput('trending');
    }
  }

  onStickerSearchInput(query: string): void {
    this.stickerSearchQuery.set(query);
    if (this.stickerSearchDebounce) {
      clearTimeout(this.stickerSearchDebounce);
    }
    const q = (query || '').trim();
    if (q.length < 2) {
      this.onlineStickerResults.set([]);
      return;
    }
    this.stickerSearchDebounce = setTimeout(async () => {
      try {
        const items = await this.studio.searchIconifyStickers(q, this.selectedStickerSource());
        this.onlineStickerResults.set(items);
      } catch {
        this.onlineStickerResults.set([]);
      }
    }, 260);
  }

  onSfxSearchInput(query: string): void {
    this.sfxSearchQuery.set(query);
    if (this.sfxSearchDebounce) {
      clearTimeout(this.sfxSearchDebounce);
    }
    const q = (query || '').trim();
    if (q.length < 2) {
      this.onlineSfxResults.set([]);
      return;
    }
    this.sfxSearchDebounce = setTimeout(async () => {
      try {
        const items = await this.studio.searchOnlineSfx(q);
        this.onlineSfxResults.set(items);
      } catch {
        this.onlineSfxResults.set([]);
      }
    }, 320);
  }

  onStockSearchInput(query: string): void {
    this.stockSearchQuery.set(query);
    if (this.stockSearchDebounce) {
      clearTimeout(this.stockSearchDebounce);
    }
    const q = (query || '').trim();
    if (q.length < 2) {
      this.onlineStockImages.set([]);
      return;
    }
    this.stockSearchDebounce = setTimeout(async () => {
      try {
        const items = await this.studio.searchOnlineStockImages(q);
        this.onlineStockImages.set(items);
      } catch {
        this.onlineStockImages.set([]);
      }
    }, 320);
  }

  loadCustomGoogleFont(fontName: string): void {
    const clean = (fontName || '').trim();
    if (!clean) return;
    const item = this.studio.addCustomGoogleFont(clean);
    if (item && this.inspectorData && this.inspectorData.type === 'text') {
      this.inspectorData.font = item.family;
      this.onInspectorChange();
    }
  }

  addAssetAudioToSfxTrack(asset: ProjectAssetDto, customDuration?: number): void {
    const start = parseFloat(this.currentTime().toFixed(2));
    const dur = Math.max(0.5, customDuration || this.assetDurationMap.get(asset.id) || 2.5);
    const newClip: EdlSfxClip = {
      id: `sfx_asset_${Date.now()}`,
      name: asset.dosyaAdi || 'Özel Ses',
      title: asset.dosyaAdi || 'Özel Ses',
      category: 'custom',
      presetId: 'whoosh-fast',
      sourceUrl: asset.url,
      start,
      duration: dur,
      volume: 0.9,
      action: 'add'
    };
    const patch: EdlPatchDto = { sfxClips: [newClip] };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  applyAutoDirectorCompose(): void {
    const edl = this.activeEdl();
    if (!edl) return;

    this.onDemandAiLoading.set(true);
    this.onDemandAiStatus.set('✨ Otomatik Kurgu Hazırlanıyor...');
    const composed = this.studio.composeAutoDirectorTimeline(edl, this.totalDuration());

    for (const ov of composed.overlays) {
      if (ov.font) {
        this.studio.ensureFontLoaded(ov.font);
      }
      if (typeof ov.seqTimestamp !== 'number') {
        ov.seqTimestamp = Number(this.getVisTimeFromRawTime(ov.timestamp).toFixed(2));
      }
      ov.timestamp = Number(this.getRawTimeFromVisTime(ov.seqTimestamp).toFixed(2));
    }

    const patch: EdlPatchDto = {
      overlays: composed.overlays.map(o => ({ ...o, action: 'add' as const })),
      transitions: composed.transitions.map(t => ({ ...t, action: 'add' as const })),
      sfxClips: composed.sfxClips.map(s => ({ ...s, action: 'add' as const }))
    };

    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe({
      next: () => {
        this.onDemandAiLoading.set(false);
        this.onDemandAiStatus.set('');
        this.studio.playSynthesizedSfx('magic-sparkle', 0.8);
      },
      error: (err) => {
        console.error('Otomatik kurgu hatası:', err);
        this.onDemandAiLoading.set(false);
        this.onDemandAiStatus.set('');
      }
    });
  }

  triggerOnDemandAi(
    modeOrOpts:
      | 'subtitles'
      | 'jumpcut'
      | 'retake'
      | 'broll'
      | 'autodirector'
      | {
          autoSubtitles?: boolean;
          autoJumpcut?: boolean;
          autoRetake?: boolean;
          autoBroll?: boolean;
          autoDirector?: boolean;
        }
  ): void {
    if (!this.projectId || this.onDemandAiLoading()) return;

    const opts =
      typeof modeOrOpts === 'string'
        ? {
            autoJumpcut: modeOrOpts === 'jumpcut',
            autoRetake: modeOrOpts === 'retake',
            autoBroll: modeOrOpts === 'broll',
            autoSubtitles:
              modeOrOpts === 'subtitles' ||
              modeOrOpts === 'retake' ||
              modeOrOpts === 'broll' ||
              modeOrOpts === 'autodirector',
            autoDirector: modeOrOpts === 'autodirector'
          }
        : modeOrOpts;

    if (opts.autoDirector && !opts.autoBroll && !opts.autoJumpcut && !opts.autoRetake) {
      const hasTranscript = (this.activeEdl()?.transcript?.segments?.length || 0) > 0;
      if (hasTranscript) {
        this.applyAutoDirectorCompose();
        return;
      }
    }

    let statusText = 'AI Analizi Çalışıyor...';
    if (opts.autoJumpcut) statusText = '✂️ Akıllı Sessizlik Kesimi (Jump-Cut) Analiz Ediliyor...';
    else if (opts.autoBroll) statusText = '🖼️ Otomatik B-Roll & Yönetmen Kurgusu Hazırlanıyor...';
    else if (opts.autoSubtitles) statusText = '💬 Otodeşifre (Whisper STT) Altyazı Üretiliyor...';

    this.onDemandAiLoading.set(true);
    this.onDemandAiStatus.set(statusText);

    const curSettings = this.activeEdl()?.settings || {};
    this.videoService
      .reanalyzeProject(this.projectId, {
        autoJumpcut: Boolean(opts.autoJumpcut),
        autoRetake: Boolean(opts.autoRetake),
        autoBroll: Boolean(opts.autoBroll),
        autoSubtitles: Boolean(opts.autoSubtitles ?? true),
        audioEnhancementEnabled: Boolean(curSettings.audioEnhancement),
        gestureCommandsEnabled: false,
        autoDirectorEnabled: Boolean(opts.autoDirector)
      })
      .subscribe({
        next: () => {
          const pollId = setInterval(() => {
            this.edlService.getEdl(this.projectId).subscribe({
              next: (res) => {
                const hasNewSegments = (res.edl?.transcript?.segments?.length || 0) > 0;
                const hasNewCuts = (res.edl?.cuts?.length || 0) > (this.activeCuts().length || 0);
                const hasNewOverlays = (res.edl?.overlays?.length || 0) > (this.allOverlaysSignal().length || 0);
                if (
                  (opts.autoSubtitles && !opts.autoJumpcut && !opts.autoBroll && hasNewSegments) ||
                  (opts.autoJumpcut && (hasNewCuts || hasNewSegments)) ||
                  (opts.autoBroll && (hasNewOverlays || hasNewSegments)) ||
                  (opts.autoDirector && (hasNewOverlays || hasNewSegments))
                ) {
                  clearInterval(pollId);
                  this.onDemandAiLoading.set(false);
                  this.onDemandAiStatus.set('');
                  this.loadEdl();
                  if (opts.autoDirector && (res.edl?.overlays?.length || 0) === 0) {
                    setTimeout(() => this.applyAutoDirectorCompose(), 250);
                  }
                }
              }
            });
          }, 3500);
          setTimeout(() => {
            clearInterval(pollId);
            if (this.onDemandAiLoading()) {
              this.onDemandAiLoading.set(false);
              this.onDemandAiStatus.set('');
              this.loadEdl();
            }
          }, 45000);
        },
        error: (err) => {
          console.error('On-Demand AI başlatılamadı:', err);
          this.onDemandAiLoading.set(false);
          this.onDemandAiStatus.set('');
          alert('AI analizi başlatılamadı: ' + (err.error?.detail || err.message));
        }
      });
  }

  // --- FAZ E: V1 KLİP SIRALAMA (REORDERING) & YARI ŞEFFAF HAYALET ÖNİZLEME ---
  private buildCurrentVideoClipsSnapshot(): VideoClipItem[] {
    const allClips = this.clips();
    return allClips.map((c, idx) => ({
      id: c.id,
      title: c.title || `Sahne ${idx + 1}`,
      label: c.label || c.title || `Sahne ${idx + 1}`,
      isExternal: Boolean(c.isExternal || c.sourceUrl),
      sourceUrl: c.sourceUrl,
      sourceAssetId: c.sourceAssetId,
      mediaDuration: c.mediaDuration,
      sourceStart: c.sourceStart,
      sourceEnd: c.sourceEnd,
      volume: c.volume,
      start: c.start,
      end: c.end,
      duration: c.duration,
      order: idx,
      isCut: Boolean(c.isCut),
      cutReason: c.cutObj?.reason,
      speed: this.clipSpeedMap()[c.id] || 1.0
    }));
  }

  moveSelectedClipOrder(direction: -1 | 1): void {
    const selIds = this.selectedClipIds();
    if (!selIds.length) return;
    this.moveClipOrder(selIds[0], direction);
  }

  moveClipOrder(clipId: string, direction: -1 | 1, event?: Event): void {
    event?.stopPropagation();
    const list = this.buildCurrentVideoClipsSnapshot();
    const fromIdx = list.findIndex(c => c.id === clipId);
    if (fromIdx === -1) return;

    let toIdx = fromIdx + direction;
    while (toIdx >= 0 && toIdx < list.length && list[toIdx].isCut) {
      toIdx += direction;
    }
    if (toIdx < 0 || toIdx >= list.length) return;

    const temp = list[fromIdx];
    list[fromIdx] = list[toIdx];
    list[toIdx] = temp;
    list.forEach((item, i) => (item.order = i));

    const patch: EdlPatchDto = {
      videoClips: list,
      settings: { videoClips: list }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
    this.closeContextMenu();
  }

  onClipDragStart(event: DragEvent, clip: any): void {
    if (clip.isCut) {
      event.preventDefault();
      return;
    }
    this.draggedClipId = clip.id;
    this.draggedClipIdSignal.set(clip.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', clip.id);
    }
  }

  onClipDragOver(event: DragEvent, clip: any): void {
    const draggingId = this.draggedClipId || this.draggedClipIdSignal();
    if (!draggingId || draggingId === clip.id || clip.isCut) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }

    const targetEl = event.currentTarget as HTMLElement;
    const rect = targetEl.getBoundingClientRect();
    const relX = event.clientX - rect.left;
    const insertBefore = relX < rect.width / 2;

    const draggedClip = this.clips().find(c => c.id === draggingId);
    const targetLeft = Number(clip.leftPercent) || 0;
    const targetWidth = Number(clip.widthPercent) || 5;

    const draggedDur = draggedClip?.duration || clip.duration || 3;
    const totalDur = Math.max(1, this.isAnyRippleActive() ? this.visibleDuration() : this.totalDuration());
    const ghostWidth = Math.max(3.5, Math.min(28, (draggedDur / totalDur) * 100));
    const boundaryPercent = insertBefore ? targetLeft : (targetLeft + targetWidth);
    const ghostLeft = Math.max(0, Math.min(100 - ghostWidth, insertBefore ? targetLeft : (targetLeft + targetWidth - ghostWidth)));

    this.clipDropPreview.set({
      targetClipId: clip.id,
      insertBefore,
      ghostLeftPercent: ghostLeft,
      ghostWidthPercent: ghostWidth,
      snapLinePercent: boundaryPercent,
      label: draggedClip?.label || draggedClip?.title || 'Klip'
    });
    this.activeSnapLinePercent.set(boundaryPercent);
  }

  onClipDragLeave(event: DragEvent, clip: any): void {
    const preview = this.clipDropPreview();
    if (preview && preview.targetClipId === clip.id) {
      const targetEl = event.currentTarget as HTMLElement;
      const related = event.relatedTarget as Node | null;
      if (!related || !targetEl.contains(related)) {
        this.clipDropPreview.set(null);
        this.activeSnapLinePercent.set(null);
      }
    }
  }

  onClipDragEnd(): void {
    this.draggedClipId = null;
    this.draggedClipIdSignal.set(null);
    this.clipDropPreview.set(null);
    this.activeSnapLinePercent.set(null);
  }

  onClipDrop(event: DragEvent, targetClip: any): void {
    event.preventDefault();
    event.stopPropagation();
    const draggingId = this.draggedClipId || this.draggedClipIdSignal() || event.dataTransfer?.getData('text/plain');
    const preview = this.clipDropPreview();
    const insertBefore = (preview && preview.targetClipId === targetClip.id) ? preview.insertBefore : true;

    this.draggedClipId = null;
    this.draggedClipIdSignal.set(null);
    this.clipDropPreview.set(null);
    this.activeSnapLinePercent.set(null);

    if (!draggingId || draggingId === targetClip.id || targetClip.isCut) return;

    const list = this.buildCurrentVideoClipsSnapshot();
    const fromIdx = list.findIndex(c => c.id === draggingId);
    if (fromIdx === -1) return;

    const [moved] = list.splice(fromIdx, 1);
    let toIdx = list.findIndex(c => c.id === targetClip.id);
    if (toIdx === -1) return;

    if (!insertBefore) {
      toIdx += 1;
    }
    list.splice(toIdx, 0, moved);
    list.forEach((item, i) => (item.order = i));

    const patch: EdlPatchDto = {
      videoClips: list,
      settings: { videoClips: list }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
  }

  appendAssetVideoToMainTrack(
    asset: ProjectAssetDto,
    position: 'start' | 'playhead' | 'end' = 'end',
    customDuration?: number
  ): void {
    const dur = Math.max(0.5, customDuration || this.assetDurationMap.get(asset.id) || 5.0);
    const list = this.buildCurrentVideoClipsSnapshot();
    const extClip: VideoClipItem = {
      id: `vext_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: asset.dosyaAdi || 'Harici Video',
      label: asset.dosyaAdi || 'Harici Video',
      isExternal: true,
      sourceAssetId: asset.id,
      sourceUrl: asset.url,
      mediaDuration: dur,
      sourceStart: 0,
      sourceEnd: dur,
      start: 0,
      end: dur,
      duration: dur,
      order: list.length,
      isCut: false,
      volume: 100,
      speed: 1.0
    };

    if (position === 'start') {
      list.unshift(extClip);
    } else if (position === 'playhead') {
      const seqT = this.getPlayheadSeqTime();
      const visClips = this.clips();
      const hitClip = visClips.find(c => c.isVisibleClip && seqT >= c.visStart && seqT <= c.visEnd);
      const hitIdx = hitClip ? list.findIndex(c => c.id === hitClip.id) : -1;
      if (hitIdx >= 0) {
        list.splice(hitIdx + 1, 0, extClip);
      } else {
        list.push(extClip);
      }
    } else {
      list.push(extClip);
    }

    list.forEach((item, i) => (item.order = i));
    const patch: EdlPatchDto = {
      videoClips: list,
      settings: { videoClips: list }
    };
    this.applyOptimisticPatch(patch);
    this.edlService.patchEdl(this.projectId, patch).subscribe();
    this.showEditorToast(`"${asset.dosyaAdi}" ana kanala (V1) eklendi (${dur.toFixed(1)}s)`, '➕');
  }

  private formatVttTimestamp(seconds: number): string {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
  }

  // --- KURGU SENARYOSU KONTROLÜ, EDİT-SENARYO UYUM DENETİMİ & REVİZYON SİSTEMİ ---
  readonly showScenarioModal = signal<boolean>(false);
  readonly isScenarioBusy = signal<boolean>(false);
  readonly scenarioBannerMessage = signal<string>('');
  readonly scenarioAuditReport = signal<{
    isFullyCompliant: boolean;
    complianceScore: number;
    totalScenarioItems: number;
    matchedItems: number;
    missingItemsCount: number;
    sparseScenesCount: number;
    overlapCount: number;
    summaryText: string;
    issues: { message: string; timestamp?: number }[];
  } | null>(null);

  scenarioRevisionInput = '';
  sceneQuickAddMap: Record<number, string> = {};

  readonly masterScriptData = computed<any | null>(() => {
    return this.activeEdl()?.masterScript || null;
  });

  readonly masterScriptScenes = computed<any[]>(() => {
    const ms = this.masterScriptData();
    return Array.isArray(ms?.scenes) ? ms.scenes : [];
  });

  formatSecondsToMmSs(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`;
  }

  openScenarioInspectorModal(): void {
    this.showScenarioModal.set(true);
    this.runScenarioComplianceAudit(false);
  }

  seekToScenarioScene(rawSec: number): void {
    const targetRaw = Math.max(0, Number(rawSec) || 0);
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.currentTime = targetRaw;
    }
    this.currentTime.set(targetRaw);
  }

  isScenarioItemActiveInTimeline(it: any): boolean {
    if (!it) return false;
    const overlays = this.activeEdl()?.overlays || [];
    const rawId = String(it.item_id || '').trim();
    const expectedTxtId = rawId.startsWith('ad_txt_') ? rawId : `ad_txt_${rawId}`;
    const primaryUp = String(it.text_primary || '').trim().toUpperCase();
    const startSec = Number(it.start_sec) || 0;

    return overlays.some(ov => {
      if (ov.id === expectedTxtId || ov.id === rawId) return true;
      const ovTxt = String(ov.content || (ov as any).text || '').trim().toUpperCase();
      const ovStart = Number((ov as any).start ?? ov.timestamp) || 0;
      return ovTxt === primaryUp && Math.abs(ovStart - startSec) <= 5.0;
    });
  }

  getSceneComplianceStatus(sc: any): { ok: boolean; label: string } {
    const items = Array.isArray(sc?.items) ? sc.items : [];
    const span = (Number(sc?.end_sec) || 0) - (Number(sc?.start_sec) || 0);
    if (items.length === 0) {
      return { ok: false, label: '⚠️ Boş Sahne (0 Öğe)' };
    }
    const matched = items.filter((it: any) => this.isScenarioItemActiveInTimeline(it)).length;
    if (matched < items.length) {
      return { ok: false, label: `⚠️ ${matched}/${items.length} Öğe Timeline'da` };
    }
    if (span >= 80 && items.length <= 1) {
      return { ok: false, label: `⚠️ Uzun Sahne / Az Vurgu (${items.length} Öğe)` };
    }
    return { ok: true, label: `✅ Uyumlu (${items.length}/${items.length} Öğe)` };
  }

  runScenarioComplianceAudit(openModal = true): void {
    if (openModal) {
      this.showScenarioModal.set(true);
    }

    const scenes = this.masterScriptScenes();
    const overlays = this.activeEdl()?.overlays || [];
    const issues: { message: string; timestamp?: number }[] = [];

    let totalScenarioItems = 0;
    let matchedItems = 0;
    let sparseScenesCount = 0;

    for (const sc of scenes) {
      const items = Array.isArray(sc.items) ? sc.items : [];
      const span = (Number(sc.end_sec) || 0) - (Number(sc.start_sec) || 0);
      if (items.length === 0 || (span >= 80 && items.length <= 1)) {
        sparseScenesCount++;
        issues.push({
          message: `Sahne #${sc.scene_id} (${span.toFixed(0)}sn): Sadece ${items.length} öğe var, zenginleştirme önerilir`,
          timestamp: Number(sc.start_sec) || 0
        });
      }

      for (const it of items) {
        totalScenarioItems++;
        if (this.isScenarioItemActiveInTimeline(it)) {
          matchedItems++;
        } else {
          issues.push({
            message: `Sahne #${sc.scene_id}: "${it.text_primary}" senaryoda var ancak timeline'da eksik`,
            timestamp: Number(it.start_sec) || Number(sc.start_sec) || 0
          });
        }
      }
    }

    // Dikey yazı çakışması denetimi
    const textOverlays = overlays.filter(o => o.type === 'text');
    let overlapCount = 0;
    for (let i = 0; i < textOverlays.length; i++) {
      const a = textOverlays[i];
      const aS = Number((a as any).start ?? a.timestamp) || 0;
      const aE = Number((a as any).end ?? (aS + (a.duration || 3)));
      const aX = Number(a.positionX ?? 19);
      const aY = Number(a.positionY ?? 20);
      for (let j = i + 1; j < textOverlays.length; j++) {
        const b = textOverlays[j];
        const bS = Number((b as any).start ?? b.timestamp) || 0;
        const bE = Number((b as any).end ?? (bS + (b.duration || 3)));
        if (Math.min(aE, bE) <= Math.max(aS, bS) + 0.1) continue;
        const bX = Number(b.positionX ?? 19);
        const bY = Number(b.positionY ?? 20);
        if (Math.abs(aX - bX) <= 12 && Math.abs(aY - bY) < 9.5) {
          overlapCount++;
          issues.push({
            message: `Yazı çakışması: "${a.content || (a as any).text}" ile "${b.content || (b as any).text}" üst üste biniyor`,
            timestamp: aS
          });
        }
      }
    }

    const missingItemsCount = Math.max(0, totalScenarioItems - matchedItems);
    const totalChecks = Math.max(1, totalScenarioItems + scenes.length);
    const penalty = missingItemsCount + sparseScenesCount + overlapCount;
    const complianceScore = Math.max(0, Math.min(100, Math.round(((totalChecks - penalty) / totalChecks) * 100)));
    const isFullyCompliant = missingItemsCount === 0 && sparseScenesCount === 0 && overlapCount === 0 && scenes.length > 0;

    const summaryText = isFullyCompliant
      ? `Tüm ${scenes.length} sahne ve ${totalScenarioItems} senaryo öğesi timeline üzerindeki editle %100 uyumlu, eksik veya çakışan yazı yok.`
      : `${missingItemsCount} eksik senaryo öğesi, ${sparseScenesCount} az öğeli/boş sahne ve ${overlapCount} yazı çakışması tespit edildi. "Senaryoyu Tekrar Uygula" ile tamamını otomatik onarabilirsiniz.`;

    this.scenarioAuditReport.set({
      isFullyCompliant,
      complianceScore,
      totalScenarioItems,
      matchedItems,
      missingItemsCount,
      sparseScenesCount,
      overlapCount,
      summaryText,
      issues
    });
  }

  reapplyScenarioAndRefreshEdit(): void {
    if (!this.projectId || this.isScenarioBusy()) return;
    this.isScenarioBusy.set(true);
    this.onDemandAiStatus.set('🔄 Senaryo timeline üzerine tekrar uygulanıyor...');

    this.edlService.approveScenario(this.projectId).subscribe({
      next: (dto) => {
        this.isScenarioBusy.set(false);
        this.onDemandAiStatus.set('');
        if (dto?.edl) {
          this.edl.set(dto.edl);
        } else {
          this.loadEdl();
        }
        this.scenarioBannerMessage.set('Kurgu senaryosu ve eksik sahneler timeline üzerine başarıyla uygulandı!');
        setTimeout(() => this.runScenarioComplianceAudit(false), 150);
      },
      error: (err) => {
        this.isScenarioBusy.set(false);
        this.onDemandAiStatus.set('');
        console.error('Senaryo tekrar uygulanamadı:', err);
        alert('Senaryo uygulanırken hata oluştu: ' + (err.error?.detail || err.message));
      }
    });
  }

  submitEditorScenarioRevision(reapplyImmediately = false): void {
    const fb = this.scenarioRevisionInput.trim();
    if (!this.projectId || !fb || this.isScenarioBusy()) return;

    this.isScenarioBusy.set(true);
    this.edlService.reviseScenario(this.projectId, fb).subscribe({
      next: (dto) => {
        this.scenarioRevisionInput = '';
        if (dto?.edl) {
          this.edl.set(dto.edl);
        }
        if (reapplyImmediately) {
          this.isScenarioBusy.set(false);
          this.reapplyScenarioAndRefreshEdit();
        } else {
          this.isScenarioBusy.set(false);
          this.scenarioBannerMessage.set(`Revizyon ("${fb}") senaryoya ve edite işlendi!`);
          setTimeout(() => this.runScenarioComplianceAudit(false), 150);
        }
      },
      error: (err) => {
        this.isScenarioBusy.set(false);
        console.error('Senaryo revizyon hatası:', err);
        alert('Revizyon uygulanamadı: ' + (err.error?.detail || err.message));
      }
    });
  }

  quickAddScenarioItem(sceneId: number): void {
    const text = (this.sceneQuickAddMap[sceneId] || '').trim();
    if (!text) return;
    this.sceneQuickAddMap[sceneId] = '';
    this.scenarioRevisionInput = `${sceneId}. sahneye '${text}' başlığı ekle`;
    this.submitEditorScenarioRevision(false);
  }

  quickRemoveScenarioItem(sceneId: number, primaryText: string): void {
    if (!primaryText) return;
    this.scenarioRevisionInput = `${sceneId}. sahnedeki '${primaryText}' yazısını kaldır`;
    this.submitEditorScenarioRevision(false);
  }

  quickEnrichSingleScene(sceneId: number): void {
    this.scenarioRevisionInput = `${sceneId}. sahneyi konuşma metnine göre otomatik zenginleştir`;
    this.submitEditorScenarioRevision(false);
  }
}
