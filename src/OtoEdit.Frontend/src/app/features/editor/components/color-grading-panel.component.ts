import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NleIconComponent } from './nle-icon.component';

@Component({
  selector: 'app-color-grading-panel',
  standalone: true,
  imports: [CommonModule, NleIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      (click)="$event.stopPropagation()"
      [ngClass]="docked ? 'w-full h-full bg-[#1D1D1D] flex flex-col select-none' : 'fixed top-[38px] right-2 z-40 w-[300px] bg-[#1D1D1D] border border-[#303030] rounded-[2px] shadow-2xl flex flex-col select-none'">
      <!-- Üst Alan: Seçili Katman / Master Başlık (Premiere Lumetri Style) -->
      <div class="h-7 px-2.5 bg-[#171717] border-b border-[#2C2C2C] flex items-center justify-between shrink-0">
        <span class="text-[11px] text-[#9E9E9E] truncate">Master: Ana Video</span>
        <div class="flex items-center gap-1.5">
          <!-- Önce / Sonra Premiere Toggle -->
          <button
            type="button"
            (click)="bypassPreviewChange.emit(!bypassPreview)"
            class="flex items-center gap-1.5 text-[10px] text-[#B8B8B8] hover:text-white cursor-pointer"
            title="Önceki (ham) ve sonraki (renkli) halini kıyasla">
            <span>{{ bypassPreview ? 'Ham Hal' : 'Aktif' }}</span>
            <span
              class="w-6 h-3 rounded-full relative inline-flex items-center transition-colors"
              [ngClass]="!bypassPreview ? 'bg-[#4A88E5]' : 'bg-[#3A3A3A]'">
              <span
                class="w-2.5 h-2.5 rounded-full bg-white transition-transform"
                [ngClass]="!bypassPreview ? 'translate-x-3' : 'translate-x-0.5'"></span>
            </span>
          </button>
          <button
            *ngIf="!docked"
            type="button"
            (click)="closeClicked.emit()"
            class="w-5 h-5 rounded-[2px] hover:bg-[#2E2E2E] text-[#8E8E8E] hover:text-white flex items-center justify-center cursor-pointer"
            title="Kapat">
            <app-nle-icon name="x" [size]="11" />
          </button>
        </div>
      </div>

      <!-- İçerik -->
      <div class="flex-1 overflow-y-auto divide-y divide-[#2A2A2A] text-[11px]">
        <!-- Bölüm 1: Hazır Profiller -->
        <div class="p-2 space-y-2">
          <div class="flex items-center justify-between text-[11px] font-medium text-[#DCDCDC]">
            <span>Temel Düzeltme</span>
            <button
              type="button"
              (click)="resetClicked.emit()"
              class="text-[10px] text-[#8E8E8E] hover:text-white flex items-center gap-1 cursor-pointer"
              title="Tüm renk ayarlarını sıfırla">
              <app-nle-icon name="rotate-ccw" [size]="10" />
              <span>Sıfırla</span>
            </button>
          </div>
          <div class="grid grid-cols-5 gap-1 text-[10px]">
            <button
              type="button"
              (click)="presetSelected.emit('default')"
              [ngClass]="activePreset === 'default' ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-semibold' : 'bg-[#262626] text-[#B8B8B8] border-[#333333] hover:bg-[#303030] hover:text-white'"
              class="py-1 rounded-[2px] border text-center cursor-pointer transition-colors">
              Doğal
            </button>
            <button
              type="button"
              (click)="presetSelected.emit('vibrant')"
              [ngClass]="activePreset === 'vibrant' ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-semibold' : 'bg-[#262626] text-[#B8B8B8] border-[#333333] hover:bg-[#303030] hover:text-white'"
              class="py-1 rounded-[2px] border text-center cursor-pointer transition-colors">
              Canlı
            </button>
            <button
              type="button"
              (click)="presetSelected.emit('cinematic')"
              [ngClass]="activePreset === 'cinematic' ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-semibold' : 'bg-[#262626] text-[#B8B8B8] border-[#333333] hover:bg-[#303030] hover:text-white'"
              class="py-1 rounded-[2px] border text-center cursor-pointer transition-colors">
              Sinema
            </button>
            <button
              type="button"
              (click)="presetSelected.emit('cool')"
              [ngClass]="activePreset === 'cool' ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-semibold' : 'bg-[#262626] text-[#B8B8B8] border-[#333333] hover:bg-[#303030] hover:text-white'"
              class="py-1 rounded-[2px] border text-center cursor-pointer transition-colors">
              Soğuk
            </button>
            <button
              type="button"
              (click)="presetSelected.emit('bw')"
              [ngClass]="activePreset === 'bw' ? 'bg-[#4A88E5] text-white border-[#4A88E5] font-semibold' : 'bg-[#262626] text-[#B8B8B8] border-[#333333] hover:bg-[#303030] hover:text-white'"
              class="py-1 rounded-[2px] border text-center cursor-pointer transition-colors">
              S&amp;B
            </button>
          </div>
        </div>

        <!-- Bölüm 2: Renk (Color) -->
        <div class="p-2 space-y-2">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[#8E8E8E]">Renk</div>

          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <span (dblclick)="temperatureChange.emit(0)" class="text-[#B8B8B8] cursor-pointer" title="Çift tıkla: Sıfırla">Sıcaklık</span>
              <span class="nle-timecode text-[#4A88E5]">{{ temperature > 0 ? '+' : '' }}{{ temperature }}°</span>
            </div>
            <input
              type="range"
              min="-30"
              max="30"
              step="1"
              [value]="temperature"
              (input)="temperatureChange.emit($any($event.target).valueAsNumber)"
              class="w-full cursor-pointer" />
          </div>

          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <span (dblclick)="saturationChange.emit(100)" class="text-[#B8B8B8] cursor-pointer" title="Çift tıkla: Sıfırla">Doygunluk</span>
              <span class="nle-timecode text-[#4A88E5]">{{ saturation }}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="200"
              step="2"
              [value]="saturation"
              (input)="saturationChange.emit($any($event.target).valueAsNumber)"
              class="w-full cursor-pointer" />
          </div>
        </div>

        <!-- Bölüm 3: Işık (Light) -->
        <div class="p-2 space-y-2">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[#8E8E8E]">Işık</div>

          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <span (dblclick)="brightnessChange.emit(100)" class="text-[#B8B8B8] cursor-pointer" title="Çift tıkla: Sıfırla">Parlaklık</span>
              <span class="nle-timecode text-[#4A88E5]">{{ brightness }}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="150"
              step="1"
              [value]="brightness"
              (input)="brightnessChange.emit($any($event.target).valueAsNumber)"
              class="w-full cursor-pointer" />
          </div>

          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <span (dblclick)="contrastChange.emit(100)" class="text-[#B8B8B8] cursor-pointer" title="Çift tıkla: Sıfırla">Kontrast</span>
              <span class="nle-timecode text-[#4A88E5]">{{ contrast }}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="160"
              step="1"
              [value]="contrast"
              (input)="contrastChange.emit($any($event.target).valueAsNumber)"
              class="w-full cursor-pointer" />
          </div>
        </div>
      </div>

      <!-- Alt Kayıt Barı -->
      <div class="px-2.5 py-2 bg-[#171717] border-t border-[#2C2C2C] flex items-center justify-between shrink-0">
        <span class="text-[10px] text-[#7A7A7A]">Canlı Önizleme</span>
        <button
          type="button"
          (click)="saveClicked.emit()"
          class="px-3 py-1 rounded-[2px] bg-[#2F6BDF] hover:bg-[#4A88E5] text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors">
          <app-nle-icon name="check" [size]="11" />
          <span>Uygula &amp; Kaydet</span>
        </button>
      </div>
    </div>
  `
})
export class ColorGradingPanelComponent {
  @Input() docked = true;
  @Input() brightness = 100;
  @Input() contrast = 100;
  @Input() saturation = 100;
  @Input() temperature = 0;
  @Input() isColorGraded = false;
  @Input() bypassPreview = false;

  @Output() brightnessChange = new EventEmitter<number>();
  @Output() contrastChange = new EventEmitter<number>();
  @Output() saturationChange = new EventEmitter<number>();
  @Output() temperatureChange = new EventEmitter<number>();
  @Output() presetSelected = new EventEmitter<'default' | 'vibrant' | 'cinematic' | 'cool' | 'bw'>();
  @Output() resetClicked = new EventEmitter<void>();
  @Output() saveClicked = new EventEmitter<void>();
  @Output() closeClicked = new EventEmitter<void>();
  @Output() bypassPreviewChange = new EventEmitter<boolean>();

  get activePreset(): 'default' | 'vibrant' | 'cinematic' | 'cool' | 'bw' | null {
    if (this.brightness === 100 && this.contrast === 100 && this.saturation === 100 && this.temperature === 0) return 'default';
    if (this.brightness === 105 && this.contrast === 115 && this.saturation === 130 && this.temperature === 0) return 'vibrant';
    if (this.brightness === 95 && this.contrast === 115 && this.saturation === 90 && this.temperature === 8) return 'cinematic';
    if (this.brightness === 100 && this.contrast === 105 && this.saturation === 90 && this.temperature === -12) return 'cool';
    if (this.brightness === 100 && this.contrast === 120 && this.saturation === 0 && this.temperature === 0) return 'bw';
    return null;
  }
}
