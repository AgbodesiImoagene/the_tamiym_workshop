import { z } from 'zod';
import { apiClient } from './api';

/**
 * TTW-350: "My account" of the signed-in admin. The checks below only help the admin; the API
 * stays the authority (`UpdateProfileDto`, `ChangePasswordDto`).
 */

export interface MyProfile {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
}

export const PHONE_MESSAGE = 'Enter the phone with its country code, for example +2348012345678.';
export const PASSWORD_RULE_MESSAGE =
  'Use at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.';

/** International format: "+", then 7 to 15 digits, no spaces. An empty phone means "none". */
const PHONE_SHAPE = /^\+[1-9]\d{6,14}$/;

export const profileFormSchema = z.object({
  firstName: z.string().trim().min(1, { message: 'Enter a first name.' }),
  lastName: z.string().trim().min(1, { message: 'Enter a last name.' }),
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || PHONE_SHAPE.test(value), { message: PHONE_MESSAGE }),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;

/** Same rule as the API: 8+ characters with upper, lower, number and symbol. */
function isStrongPassword(value: string): boolean {
  return (
    value.length >= 8 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /\d/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  );
}

export const passwordFormSchema = z
  .object({
    currentPassword: z.string().min(1, { message: 'Enter your current password.' }),
    newPassword: z.string().refine(isStrongPassword, { message: PASSWORD_RULE_MESSAGE }),
    confirmPassword: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.newPassword !== values.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The two passwords must match.',
      });
    }
    if (values.newPassword && values.newPassword === values.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Choose a password different from the current one.',
      });
    }
  });

export type PasswordFormValues = z.infer<typeof passwordFormSchema>;

/** An empty phone is left out of the request: the API refuses an empty string. */
export function toProfilePayload(values: ProfileFormValues) {
  return {
    firstName: values.firstName,
    lastName: values.lastName,
    ...(values.phone ? { phone: values.phone } : {}),
  };
}

export function getMyProfile() {
  return apiClient.get<MyProfile>('/users/profile');
}

export function updateMyProfile(input: { firstName?: string; lastName?: string; phone?: string }) {
  return apiClient.put<MyProfile>('/users/profile', input);
}

export function changeMyPassword(input: { currentPassword: string; newPassword: string }) {
  return apiClient.post<{ message: string }>('/auth/change-password', input);
}
