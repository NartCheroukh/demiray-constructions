import { prisma } from '@/lib/prisma';

export type ContactDefaults = {
  firstName?: string; lastName?: string; phone?: string; company?: string; email?: string;
};

export async function customerDefaults(userId?: string | null, delivery = false): Promise<ContactDefaults & { address?: string }> {
  if (!userId) return {};
  const profile = await prisma.user.findFirst({
    where: { id: userId, role: 'CUSTOMER', isActive: true },
    select: { name: true, firstName: true, lastName: true, phone: true, companyName: true, email: true },
  }).catch(() => null);
  if (!profile) return {};
  const [first, ...rest] = (profile.name ?? '').trim().split(/\s+/);
  const address = delivery ? await prisma.address.findFirst({
    where: { userId, isDefault: true },
    select: { addressLine1: true, addressLine2: true, neighborhood: true, district: true, city: true, postalCode: true, country: true },
  }).catch(() => null) : null;
  return {
    firstName: profile.firstName || first, lastName: profile.lastName || rest.join(' '),
    email: profile.email ?? undefined, phone: profile.phone ?? undefined, company: profile.companyName ?? undefined,
    address: address ? [address.addressLine1, address.addressLine2, address.neighborhood, address.district, address.city, address.postalCode, address.country].filter(Boolean).join(', ') : undefined,
  };
}
