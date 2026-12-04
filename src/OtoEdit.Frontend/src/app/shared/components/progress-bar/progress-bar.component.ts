import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-progress-bar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="w-full">
      <div class="flex justify-between items-center text-[11px] mb-1.5">
        <span class="text-[#CCCCCC] font-medium flex items-center gap-2">
          <span class="w-1.5 h-1.5 rounded-full bg-[#4A88E5] animate-pulse"></span>
          {{ label || 'İşlem Sürüyor...' }}
        </span>
        <span class="text-[#4A88E5] font-semibold nle-timecode">{{ percentage }}%</span>
      </div>
      <div class="w-full h-1.5 bg-[#262626] rounded-[1px] overflow-hidden border border-[#333333]">
        <div
          class="h-full bg-[#4A88E5] transition-all duration-300 ease-out"
          [style.width.%]="percentage">
        </div>
      </div>
    </div>
  `
})
export class ProgressBarComponent {
  @Input() percentage = 0;
  @Input() label = '';
}
