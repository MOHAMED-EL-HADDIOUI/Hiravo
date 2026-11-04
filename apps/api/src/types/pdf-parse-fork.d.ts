declare module 'pdf-parse-fork' {
  interface PDFData {
    numpages: number;
    numrender: number;
    info: any;
    metadata: any;
    version: string;
    text: string;
  }
  function pdf(dataBuffer: Buffer, options?: any): Promise<PDFData>;
  export default pdf;
}
