import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProjectService } from '../../core/services/project.service';
import { ProjectCreateDto, ProjectDurumu, ProjectListDto, VideoFormati } from '../../core/models/project.model';
import { SettingsService } from '../../core/services/settings.service';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { NleIconComponent } from '../editor/components/nle-icon.component';

@Component({
  selector: 'app-project-list',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, NavbarComponent, StatusBadgeComponent, NleIconComponent],
  template: `
    <app-navbar></app-navbar>

    <main class="max-w-7xl mx-auto px-5 py-5 space-y-4">
      <!-- Üst Başlık & Ana Aksiyonlar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#262626]">
        <div class="flex items-baseline gap-3">
          <h1 class="text-xl font-semibold text-white tracking-tight">Projeler</h1>
          <span class="text-[11px] nle-timecode text-[#7A7A7A]">{{ projects().length }} Proje</span>
        </div>

        <div class="flex items-center gap-2">
          <a
            routerLink="/photo-studio"
            class="h-8 px-3 rounded-[2px] bg-[#262626] hover:bg-[#303030] border border-[#333333] text-[#DCDCDC] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors">
            <app-nle-icon name="wand" [size]="12" class="text-[#4A88E5]" />
            <span>Foto Stüdyo</span>
          </a>

          <button
            type="button"
            (click)="showCreateModal.set(true)"
            class="h-8 px-3.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
            <app-nle-icon name="plus" [size]="12" />
            <span>Yeni Proje</span>
          </button>
        </div>
      </div>

      <!-- Arama, Durum Filtresi, Sıralama & Görünüm Çubuğu -->
      <div *ngIf="!loading() && projects().length > 0" class="bg-[#171717] border border-[#2B2B2B] rounded-[2px] p-2 flex flex-wrap items-center justify-between gap-2">
        <!-- Sol: Arama Kutusu + Durum Çipleri -->
        <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div class="relative flex items-center w-full sm:w-64">
            <app-nle-icon name="search" [size]="12" class="absolute left-2.5 text-[#7A7A7A] pointer-events-none" />
            <input
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              placeholder="Proje ara..."
              class="w-full h-7 pl-7 pr-6 rounded-[2px] bg-[#121212] border border-[#303030] text-[11px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] focus:outline-none" />
            <button
              *ngIf="searchQuery()"
              type="button"
              (click)="searchQuery.set('')"
              class="absolute right-1.5 text-[#7A7A7A] hover:text-white cursor-pointer">
              <app-nle-icon name="x" [size]="11" />
            </button>
          </div>

          <div class="flex items-center gap-1 overflow-x-auto no-scrollbar text-[10px]">
            <button
              type="button"
              (click)="statusFilter.set('all')"
              [ngClass]="statusFilter() === 'all' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
              class="h-7 px-2.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
              Tümü ({{ statusCounts().all }})
            </button>
            <button
              type="button"
              (click)="statusFilter.set('done')"
              [ngClass]="statusFilter() === 'done' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
              class="h-7 px-2.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
              Tamamlandı ({{ statusCounts().done }})
            </button>
            <button
              type="button"
              (click)="statusFilter.set('ready')"
              [ngClass]="statusFilter() === 'ready' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
              class="h-7 px-2.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
              Hazır ({{ statusCounts().ready }})
            </button>
            <button
              *ngIf="statusCounts().active > 0"
              type="button"
              (click)="statusFilter.set('active')"
              [ngClass]="statusFilter() === 'active' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
              class="h-7 px-2.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
              İşleniyor ({{ statusCounts().active }})
            </button>
            <button
              *ngIf="statusCounts().draft > 0"
              type="button"
              (click)="statusFilter.set('draft')"
              [ngClass]="statusFilter() === 'draft' ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] border-[#303030] hover:text-white'"
              class="h-7 px-2.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
              Taslak ({{ statusCounts().draft }})
            </button>
          </div>
        </div>

        <!-- Sağ: Sıralama + Izgara/Liste Geçişi -->
        <div class="flex items-center gap-1.5 shrink-0">
          <select
            [ngModel]="sortBy()"
            (ngModelChange)="sortBy.set($event)"
            class="h-7 px-2 rounded-[2px] bg-[#121212] border border-[#303030] text-[11px] text-[#CCCCCC] focus:border-[#4A88E5] focus:outline-none cursor-pointer">
            <option value="newest">En Yeni</option>
            <option value="name">Ada Göre (A-Z)</option>
            <option value="status">Duruma Göre</option>
          </select>

          <div class="flex items-center border border-[#303030] rounded-[2px] overflow-hidden bg-[#121212]">
            <button
              type="button"
              (click)="setViewMode('grid')"
              [ngClass]="viewMode() === 'grid' ? 'bg-[#262626] text-white' : 'text-[#7A7A7A] hover:text-white'"
              class="w-7 h-7 flex items-center justify-center cursor-pointer transition-colors"
              title="Izgara Görünümü">
              <app-nle-icon name="grid" [size]="12" />
            </button>
            <button
              type="button"
              (click)="setViewMode('list')"
              [ngClass]="viewMode() === 'list' ? 'bg-[#262626] text-white' : 'text-[#7A7A7A] hover:text-white'"
              class="w-7 h-7 flex items-center justify-center border-l border-[#303030] cursor-pointer transition-colors"
              title="Liste (Tablo) Görünümü">
              <app-nle-icon name="list" [size]="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div *ngIf="loading()" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 animate-pulse">
        <div *ngFor="let i of [1,2,3,4,5,6]" class="h-32 rounded-[2px] bg-[#1D1D1D] border border-[#2C2C2C]"></div>
      </div>

      <!-- Boş Durum (Hiç Proje Yok) -->
      <div *ngIf="!loading() && projects().length === 0" class="text-center py-16 bg-[#1D1D1D] rounded-[2px] border border-[#2C2C2C] p-6">
        <div class="w-12 h-12 rounded-[2px] bg-[#262626] border border-[#333333] flex items-center justify-center mx-auto mb-3 text-[#4A88E5]">
          <app-nle-icon name="film" [size]="20" />
        </div>
        <h3 class="text-sm font-semibold text-white mb-1">Henüz Bir Projeniz Yok</h3>
        <p class="text-[#8E8E8E] text-xs max-w-md mx-auto mb-4">Ham videonuzu yükleyip yapay zeka ile otomatik kurgulamak veya doğrudan Timeline'da açmak için ilk projenizi oluşturun.</p>
        <button
          type="button"
          (click)="showCreateModal.set(true)"
          class="px-4 py-2 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs transition-colors cursor-pointer">
          İlk Projeyi Başlat
        </button>
      </div>

      <!-- Arama / Filtre Sonucu Boş -->
      <div *ngIf="!loading() && projects().length > 0 && filteredProjects().length === 0" class="text-center py-12 bg-[#1D1D1D] rounded-[2px] border border-[#2C2C2C]">
        <p class="text-xs text-[#8E8E8E] mb-3">Arama veya filtre kriterlerine uygun proje bulunamadı.</p>
        <button
          type="button"
          (click)="searchQuery.set(''); statusFilter.set('all')"
          class="px-3 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#CCCCCC] text-xs cursor-pointer">
          Filtreleri Temizle
        </button>
      </div>

      <!-- 1. IZGARA GÖRÜNÜMÜ (Grid View) -->
      <div *ngIf="!loading() && filteredProjects().length > 0 && viewMode() === 'grid'" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <div
          *ngFor="let p of filteredProjects()"
          (click)="navigateToProject(p.id)"
          class="bg-[#1D1D1D] border border-[#2C2C2C] hover:border-[#4A88E5] rounded-[2px] p-3.5 cursor-pointer group flex flex-col justify-between gap-3 transition-colors">

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="px-1.5 py-0.5 rounded-[2px] text-[10px] nle-timecode bg-[#262626] text-[#B8B8B8] border border-[#333333]">
                {{ formatName(p.videoFormati) }}
              </span>
              <app-status-badge [status]="p.durum"></app-status-badge>
            </div>

            <div>
              <h3 class="text-[13px] font-semibold text-white group-hover:text-[#4A88E5] transition-colors truncate" [title]="p.ad">
                {{ p.ad }}
              </h3>
              <p *ngIf="p.aciklama?.trim()" class="text-[#8E8E8E] text-[11px] line-clamp-1 mt-0.5">
                {{ p.aciklama }}
              </p>
            </div>
          </div>

          <div class="pt-2.5 border-t border-[#262626] flex items-center justify-between gap-2">
            <span class="text-[10px] nle-timecode text-[#7A7A7A]">{{ p.olusturulmaTarihi | date:'dd.MM.yyyy HH:mm' }}</span>
            <div class="flex items-center gap-1">
              <button
                *ngIf="canOpenEditorDirectly(p)"
                type="button"
                (click)="openEditor($event, p.id)"
                class="px-2 py-1 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-colors"
                title="Doğrudan Zaman Çizelgesi Editörüne Git">
                <app-nle-icon name="sliders" [size]="10" />
                <span>Editör</span>
              </button>
              <button
                type="button"
                (click)="$event.stopPropagation(); navigateToProject(p.id)"
                class="px-2 py-1 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#CCCCCC] hover:text-white text-[10px] cursor-pointer transition-colors"
                title="Kurgu Hazırlık &amp; Yükleme Detayları">
                Detay
              </button>
              <button
                type="button"
                (click)="deleteProject($event, p.id)"
                title="Projeyi Sil"
                class="p-1 rounded-[2px] text-[#7A7A7A] hover:text-rose-400 hover:bg-[#3A2226] cursor-pointer transition-colors">
                <app-nle-icon name="trash" [size]="12" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. LİSTE / TABLO GÖRÜNÜMÜ (Premiere / Resolve Bin View) -->
      <div *ngIf="!loading() && filteredProjects().length > 0 && viewMode() === 'list'" class="bg-[#1D1D1D] border border-[#2C2C2C] rounded-[2px] overflow-hidden">
        <div class="grid grid-cols-12 gap-2 px-3 py-2 bg-[#171717] border-b border-[#2B2B2B] text-[10px] font-semibold uppercase tracking-wider text-[#8E8E8E]">
          <div class="col-span-5 sm:col-span-4">Proje Adı</div>
          <div class="col-span-2 hidden sm:block">Format</div>
          <div class="col-span-3">Durum</div>
          <div class="col-span-2 hidden md:block">Oluşturma</div>
          <div class="col-span-4 sm:col-span-3 md:col-span-1 text-right">İşlem</div>
        </div>

        <div class="divide-y divide-[#262626]">
          <div
            *ngFor="let p of filteredProjects()"
            (click)="navigateToProject(p.id)"
            class="grid grid-cols-12 gap-2 px-3 py-2 items-center hover:bg-[#232323] cursor-pointer transition-colors text-xs">
            <div class="col-span-5 sm:col-span-4 min-w-0">
              <div class="font-medium text-white truncate">{{ p.ad }}</div>
              <div *ngIf="p.aciklama?.trim()" class="text-[10px] text-[#7A7A7A] truncate">{{ p.aciklama }}</div>
            </div>
            <div class="col-span-2 hidden sm:block">
              <span class="px-1.5 py-0.5 rounded-[2px] text-[10px] nle-timecode bg-[#262626] text-[#B8B8B8] border border-[#333333]">
                {{ formatName(p.videoFormati) }}
              </span>
            </div>
            <div class="col-span-3">
              <app-status-badge [status]="p.durum"></app-status-badge>
            </div>
            <div class="col-span-2 hidden md:block text-[10px] nle-timecode text-[#7A7A7A]">
              {{ p.olusturulmaTarihi | date:'dd.MM.yyyy HH:mm' }}
            </div>
            <div class="col-span-4 sm:col-span-3 md:col-span-1 flex items-center justify-end gap-1">
              <button
                *ngIf="canOpenEditorDirectly(p)"
                type="button"
                (click)="openEditor($event, p.id)"
                class="px-2 py-1 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[10px] font-medium cursor-pointer"
                title="Editörü Aç">
                Editör
              </button>
              <button
                type="button"
                (click)="deleteProject($event, p.id)"
                class="p-1 rounded-[2px] text-[#7A7A7A] hover:text-rose-400 hover:bg-[#3A2226] cursor-pointer"
                title="Projeyi Sil">
                <app-nle-icon name="trash" [size]="12" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- Yeni Kurgu Projesi Modalı (FilmCraft 60-30-10) -->
    <div *ngIf="showCreateModal()" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" (click)="showCreateModal.set(false)">
      <div class="bg-[#1D1D1D] w-full max-w-lg rounded-[2px] border border-[#333333] shadow-2xl overflow-hidden" (click)="$event.stopPropagation()">
        <div class="h-11 px-4 bg-[#171717] border-b border-[#2B2B2B] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <app-nle-icon name="plus" [size]="13" class="text-[#4A88E5]" />
            <h2 class="text-xs font-semibold text-white uppercase tracking-wider">Yeni Kurgu Projesi</h2>
          </div>
          <button type="button" (click)="showCreateModal.set(false)" class="w-6 h-6 rounded-[2px] text-[#8E8E8E] hover:text-white hover:bg-[#2A2A2A] flex items-center justify-center cursor-pointer">
            <app-nle-icon name="x" [size]="13" />
          </button>
        </div>

        <form (ngSubmit)="submitCreate()">
          <div class="p-4 space-y-3.5">
            <div>
              <label class="block text-[10px] font-semibold text-[#9E9E9E] uppercase tracking-wider mb-1.5">Proje Adı *</label>
              <input
                type="text"
                [(ngModel)]="newProject.ad"
                name="ad"
                required
                placeholder="Örn: İlahi Adalet - Bölüm 1"
                class="w-full px-3 py-2 rounded-[2px] bg-[#141414] border border-[#333333] text-white placeholder-[#6E6E6E] focus:outline-none focus:border-[#4A88E5] text-xs" />
            </div>

            <div>
              <label class="block text-[10px] font-semibold text-[#9E9E9E] uppercase tracking-wider mb-1.5">Açıklama</label>
              <textarea
                [(ngModel)]="newProject.aciklama"
                name="aciklama"
                rows="2"
                placeholder="Proje hakkında notlar (opsiyonel)..."
                class="w-full px-3 py-2 rounded-[2px] bg-[#141414] border border-[#333333] text-white placeholder-[#6E6E6E] focus:outline-none focus:border-[#4A88E5] text-xs"></textarea>
            </div>

            <div>
              <label class="block text-[10px] font-semibold text-[#9E9E9E] uppercase tracking-wider mb-1.5">Hedef Video Formatı</label>
              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  (click)="newProject.videoFormati = VideoFormati.Yatay_16_9"
                  [ngClass]="newProject.videoFormati === VideoFormati.Yatay_16_9 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2E2E2E] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                  class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-colors">
                  <div class="w-7 h-4 border border-current rounded-[1px]"></div>
                  <span>16:9 Yatay</span>
                </button>
                <button
                  type="button"
                  (click)="newProject.videoFormati = VideoFormati.Dikey_9_16"
                  [ngClass]="newProject.videoFormati === VideoFormati.Dikey_9_16 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2E2E2E] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                  class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-colors">
                  <div class="w-4 h-7 border border-current rounded-[1px]"></div>
                  <span>9:16 Dikey</span>
                </button>
                <button
                  type="button"
                  (click)="newProject.videoFormati = VideoFormati.Kare_1_1"
                  [ngClass]="newProject.videoFormati === VideoFormati.Kare_1_1 ? 'border-[#4A88E5] bg-[#4A88E5]/10 text-white' : 'border-[#2E2E2E] bg-[#161616] text-[#8E8E8E] hover:text-white'"
                  class="p-2.5 rounded-[2px] border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-colors">
                  <div class="w-5 h-5 border border-current rounded-[1px]"></div>
                  <span>1:1 Kare</span>
                </button>
              </div>
            </div>

            <!-- Aktif AI Sağlayıcı Satırı -->
            <div class="flex items-center justify-between p-2.5 rounded-[2px] bg-[#141414] border border-[#2C2C2C] text-[11px]">
              <span class="text-[#8E8E8E] flex items-center gap-1.5">
                <app-nle-icon name="sparkles" [size]="12" class="text-[#4A88E5]" />
                <span>Yapay Zeka Motoru:</span>
              </span>
              <div class="flex items-center gap-2">
                <span class="nle-timecode text-[#DCDCDC]">
                  {{ settingsService.activeProvider() === 'openrouter' ? 'OpenRouter' : 'Antigravity' }} · {{ settingsService.activeModelShortName() }}
                </span>
                <button
                  type="button"
                  (click)="settingsService.openModal()"
                  class="text-[10px] text-[#4A88E5] hover:underline cursor-pointer font-medium">
                  Değiştir
                </button>
              </div>
            </div>
          </div>

          <div class="px-4 py-2.5 bg-[#171717] border-t border-[#2B2B2B] flex items-center justify-end gap-2">
            <button
              type="button"
              (click)="showCreateModal.set(false)"
              class="px-3.5 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#CCCCCC] text-xs font-medium cursor-pointer">
              İptal
            </button>
            <button
              type="submit"
              [disabled]="!newProject.ad.trim() || creating()"
              class="px-4 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white font-medium text-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors">
              {{ creating() ? 'Oluşturuluyor...' : 'Projeyi Başlat' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `
})
export class ProjectListComponent implements OnInit {
  private projectService = inject(ProjectService);
  private router = inject(Router);
  readonly settingsService = inject(SettingsService);

  readonly projects = signal<ProjectListDto[]>([]);
  readonly loading = signal<boolean>(true);
  readonly showCreateModal = signal<boolean>(false);
  readonly creating = signal<boolean>(false);
  readonly VideoFormati = VideoFormati;

  readonly searchQuery = signal<string>('');
  readonly statusFilter = signal<'all' | 'done' | 'ready' | 'active' | 'draft'>('all');
  readonly sortBy = signal<'newest' | 'name' | 'status'>('newest');
  readonly viewMode = signal<'grid' | 'list'>(
    typeof localStorage !== 'undefined' && localStorage.getItem('otoedit_projects_view_v1') === 'list' ? 'list' : 'grid'
  );

  readonly statusCounts = computed(() => {
    const list = this.projects();
    return {
      all: list.length,
      done: list.filter(p => p.durum === ProjectDurumu.Tamamlandi).length,
      ready: list.filter(p =>
        p.durum === ProjectDurumu.AnalizTamamlandi ||
        p.durum === ProjectDurumu.SenaryoOnayiBekliyor ||
        p.durum === ProjectDurumu.VideoYuklendi
      ).length,
      active: list.filter(p =>
        p.durum === ProjectDurumu.AnalizEdiliyor ||
        p.durum === ProjectDurumu.RenderEdiliyor ||
        p.durum === ProjectDurumu.VideolarBirlestiriliyor
      ).length,
      draft: list.filter(p => p.durum === ProjectDurumu.Taslak || p.durum === ProjectDurumu.Hata).length,
    };
  });

  readonly filteredProjects = computed(() => {
    let list = [...this.projects()];
    const q = this.searchQuery().trim().toLocaleLowerCase('tr');
    if (q) {
      list = list.filter(p =>
        (p.ad || '').toLocaleLowerCase('tr').includes(q) ||
        (p.aciklama || '').toLocaleLowerCase('tr').includes(q)
      );
    }

    const filter = this.statusFilter();
    if (filter === 'done') {
      list = list.filter(p => p.durum === ProjectDurumu.Tamamlandi);
    } else if (filter === 'ready') {
      list = list.filter(p =>
        p.durum === ProjectDurumu.AnalizTamamlandi ||
        p.durum === ProjectDurumu.SenaryoOnayiBekliyor ||
        p.durum === ProjectDurumu.VideoYuklendi
      );
    } else if (filter === 'active') {
      list = list.filter(p =>
        p.durum === ProjectDurumu.AnalizEdiliyor ||
        p.durum === ProjectDurumu.RenderEdiliyor ||
        p.durum === ProjectDurumu.VideolarBirlestiriliyor
      );
    } else if (filter === 'draft') {
      list = list.filter(p => p.durum === ProjectDurumu.Taslak || p.durum === ProjectDurumu.Hata);
    }

    const sort = this.sortBy();
    if (sort === 'name') {
      list.sort((a, b) => (a.ad || '').localeCompare(b.ad || '', 'tr'));
    } else if (sort === 'status') {
      list.sort((a, b) => String(a.durum).localeCompare(String(b.durum), 'tr'));
    } else {
      list.sort((a, b) => new Date(b.olusturulmaTarihi).getTime() - new Date(a.olusturulmaTarihi).getTime());
    }
    return list;
  });

  newProject: ProjectCreateDto & { ad: string } = {
    ad: '',
    aciklama: '',
    videoFormati: VideoFormati.Yatay_16_9,
    gestureCommandsEnabled: true,
    audioEnhancementEnabled: true
  };

  ngOnInit(): void {
    this.loadProjects();
  }

  setViewMode(mode: 'grid' | 'list'): void {
    this.viewMode.set(mode);
    try {
      localStorage.setItem('otoedit_projects_view_v1', mode);
    } catch {}
  }

  canOpenEditorDirectly(p: ProjectListDto): boolean {
    return (
      p.videoSayisi > 0 ||
      p.durum === ProjectDurumu.Tamamlandi ||
      p.durum === ProjectDurumu.AnalizTamamlandi ||
      p.durum === ProjectDurumu.VideoYuklendi ||
      p.durum === ProjectDurumu.SenaryoOnayiBekliyor
    );
  }

  openEditor(e: Event, id: string): void {
    e.stopPropagation();
    this.router.navigate(['/project', id, 'editor']);
  }

  loadProjects(): void {
    this.loading.set(true);
    this.projectService.getAll().subscribe({
      next: (list) => {
        this.projects.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Projeler yüklenemedi:', err);
        this.loading.set(false);
      }
    });
  }

  formatName(format: VideoFormati): string {
    switch (format) {
      case VideoFormati.Yatay_16_9: return '16:9 Yatay';
      case VideoFormati.Dikey_9_16: return '9:16 Reels';
      case VideoFormati.Kare_1_1: return '1:1 Kare';
      default: return '16:9';
    }
  }

  navigateToProject(id: string): void {
    this.router.navigate(['/project', id]);
  }

  deleteProject(e: Event, id: string): void {
    e.stopPropagation();
    if (confirm('Bu projeyi ve ilişkili tüm kurguları silmek istediğinizden emin misiniz?')) {
      this.projectService.delete(id).subscribe({
        next: () => {
          this.projects.update(list => list.filter(p => p.id !== id));
        },
        error: (err) => alert('Proje silinemedi: ' + err.message)
      });
    }
  }

  submitCreate(): void {
    if (!this.newProject.ad.trim()) return;
    this.creating.set(true);

    this.projectService.create(this.newProject).subscribe({
      next: (res) => {
        this.creating.set(false);
        this.showCreateModal.set(false);
        this.router.navigate(['/project', res.id]);
      },
      error: (err) => {
        this.creating.set(false);
        alert('Proje oluşturulurken hata oluştu: ' + (err.error?.detail || err.message));
      }
    });
  }
}
