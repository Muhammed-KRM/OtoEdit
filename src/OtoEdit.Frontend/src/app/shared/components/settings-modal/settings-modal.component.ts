import { Component, OnInit, inject, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SettingsService, ModelOption } from '../../../core/services/settings.service';
import { NleIconComponent } from '../../../features/editor/components/nle-icon.component';

@Component({
  selector: 'app-settings-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, NleIconComponent],
  template: `
    <!-- SİSTEM VE YAPAY ZEKA API AYARLARI MODALI (FilmCraft 60-30-10) -->
    <div
      *ngIf="settingsService.isModalOpen()"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      (click)="settingsService.closeModal()">
      <div
        class="bg-[#1D1D1D] border border-[#333333] rounded-[2px] w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        (click)="$event.stopPropagation()">

        <!-- Modal Başlığı -->
        <div class="h-11 px-4 border-b border-[#2B2B2B] flex items-center justify-between bg-[#171717] shrink-0">
          <div class="flex items-center gap-2.5">
            <div class="w-6 h-6 rounded-[2px] bg-[#262626] border border-[#333333] text-[#4A88E5] flex items-center justify-center">
              <app-nle-icon name="settings" [size]="13" />
            </div>
            <div>
              <h3 class="text-xs font-semibold text-white tracking-wide">Sistem &amp; Yapay Zeka Ayarları</h3>
              <p class="text-[10px] text-[#7A7A7A]">Erişilebilir modeller ve sağlayıcı yapılandırması</p>
            </div>
          </div>
          <button
            type="button"
            (click)="settingsService.closeModal()"
            class="w-6 h-6 rounded-[2px] flex items-center justify-center text-[#8E8E8E] hover:text-white hover:bg-[#2A2A2A] transition-colors cursor-pointer"
            title="Kapat">
            <app-nle-icon name="x" [size]="13" />
          </button>
        </div>

        <!-- Sekme Çubuğu -->
        <div class="h-8 flex border-b border-[#2B2B2B] bg-[#141414] px-4 gap-4 text-[11px] shrink-0">
          <button
            type="button"
            class="text-white border-b-2 border-[#4A88E5] flex items-center gap-1.5 font-medium cursor-pointer">
            <app-nle-icon name="globe" [size]="12" class="text-[#4A88E5]" />
            <span>API &amp; Model Kataloğu</span>
          </button>
        </div>

        <!-- Modal İçeriği -->
        <div class="p-4 space-y-4 overflow-y-auto flex-1">
          <div class="space-y-0.5">
            <span class="text-[11px] font-semibold text-[#DCDCDC] uppercase tracking-wider block">Yapay Zeka Motoru Tercihi</span>
            <p class="text-[11px] text-[#8E8E8E]">
              Video analizi, otomatik kurgu, transkript zenginleştirme ve AI Yönetmen için kullanılacak motoru seçin.
            </p>
          </div>

          <!-- Seçenek Kartları: Antigravity vs OpenRouter -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <!-- 1. Antigravity Kartı -->
            <div
              (click)="selectedProvider = 'antigravity'"
              [ngClass]="selectedProvider === 'antigravity' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2E2E2E] bg-[#161616] hover:border-[#444444]'"
              class="p-3 rounded-[2px] border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer">
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <app-nle-icon name="cpu" [size]="14" [class.text-[#4A88E5]]="selectedProvider === 'antigravity'" class="text-[#8E8E8E]" />
                    <span class="text-xs font-semibold text-white">Antigravity AI</span>
                  </div>
                  <span
                    class="text-[9px] px-1.5 py-0.5 rounded-[2px] nle-timecode border"
                    [ngClass]="selectedProvider === 'antigravity' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#333333]'">
                    {{ selectedProvider === 'antigravity' ? 'Seçili' : 'Yerel' }}
                  </span>
                </div>
                <p class="text-[11px] text-[#A8A8A8] leading-snug">
                  Varsayılan yerel Docker &amp; Antigravity Proxy altyapısı (Gemini 3.8 Flash).
                </p>
                <div class="flex flex-wrap gap-1 text-[9px] nle-timecode text-[#9E9E9E]">
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#121212] border border-[#2C2C2C] text-[#DCDCDC]">gemini-3.8-flash-tiered</span>
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#121212] border border-[#2C2C2C]">localhost:8045</span>
                </div>
              </div>
              <div class="text-[10px] font-medium" [ngClass]="selectedProvider === 'antigravity' ? 'text-[#4A88E5]' : 'text-[#6E6E6E]'">
                {{ selectedProvider === 'antigravity' ? '● Aktif Seçenek' : '○ Seçmek için tıkla' }}
              </div>
            </div>

            <!-- 2. OpenRouter Kartı -->
            <div
              (click)="selectedProvider = 'openrouter'"
              [ngClass]="selectedProvider === 'openrouter' ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#2E2E2E] bg-[#161616] hover:border-[#444444]'"
              class="p-3 rounded-[2px] border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer">
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <app-nle-icon name="globe" [size]="14" [class.text-[#4A88E5]]="selectedProvider === 'openrouter'" class="text-[#8E8E8E]" />
                    <span class="text-xs font-semibold text-white">OpenRouter API</span>
                  </div>
                  <span
                    class="text-[9px] px-1.5 py-0.5 rounded-[2px] nle-timecode border"
                    [ngClass]="selectedProvider === 'openrouter' ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#242424] text-[#8E8E8E] border-[#333333]'">
                    {{ selectedProvider === 'openrouter' ? 'Seçili' : 'Bulut' }}
                  </span>
                </div>
                <p class="text-[11px] text-[#A8A8A8] leading-snug">
                  OpenRouter üzerinden küresel modeller (Gemini, Claude, GPT, DeepSeek, Ling).
                </p>
                <div class="flex flex-wrap gap-1 text-[9px] nle-timecode text-[#9E9E9E]">
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#121212] border border-[#2C2C2C] text-[#DCDCDC] truncate max-w-[180px]" [title]="openRouterModel">
                    {{ openRouterModel }}
                  </span>
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#2E5233]/40 text-[#9ED4A5] border border-[#3D6E44]">API Key Tanımlı</span>
                </div>
              </div>
              <div class="text-[10px] font-medium" [ngClass]="selectedProvider === 'openrouter' ? 'text-[#4A88E5]' : 'text-[#6E6E6E]'">
                {{ selectedProvider === 'openrouter' ? '● Aktif Seçenek' : '○ Seçmek için tıkla' }}
              </div>
            </div>
          </div>

          <!-- OpenRouter Parametre Ayarları & Model Kataloğu -->
          <div *ngIf="selectedProvider === 'openrouter'" class="p-3.5 rounded-[2px] bg-[#141414] border border-[#2C2C2C] space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] pb-2">
              <span class="text-[11px] font-semibold text-[#DCDCDC] uppercase tracking-wider flex items-center gap-1.5">
                <app-nle-icon name="sliders" [size]="12" class="text-[#4A88E5]" />
                <span>OpenRouter Yapılandırması &amp; Model Kataloğu</span>
              </span>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  (click)="loadModels()"
                  [disabled]="loadingModels()"
                  class="px-2 py-1 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#CCCCCC] text-[10px] flex items-center gap-1 cursor-pointer">
                  <app-nle-icon name="rotate-ccw" [size]="10" [class.animate-spin]="loadingModels()" />
                  <span>{{ loadingModels() ? 'Yenileniyor...' : 'Modelleri Yenile' }}</span>
                </button>
                <button
                  type="button"
                  (click)="testConnection('openrouter')"
                  [disabled]="settingsService.isTesting()"
                  class="px-2.5 py-1 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-white text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50">
                  <app-nle-icon name="zap" [size]="10" class="text-[#4A88E5]" />
                  <span>{{ settingsService.isTesting() ? 'Test Ediliyor...' : 'Bağlantıyı Test Et' }}</span>
                </button>
              </div>
            </div>

            <!-- Test Sonucu Bildirimi -->
            <div *ngIf="settingsService.testResult() as test" class="p-2 rounded-[2px] text-[11px] flex items-center gap-2 border"
              [ngClass]="test.success ? 'bg-[#2E5233]/35 text-[#9ED4A5] border-[#3D6E44]' : 'bg-[#3A2226]/60 text-[#E6A1A8] border-[#5C343A]'">
              <app-nle-icon [name]="test.success ? 'check' : 'x'" [size]="12" />
              <span class="flex-1">{{ test.message }}</span>
              <span *ngIf="test.latencyMs" class="nle-timecode text-[10px] opacity-80">{{ test.latencyMs }}ms</span>
            </div>

            <!-- API Key Input -->
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-semibold text-[#9E9E9E] uppercase tracking-wider">OpenRouter API Anahtarı</label>
                <button type="button" (click)="showApiKey.set(!showApiKey())" class="text-[10px] text-[#4A88E5] hover:underline cursor-pointer">
                  {{ showApiKey() ? 'Gizle' : 'Göster' }}
                </button>
              </div>
              <input
                [type]="showApiKey() ? 'text' : 'password'"
                [(ngModel)]="openRouterApiKey"
                class="w-full px-2.5 py-1.5 rounded-[2px] bg-[#1D1D1D] border border-[#333333] text-xs text-white nle-timecode focus:border-[#4A88E5] focus:outline-none"
                placeholder="sk-or-v1-..." />
            </div>

            <!-- Model Kataloğu -->
            <div class="space-y-2 pt-2 border-t border-[#262626]">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-semibold text-[#DCDCDC] uppercase tracking-wider flex items-center gap-1.5">
                  <span>Model Kataloğu</span>
                  <span class="px-1.5 py-0.5 rounded-[2px] bg-[#242424] border border-[#333333] text-[#4A88E5] nle-timecode text-[9px]">
                    {{ modelsList().length > 0 ? (modelsList().length + ' Model') : 'Yükleniyor...' }}
                  </span>
                </label>
                <span class="text-[10px] text-[#7A7A7A]">
                  Eşleşen: <b class="text-white nle-timecode">{{ filteredModels().length }}</b>
                </span>
              </div>

              <!-- Marka Filtreleme Çipleri -->
              <div class="flex items-center gap-1 overflow-x-auto pb-1 text-[10px] no-scrollbar">
                <button
                  type="button"
                  *ngFor="let cat of categories"
                  (click)="selectedCategory.set(cat.id)"
                  [ngClass]="selectedCategory() === cat.id ? 'bg-[#2F6BDF] text-white border-[#4A88E5] font-medium' : 'bg-[#242424] text-[#9E9E9E] hover:text-white border-[#303030]'"
                  class="px-2 py-0.5 rounded-[2px] border whitespace-nowrap cursor-pointer transition-colors">
                  {{ cat.name }}
                </button>
              </div>

              <!-- Arama Girişi -->
              <div class="relative flex items-center">
                <app-nle-icon name="search" [size]="12" class="absolute left-2.5 text-[#7A7A7A] pointer-events-none" />
                <input
                  type="text"
                  [ngModel]="modelSearchQuery()"
                  (ngModelChange)="onSearchInput($event)"
                  placeholder="Model adı, ID veya link yapıştırın (örn: gemini, claude, gpt-4o)..."
                  class="w-full px-2.5 py-1.5 pl-8 pr-7 rounded-[2px] bg-[#1D1D1D] border border-[#333333] text-[11px] text-white placeholder-[#6E6E6E] focus:border-[#4A88E5] focus:outline-none" />
                <button
                  *ngIf="modelSearchQuery()"
                  type="button"
                  (click)="onSearchInput('')"
                  class="absolute right-2 text-[#8E8E8E] hover:text-white cursor-pointer">
                  <app-nle-icon name="x" [size]="11" />
                </button>
              </div>

              <!-- Canlı Arama Sonuçları -->
              <div *ngIf="filteredModels().length > 0" class="space-y-1 max-h-48 overflow-y-auto pr-1 rounded-[2px] border border-[#2A2A2A] bg-[#121212] p-1.5">
                <div
                  *ngFor="let m of filteredModels().slice(0, 40)"
                  (click)="selectModel(m.id)"
                  [ngClass]="openRouterModel === m.id ? 'border-[#4A88E5] bg-[#4A88E5]/10' : 'border-[#262626] bg-[#191919] hover:border-[#444444]'"
                  class="p-2 rounded-[2px] border flex items-center justify-between gap-2 cursor-pointer transition-colors">
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="text-[11px] font-semibold text-white truncate">{{ m.name }}</span>
                      <span *ngIf="m.contextLength" class="text-[9px] px-1 py-0.2 rounded-[2px] bg-[#242424] border border-[#303030] text-[#8E8E8E] nle-timecode shrink-0">
                        {{ (m.contextLength / 1000 | number:'1.0-0') }}k ctx
                      </span>
                    </div>
                    <div class="text-[10px] nle-timecode text-[#8E8E8E] truncate">{{ m.id }}</div>
                    <div *ngIf="m.description" class="text-[10px] text-[#6E6E6E] line-clamp-1 mt-0.5">{{ m.description }}</div>
                  </div>
                  <button
                    type="button"
                    (click)="$event.stopPropagation(); selectModel(m.id)"
                    class="px-2.5 py-1 rounded-[2px] text-[10px] font-medium shrink-0 cursor-pointer border transition-colors"
                    [ngClass]="openRouterModel === m.id ? 'bg-[#2F6BDF] text-white border-[#4A88E5]' : 'bg-[#262626] text-[#CCCCCC] border-[#333333] hover:bg-[#323232] hover:text-white'">
                    {{ openRouterModel === m.id ? 'Seçili' : 'Seç' }}
                  </button>
                </div>
                <div *ngIf="filteredModels().length > 40" class="text-center py-1 text-[10px] text-[#6E6E6E]">
                  + {{ filteredModels().length - 40 }} model daha var. Arama terimini daraltabilirsiniz.
                </div>
              </div>

              <!-- Eşleşme Bulunamadı -->
              <div *ngIf="filteredModels().length === 0 && !loadingModels()" class="p-3 text-center rounded-[2px] border border-dashed border-[#333333] text-[11px] text-[#7A7A7A]">
                Eşleşen model bulunamadı. Aşağıdaki kutuya model ID'sini doğrudan yazabilirsiniz.
              </div>

              <!-- Doğrudan Model ID Girişi -->
              <div class="p-2 rounded-[2px] bg-[#191919] border border-[#2C2C2C] space-y-1">
                <div class="flex items-center justify-between">
                  <label class="text-[9px] font-semibold text-[#8E8E8E] uppercase tracking-wider">Aktif Seçili Model ID</label>
                  <span class="text-[9px] text-[#4A88E5] nle-timecode">Aktif</span>
                </div>
                <input
                  type="text"
                  [ngModel]="openRouterModel"
                  (ngModelChange)="onModelIdDirectChange($event)"
                  class="w-full px-2.5 py-1 rounded-[2px] bg-[#121212] border border-[#333333] text-[11px] text-[#4A88E5] nle-timecode focus:border-[#4A88E5] focus:outline-none"
                  placeholder="inclusionai/ling-3.1-flash" />
              </div>
            </div>
          </div>

          <!-- Antigravity Proxy Detayları -->
          <div *ngIf="selectedProvider === 'antigravity'" class="p-3.5 rounded-[2px] bg-[#141414] border border-[#2C2C2C] space-y-2.5 text-xs">
            <div class="flex items-center justify-between">
              <span class="font-semibold text-[#DCDCDC] flex items-center gap-1.5 text-[11px]">
                <app-nle-icon name="cpu" [size]="12" class="text-[#4A88E5]" />
                <span>Antigravity Proxy Detayları</span>
              </span>
              <button
                type="button"
                (click)="testConnection('antigravity')"
                [disabled]="settingsService.isTesting()"
                class="px-2.5 py-1 rounded-[2px] bg-[#242424] hover:bg-[#303030] border border-[#333333] text-[#DCDCDC] hover:text-white text-[10px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50">
                <app-nle-icon name="zap" [size]="10" class="text-[#4A88E5]" />
                <span>{{ settingsService.isTesting() ? 'Test Ediliyor...' : 'Proxy Test Et' }}</span>
              </button>
            </div>

            <div *ngIf="settingsService.testResult() as test" class="p-2 rounded-[2px] text-[11px] flex items-center gap-2 border"
              [ngClass]="test.success ? 'bg-[#2E5233]/35 text-[#9ED4A5] border-[#3D6E44]' : 'bg-[#3A2226]/60 text-[#E6A1A8] border-[#5C343A]'">
              <app-nle-icon [name]="test.success ? 'check' : 'x'" [size]="12" />
              <span class="flex-1">{{ test.message }}</span>
              <span *ngIf="test.latencyMs" class="nle-timecode text-[10px] opacity-80">{{ test.latencyMs }}ms</span>
            </div>

            <p class="text-[11px] text-[#8E8E8E]">
              Antigravity proxy'si yerel ortamınızda veya Docker konteynerında çalışır. Varsayılan olarak <strong class="text-[#DCDCDC] nle-timecode font-medium">gemini-3.8-flash-tiered</strong> modeli kullanılır.
            </p>
          </div>
        </div>

        <!-- Modal Alt Butonları -->
        <div class="px-4 py-2.5 border-t border-[#2B2B2B] bg-[#171717] flex items-center justify-between shrink-0">
          <span class="text-[11px] text-[#8E8E8E] truncate max-w-xs">
            Seçilen: <strong class="text-white capitalize">{{ selectedProvider }}</strong>
            <span *ngIf="selectedProvider === 'openrouter'" class="text-[#4A88E5] nle-timecode ml-1 truncate">({{ openRouterModel }})</span>
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="settingsService.closeModal()"
              class="px-3.5 py-1.5 rounded-[2px] bg-[#262626] hover:bg-[#323232] border border-[#333333] text-[#CCCCCC] text-[11px] font-medium cursor-pointer">
              Kapat
            </button>
            <button
              type="button"
              (click)="saveSettings()"
              [disabled]="settingsService.isSaving()"
              class="px-4 py-1.5 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[11px] font-medium cursor-pointer disabled:opacity-50 flex items-center gap-1.5 transition-colors">
              <app-nle-icon name="check" [size]="12" />
              <span>{{ settingsService.isSaving() ? 'Kaydediliyor...' : 'Kaydet &amp; Aktif Et' }}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `
})
export class SettingsModalComponent implements OnInit {
  readonly settingsService = inject(SettingsService);

  selectedProvider: 'antigravity' | 'openrouter' = 'antigravity';
  openRouterApiKey = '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';
  openRouterModel = 'google/gemini-3.8-flash';
  readonly showApiKey = signal<boolean>(false);

  readonly modelsList = signal<ModelOption[]>([]);
  readonly loadingModels = signal<boolean>(false);
  readonly modelSearchQuery = signal<string>('');
  readonly selectedCategory = signal<string>('all');

  readonly categories = [
    { id: 'all', name: 'Tümü' },
    { id: 'inclusionai', name: 'Ling (InclusionAI)' },
    { id: 'google', name: 'Google Gemini' },
    { id: 'anthropic', name: 'Anthropic Claude' },
    { id: 'openai', name: 'OpenAI GPT' },
    { id: 'deepseek', name: 'DeepSeek' },
    { id: 'meta-llama', name: 'Meta Llama' },
    { id: 'mistralai', name: 'Mistral' },
    { id: 'qwen', name: 'Qwen' }
  ];

  readonly filteredModels = computed(() => {
    let list = this.modelsList();
    const cat = this.selectedCategory();
    if (cat !== 'all') {
      list = list.filter(m => {
        const idLower = m.id.toLowerCase();
        const nameLower = (m.name || '').toLowerCase();
        if (cat === 'inclusionai') {
          return idLower.includes('inclusionai') || idLower.includes('ling') || nameLower.includes('ling');
        }
        return idLower.startsWith(cat + '/') || idLower.includes(cat) || nameLower.includes(cat);
      });
    }

    const q = this.modelSearchQuery().trim().toLowerCase();
    if (q) {
      // Çoklu kelime fuzzy / token parçalama
      const tokens = q.replace(/[-_\\/.]/g, ' ').split(/\s+/).filter(t => t.length > 0);
      list = list.filter(m => {
        const combined = `${m.id} ${m.name || ''} ${m.description || ''}`.toLowerCase();
        const combinedNormalized = combined.replace(/[-_\\/.]/g, ' ');
        return tokens.every(token => combined.includes(token) || combinedNormalized.includes(token));
      });
    }
    return list;
  });

  constructor() {
    this.syncFromSettingsService();
    effect(() => {
      if (this.settingsService.isModalOpen()) {
        this.syncFromSettingsService();
        if (this.modelsList().length === 0) {
          this.loadModels();
        }
      }
    });
  }

  ngOnInit(): void {
    this.syncFromSettingsService();
    this.loadModels();
  }

  private syncFromSettingsService(): void {
    this.selectedProvider = this.settingsService.activeProvider();
    const cur = this.settingsService.currentSettings();
    if (cur) {
      if (cur.openRouterApiKey) this.openRouterApiKey = cur.openRouterApiKey;
      if (cur.openRouterModel) this.openRouterModel = cur.openRouterModel;
    }
  }

  onSearchInput(val: string): void {
    let clean = (val || '').trim();
    // Eğer kullanıcı openrouter linki yapıştırdıysa: https://openrouter.ai/inclusionai/ling-3.1-flash
    if (clean.includes('openrouter.ai/')) {
      clean = clean.split('openrouter.ai/')[1].split('?')[0].split('#')[0].trim();
      this.openRouterModel = clean;
      this.modelSearchQuery.set(clean);
      return;
    }
    this.modelSearchQuery.set(clean);
  }

  onModelIdDirectChange(val: string): void {
    let clean = (val || '').trim();
    if (clean.includes('openrouter.ai/')) {
      clean = clean.split('openrouter.ai/')[1].split('?')[0].split('#')[0].trim();
    }
    this.openRouterModel = clean;
  }

  selectModel(modelId: string): void {
    this.openRouterModel = modelId;
  }

  loadModels(): void {
    this.loadingModels.set(true);
    this.settingsService.getAvailableModels('openrouter').subscribe({
      next: (list) => {
        this.loadingModels.set(false);
        if (list && list.length > 0) {
          this.modelsList.set(list);
          const found = list.some(m => m.id === this.openRouterModel);
          if (!found && this.openRouterModel) {
            this.modelsList.update(cur => [
              { id: this.openRouterModel, name: this.openRouterModel + ' (Mevcut Seçim)' },
              ...cur
            ]);
          }
        }
      },
      error: () => this.loadingModels.set(false)
    });
  }

  testConnection(provider: 'antigravity' | 'openrouter'): void {
    this.settingsService.testAiProvider(provider).subscribe();
  }

  saveSettings(): void {
    this.settingsService.updateAiProviderSettings({
      activeProvider: this.selectedProvider,
      openRouterApiKey: this.openRouterApiKey,
      openRouterModel: this.openRouterModel
    }).subscribe({
      next: () => {
        this.settingsService.closeModal();
      },
      error: () => {
        this.settingsService.closeModal();
      }
    });
  }
}
