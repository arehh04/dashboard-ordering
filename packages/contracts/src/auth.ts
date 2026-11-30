import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface LoginResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: { id: string; email: string; role: 'manager' | 'viewer'; tenantId: string };
}
