import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface ResumeLine {
  id: string;
  lineIndex: number;
  pageNumber: number;
  text: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface ParsedResumePdf {
  numPages: number;
  lines: ResumeLine[];
  pageAspectRatios: Record<number, number>;
}

interface RawTextBox {
  str: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  baselineY: number;
  height: number;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function joinLineBoxes(boxes: RawTextBox[]): string {
  const sorted = [...boxes].sort((a, b) => a.left - b.left);
  let result = '';
  let prevRight = 0;

  for (let i = 0; i < sorted.length; i++) {
    const box = sorted[i];
    const text = box.str.replace(/\s+/g, ' ').trim();
    if (!text) continue;

    if (!result) {
      result = text;
      prevRight = box.right;
      continue;
    }

    const gap = box.left - prevRight;
    const needsSpace =
      gap > Math.max(1.5, box.height * 0.18) &&
      !result.endsWith(' ') &&
      !text.startsWith(' ');

    result += needsSpace ? ` ${text}` : text;
    prevRight = Math.max(prevRight, box.right);
  }

  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Extracts ordered visual lines and normalized percentage coordinates from every page of a loaded PDF.
 */
export async function extractResumeLinesFromPdf(pdf: PDFDocumentProxy): Promise<ParsedResumePdf> {
  const lines: ResumeLine[] = [];
  const pageAspectRatios: Record<number, number> = {};
  let globalIndex = 0;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const pageWidth = viewport.width || 612;
    const pageHeight = viewport.height || 792;
    pageAspectRatios[pageNumber] = pageWidth / pageHeight;

    const textContent = await page.getTextContent();
    const rawBoxes: RawTextBox[] = [];

    for (const item of textContent.items) {
      if (!('str' in item) || typeof item.str !== 'string') continue;
      if (!item.str.trim()) continue;

      const transform = item.transform;
      if (!Array.isArray(transform) || transform.length < 6) continue;

      const [vx, vy] = viewport.convertToViewportPoint(transform[4], transform[5]);
      const fontHeight = Math.max(
        7,
        Math.hypot(transform[2] || 0, transform[3] || 0) || item.height || 10
      );
      const boxHeight = Math.max(8, fontHeight * 1.15);
      const top = Math.max(0, vy - fontHeight * 0.88);
      const left = Math.max(0, vx);
      const width = Math.max(4, (item.width || 0) * viewport.scale);

      rawBoxes.push({
        str: item.str,
        left,
        top,
        right: left + width,
        bottom: top + boxHeight,
        baselineY: vy,
        height: boxHeight,
      });
    }

    // Sort top-to-bottom, then left-to-right
    rawBoxes.sort((a, b) => {
      const yDiff = a.baselineY - b.baselineY;
      if (Math.abs(yDiff) > 2) return yDiff;
      return a.left - b.left;
    });

    // Group into visual horizontal lines
    const lineGroups: { baselineY: number; avgHeight: number; boxes: RawTextBox[] }[] = [];

    for (const box of rawBoxes) {
      const lastGroup = lineGroups[lineGroups.length - 1];
      const tolerance = lastGroup ? Math.max(4, Math.min(lastGroup.avgHeight, box.height) * 0.45) : 0;

      if (lastGroup && Math.abs(box.baselineY - lastGroup.baselineY) <= tolerance) {
        lastGroup.boxes.push(box);
        const count = lastGroup.boxes.length;
        lastGroup.baselineY =
          (lastGroup.baselineY * (count - 1) + box.baselineY) / count;
        lastGroup.avgHeight =
          (lastGroup.avgHeight * (count - 1) + box.height) / count;
      } else {
        lineGroups.push({
          baselineY: box.baselineY,
          avgHeight: box.height,
          boxes: [box],
        });
      }
    }

    for (const group of lineGroups) {
      const text = joinLineBoxes(group.boxes);
      if (!text) continue;

      const minLeft = Math.min(...group.boxes.map((b) => b.left));
      const minTop = Math.min(...group.boxes.map((b) => b.top));
      const maxRight = Math.max(...group.boxes.map((b) => b.right));
      const maxBottom = Math.max(...group.boxes.map((b) => b.bottom));

      const leftPct = clampPct((minLeft / pageWidth) * 100);
      const topPct = clampPct((minTop / pageHeight) * 100);
      const rightPct = clampPct((maxRight / pageWidth) * 100);
      const bottomPct = clampPct((maxBottom / pageHeight) * 100);

      lines.push({
        id: `line-${globalIndex}`,
        lineIndex: globalIndex,
        pageNumber,
        text,
        leftPct,
        topPct,
        widthPct: Math.max(2, rightPct - leftPct),
        heightPct: Math.max(1.2, bottomPct - topPct),
      });
      globalIndex++;
    }
  }

  return {
    numPages: pdf.numPages,
    lines,
    pageAspectRatios,
  };
}
