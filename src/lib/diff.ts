// Word-level diff, computed on-device. The model explains changes in `notes`;
// this decides what to highlight, so highlights never depend on the model counting characters right.

export interface Segment {
  text: string;
  changed: boolean;
}

const TOKEN = /[\p{L}\p{N}\p{M}'’-]+|\s+|[^\p{L}\p{N}\p{M}\s]/gu;

function tokenize(s: string): string[] {
  return s.match(TOKEN) ?? [];
}

/**
 * Returns the polished text split into segments, marking tokens that are new or different
 * compared to the draft. Whitespace never counts as a change on its own.
 */
export function highlightChanges(draft: string, polished: string): Segment[] {
  const a = tokenize(draft);
  const b = tokenize(polished);
  // Guard against huge inputs on slow phones: LCS is O(n*m).
  if (a.length * b.length > 4_000_000) return [{ text: polished, changed: false }];

  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const kept = new Array<boolean>(m).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      kept[j] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }

  // Merge runs. A whitespace token sitting between two changed tokens joins the highlight,
  // so "blagues nulles" reads as one block instead of two islands.
  const segs: Segment[] = [];
  for (let k = 0; k < m; k++) {
    const tok = b[k];
    let changed = !kept[k];
    if (/^\s+$/.test(tok)) {
      const prevChanged = k > 0 && !kept[k - 1] && !/^\s+$/.test(b[k - 1]);
      const nextChanged = k + 1 < m && !kept[k + 1];
      changed = prevChanged && nextChanged;
    }
    const last = segs[segs.length - 1];
    if (last && last.changed === changed) last.text += tok;
    else segs.push({ text: tok, changed });
  }
  return segs;
}
