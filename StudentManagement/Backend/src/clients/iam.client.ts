import { env } from '../config/env';

export type IamTeachingStaffRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  department: string | null;
  position: string | null;
  employeeId: string | null;
  source: 'iam';
};

type ApiList<T> = { success?: boolean; data?: T[] };
type ApiItem<T> = { success?: boolean; data?: T };

export type IamOrganizationProfile = {
  organizationId: string;
  organizationCode?: string | null;
  schoolName?: string | null;
  logoUrl?: string | null;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  website?: string | null;
  schoolMotto?: string | null;
  description?: string | null;
};

function baseUrl() {
  return env.IAM_API_URL.replace(/\/$/, '');
}

const LOCAL_HOST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i;

function browserIamOrigin(): string {
  const configured = (env.IAM_PUBLIC_ORIGIN ?? '').replace(/\/$/, '');
  if (configured) return configured;
  if (env.NODE_ENV === 'production') return 'https://shuleplus.rw';
  return baseUrl().replace(/\/api(\/v1)?\/?$/i, '') || 'http://localhost:3001';
}

/** Make IAM-hosted assets usable by the browser, including legacy loopback URLs. */
export function resolveIamAssetUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    if (LOCAL_HOST.test(trimmed) && /:(3001|4001)(\/|$)/.test(trimmed)) {
      return trimmed.replace(LOCAL_HOST, browserIamOrigin());
    }
    return trimmed;
  }
  const origin = browserIamOrigin();
  return trimmed.startsWith('/') ? `${origin}${trimmed}` : `${origin}/${trimmed}`;
}

async function iamGet<T>(path: string) {
  const response = await fetch(`${baseUrl()}${path.startsWith('/') ? path : `/${path}`}`, {
    headers: {
      'Content-Type': 'application/json',
      'x-service-key': env.SERVICE_API_KEY,
      'x-source-service': 'student-management',
    },
  });
  if (!response.ok) {
    return null;
  }
  return (await response.json()) as T;
}

/** Users & Access teaching roster from Authentication (internal API). */
export async function fetchIamTeachingStaff(
  organizationId: string,
  search?: string
): Promise<IamTeachingStaffRow[]> {
  const qs = new URLSearchParams();
  if (search?.trim()) qs.set('search', search.trim());
  const suffix = qs.toString() ? `?${qs}` : '';
  const body = await iamGet<ApiList<IamTeachingStaffRow>>(
    `/internal/organizations/${encodeURIComponent(organizationId)}/teaching-staff${suffix}`
  );
  return Array.isArray(body?.data) ? body.data : [];
}

/** Full school/organization profile from Authentication (internal API). */
export async function fetchIamOrganizationProfile(
  organizationId: string
): Promise<IamOrganizationProfile | null> {
  const body = await iamGet<ApiItem<IamOrganizationProfile>>(
    `/internal/organizations/${encodeURIComponent(organizationId)}/profile`
  );
  return body?.data ?? null;
}
