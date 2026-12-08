import { loadOpenCv } from './documentScanner';

export interface PhotoPoint {
  x: number;
  y: number;
}

export type PhotoQuad = [PhotoPoint, PhotoPoint, PhotoPoint, PhotoPoint];

export const fullPhotoQuad = (): PhotoQuad => [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 }
];

function orderQuad(points: PhotoPoint[]): PhotoQuad {
  const center = {
    x: points.reduce((sum, p) => sum + p.x, 0) / 4,
    y: points.reduce((sum, p) => sum + p.y, 0) / 4
  };
  const sorted = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x)
  );
  const start = sorted.reduce(
    (best, p, i) => (p.x + p.y < sorted[best].x + sorted[best].y ? i : best),
    0
  );
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]) as PhotoQuad;
}

function polygonArea(points: PhotoQuad) {
  return Math.abs(
    points.reduce((sum, p, i) => {
      const next = points[(i + 1) % 4];
      return sum + p.x * next.y - next.x * p.y;
    }, 0) / 2
  );
}

function validQuad(points: PhotoQuad) {
  let direction = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i];
    const b = points[(i + 1) % 4];
    const c = points[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (!Number.isFinite(cross) || Math.abs(cross) < 0.000001) return false;
    if (direction && Math.sign(cross) !== direction) return false;
    direction = Math.sign(cross);
  }
  return polygonArea(points) > 0.0001;
}

export async function photoCanvas(src: string, maxSide = 2400) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画像を読み込めませんでした');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function resizePhotoCanvas(source: HTMLCanvasElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  if (scale === 1) return source;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画像を読み込めませんでした');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function detectPhotoQuad(
  source: string | HTMLCanvasElement,
  aspect?: number
): Promise<PhotoQuad | null> {
  const cv = (await loadOpenCv()) as any;
  const original = typeof source === 'string' ? await photoCanvas(source, 2400) : source;
  const canvas = resizePhotoCanvas(original, 800);
  const mats: any[] = [];
  const keep = (mat: any) => {
    mats.push(mat);
    return mat;
  };
  try {
    const image = keep(cv.imread(canvas));
    const gray = keep(new cv.Mat());
    const edges = keep(new cv.Mat());
    cv.cvtColor(image, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    cv.Canny(gray, edges, 30, 90);
    const contours = keep(new cv.MatVector());
    const hierarchy = keep(new cv.Mat());
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    let best: PhotoQuad | null = null;
    let bestScore = 0;
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      const approx = new cv.Mat();
      try {
        cv.approxPolyDP(contour, approx, 0.02 * cv.arcLength(contour, true), true);
        if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue;
        const points = approx.data32S;
        const quad = orderQuad(
          [0, 1, 2, 3].map((j) => ({ x: points[j * 2], y: points[j * 2 + 1] }))
        );
        const area = polygonArea(quad) / (canvas.width * canvas.height);
        if (area < 0.005 || area > 0.95) continue;
        const distance = (a: PhotoPoint, b: PhotoPoint) => Math.hypot(a.x - b.x, a.y - b.y);
        const width = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
        const height = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2;
        const observed = Math.max(width, height) / Math.min(width, height);
        const ratio = aspect ? Math.max(aspect, 1 / aspect) : observed;
        const score = Math.sqrt(area) * Math.exp(-Math.pow(Math.log(observed / ratio) / 0.35, 2));
        if (score > bestScore) {
          bestScore = score;
          best = quad;
        }
      } finally {
        contour.delete();
        approx.delete();
      }
    }
    return best
      ? (best.map((p) => ({ x: p.x / canvas.width, y: p.y / canvas.height })) as PhotoQuad)
      : null;
  } finally {
    mats.reverse().forEach((mat) => mat.delete());
  }
}

export async function cropPhotoCanvas(
  sourceCanvas: HTMLCanvasElement,
  quad: PhotoQuad | null,
  rotation = 0,
  maxSide = 2400,
  aspect?: number
): Promise<Blob> {
  const source = resizePhotoCanvas(sourceCanvas, maxSide);
  let output = source;
  if (quad) {
    if (!validQuad(quad)) throw new Error('四隅が交差しないように外枠に合わせてください');
    const cv = (await loadOpenCv()) as any;
    const points = quad.map((p) => ({ x: p.x * source.width, y: p.y * source.height }));
    const distance = (a: PhotoPoint, b: PhotoPoint) => Math.hypot(a.x - b.x, a.y - b.y);
    let width = (distance(points[0], points[1]) + distance(points[3], points[2])) / 2;
    let height = (distance(points[0], points[3]) + distance(points[1], points[2])) / 2;
    if (width < 2 || height < 2 || polygonArea(points as PhotoQuad) < 4)
      throw new Error('四隅を写真の外枠に合わせてください');
    if (aspect) {
      const ratio = Math.max(aspect, 1 / aspect);
      if (width >= height) height = width / ratio;
      else width = height / ratio;
    }
    width = Math.max(2, Math.round(width));
    height = Math.max(2, Math.round(height));
    const mats: any[] = [];
    const keep = (mat: any) => {
      mats.push(mat);
      return mat;
    };
    try {
      const image = keep(cv.imread(source));
      const from = keep(
        cv.matFromArray(
          4,
          1,
          cv.CV_32FC2,
          points.flatMap((p) => [p.x, p.y])
        )
      );
      const to = keep(
        cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height])
      );
      const transform = keep(cv.getPerspectiveTransform(from, to));
      const warped = keep(new cv.Mat());
      cv.warpPerspective(image, warped, transform, new cv.Size(width, height), cv.INTER_LINEAR);
      output = document.createElement('canvas');
      cv.imshow(output, warped);
    } finally {
      mats.reverse().forEach((mat) => mat.delete());
    }
  }
  const turns = ((rotation % 4) + 4) % 4;
  if (turns) {
    const rotated = document.createElement('canvas');
    rotated.width = turns % 2 ? output.height : output.width;
    rotated.height = turns % 2 ? output.width : output.height;
    const context = rotated.getContext('2d');
    if (!context) throw new Error('画像を回転できませんでした');
    context.translate(rotated.width / 2, rotated.height / 2);
    context.rotate((turns * Math.PI) / 2);
    context.drawImage(output, -output.width / 2, -output.height / 2);
    output = rotated;
  }
  return new Promise((resolve, reject) => {
    output.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('切り抜きに失敗しました'))),
      'image/jpeg',
      0.9
    );
  });
}

export async function cropPhotoQuad(
  src: string,
  quad: PhotoQuad | null,
  rotation = 0,
  maxSide = 2400,
  aspect?: number
): Promise<Blob> {
  return cropPhotoCanvas(await photoCanvas(src, maxSide), quad, rotation, maxSide, aspect);
}
