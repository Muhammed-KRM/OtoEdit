import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { CoverStudioComponent } from '../../shared/components/cover-studio/cover-studio.component';

@Component({
  selector: 'app-photo-studio-page',
  standalone: true,
  imports: [CommonModule, NavbarComponent, CoverStudioComponent],
  template: `
    <app-navbar projectTitle="🎨 AI Fotoğraf & Tasarım Stüdyosu"></app-navbar>
    <main class="h-[calc(100vh-65px)] w-full overflow-hidden bg-[#0b0e14]">
      <app-cover-studio
        mode="standalone"
        projectId="photo-studio"
        projectTitle="OtoEdit Fotoğraf Stüdyosu">
      </app-cover-studio>
    </main>
  `
})
export class PhotoStudioPageComponent {}
