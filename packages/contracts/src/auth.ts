import { z } from 'zod';

export const RegisterUserSchema = z.object({
  email: z.string().email().transform((val) => val.toLowerCase().trim()),
  password: z.string().min(10, 'Password must be at least 10 characters long'),
  fullName: z.string().min(2).max(255).trim(),
  tenantName: z.string().min(2).max(255).trim().optional(),
  tenantSlug: z
    .string()
    .min(2)
    .max(63)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase alphanumeric characters and hyphens')
    .optional(),
});

export type RegisterUserDto = z.infer<typeof RegisterUserSchema>;

export const LoginSchema = z.object({
  email: z.string().email().transform((val) => val.toLowerCase().trim()),
  password: z.string().min(1),
  totpCode: z.string().length(6).regex(/^\d{6}$/).optional(),
});

export type LoginDto = z.infer<typeof LoginSchema>;

export const SelectTenantSchema = z.object({
  tenantId: z.string().uuid(),
});

export type SelectTenantDto = z.infer<typeof SelectTenantSchema>;

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshTokenDto = z.infer<typeof RefreshTokenSchema>;

export const TotpVerifySchema = z.object({
  totpCode: z.string().length(6).regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

export type TotpVerifyDto = z.infer<typeof TotpVerifySchema>;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface UserMembershipInfo {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  role: string;
  permissions: string[];
}

export interface AuthSessionResponse {
  user: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
    mfaEnabled: boolean;
    isPlatformSuperAdmin: boolean;
  };
  activeTenant?: UserMembershipInfo;
  availableTenants?: UserMembershipInfo[];
  tokens?: AuthTokens;
  mfaRequired?: boolean;
}
