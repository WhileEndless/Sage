export interface Chunk {
  content: string;
  heading: string;
  headingPath: string[];
  startLine: number;
}

export class MarkdownChunker {
  constructor(private maxSize: number, private overlap: number) {}

  chunk(content: string): Chunk[] {
    const lines = content.split('\n');
    const result: Chunk[] = [];
    const headingStack: string[] = [];
    let currentLines: string[] = [];
    let startLine = 0;

    const flush = (line: number) => {
      const text = currentLines.join('\n').trim();
      if (text.length === 0) return;
      if (text.length <= this.maxSize) {
        result.push({
          content: text,
          heading: headingStack[headingStack.length - 1] ?? '',
          headingPath: [...headingStack],
          startLine,
        });
      } else {
        const sub = this.splitLarge(text, headingStack, startLine);
        result.push(...sub);
      }
      currentLines = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        flush(i);
        startLine = i;
        const level = hMatch[1].length;
        headingStack.splice(level - 1);
        headingStack[level - 1] = hMatch[2].trim();
        currentLines.push(line);
      } else {
        currentLines.push(line);
        if (currentLines.join('\n').length > this.maxSize) {
          flush(i);
          startLine = i + 1;
          const overlapLines: string[] = [];
          let overlapLen = 0;
          for (let j = currentLines.length - 1; j >= 0 && overlapLen < this.overlap; j--) {
            overlapLen += currentLines[j].length + 1;
            overlapLines.unshift(currentLines[j]);
          }
          currentLines = overlapLines;
        }
      }
    }
    flush(lines.length);
    return result;
  }

  private splitLarge(text: string, headingPath: string[], startLine: number): Chunk[] {
    const chunks: Chunk[] = [];
    let offset = 0;
    while (offset < text.length) {
      const end = Math.min(offset + this.maxSize, text.length);
      chunks.push({
        content: text.slice(offset, end),
        heading: headingPath[headingPath.length - 1] ?? '',
        headingPath: [...headingPath],
        startLine,
      });
      offset += this.maxSize - this.overlap;
    }
    return chunks;
  }
}
