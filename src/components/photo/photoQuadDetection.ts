import { loadOpenCv } from './documentScanner';
import { photoCanvas, type PhotoPoint, type PhotoQuad } from './photoQuad';

interface Candidate {
  quad: PhotoQuad;
  area: number;
  score: number;
  centerX: number;
  centerY: number;
  height: number;
}

export interface PhotoQuadDetection {
  source: HTMLCanvasElement;
  quads: PhotoQuad[];
  ambiguous: boolean;
}

function distance(a: PhotoPoint, b: PhotoPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function signedArea(points: PhotoPoint[]) {
  return (
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2
  );
}

function polygonArea(points: PhotoPoint[]) {
  return Math.abs(signedArea(points));
}

function orderQuad(points: PhotoPoint[]): PhotoQuad {
  const center = {
    x: points.reduce((sum, point) => sum + point.x, 0) / 4,
    y: points.reduce((sum, point) => sum + point.y, 0) / 4
  };
  const sorted = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x)
  );
  const start = sorted.reduce(
    (best, point, index) => (point.x + point.y < sorted[best].x + sorted[best].y ? index : best),
    0
  );
  return [0, 1, 2, 3].map((index) => sorted[(start + index) % 4]) as PhotoQuad;
}

function lineIntersection(start: PhotoPoint, end: PhotoPoint, a: PhotoPoint, b: PhotoPoint) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const denominator = dx * ey - dy * ex;
  if (Math.abs(denominator) < 0.000001) return end;
  const amount = ((a.x - start.x) * ey - (a.y - start.y) * ex) / denominator;
  return { x: start.x + amount * dx, y: start.y + amount * dy };
}

function intersectionArea(subject: PhotoQuad, clip: PhotoQuad) {
  const orientation = Math.sign(signedArea(clip)) || 1;
  let output: PhotoPoint[] = [...subject];
  for (let edgeIndex = 0; edgeIndex < 4 && output.length; edgeIndex += 1) {
    const a = clip[edgeIndex];
    const b = clip[(edgeIndex + 1) % 4];
    const input = output;
    output = [];
    let start = input[input.length - 1];
    let startCross = ((b.x - a.x) * (start.y - a.y) - (b.y - a.y) * (start.x - a.x)) * orientation;
    for (const end of input) {
      const endCross = ((b.x - a.x) * (end.y - a.y) - (b.y - a.y) * (end.x - a.x)) * orientation;
      if (endCross >= -0.000001) {
        if (startCross < -0.000001) output.push(lineIntersection(start, end, a, b));
        output.push(end);
      } else if (startCross >= -0.000001) {
        output.push(lineIntersection(start, end, a, b));
      }
      start = end;
      startCross = endCross;
    }
  }
  return output.length >= 3 ? polygonArea(output) : 0;
}

function candidateFromContour(
  cv: any,
  contour: any,
  width: number,
  height: number,
  aspects: number[]
) {
  const perimeter = cv.arcLength(contour, true);
  for (const precision of [0.015, 0.025, 0.04]) {
    const approx = new cv.Mat();
    try {
      cv.approxPolyDP(contour, approx, precision * perimeter, true);
      if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue;
      const data = approx.data32S as Int32Array;
      const quad = orderQuad(
        [0, 1, 2, 3].map((index) => ({ x: data[index * 2], y: data[index * 2 + 1] }))
      );
      const area = polygonArea(quad);
      const areaRatio = area / (width * height);
      if (areaRatio < 0.002 || areaRatio > 0.72) continue;
      const cardWidth = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
      const cardHeight = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2;
      const shorter = Math.min(cardWidth, cardHeight);
      const longer = Math.max(cardWidth, cardHeight);
      if (shorter < 12 || !Number.isFinite(longer / shorter)) continue;
      const observedAspect = longer / shorter;
      const aspectError = aspects.length
        ? Math.min(
            ...aspects.map((aspect) =>
              Math.abs(Math.log(observedAspect / Math.max(aspect, 1 / aspect)))
            )
          )
        : 0;
      if (aspectError > 0.62) continue;
      const aspectScore = Math.exp(-Math.pow(aspectError / 0.38, 2));
      const rectangularity = Math.min(1, area / (cardWidth * cardHeight));
      return {
        quad,
        area,
        score: Math.sqrt(areaRatio) * aspectScore * rectangularity,
        centerX: quad.reduce((sum, point) => sum + point.x, 0) / 4,
        centerY: quad.reduce((sum, point) => sum + point.y, 0) / 4,
        height: cardHeight
      } satisfies Candidate;
    } finally {
      approx.delete();
    }
  }
  return null;
}

function collectCandidates(
  cv: any,
  contours: any,
  width: number,
  height: number,
  aspects: number[]
) {
  const candidates: Candidate[] = [];
  for (let index = 0; index < contours.size(); index += 1) {
    const contour = contours.get(index);
    try {
      const candidate = candidateFromContour(cv, contour, width, height, aspects);
      if (candidate) candidates.push(candidate);
    } finally {
      contour.delete();
    }
  }
  return candidates;
}

function suppressDuplicates(candidates: Candidate[]) {
  const accepted: Candidate[] = [];
  let ambiguous = false;
  for (const candidate of candidates.sort((a, b) => b.score - a.score || b.area - a.area)) {
    let duplicate = false;
    for (const existing of accepted) {
      const overlap =
        intersectionArea(candidate.quad, existing.quad) / Math.min(candidate.area, existing.area);
      const sizeRatio =
        Math.min(candidate.area, existing.area) / Math.max(candidate.area, existing.area);
      const centerShift =
        distance(
          { x: candidate.centerX, y: candidate.centerY },
          { x: existing.centerX, y: existing.centerY }
        ) / Math.min(candidate.height, existing.height);
      if (overlap >= 0.8 && (sizeRatio < 0.9 || centerShift < 0.12)) {
        duplicate = true;
        break;
      }
      if (overlap >= 0.14 && sizeRatio >= 0.65) ambiguous = true;
    }
    if (!duplicate) accepted.push(candidate);
  }
  return { accepted, ambiguous };
}

function readingOrder(candidates: Candidate[]) {
  if (!candidates.length) return [];
  const heights = candidates.map((candidate) => candidate.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)];
  const rows: Candidate[][] = [];
  for (const candidate of [...candidates].sort((a, b) => a.centerY - b.centerY)) {
    const row = rows.find((items) => {
      const centerY = items.reduce((sum, item) => sum + item.centerY, 0) / items.length;
      return Math.abs(centerY - candidate.centerY) <= medianHeight * 0.55;
    });
    if (row) row.push(candidate);
    else rows.push([candidate]);
  }
  rows.sort(
    (a, b) =>
      a.reduce((sum, item) => sum + item.centerY, 0) / a.length -
      b.reduce((sum, item) => sum + item.centerY, 0) / b.length
  );
  return rows.flatMap((row) => row.sort((a, b) => a.centerX - b.centerX));
}

function scaledCanvas(source: HTMLCanvasElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画像を読み込めませんでした');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function detectPhotoQuads(
  imageSource: string | HTMLCanvasElement,
  aspects: number[] = []
): Promise<PhotoQuadDetection> {
  const cv = (await loadOpenCv()) as any;
  const source =
    typeof imageSource === 'string' ? await photoCanvas(imageSource, 2400) : imageSource;
  const canvas = scaledCanvas(source, 1200);
  const mats: any[] = [];
  const keep = (mat: any) => {
    mats.push(mat);
    return mat;
  };
  try {
    const image = keep(cv.imread(canvas));
    const gray = keep(new cv.Mat());
    const blurred = keep(new cv.Mat());
    const edges = keep(new cv.Mat());
    const threshold = keep(new cv.Mat());
    cv.cvtColor(image, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
    cv.Canny(blurred, edges, 24, 88);
    cv.threshold(blurred, threshold, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU);
    const edgeContours = keep(new cv.MatVector());
    const edgeHierarchy = keep(new cv.Mat());
    const thresholdContours = keep(new cv.MatVector());
    const thresholdHierarchy = keep(new cv.Mat());
    cv.findContours(edges, edgeContours, edgeHierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    cv.findContours(
      threshold,
      thresholdContours,
      thresholdHierarchy,
      cv.RETR_LIST,
      cv.CHAIN_APPROX_SIMPLE
    );
    const candidates = [
      ...collectCandidates(cv, edgeContours, canvas.width, canvas.height, aspects),
      ...collectCandidates(cv, thresholdContours, canvas.width, canvas.height, aspects)
    ];
    const { accepted, ambiguous } = suppressDuplicates(candidates);
    const ordered = readingOrder(accepted);
    return {
      source,
      quads: ordered.map(
        ({ quad }) =>
          quad.map((point) => ({
            x: point.x / canvas.width,
            y: point.y / canvas.height
          })) as PhotoQuad
      ),
      ambiguous
    };
  } finally {
    mats.reverse().forEach((mat) => {
      try {
        mat.delete();
      } catch {
        void 0;
      }
    });
  }
}
