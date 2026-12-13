export class VideoExporter {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private exportCanvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private mimeType = 'video/webm';

  get supported(): boolean {
    return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  }

  get recording(): boolean {
    return !!this.recorder && this.recorder.state === 'recording';
  }

  start(audioContext?: AudioContext | null, audioSourceNode?: AudioNode | null): boolean {
    if (!this.supported || this.recording) return false;
    const cv = document.createElement('canvas');
    cv.width = 1280;
    cv.height = 720;
    const g = cv.getContext('2d');
    if (!g) return false;
    this.exportCanvas = cv;
    this.ctx2d = g;
    this.chunks = [];

    const stream = cv.captureStream(30);
    if (audioContext && audioSourceNode) {
      try {
        const dest = audioContext.createMediaStreamDestination();
        audioSourceNode.connect(dest);
        for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
      } catch {
        // Video-only if audio capture denied
      }
    }

    const candidates = [
      'video/mp4;codecs=avc1.42002A,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    this.mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t)) || 'video/webm';
    try {
      this.recorder = new MediaRecorder(stream, { mimeType: this.mimeType, videoBitsPerSecond: 8_000_000 });
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.start(500);
      return true;
    } catch {
      this.recorder = null;
      return false;
    }
  }

  grabFrame(webglCanvas: HTMLCanvasElement): void {
    if (!this.recording || !this.ctx2d || !this.exportCanvas) return;
    this.ctx2d.drawImage(webglCanvas, 0, 0, 1280, 720);
    this.ctx2d.fillStyle = 'rgba(255,255,255,0.65)';
    this.ctx2d.font = 'bold 20px sans-serif';
    this.ctx2d.textAlign = 'right';
    this.ctx2d.fillText('BLIND APEX RALLY', 1255, 695);
  }

  stopAndDownload(stageName: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.recorder || this.recorder.state === 'inactive') {
        resolve(false);
        return;
      }
      this.recorder.onstop = () => {
        if (!this.chunks.length) {
          resolve(false);
          return;
        }
        const ext = this.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(this.chunks, { type: this.mimeType.split(';')[0] });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `blind-apex-${stageName.toLowerCase().replaceAll(/\s+/g, '-')}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
        this.chunks = [];
        this.recorder = null;
        resolve(true);
      };
      this.recorder.stop();
    });
  }
}
