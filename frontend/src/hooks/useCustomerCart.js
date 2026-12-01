import { useEffect, useRef, useState } from "react";
import {
  addCartItem,
  applyCartPromo,
  deleteCartItem,
  getCart,
  updateCartItem,
} from "../api/cart";

const PROMO_KEY = "pawsstore-cart-promo:";
const PROMO_RETRY = "Could not refresh your discount. Apply the promo code again.";

function storedPromo(userId) {
  try {
    return sessionStorage.getItem(`${PROMO_KEY}${userId}`);
  } catch {
    return null;
  }
}

function savePromo(userId, code) {
  try {
    const key = `${PROMO_KEY}${userId}`;
    if (code) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
  } catch {
    // The current tab can still use the promo in memory.
  }
}

async function cartWithPromo(cart, code, options) {
  const summary = { cart, code, promo: null, promoNotice: "" };
  if (!code || cart.items.length === 0) return summary;

  try {
    const promo = await applyCartPromo(options, code);
    if (promo.subtotal === cart.subtotal) return { ...summary, promo };
    return { ...summary, promoNotice: PROMO_RETRY };
  } catch (error) {
    if (error.status === 401) throw error;
    if (error.status === 404) {
      return { ...summary, code: null, promoNotice: "This promo code is no longer active." };
    }
    return { ...summary, promoNotice: PROMO_RETRY };
  }
}

function mutationError(error, isPromo) {
  if (error.status === 401) return "Your session expired. Log in again.";
  if (error.status === 403) return "The cart is available to customer accounts.";
  if (error.status === 409) return "There is not enough stock for this quantity.";
  if (error.status === 404) {
    return isPromo ? "Invalid or inactive promo code." : "This product or cart item is no longer available.";
  }
  return isPromo ? "Could not apply the promo code. Try again." : "Could not update your cart. Try again.";
}

export function useCustomerCart(customer, token, invalidateSession) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [pendingCustomer, setPendingCustomer] = useState(null);
  const request = useRef(null);
  const current = result?.customer === customer && result?.attempt === attempt ? result : null;

  useEffect(() => {
    if (!customer) return;

    const controller = new AbortController();
    const options = { token, signal: controller.signal };
    const scope = { customer, options, busy: false };
    request.current = scope;
    getCart(options)
      .then((cart) => cartWithPromo(cart, storedPromo(customer.id), options))
      .then((summary) => {
        if (options.signal.aborted) return;
        savePromo(customer.id, summary.code);
        setResult({ customer, attempt, summary });
      })
      .catch((error) => {
        if (options.signal.aborted) return;
        if (error.status === 401) invalidateSession(token);
        else setResult({ customer, attempt, error });
      });

    return () => controller.abort();
  }, [customer, token, invalidateSession, attempt]);

  async function run(action, isPromo = false) {
    const scope = request.current;
    if (!customer || scope?.customer !== customer || scope.options.signal.aborted) return null;
    if (!current?.summary || scope.busy) {
      return { ok: false, message: "Wait for your cart to finish loading." };
    }

    const { options } = scope;
    const { signal } = options;
    const { summary } = current;
    scope.busy = true;
    setPendingCustomer(customer);

    function publish(next) {
      if (signal.aborted) return;
      savePromo(customer.id, next.code);
      setResult({ customer, attempt, summary: next });
    }

    try {
      const next = await action(options, summary);
      publish(next);
      return signal.aborted ? null : { ok: true };
    } catch (error) {
      if (signal.aborted) return null;
      if (error.status === 401) invalidateSession(token);
      // A failed response can follow a committed write. Refresh before retrying.
      const shouldRefresh = !error.status || error.status >= 500 || [404, 409].includes(error.status);
      if (!isPromo && shouldRefresh) {
        try {
          const cart = await getCart(options);
          publish(await cartWithPromo(cart, summary.code, options));
        } catch (refreshError) {
          if (!signal.aborted) {
            if (refreshError.status === 401) invalidateSession(token);
            else setResult({ customer, attempt, error: refreshError });
          }
        }
      }
      return signal.aborted ? null : { ok: false, message: mutationError(error, isPromo) };
    } finally {
      scope.busy = false;
      if (!signal.aborted) setPendingCustomer(null);
    }
  }

  function changeQuantity(itemId, quantity) {
    return run(async (options, summary) => {
      if (quantity <= 0) {
        await deleteCartItem(options, itemId);
        return cartWithPromo(await getCart(options), summary.code, options);
      }
      const cart = await updateCartItem(options, itemId, quantity);
      return cartWithPromo(cart, summary.code, options);
    });
  }

  return {
    items: current?.summary?.cart.items ?? [],
    subtotal: current?.summary?.cart.subtotal ?? "0.00",
    promo: current?.summary?.promo ?? null,
    promoNotice: current?.summary?.promoNotice ?? "",
    cartLoading: Boolean(customer && !current),
    cartLoadFailed: Boolean(current?.error),
    cartBusy: Boolean(customer && pendingCustomer === customer),
    retryCartLoad: () => setAttempt((value) => value + 1),
    addItem: (product, quantity) => run(async (options, summary) => {
      const cart = await addCartItem(options, product.id, quantity);
      return cartWithPromo(cart, summary.code, options);
    }),
    changeQuantity,
    applyPromo: (code) => run(async (options, summary) => {
      const promo = await applyCartPromo(options, code);
      if (promo.subtotal === summary.cart.subtotal) {
        return { ...summary, code: promo.code, promo, promoNotice: "" };
      }
      const cart = await getCart(options);
      return cartWithPromo(cart, promo.code, options);
    }, true),
  };
}
