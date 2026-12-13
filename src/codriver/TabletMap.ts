import { gradeFromRadius, type Pacenote } from '../pacenotes/generator';
import { GRADE_COLORS } from '../pacenotes/formatter';
import { roadCenterAt, type RoadData } from '../procedural/roadQuery';

export class TabletMapRenderer {
  constructor(private readonly canvas: HTMLCanvasElement) {}

  render(opts: {
    road: RoadData;
    notes: Pacenote[];
    carS: number;
    carX: number;
    carZ: number;
    carHeading: number;
    speedKmh: number;
    title?: string;
  }): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const W = this.canvas.width;
    const H = this.canvas.height;

    // Tablet screen chassis & grid
    g.fillStyle = '#111518';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1d242a';
    g.lineWidth = 1;
    for (let x = 24; x < W; x += 28) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    for (let y = 24; y < H; y += 28) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }

    // Rotate relative to car heading so 'up' on tablet is strictly ahead!
    const forwardX = Math.cos(opts.carHeading);
    const forwardZ = Math.sin(opts.carHeading);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    const scale = 0.85;
    const originX = W * 0.5;
    const originY = H * 0.84;

    const toPx = (wx: number, wz: number): [number, number] => {
      const dx = wx - opts.carX;
      const dz = wz - opts.carZ;
      const ahead = dx * forwardX + dz * forwardZ;
      const lat = dx * rightX + dz * rightZ;
      return [originX + lat * scale, originY - ahead * scale];
    };

    // Draw trailing + lookahead centerline colored by corner severity
    const startS = Math.max(0, opts.carS - 30);
    const endS = Math.min(opts.road.N * opts.road.ds - 2, opts.carS + 340);

    for (let s = startS; s < endS - 4; s += 4) {
      const p0 = roadCenterAt(opts.road, s);
      const p1 = roadCenterAt(opts.road, s + 4);
      const [x0, y0] = toPx(p0.x, p0.z);
      const [x1, y1] = toPx(p1.x, p1.z);

      const ak = Math.abs(p0.k);
      let col = '#d9dfe4';
      if (s < opts.carS) {
        col = '#4c545b';
      } else if (ak > 0.008) {
        const grade = gradeFromRadius(1 / ak);
        col = GRADE_COLORS[grade] ?? '#d9dfe4';
      }
      g.strokeStyle = col;
      g.lineWidth = s < opts.carS ? 4 : 6.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }

    // Draw orange 50m / 100m distance tick bars & labels ahead of car
    const firstTick = Math.ceil((opts.carS + 25) / 50) * 50;
    g.font = 'bold 11px sans-serif';
    g.textBaseline = 'middle';
    for (let s = firstTick; s < endS; s += 50) {
      const c = roadCenterAt(opts.road, s);
      const [px, py] = toPx(c.x, c.z);
      if (py < 24 || py > H - 14) continue;
      const dist = Math.round(s - opts.carS);
      g.fillStyle = '#ff7b24';
      g.beginPath();
      g.arc(px, py, 3, 0, Math.PI * 2);
      g.fill();
      if (dist % 100 === 0 || dist === 50) {
        g.fillStyle = '#ff994a';
        g.textAlign = 'left';
        g.fillText(String(dist), px + 8, py);
      }
    }

    // Orange driver arrow at origin
    g.fillStyle = '#ff6b1a';
    g.beginPath();
    g.moveTo(originX, originY - 10);
    g.lineTo(originX + 7, originY + 6);
    g.lineTo(originX, originY + 2);
    g.lineTo(originX - 7, originY + 6);
    g.closePath();
    g.fill();

    // Header overlay bar
    g.fillStyle = 'rgba(10,13,16,0.85)';
    g.fillRect(0, 0, W, 24);
    g.fillStyle = '#c4ccd2';
    g.font = 'bold 11px sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(opts.title ?? 'LIVE MAP', 10, 12);
    g.fillStyle = '#ffffff';
    g.textAlign = 'right';
    g.fillText(`${Math.round(opts.speedKmh)} km/h`, W - 10, 12);
  }
}
