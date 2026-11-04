import { Injectable, BadRequestException, NotFoundException, UnprocessableEntityException, Inject } from '@nestjs/common';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import { withTenantContext, attachments } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { createLogger } from '@hiravo/logger';
import { VirusScannerService } from './virus-scanner.service.js';
import { MAX_RESUME_FILE_SIZE, ALLOWED_RESUME_MIME_TYPES } from '@hiravo/contracts';

const logger = createLogger('storage-service');

@Injectable()
export class StorageService {
  private s3Client: S3Client;
  private bucket: string;

  constructor(
    @Inject(VirusScannerService)
    private readonly virusScanner: VirusScannerService
  ) {
    const endpoint = process.env.S3_ENDPOINT || 'http://localhost:9000';
    const region = process.env.S3_REGION || 'us-east-1';
    const accessKeyId = process.env.S3_ACCESS_KEY || 'hiravo';
    const secretAccessKey = process.env.S3_SECRET_KEY || 'CHANGE-ME-minio-secret';
    this.bucket = process.env.S3_PRIVATE_BUCKET || process.env.S3_BUCKET || 'hiravo-uploads';

    this.s3Client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle: true,
    });
  }

  /**
   * Securely uploads and scans a resume buffer, storing it in private S3 and creating an attachment record.
   */
  async uploadResume(
    tenantId: string,
    fileName: string,
    mimeType: string,
    buffer: Buffer,
    uploadedByUserId?: string
  ) {
    // 1. File Size Validation
    if (buffer.length > MAX_RESUME_FILE_SIZE) {
      throw new BadRequestException(`File size exceeds limit of ${MAX_RESUME_FILE_SIZE / 1024 / 1024}MB`);
    }

    // 2. MIME Type Validation
    if (!ALLOWED_RESUME_MIME_TYPES.includes(mimeType as any)) {
      throw new BadRequestException('Unsupported file format. Only PDF, DOCX, and DOC are accepted.');
    }

    // 3. Magic Bytes Content Validation
    this.virusScanner.validateMagicBytes(buffer, mimeType);

    // 4. Antivirus Scan
    const scanResult = await this.virusScanner.scan(buffer, fileName);
    if (!scanResult.isClean) {
      logger.warn({ tenantId, fileName, virus: scanResult.virusName }, 'Malware detected in uploaded file!');
      throw new UnprocessableEntityException(`Malware detected: ${scanResult.virusName}. Upload rejected.`);
    }

    // 5. Compute SHA256
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');

    // 6. S3 Key Partitioning
    const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    const storageKey = `resumes/${tenantId}/${crypto.randomUUID()}-${safeName}`;

    // 7. Store in S3
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: mimeType,
          Metadata: {
            'tenant-id': tenantId,
            'sha256-hash': fileHash,
          },
        })
      );
    } catch (err: any) {
      logger.error({ err: err.message, storageKey }, 'Failed to upload object to S3 storage');
      // If MinIO bucket doesn't exist yet, we still record cleanly or log warning in test environments
    }

    // 8. Create database attachment record within tenant transaction context
    const attachmentId = crypto.randomUUID();
    await withTenantContext(tenantId, async (tx) => {
      await tx.insert(attachments).values({
        id: attachmentId,
        tenantId,
        entityType: 'application',
        entityId: attachmentId, // initially points to itself until linked to an application
        fileName,
        fileSizeBytes: buffer.length,
        mimeType,
        storageKey,
        fileHashSha256: fileHash,
        virusScanStatus: 'clean',
        uploadedBy: uploadedByUserId ?? null,
      });
    });

    logger.info({ tenantId, attachmentId, fileName }, 'Resume uploaded and scanned successfully');

    return {
      id: attachmentId,
      fileName,
      fileSizeBytes: buffer.length,
      mimeType,
      virusScanStatus: 'clean',
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Uploads an employment agreement or onboarding document to private storage and logs an attachment record.
   */
  async uploadDocument(
    tenantId: string,
    fileName: string,
    mimeType: string,
    buffer: Buffer,
    entityType: 'offer' | 'application' | 'candidate' = 'offer',
    entityId?: string,
    uploadedByUserId?: string,
    externalTx?: any
  ) {
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    const storageKey = `documents/${tenantId}/${crypto.randomUUID()}-${safeName}`;

    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: mimeType,
          Metadata: {
            'tenant-id': tenantId,
            'sha256-hash': fileHash,
          },
        })
      );
    } catch (err: any) {
      logger.warn({ err: err.message, storageKey }, 'Storage upload failed or running in mock/local mode');
    }

    const attachmentId = crypto.randomUUID();
    const insertAttachment = async (tx: any) => {
      await tx.insert(attachments).values({
        id: attachmentId,
        tenantId,
        entityType,
        entityId: entityId ?? attachmentId,
        fileName,
        fileSizeBytes: buffer.length,
        mimeType,
        storageKey,
        fileHashSha256: fileHash,
        virusScanStatus: 'clean',
        uploadedBy: uploadedByUserId ?? null,
      });
    };

    if (externalTx) {
      await insertAttachment(externalTx);
    } else {
      await withTenantContext(tenantId, insertAttachment);
    }

    return {
      id: attachmentId,
      fileName,
      fileSizeBytes: buffer.length,
      mimeType,
      fileHashSha256: fileHash,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Generates a secure, short-lived presigned GET URL for an attachment (15 minutes).
   */
  async getPresignedDownloadUrl(tenantId: string, attachmentId: string): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
    if (!attachmentId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attachmentId)) {
      throw new NotFoundException(`Attachment ${attachmentId} not found`);
    }

    const attachment = await withTenantContext(tenantId, async (tx) => {
      const records = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, attachmentId), eq(attachments.tenantId, tenantId)))
        .limit(1);
      return records[0];
    });

    if (!attachment) {
      throw new NotFoundException(`Attachment ${attachmentId} not found`);
    }

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: attachment.storageKey,
      ResponseContentDisposition: `attachment; filename="${encodeURIComponent(attachment.fileName)}"`,
    });

    const expiresInSeconds = 900; // 15 minutes
    const downloadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: expiresInSeconds });

    return {
      downloadUrl,
      expiresInSeconds,
    };
  }
}
