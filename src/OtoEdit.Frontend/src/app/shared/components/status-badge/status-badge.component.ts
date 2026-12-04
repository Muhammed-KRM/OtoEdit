import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ProjectDurumu } from '../../../core/models/project.model';
import { RenderDurumu } from '../../../core/models/render.model';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span [ngClass]="badgeClass" class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] text-[10px] font-medium transition-colors">
      <span [ngClass]="[dotClass, isActiveProcessing ? 'animate-pulse' : '']" class="w-1.5 h-1.5 rounded-full"></span>
      {{ label }}
    </span>
  `
})
export class StatusBadgeComponent {
  @Input() status: ProjectDurumu | RenderDurumu | string = '';
  @Input() isRender = false;

  get isActiveProcessing(): boolean {
    return (
      this.status === ProjectDurumu.AnalizEdiliyor ||
      this.status === ProjectDurumu.RenderEdiliyor ||
      this.status === ProjectDurumu.VideolarBirlestiriliyor ||
      (this.isRender && (this.status === RenderDurumu.Kuyrukta || this.status === RenderDurumu.RenderEdiliyor))
    );
  }

  get label(): string {
    if (this.isRender) {
      switch (this.status) {
        case RenderDurumu.Kuyrukta: return 'Kuyrukta';
        case RenderDurumu.RenderEdiliyor: return 'Render Ediliyor';
        case RenderDurumu.Tamamlandi: return 'Tamamlandı';
        case RenderDurumu.Hata: return 'Hata';
        default: return 'Bilinmiyor';
      }
    }

    switch (this.status) {
      case ProjectDurumu.Taslak: return 'Taslak';
      case ProjectDurumu.VideoYuklendi: return 'Video Yüklendi';
      case ProjectDurumu.AnalizEdiliyor: return 'Analiz Ediliyor';
      case ProjectDurumu.AnalizTamamlandi: return 'Analiz Hazır';
      case ProjectDurumu.RenderEdiliyor: return 'Render Ediliyor';
      case ProjectDurumu.Tamamlandi: return 'Tamamlandı';
      case ProjectDurumu.SenaryoOnayiBekliyor: return 'Senaryo Onayı Bekliyor';
      case ProjectDurumu.VideolarBirlestiriliyor: return 'Videolar Birleştiriliyor';
      case ProjectDurumu.Hata: return 'Hata';
      default: return 'Bilinmiyor';
    }
  }

  get badgeClass(): string {
    if (this.status === ProjectDurumu.Tamamlandi || (this.isRender && this.status === RenderDurumu.Tamamlandi)) {
      return 'bg-[#2E5233]/55 text-[#9ED4A5] border border-[#3D6E44]';
    }
    if (this.isActiveProcessing) {
      return 'bg-[#1E3557]/80 text-[#8AB8F5] border border-[#2E4F80]';
    }
    if (this.status === ProjectDurumu.AnalizTamamlandi) {
      return 'bg-[#342A4A]/70 text-[#C5B3E6] border border-[#4E3F70]';
    }
    if (this.status === ProjectDurumu.SenaryoOnayiBekliyor) {
      return 'bg-[#3D311A]/80 text-[#E8C170] border border-[#5E4B28]';
    }
    if (this.status === ProjectDurumu.Hata || (this.isRender && this.status === RenderDurumu.Hata)) {
      return 'bg-[#3A2226]/80 text-[#E6A1A8] border border-[#5C343A]';
    }
    return 'bg-[#262626] text-[#9E9E9E] border border-[#333333]';
  }

  get dotClass(): string {
    if (this.status === ProjectDurumu.Tamamlandi || (this.isRender && this.status === RenderDurumu.Tamamlandi)) {
      return 'bg-[#6CC478]';
    }
    if (this.isActiveProcessing) {
      return 'bg-[#4A88E5]';
    }
    if (this.status === ProjectDurumu.AnalizTamamlandi) {
      return 'bg-[#A68DE0]';
    }
    if (this.status === ProjectDurumu.SenaryoOnayiBekliyor) {
      return 'bg-[#D49B38]';
    }
    if (this.status === ProjectDurumu.Hata || (this.isRender && this.status === RenderDurumu.Hata)) {
      return 'bg-[#D96B75]';
    }
    return 'bg-[#7A7A7A]';
  }
}
