import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { environment } from '../../../environments/environment';
import {
  AutoBestPosesResult,
  ChannelYoutubePreset,
  CoverBackgroundResult,
  CoverConceptResult,
  CoverDesign,
  GenerateYoutubeDescriptionRequest,
  SaveYoutubeDescriptionRequest,
  SpeakerCutoutResult,
  YoutubeDescriptionData,
  YoutubePackageData
} from '../models/youtube-package.model';

@Injectable({
  providedIn: 'root'
})
export class YoutubePackageService {
  private api = inject(ApiService);

  getPackage(projectId: string): Observable<YoutubePackageData> {
    return this.api.get<YoutubePackageData>(`/projects/${projectId}/youtube-package`);
  }

  generateDescription(
    projectId: string,
    request: GenerateYoutubeDescriptionRequest = {}
  ): Observable<YoutubeDescriptionData> {
    return this.api.post<YoutubeDescriptionData>(
      `/projects/${projectId}/youtube-package/generate-description`,
      request
    );
  }

  saveDescription(
    projectId: string,
    request: SaveYoutubeDescriptionRequest
  ): Observable<YoutubeDescriptionData> {
    return this.api.put<YoutubeDescriptionData>(
      `/projects/${projectId}/youtube-package/description`,
      request
    );
  }

  getChannelPreset(): Observable<ChannelYoutubePreset> {
    return this.api.get<ChannelYoutubePreset>('/settings/youtube-preset');
  }

  updateChannelPreset(preset: ChannelYoutubePreset): Observable<ChannelYoutubePreset> {
    return this.api.put<ChannelYoutubePreset>('/settings/youtube-preset', preset);
  }

  // AŞAMA 2: Katmanlı Yapay Zekâ Kapak Stüdyosu API Çağrıları
  generateCoverConcept(projectId: string, customHint?: string): Observable<CoverConceptResult> {
    return this.api.post<CoverConceptResult>(
      `/projects/${projectId}/youtube-package/cover/generate-concept`,
      { customHint }
    );
  }

  generateCoverBackground(projectId: string, prompt: string): Observable<CoverBackgroundResult> {
    return this.api.post<CoverBackgroundResult>(
      `/projects/${projectId}/youtube-package/cover/generate-background`,
      { prompt }
    );
  }

  cutoutSpeakerAtTimestamp(
    projectId: string,
    timestampSec: number,
    useNanoBananaEnhance = false
  ): Observable<SpeakerCutoutResult> {
    return this.api.post<SpeakerCutoutResult>(
      `/projects/${projectId}/youtube-package/cover/cutout-frame`,
      { timestampSec, useNanoBananaEnhance }
    );
  }

  cutoutUploadedAsset(projectId: string, sourceAssetKey: string): Observable<SpeakerCutoutResult> {
    return this.api.post<SpeakerCutoutResult>(
      `/projects/${projectId}/youtube-package/cover/cutout-asset`,
      { sourceAssetKey }
    );
  }

  autoPickBestPoses(projectId: string): Observable<AutoBestPosesResult> {
    return this.api.post<AutoBestPosesResult>(
      `/projects/${projectId}/youtube-package/cover/auto-best-poses`,
      {}
    );
  }

  saveCoverDesign(projectId: string, design: CoverDesign): Observable<CoverDesign> {
    return this.api.put<CoverDesign>(`/projects/${projectId}/youtube-package/cover`, design);
  }

  uploadCoverImage(
    projectId: string,
    file: File,
    removeBackground = false
  ): Observable<{ assetKey: string; width: number; height: number; removedBg: boolean }> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return this.api.post<{ assetKey: string; width: number; height: number; removedBg: boolean }>(
      `/projects/${projectId}/youtube-package/cover/upload-image?removeBackground=${removeBackground}`,
      fd
    );
  }

  buildCoverAssetUrl(projectId: string, assetKey?: string | null): string {
    if (!projectId || !assetKey) return '';
    const apiKey = environment.apiKey || 'SUPER_SECRET_OTOEDIT_KEY_123!';
    return `${environment.apiUrl}/projects/${projectId}/youtube-package/asset?key=${encodeURIComponent(assetKey)}&apiKey=${encodeURIComponent(apiKey)}`;
  }
}
