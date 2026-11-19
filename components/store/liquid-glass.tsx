import { createElement, type ComponentPropsWithoutRef, type ElementType, type ReactNode } from 'react';

type LiquidGlassProps<T extends ElementType> = {
  as?: T;
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'className' | 'children'>;

export default function LiquidGlass<T extends ElementType = 'div'>({
  as,
  className = '',
  children,
  ...props
}: LiquidGlassProps<T>) {
  return createElement(as ?? 'div', {
    ...props,
    className: `liquid-glass ${className}`.trim(),
  }, children);
}
