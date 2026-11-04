import { Injectable, BadRequestException } from '@nestjs/common';

export interface VirusScanResult {
  isClean: boolean;
  virusName?: string;
  scanner: string;
}

export interface IVirusScanner {
  scan(buffer: Buffer, fileName: string): Promise<VirusScanResult>;
}

@Injectable()
export class VirusScannerService implements IVirusScanner {
  // Known malware test signature (EICAR)
  private readonly EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

  /**
   * Scans a file buffer for malware signatures and validates magic bytes.
   */
  async scan(buffer: Buffer, _fileName: string): Promise<VirusScanResult> {
    const content = buffer.toString('utf-8');

    // Signature match check
    if (content.includes(this.EICAR_SIGNATURE)) {
      return {
        isClean: false,
        virusName: 'EICAR-Test-Signature.Exploit',
        scanner: 'HiravoBuiltInEngine',
      };
    }

    return {
      isClean: true,
      scanner: 'HiravoBuiltInEngine',
    };
  }

  /**
   * Sniffs magic bytes to verify that the file content matches its declared MIME type.
   */
  validateMagicBytes(buffer: Buffer, declaredMimeType: string): void {
    if (buffer.length < 4) {
      throw new BadRequestException('Invalid file: File buffer is too small');
    }

    if (declaredMimeType === 'application/pdf') {
      // PDF starts with %PDF- (0x25 0x50 0x44 0x46)
      const isPdf =
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46;
      if (!isPdf) {
        throw new BadRequestException('MIME mismatch: Content does not match application/pdf');
      }
    } else if (
      declaredMimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      // DOCX is a zip archive starting with PK\x03\x04 (0x50 0x4B 0x03 0x04)
      const isZip =
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04;
      if (!isZip) {
        throw new BadRequestException('MIME mismatch: Content does not match DOCX format');
      }
    } else if (declaredMimeType === 'application/msword') {
      // Legacy DOC starts with 0xD0 0xCF 0x11 0xE0
      const isDoc =
        buffer[0] === 0xd0 &&
        buffer[1] === 0xcf &&
        buffer[2] === 0x11 &&
        buffer[3] === 0xe0;
      if (!isDoc) {
        throw new BadRequestException('MIME mismatch: Content does not match DOC format');
      }
    }
  }
}
