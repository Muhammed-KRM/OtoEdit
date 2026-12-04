import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SignalrService } from '../../../core/services/signalr.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SettingsModalComponent } from '../settings-modal/settings-modal.component';
import { NleIconComponent } from '../../../features/editor/components/nle-icon.component';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, SettingsModalComponent, NleIconComponent],
  template: `
    <header class="sticky top-0 z-50 h-10 bg-[#171717] border-b border-[#2B2B2B] px-4 select-none">
      <div class="max-w-7xl mx-auto h-full flex items-center justify-between gap-4">
        <!-- Sol: Marka, Breadcrumb & Sekme Navigasyonu -->
        <div class="flex items-center gap-4 min-w-0 h-full">
          <a routerLink="/" class="flex items-center gap-2 group shrink-0">
            <div class="w-[22px] h-[22px] rounded-[2px] bg-[#2F6BDF] group-hover:bg-[#4A88E5] flex items-center justify-center transition-colors">
              <app-nle-icon name="film" [size]="12" class="text-white" />
            </div>
            <span class="text-[13px] font-semibold tracking-tight text-white">OtoEdit</span>
            <span class="text-[9px] nle-timecode text-[#7A7A7A] border border-[#2C2C2C] bg-[#141414] px-1 py-0.2 rounded-[2px]">STUDIO</span>
          </a>

          <div class="h-4 w-px bg-[#2C2C2C] hidden sm:block"></div>

          <!-- Navigasyon Sekmeleri -->
          <nav class="flex items-stretch h-full text-[11px] gap-1">
            <a
              routerLink="/"
              routerLinkActive="text-white border-b-[#4A88E5] font-medium"
              [routerLinkActiveOptions]="{ exact: true }"
              class="px-2.5 flex items-center gap-1.5 text-[#8E8E8E] hover:text-white border-b-2 border-transparent transition-colors">
              <app-nle-icon name="folder" [size]="12" />
              <span>Projeler</span>
            </a>
            <a
              routerLink="/photo-studio"
              routerLinkActive="text-white border-b-[#4A88E5] font-medium"
              class="px-2.5 flex items-center gap-1.5 text-[#8E8E8E] hover:text-white border-b-2 border-transparent transition-colors">
              <app-nle-icon name="wand" [size]="12" />
              <span>Foto Stüdyo</span>
            </a>
          </nav>

          <!-- Aktif Proje Başlığı (varsa) -->
          <div *ngIf="projectTitle" class="hidden md:flex items-center gap-2 text-[11px] text-[#8E8E8E] min-w-0">
            <span class="text-[#3C3C3C]">/</span>
            <span class="font-medium text-[#DCDCDC] max-w-[240px] truncate">{{ projectTitle }}</span>
          </div>
        </div>

        <!-- Sağ: AI Motoru / Ayarlar & Canlı Durum -->
        <div class="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            (click)="settingsService.openModal()"
            class="h-7 px-2 rounded-[2px] bg-[#242424] hover:bg-[#2E2E2E] border border-[#333333] text-[11px] text-[#CCCCCC] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Yapay Zeka API Ayarları (Antigravity / OpenRouter)">
            <app-nle-icon name="settings" [size]="11" class="text-[#8E8E8E]" />
            <span class="font-medium">{{ settingsService.activeProvider() === 'openrouter' ? 'OpenRouter' : 'Antigravity' }}</span>
            <span class="text-[#3C3C3C] hidden sm:inline">|</span>
            <span class="text-[10px] text-[#4A88E5] nle-timecode hidden sm:inline-block truncate max-w-[140px]" [title]="settingsService.activeModel()">
              {{ settingsService.activeModelShortName() }}
            </span>
          </button>

          <div class="flex items-center gap-1.5 text-[10px] text-[#7A7A7A]" [title]="signalr.isConnected() ? 'SignalR Canlı Bağlantı Aktif' : 'Bağlantı Kuruluyor...'">
            <span class="w-1.5 h-1.5 rounded-full" [ngClass]="signalr.isConnected() ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'"></span>
            <span class="hidden sm:inline">{{ signalr.isConnected() ? 'Canlı Senkron' : 'Bağlanıyor...' }}</span>
          </div>
        </div>
      </div>
    </header>

    <!-- Global Ayarlar Modalı -->
    <app-settings-modal></app-settings-modal>
  `
})
export class NavbarComponent {
  @Input() projectTitle?: string;
  readonly signalr = inject(SignalrService);
  readonly settingsService = inject(SettingsService);
}
