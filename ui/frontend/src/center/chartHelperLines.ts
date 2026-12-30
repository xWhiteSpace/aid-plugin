export type HelperBox = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type HelperLines = {
  vertical: number[];
  horizontal: number[];
  snapX?: number;
  snapY?: number;
};

const THRESHOLD = 6;

function edges(box: HelperBox) {
  return {
    left: box.x,
    right: box.x + box.w,
    centerX: box.x + box.w / 2,
    top: box.y,
    bottom: box.y + box.h,
    centerY: box.y + box.h / 2,
  };
}

export function helperLinesFor(moving: HelperBox, others: HelperBox[], threshold = THRESHOLD): HelperLines {
  const mine = edges(moving);
  const vertical: number[] = [];
  const horizontal: number[] = [];
  let snapX: number | undefined;
  let snapY: number | undefined;
  let bestX = threshold + 1;
  let bestY = threshold + 1;

  for (const other of others) {
    if (other.id === moving.id) continue;
    const theirs = edges(other);
    const xPairs: Array<[number, number, number]> = [
      [mine.left, theirs.left, theirs.left],
      [mine.left, theirs.right, theirs.right],
      [mine.right, theirs.left, theirs.left - moving.w],
      [mine.right, theirs.right, theirs.right - moving.w],
      [mine.centerX, theirs.centerX, theirs.centerX - moving.w / 2],
    ];
    const yPairs: Array<[number, number, number]> = [
      [mine.top, theirs.top, theirs.top],
      [mine.top, theirs.bottom, theirs.bottom],
      [mine.bottom, theirs.top, theirs.top - moving.h],
      [mine.bottom, theirs.bottom, theirs.bottom - moving.h],
      [mine.centerY, theirs.centerY, theirs.centerY - moving.h / 2],
    ];
    for (const [from, to, snap] of xPairs) {
      const dist = Math.abs(from - to);
      if (dist <= threshold) {
        vertical.push(to);
        if (dist < bestX) {
          bestX = dist;
          snapX = snap;
        }
      }
    }
    for (const [from, to, snap] of yPairs) {
      const dist = Math.abs(from - to);
      if (dist <= threshold) {
        horizontal.push(to);
        if (dist < bestY) {
          bestY = dist;
          snapY = snap;
        }
      }
    }
  }

  return {
    vertical: [...new Set(vertical)],
    horizontal: [...new Set(horizontal)],
    snapX,
    snapY,
  };
}
