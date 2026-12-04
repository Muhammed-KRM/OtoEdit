import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

export type NleIconName =
  | 'arrow-left'
  | 'folder'
  | 'volume'
  | 'sparkles'
  | 'file-text'
  | 'layers'
  | 'scissors'
  | 'trim-left'
  | 'trim-right'
  | 'copy'
  | 'paste'
  | 'trash'
  | 'undo'
  | 'redo'
  | 'magnet'
  | 'zoom-in'
  | 'zoom-out'
  | 'fit'
  | 'play'
  | 'pause'
  | 'skip-start'
  | 'skip-end'
  | 'step-back'
  | 'step-fwd'
  | 'fullscreen'
  | 'palette'
  | 'subtitles'
  | 'settings'
  | 'keyboard'
  | 'youtube'
  | 'history'
  | 'download'
  | 'chevron-down'
  | 'plus'
  | 'check'
  | 'x'
  | 'panel-left'
  | 'panel-right'
  | 'sliders'
  | 'film'
  | 'image'
  | 'type'
  | 'wand'
  | 'smartphone'
  | 'eye'
  | 'rotate-ccw'
  | 'link'
  | 'move-left'
  | 'move-right'
  | 'camera'
  | 'home'
  | 'pointer'
  | 'external-link'
  | 'dock-in'
  | 'grip'
  | 'eye-off'
  | 'lock'
  | 'unlock'
  | 'volume-x'
  | 'music'
  | 'search'
  | 'grid'
  | 'list'
  | 'upload'
  | 'cpu'
  | 'globe'
  | 'zap'
  | 'arrow-right';

@Component({
  selector: 'app-nle-icon',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size"
      [attr.height]="size"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="strokeWidth"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="shrink-0 inline-block"
      aria-hidden="true">
      <ng-container [ngSwitch]="name">
        <ng-container *ngSwitchCase="'arrow-left'">
          <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
        </ng-container>
        <ng-container *ngSwitchCase="'folder'">
          <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
        </ng-container>
        <ng-container *ngSwitchCase="'volume'">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </ng-container>
        <ng-container *ngSwitchCase="'sparkles'">
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
        </ng-container>
        <ng-container *ngSwitchCase="'file-text'">
          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
          <path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" />
        </ng-container>
        <ng-container *ngSwitchCase="'layers'">
          <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
          <path d="m22 12.5-8.97 4.08a2 2 0 0 1-1.66 0L2 12.5" />
          <path d="m22 17-8.97 4.08a2 2 0 0 1-1.66 0L2 17" />
        </ng-container>
        <ng-container *ngSwitchCase="'scissors'">
          <circle cx="6" cy="6" r="3" /><path d="M8.12 8.12 12 12" />
          <path d="M20 4 8.12 15.88" /><circle cx="6" cy="18" r="3" /><path d="M14.8 14.8 20 20" />
        </ng-container>
        <ng-container *ngSwitchCase="'trim-left'">
          <path d="M4 4v16" /><path d="m15 17-5-5 5-5" /><path d="M10 12h10" />
        </ng-container>
        <ng-container *ngSwitchCase="'trim-right'">
          <path d="M20 4v16" /><path d="m9 17 5-5-5-5" /><path d="M14 12H4" />
        </ng-container>
        <ng-container *ngSwitchCase="'copy'">
          <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </ng-container>
        <ng-container *ngSwitchCase="'paste'">
          <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        </ng-container>
        <ng-container *ngSwitchCase="'trash'">
          <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </ng-container>
        <ng-container *ngSwitchCase="'undo'">
          <path d="M3 7v6h6" /><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
        </ng-container>
        <ng-container *ngSwitchCase="'redo'">
          <path d="M21 7v6h-6" /><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" />
        </ng-container>
        <ng-container *ngSwitchCase="'magnet'">
          <path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" />
          <path d="m5 8 4 4" /><path d="m12 15 4 4" />
        </ng-container>
        <ng-container *ngSwitchCase="'zoom-in'">
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          <path d="M11 8v6" /><path d="M8 11h6" />
        </ng-container>
        <ng-container *ngSwitchCase="'zoom-out'">
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /><path d="M8 11h6" />
        </ng-container>
        <ng-container *ngSwitchCase="'fit'">
          <path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" />
        </ng-container>
        <ng-container *ngSwitchCase="'play'">
          <polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none" />
        </ng-container>
        <ng-container *ngSwitchCase="'pause'">
          <rect x="6" y="4" width="4" height="16" fill="currentColor" stroke="none" />
          <rect x="14" y="4" width="4" height="16" fill="currentColor" stroke="none" />
        </ng-container>
        <ng-container *ngSwitchCase="'skip-start'">
          <polygon points="19 20 9 12 19 4 19 20" /><line x1="5" x2="5" y1="19" y2="5" />
        </ng-container>
        <ng-container *ngSwitchCase="'skip-end'">
          <polygon points="5 4 15 12 5 20 5 4" /><line x1="19" x2="19" y1="5" y2="19" />
        </ng-container>
        <ng-container *ngSwitchCase="'step-back'">
          <line x1="7" x2="7" y1="5" y2="19" /><polygon points="18 5 10 12 18 19 18 5" />
        </ng-container>
        <ng-container *ngSwitchCase="'step-fwd'">
          <polygon points="6 5 14 12 6 19 6 5" /><line x1="17" x2="17" y1="5" y2="19" />
        </ng-container>
        <ng-container *ngSwitchCase="'fullscreen'">
          <path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M21 8V5a2 2 0 0 0-2-2h-3" />
          <path d="M3 16v3a2 2 0 0 0 2 2h3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" />
        </ng-container>
        <ng-container *ngSwitchCase="'palette'">
          <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
        </ng-container>
        <ng-container *ngSwitchCase="'subtitles'">
          <rect width="18" height="14" x="3" y="5" rx="2" />
          <path d="M7 15h4" /><path d="M15 15h2" /><path d="M7 11h2" /><path d="M13 11h4" />
        </ng-container>
        <ng-container *ngSwitchCase="'settings'">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </ng-container>
        <ng-container *ngSwitchCase="'keyboard'">
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="M6 8h.001" /><path d="M10 8h.001" /><path d="M14 8h.001" /><path d="M18 8h.001" />
          <path d="M8 12h.001" /><path d="M12 12h.001" /><path d="M16 12h.001" /><path d="M7 16h10" />
        </ng-container>
        <ng-container *ngSwitchCase="'youtube'">
          <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
          <path d="m10 15 5-3-5-3v6Z" />
        </ng-container>
        <ng-container *ngSwitchCase="'history'">
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" /><path d="M12 7v5l4 2" />
        </ng-container>
        <ng-container *ngSwitchCase="'download'">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" /><line x1="12" x2="12" y1="15" y2="3" />
        </ng-container>
        <ng-container *ngSwitchCase="'chevron-down'">
          <path d="m6 9 6 6 6-6" />
        </ng-container>
        <ng-container *ngSwitchCase="'plus'">
          <path d="M5 12h14" /><path d="M12 5v14" />
        </ng-container>
        <ng-container *ngSwitchCase="'check'">
          <path d="M20 6 9 17l-5-5" />
        </ng-container>
        <ng-container *ngSwitchCase="'x'">
          <path d="M18 6 6 18" /><path d="m6 6 12 12" />
        </ng-container>
        <ng-container *ngSwitchCase="'panel-left'">
          <rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" />
        </ng-container>
        <ng-container *ngSwitchCase="'panel-right'">
          <rect width="18" height="18" x="3" y="3" rx="2" /><path d="M15 3v18" />
        </ng-container>
        <ng-container *ngSwitchCase="'sliders'">
          <line x1="4" x2="4" y1="21" y2="14" /><line x1="4" x2="4" y1="10" y2="3" />
          <line x1="12" x2="12" y1="21" y2="12" /><line x1="12" x2="12" y1="8" y2="3" />
          <line x1="20" x2="20" y1="21" y2="16" /><line x1="20" x2="20" y1="12" y2="3" />
          <line x1="2" x2="6" y1="14" y2="14" /><line x1="10" x2="14" y1="8" y2="8" /><line x1="18" x2="22" y1="16" y2="16" />
        </ng-container>
        <ng-container *ngSwitchCase="'film'">
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M7 3v18" /><path d="M3 7.5h4" /><path d="M3 12h18" /><path d="M3 16.5h4" />
          <path d="M17 3v18" /><path d="M17 7.5h4" /><path d="M17 16.5h4" />
        </ng-container>
        <ng-container *ngSwitchCase="'image'">
          <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
          <circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
        </ng-container>
        <ng-container *ngSwitchCase="'type'">
          <polyline points="4 7 4 4 20 4 20 7" /><line x1="9" x2="15" y1="20" y2="20" /><line x1="12" x2="12" y1="4" y2="20" />
        </ng-container>
        <ng-container *ngSwitchCase="'wand'">
          <path d="M15 4V2" /><path d="M15 16v-2" /><path d="M8 9h2" /><path d="M20 9h2" />
          <path d="M17.8 11.8 19 13" /><path d="M15 9h0" /><path d="M17.8 6.2 19 5" />
          <path d="m3 21 9-9" /><path d="M12.2 6.2 11 5" />
        </ng-container>
        <ng-container *ngSwitchCase="'smartphone'">
          <rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><path d="M12 18h.01" />
        </ng-container>
        <ng-container *ngSwitchCase="'eye'">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" />
        </ng-container>
        <ng-container *ngSwitchCase="'rotate-ccw'">
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
        </ng-container>
        <ng-container *ngSwitchCase="'link'">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </ng-container>
        <ng-container *ngSwitchCase="'move-left'">
          <path d="M6 8L2 12L6 16" /><path d="M2 12H22" />
        </ng-container>
        <ng-container *ngSwitchCase="'move-right'">
          <path d="M18 8L22 12L18 16" /><path d="M2 12H22" />
        </ng-container>
        <ng-container *ngSwitchCase="'camera'">
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
          <circle cx="12" cy="13" r="3" />
        </ng-container>
        <ng-container *ngSwitchCase="'home'">
          <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </ng-container>
        <ng-container *ngSwitchCase="'pointer'">
          <path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
          <path d="m13 13 6 6" />
        </ng-container>
        <ng-container *ngSwitchCase="'external-link'">
          <path d="M15 3h6v6" /><path d="M10 14 21 3" />
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </ng-container>
        <ng-container *ngSwitchCase="'dock-in'">
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 15 15 9" /><path d="M11 9h4v4" />
        </ng-container>
        <ng-container *ngSwitchCase="'grip'">
          <circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" />
          <circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" />
          <circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" />
        </ng-container>
        <ng-container *ngSwitchCase="'eye-off'">
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" x2="22" y1="2" y2="22" />
        </ng-container>
        <ng-container *ngSwitchCase="'lock'">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </ng-container>
        <ng-container *ngSwitchCase="'unlock'">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 9.9-1" />
        </ng-container>
        <ng-container *ngSwitchCase="'volume-x'">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <line x1="22" x2="16" y1="9" y2="15" /><line x1="16" x2="22" y1="9" y2="15" />
        </ng-container>
        <ng-container *ngSwitchCase="'music'">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
        </ng-container>
        <ng-container *ngSwitchCase="'search'">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" x2="16.65" y1="21" y2="16.65" />
        </ng-container>
        <ng-container *ngSwitchCase="'grid'">
          <rect width="7" height="7" x="3" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="14" rx="1" />
          <rect width="7" height="7" x="3" y="14" rx="1" />
        </ng-container>
        <ng-container *ngSwitchCase="'list'">
          <line x1="8" x2="21" y1="6" y2="6" />
          <line x1="8" x2="21" y1="12" y2="12" />
          <line x1="8" x2="21" y1="18" y2="18" />
          <line x1="3" x2="3.01" y1="6" y2="6" />
          <line x1="3" x2="3.01" y1="12" y2="12" />
          <line x1="3" x2="3.01" y1="18" y2="18" />
        </ng-container>
        <ng-container *ngSwitchCase="'upload'">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" x2="12" y1="3" y2="15" />
        </ng-container>
        <ng-container *ngSwitchCase="'cpu'">
          <rect width="16" height="16" x="4" y="4" rx="2" />
          <rect width="6" height="6" x="9" y="9" rx="1" />
          <path d="M15 2v2" /><path d="M15 20v2" /><path d="M2 15h2" /><path d="M2 9h2" />
          <path d="M20 15h2" /><path d="M20 9h2" /><path d="M9 2v2" /><path d="M9 20v2" />
        </ng-container>
        <ng-container *ngSwitchCase="'globe'">
          <circle cx="12" cy="12" r="10" />
          <line x1="2" x2="22" y1="12" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </ng-container>
        <ng-container *ngSwitchCase="'zap'">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </ng-container>
        <ng-container *ngSwitchCase="'arrow-right'">
          <line x1="5" x2="19" y1="12" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </ng-container>
      </ng-container>
    </svg>
  `
})
export class NleIconComponent {
  @Input({ required: true }) name!: NleIconName;
  @Input() size = 14;
  @Input() strokeWidth = 1.85;
}
