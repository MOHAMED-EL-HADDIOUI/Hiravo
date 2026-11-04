import { z } from 'zod';

export const ALLOWED_RESUME_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // docx
  'application/msword', // doc
] as const;

export const MAX_RESUME_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export const VIRUS_SCAN_STATUSES = ['clean', 'infected', 'quarantined', 'pending'] as const;
export type VirusScanStatus = (typeof VIRUS_SCAN_STATUSES)[number];

export const RequestResumeUploadSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileSizeBytes: z.number().int().positive().max(MAX_RESUME_FILE_SIZE, 'File size must not exceed 10MB'),
  mimeType: z.enum(ALLOWED_RESUME_MIME_TYPES, {
    errorMap: () => ({ message: 'Only PDF, DOCX, and DOC formats are supported' }),
  }),
});
export type RequestResumeUploadDto = z.infer<typeof RequestResumeUploadSchema>;

export const AttachmentResponseSchema = z.object({
  id: z.string().uuid(),
  fileName: z.string(),
  fileSizeBytes: z.number(),
  mimeType: z.string(),
  virusScanStatus: z.enum(VIRUS_SCAN_STATUSES),
  createdAt: z.string(),
});
export type AttachmentResponseDto = z.infer<typeof AttachmentResponseSchema>;
