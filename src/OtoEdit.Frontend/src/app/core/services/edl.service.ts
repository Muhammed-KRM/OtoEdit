import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { EdlDto, EdlPatchDto } from '../models/edl.model';

@Injectable({
  providedIn: 'root'
})
export class EdlService {
  private api = inject(ApiService);
  private readonly projectQueues = new Map<string, Promise<void>>();

  /**
   * Aynı projeye giden patch/undo/redo mutasyonlarını sıraya alır;
   * hızlı arka arkaya Ctrl+Z / Ctrl+V / Silme işlemlerinde yarış durumunu önler.
   */
  private enqueue<T>(projectId: string, factory: () => Observable<T>): Observable<T> {
    return new Observable<T>((subscriber) => {
      const prev = this.projectQueues.get(projectId) ?? Promise.resolve();
      const next = prev
        .catch(() => undefined)
        .then(async () => {
          const result = await firstValueFrom(factory());
          subscriber.next(result);
          subscriber.complete();
        })
        .catch((err) => {
          subscriber.error(err);
        });

      const queueMarker = next.then(
        () => undefined,
        () => undefined
      );
      this.projectQueues.set(projectId, queueMarker);
    });
  }

  getEdl(projectId: string): Observable<EdlDto> {
    return this.api.get<EdlDto>(`/projects/${projectId}/edl`);
  }

  patchEdl(projectId: string, patch: EdlPatchDto): Observable<{ versiyon: number }> {
    return this.enqueue(projectId, () =>
      this.api.patch<{ versiyon: number }>(`/projects/${projectId}/edl`, patch)
    );
  }

  undoEdl(projectId: string): Observable<EdlDto> {
    return this.enqueue(projectId, () =>
      this.api.post<EdlDto>(`/projects/${projectId}/edl/undo`, {})
    );
  }

  redoEdl(projectId: string): Observable<EdlDto> {
    return this.enqueue(projectId, () =>
      this.api.post<EdlDto>(`/projects/${projectId}/edl/redo`, {})
    );
  }

  getHighResWaveform(projectId: string): Observable<number[]> {
    return this.api.get<number[]>(`/projects/${projectId}/edl/waveform`);
  }

  approveScenario(projectId: string): Observable<EdlDto> {
    return this.api.post<EdlDto>(`/projects/${projectId}/edl/scenario/approve`, {});
  }

  reviseScenario(projectId: string, feedback: string): Observable<EdlDto> {
    return this.api.post<EdlDto>(`/projects/${projectId}/edl/scenario/revise`, { feedback });
  }
}
