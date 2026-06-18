// Type shims for dependencies that ship without (browser-build) type definitions.

declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';

declare module 'mammoth/mammoth.browser' {
  interface MammothResult {
    value: string;
    messages: unknown[];
  }
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>;
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>;
}
