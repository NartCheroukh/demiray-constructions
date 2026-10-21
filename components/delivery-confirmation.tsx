'use client';

import { useEffect, useRef } from 'react';

const PRODUCING_MS = 10_000;
const LOADING_CART_MS = 1_500;
const LOADING_VAN_MS = 1_500;
const DRIVING_MS = 6_000;
const UNLOADING_MS = 4_000;
const RESET_MS = 5_000;
const CYCLE_MS = PRODUCING_MS + LOADING_CART_MS + LOADING_VAN_MS + DRIVING_MS + UNLOADING_MS + RESET_MS;
const MAX_DELTA_MS = 50;
const BOX_TRAVEL_MS = 2_150;
const BOX_STAGGER_MS = 1_800;
const TRANSFER_STAGGER_MS = 150;
const TRANSFER_TRAVEL_MS = 620;
const CONFIRM_POP_MS = 350;
const CONFIRM_HOLD_MS = 1_200;
const CONFIRM_FADE_MS = 300;
const CONFIRM_START_MS = PRODUCING_MS + LOADING_CART_MS + LOADING_VAN_MS + DRIVING_MS - 400 + 1_700;
const RESET_FADE_OUT_MS = 4_200;
const RESET_FADE_IN_MS = 4_600;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOutCubic = (value: number) => 1 - (1 - value) ** 3;
const easeOutQuad = (value: number) => 1 - (1 - value) ** 2;
const easeInOutCubic = (value: number) =>
  value < 0.5 ? 4 * value ** 3 : 1 - ((-2 * value + 2) ** 3) / 2;
const easeInOutQuad = (value: number) =>
  value < 0.5 ? 2 * value * value : 1 - ((-2 * value + 2) ** 2) / 2;
const setTransform = (element: SVGElement, value: string) => {
  element.style.transform = value;
};

function getStartX(element: SVGElement): number {
  const value = element.parentElement?.getAttribute('transform')?.match(/translate\(\s*([-.\d]+)/);
  return value ? Number(value[1]) : 0;
}

function getStartY(element: SVGElement): number {
  const value = element.parentElement?.getAttribute('transform')?.match(/translate\(\s*[-.\d]+\s+([-.\d]+)/);
  return value ? Number(value[1]) : 0;
}

function getAttributeNumber(element: SVGElement | undefined, name: string): number {
  return Number.parseFloat(element?.getAttribute(name) ?? '0');
}

export default function DeliveryConfirmation() {
  const groupRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const confirmation = groupRef.current;
    const scene = confirmation?.ownerSVGElement;
    if (!scene) return;

    const query = <T extends SVGElement>(selector: string) =>
      Array.from(scene.querySelectorAll<T>(selector));
    const products = query<SVGGElement>('.delivery-product').map((element) => ({
      element,
      startX: getStartX(element),
      startY: getStartY(element),
    }));
    const cart = scene.querySelector<SVGGElement>('.delivery-cart');
    const cartLoad = scene.querySelector<SVGGElement>('.delivery-cart-load');
    const cartBoxes = query<SVGRectElement>('.delivery-cart-load rect');
    const cartTransfers = query<SVGGElement>('.delivery-cart-transfer');
    const van = scene.querySelector<SVGGElement>('.delivery-van');
    const vanBody = scene.querySelector<SVGGElement>('.delivery-van-body');
    const cargoGroup = scene.querySelector<SVGGElement>('.delivery-van-cargo');
    const vanCargo = query<SVGRectElement>('.delivery-van-cargo rect');
    const wheels = query<SVGGElement>('.delivery-wheel');
    const depotTransfers = query<SVGGElement>('.delivery-depot-transfer');
    const depot = scene.querySelector<SVGGElement>('.delivery-depot-stock');
    const depotStock = query<SVGRectElement>('.delivery-depot-stock rect');
    const cartOriginX = cart ? getStartX(cart) : 0;
    const cartOriginY = cart ? getStartY(cart) : 0;
    const vanOriginX = van ? getStartX(van) : 0;
    const vanOriginY = van ? getStartY(van) : 0;
    const cartTransferPaths = cartTransfers.map((element, index) => {
      const box = vanCargo[index];
      const startX = getStartX(element);
      const startY = getStartY(element);
      return {
        startX,
        startY,
        targetX: vanOriginX + getAttributeNumber(box, 'x') - startX,
        targetY: vanOriginY + getAttributeNumber(box, 'y') - startY,
      };
    });
    const depotTransferPaths = depotTransfers.map((element, index) => {
      const cargo = vanCargo[index];
      const stock = depotStock[index];
      const startX = getStartX(element);
      const startY = getStartY(element);
      return {
        startX: vanOriginX + 360 + getAttributeNumber(cargo, 'x') - startX,
        startY: vanOriginY + getAttributeNumber(cargo, 'y') - startY,
        targetX: getAttributeNumber(stock, 'x') - startX,
        targetY: getAttributeNumber(stock, 'y') - startY,
      };
    });
    const shutter = scene.querySelector<SVGGElement>('.delivery-shutter');
    const road = scene.querySelector<SVGPathElement>('.delivery-road-marking');
    const smoke = query<SVGGElement>('.delivery-smoke');
    const factoryWindows = query<SVGGElement>('.delivery-windows');
    const factoryGroups = query<SVGGElement>('.delivery-factory');
    const confirmationCheck = scene.querySelector<SVGPathElement>('.delivery-confirm-check');
    const smile = scene.querySelector<SVGGElement>('.delivery-confirm-smile');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    scene.classList.add('is-frame-driven');
    const moving = [
      ...products.map(({ element }) => element),
      ...(cart ? [cart] : []),
      ...(cartLoad ? [cartLoad] : []),
      ...cartBoxes,
      ...cartTransfers,
      ...(van ? [van] : []),
      ...(vanBody ? [vanBody] : []),
      ...(cargoGroup ? [cargoGroup] : []),
      ...vanCargo,
      ...wheels,
      ...depotTransfers,
      ...(depot ? [depot] : []),
      ...depotStock,
      ...(shutter ? [shutter] : []),
      ...(road ? [road] : []),
      ...smoke,
      ...factoryWindows,
      ...factoryGroups,
      confirmation,
      ...(confirmationCheck ? [confirmationCheck] : []),
      ...(smile ? [smile] : []),
    ];
    moving.forEach((element) => {
      element.style.willChange = 'transform, opacity';
    });

    if (reducedMotion) {
      products.forEach(({ element }) => { element.style.opacity = '0'; });
      if (cartLoad) cartLoad.style.opacity = '1';
      cartBoxes.forEach((element) => { element.style.opacity = '1'; });
      if (cargoGroup) cargoGroup.style.opacity = '1';
      vanCargo.forEach((element) => { element.style.opacity = '0'; });
      if (depot) depot.style.opacity = '1';
      depotStock.forEach((element) => { element.style.opacity = '0'; });
      smoke.forEach((element) => { element.style.opacity = '.2'; });
      factoryWindows.forEach((element) => { element.style.opacity = '1'; });
      if (confirmation) confirmation.style.opacity = '0';
      return () => {
        scene.classList.remove('is-frame-driven');
        moving.forEach((element) => { element.style.willChange = ''; });
      };
    }

    let frame = 0;
    let previousTime = performance.now();
    let elapsed = 0;
    let wheelRotation = 0;
    let roadOffset = 0;
    let previousVanX = 0;
    let lastCycle = 0;

    const render = (now: number) => {
      const delta = Math.min(MAX_DELTA_MS, Math.max(0, now - previousTime));
      previousTime = now;
      elapsed += delta;
      const cycle = Math.floor(elapsed / CYCLE_MS);
      const time = elapsed % CYCLE_MS;
      const resetStart = CYCLE_MS - RESET_MS;
      const driveStart = PRODUCING_MS + LOADING_CART_MS + LOADING_VAN_MS - 200;
      const driveEnd = driveStart + DRIVING_MS;
      const unloadStart = driveEnd - 200;
      const resetFadeStart = resetStart + RESET_MS - 800;

      if (cycle !== lastCycle) {
        wheelRotation = 0;
        roadOffset = 0;
        lastCycle = cycle;
      }

      let vanX = 0;
      if (time >= driveStart && time < driveEnd) {
        const driveTime = time - driveStart;
        const accelerateMs = 1_125;
        const cruiseEnd = 4_500;
        if (driveTime < accelerateMs) {
          vanX = 43.2 * easeInOutQuad(driveTime / accelerateMs);
        } else if (driveTime < cruiseEnd) {
          vanX = 43.2 + ((driveTime - accelerateMs) / (cruiseEnd - accelerateMs)) * 259.2;
        } else {
          vanX = 302.4 + 57.6 * easeOutQuad((driveTime - cruiseEnd) / (DRIVING_MS - cruiseEnd));
        }
      } else if (time >= driveEnd && time < resetFadeStart + RESET_FADE_OUT_MS) {
        vanX = 360;
      }

      const resetOut = clamp01((time - (resetFadeStart + RESET_FADE_OUT_MS)) / (RESET_FADE_IN_MS - RESET_FADE_OUT_MS));
      const resetFadeOut = time >= resetFadeStart + RESET_FADE_OUT_MS
        ? 0
        : time >= resetFadeStart ? 1 - clamp01((time - resetFadeStart) / RESET_FADE_OUT_MS) : 1;
      const vanOpacity = time >= resetFadeStart + RESET_FADE_OUT_MS
        ? resetOut
        : resetFadeOut;
      if (van && time >= resetFadeStart + RESET_FADE_OUT_MS) vanX = 0;
      if (van) {
        setTransform(van, `translate3d(${vanX}px, 0, 0)`);
        van.style.opacity = String(vanOpacity);
      }

      const distance = vanX - previousVanX;
      if (distance > 0) {
        wheelRotation += distance / 5;
        roadOffset = (roadOffset + distance) % 12;
      }
      if (time >= resetFadeStart + RESET_FADE_OUT_MS) {
        wheelRotation = 0;
        roadOffset = 0;
      }
      previousVanX = vanX;
      wheels.forEach((wheel) => setTransform(wheel, `rotate(${wheelRotation}rad)`));
      if (road) setTransform(road, `translate3d(${-roadOffset}px, 0, 0)`);

      products.forEach(({ element, startX, startY }, index) => {
        const start = index * BOX_STAGGER_MS;
        const progress = clamp01((time - start) / BOX_TRAVEL_MS);
        const active = time >= start && time < start + BOX_TRAVEL_MS;
        const cartBox = cartBoxes[index];
        const targetX = cartOriginX + getAttributeNumber(cartBox, 'x') + getAttributeNumber(cartBox, 'width') / 2;
        const targetY = cartOriginY + getAttributeNumber(cartBox, 'y') + getAttributeNumber(cartBox, 'height') / 2;
        const x = (targetX - (startX + 4)) * easeInOutCubic(progress);
        const y = (targetY - (startY + 3.5)) * progress - 15 * Math.sin(Math.PI * progress);
        setTransform(element, `translate3d(${x}px, ${y}px, 0)`);
        element.style.opacity = active ? String(Math.min(1, progress / 0.12, (1 - progress) / 0.12)) : '0';
      });

      cartBoxes.forEach((box, index) => {
        const arrived = time >= index * BOX_STAGGER_MS + BOX_TRAVEL_MS;
        const transferAt = PRODUCING_MS + LOADING_CART_MS + index * TRANSFER_STAGGER_MS;
        const transfer = clamp01((time - transferAt) / TRANSFER_TRAVEL_MS);
        const boxFade = clamp01((transferAt + TRANSFER_TRAVEL_MS + 100 - time) / 100);
        box.style.opacity = arrived && time >= transferAt ? String(boxFade) : arrived ? '1' : '0';
        setTransform(box, `translate3d(0, ${arrived ? 0 : 3}px, 0) scale(${arrived ? 1 : 0.8})`);
        const cartTransfer = cartTransfers[index];
        const path = cartTransferPaths[index];
        if (cartTransfer) {
          const curve = Math.sin(Math.PI * transfer);
          const x = path ? path.targetX * easeInOutCubic(transfer) : 0;
          const y = path ? path.targetY * transfer - 16 * curve : 0;
          setTransform(cartTransfer, `translate3d(${x}px, ${y}px, 0)`);
          cartTransfer.style.opacity = time >= transferAt
            ? String(clamp01((transferAt + TRANSFER_TRAVEL_MS + 100 - time) / 100))
            : '0';
        }
      });
      if (cartLoad) cartLoad.style.opacity = '1';

      if (cart) {
        const bounce = time >= PRODUCING_MS && time < PRODUCING_MS + 260
          ? Math.sin(((time - PRODUCING_MS) / 260) * Math.PI * 2) * -1.2
          : 0;
        setTransform(cart, `translate3d(0, ${bounce}px, 0) rotate(${bounce * 0.25}deg)`);
      }
      if (vanBody) {
        let suspension = 0;
        const driveTime = time - driveStart;
        if (driveTime >= 0 && driveTime < 1_125) {
          suspension = Math.sin((driveTime / 1_125) * Math.PI * 3) * (1 - driveTime / 1_125) * 0.8;
        } else if (driveTime >= 4_500 && driveTime < DRIVING_MS) {
          const stopProgress = (driveTime - 4_500) / (DRIVING_MS - 4_500);
          suspension = Math.sin(stopProgress * Math.PI * 3) * (1 - stopProgress) * 0.8;
        }
        setTransform(vanBody, `translate3d(0, ${suspension}px, 0)`);
      }

      vanCargo.forEach((box, index) => {
        const arrivedAt = PRODUCING_MS + LOADING_CART_MS + index * TRANSFER_STAGGER_MS + TRANSFER_TRAVEL_MS;
        box.style.opacity = time >= arrivedAt && time < resetStart + RESET_FADE_OUT_MS ? '1' : '0';
      });
      if (cargoGroup) cargoGroup.style.opacity = '1';

      const unloadingElapsed = time - unloadStart;
      depotTransfers.forEach((box, index) => {
        const start = unloadStart + 250 + index * TRANSFER_STAGGER_MS;
        const progress = clamp01((time - start) / TRANSFER_TRAVEL_MS);
        const curve = Math.sin(Math.PI * progress);
        const path = depotTransferPaths[index];
        const x = path ? path.startX + (path.targetX - path.startX) * easeInOutCubic(progress) : 0;
        const y = path ? path.startY + (path.targetY - path.startY) * progress - 14 * curve : 0;
        setTransform(box, `translate3d(${x}px, ${y}px, 0)`);
        box.style.opacity = time >= start
          ? String(clamp01((start + TRANSFER_TRAVEL_MS + 100 - time) / 100))
          : '0';
        if (depotStock[index]) {
          const stockFadeIn = clamp01((time - start - TRANSFER_TRAVEL_MS) / 100);
          depotStock[index].style.opacity = time >= resetFadeStart + RESET_FADE_OUT_MS
            ? '0'
            : time >= start + TRANSFER_TRAVEL_MS ? String(stockFadeIn) : '0';
        }
      });
      if (depot) depot.style.opacity = '1';

      if (shutter) {
        shutter.style.transformOrigin = 'center bottom';
        const opening = easeOutCubic(clamp01(unloadingElapsed / 500));
        const closing = easeInOutCubic(clamp01((unloadingElapsed - 3_100) / 550));
        const shutterScale = unloadingElapsed < 0 ? 1 : unloadingElapsed < 3_100 ? 1 - opening * 0.95 : 0.05 + closing * 0.95;
        setTransform(shutter, `scaleY(${shutterScale})`);
      }

      const confirmElapsed = time - CONFIRM_START_MS;
      let confirmOpacity = 0;
      let confirmScale = 0;
      if (confirmElapsed >= 0 && confirmElapsed < CONFIRM_POP_MS) {
        const progress = clamp01(confirmElapsed / CONFIRM_POP_MS);
        confirmOpacity = progress;
        confirmScale = progress < 0.78
          ? 1.15 * easeOutCubic(progress / 0.78)
          : 1.15 - 0.15 * easeOutCubic((progress - 0.78) / 0.22);
      } else if (confirmElapsed >= CONFIRM_POP_MS && confirmElapsed < CONFIRM_POP_MS + CONFIRM_HOLD_MS) {
        confirmOpacity = 1;
        confirmScale = 1;
      } else if (confirmElapsed < CONFIRM_POP_MS + CONFIRM_HOLD_MS + CONFIRM_FADE_MS && confirmElapsed >= 0) {
        const progress = (confirmElapsed - CONFIRM_POP_MS - CONFIRM_HOLD_MS) / CONFIRM_FADE_MS;
        confirmOpacity = 1 - easeOutCubic(progress);
        confirmScale = 1;
      }
      if (confirmation) {
        confirmation.style.opacity = String(confirmOpacity);
        setTransform(confirmation, `scale(${confirmScale})`);
      }
      if (confirmationCheck) {
        const draw = clamp01(confirmElapsed / CONFIRM_POP_MS);
        confirmationCheck.style.strokeDashoffset = String(24 * (1 - easeOutCubic(draw)));
      }
      if (smile) {
        const bouncePhase = confirmElapsed / 350;
        const bounce = confirmElapsed >= 0 && confirmElapsed < 350
          ? -1.8 * Math.max(0, Math.sin(bouncePhase * Math.PI * 4))
          : 0;
        setTransform(smile, `translate3d(0, ${bounce}px, 0)`);
      }

      factoryWindows.forEach((element, index) => {
        element.style.opacity = String(0.7 + 0.3 * (0.5 + 0.5 * Math.sin(elapsed / 1_200 + index * 1.4)));
      });
      factoryGroups.forEach((element, index) => {
        element.style.opacity = String(0.92 + 0.08 * (0.5 + 0.5 * Math.sin(elapsed / 1_800 + index)));
      });
      smoke.forEach((element, index) => {
        const duration = 2_800;
        const smokeTime = (elapsed + index * 730) % duration;
        const progress = smokeTime / duration;
        const rise = 17 * easeOutCubic(progress);
        const drift = Math.sin(elapsed / 470 + index * 2) * 2.2 + index * 0.4;
        const fade = progress < 0.15 ? progress / 0.15 : 1 - easeInOutQuad((progress - 0.15) / 0.85);
        setTransform(element, `translate3d(${drift}px, ${-rise}px, 0) scale(${0.75 + progress * 0.55})`);
        element.style.opacity = String(Math.max(0, fade * 0.28));
      });

      frame = requestAnimationFrame(render);
    };

    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      scene.classList.remove('is-frame-driven');
      moving.forEach((element) => {
        element.style.willChange = '';
        element.style.transform = '';
        element.style.opacity = '';
        element.style.strokeDashoffset = '';
        element.style.transformOrigin = '';
      });
    };
  }, []);

  return (
    <g transform="translate(920 54)" fill="none" stroke="#d4b05a" strokeWidth="1.5">
      <g ref={groupRef} className="delivery-confirmation" opacity="0" transform="scale(0)">
        <g transform="translate(-23)">
          <circle r="19" />
          <path
            className="delivery-confirm-check"
            d="m-8 0 5.5 6.5L9-7"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="28"
            strokeDashoffset="28"
          />
        </g>
        <g transform="translate(23)">
          <g className="delivery-confirm-smile">
            <circle r="19" />
            <circle cx="-6" cy="-5" r="1.8" fill="#d4b05a" stroke="none" />
            <circle cx="6" cy="-5" r="1.8" fill="#d4b05a" stroke="none" />
            <path d="M-7 3q7 9 14 0" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
  );
}
