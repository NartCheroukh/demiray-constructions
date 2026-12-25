import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const cartCookieName = 'demiray_cart';

async function cartSessionId(createGuestSession: boolean) {
  const cookieStore = await cookies();
  let sessionId: string | null = cookieStore.get(cartCookieName)?.value ?? null;
  if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    sessionId = null;
    if (createGuestSession) {
      sessionId = randomUUID();
      cookieStore.set(cartCookieName, sessionId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30 });
    }
  }
  return sessionId;
}

// Read only the sum. A signed-in visitor's pending guest cart will merge on
// the cart page, so include it here without writing cookies or moving items.
export async function getCartQuantity(userId: string | null) {
  const sessionId = await cartSessionId(false);
  if (!sessionId && !userId) return 0;
  const result = await prisma.cartItem.aggregate({
    where: { cart: { OR: [
      ...(userId ? [{ userId }] : []),
      ...(sessionId ? [{ sessionId, userId: null }] : []),
    ] } },
    _sum: { quantity: true },
  });
  return result._sum.quantity ?? 0;
}

export async function getCartScope(createGuestSession = true) {
  const sessionId = await cartSessionId(createGuestSession);
  const session = await getServerSession(authOptions);
  return { sessionId, userId: session?.user?.role === 'CUSTOMER' ? session.user.id : null };
}

export async function getCartForCurrentVisitor() {
  const scope = await getCartScope(false);
  if (scope.userId) {
    const [userCart, guestCart] = await Promise.all([
      prisma.cart.findFirst({ where: { userId: scope.userId }, select: { id: true } }),
      scope.sessionId ? prisma.cart.findFirst({ where: { sessionId: scope.sessionId, userId: null }, include: { items: true } }) : Promise.resolve(null),
    ]);
    if (!userCart && guestCart) {
      await prisma.cart.update({ where: { id: guestCart.id }, data: { userId: scope.userId, sessionId: null } });
    } else if (userCart && guestCart && guestCart.id !== userCart.id) {
      await prisma.$transaction(async (transaction) => {
        for (const guestItem of guestCart.items) {
          const existing = await transaction.cartItem.findFirst({ where: { cartId: userCart.id, productId: guestItem.productId, variantId: guestItem.variantId, unitSnapshot: guestItem.unitSnapshot } });
          if (existing) await transaction.cartItem.update({ where: { id: existing.id }, data: { quantity: existing.quantity + guestItem.quantity } });
          else await transaction.cartItem.create({ data: { cartId: userCart.id, productId: guestItem.productId, variantId: guestItem.variantId, quantity: guestItem.quantity, unitSnapshot: guestItem.unitSnapshot } });
        }
        await transaction.cart.delete({ where: { id: guestCart.id } });
      });
    }
  }
  if (!scope.userId && !scope.sessionId) {
    const session = await getServerSession(authOptions);
    return { cart: null, isCustomer: session?.user?.role === 'CUSTOMER' };
  }
  const where = scope.userId ? { userId: scope.userId } : { sessionId: scope.sessionId, userId: null };
  const [cart, session] = await Promise.all([
    prisma.cart.findFirst({ where, include: { items: { orderBy: { id: 'asc' }, include: { product: { include: { brand: true, images: true, _count: { select: { variants: { where: { isActive: true } } } } } }, variant: true } } } }),
    getServerSession(authOptions),
  ]);
  return { cart, isCustomer: session?.user?.role === 'CUSTOMER' };
}

export async function getOrCreateCart() {
  const scope = await getCartScope();
  const where = scope.userId ? { userId: scope.userId } : { sessionId: scope.sessionId, userId: null };
  const existing = await prisma.cart.findFirst({ where, select: { id: true } });
  if (existing) return existing;
  return prisma.cart.create({ data: { userId: scope.userId, sessionId: scope.userId ? null : scope.sessionId }, select: { id: true } });
}
