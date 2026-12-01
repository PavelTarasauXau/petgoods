import { useEffect, useState } from "react";
import { PRODUCTS_PATH } from "../api/catalog";
import { requestJson } from "../api/client";

const STORAGE_KEY = "pawsstore-cart-v1";

function loadLines() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(data)) return [];

    const quantities = new Map();
    for (const line of data) {
      const productId = Number(line?.productId);
      const quantity = Math.floor(Number(line?.quantity));
      if (!Number.isInteger(productId) || productId < 1 || productId > 2_147_483_647) continue;
      if (!Number.isSafeInteger(quantity) || quantity <= 0) continue;
      quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
    }
    return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
  } catch {
    return [];
  }
}

export function useGuestCart(enabled) {
  const [storedLines] = useState(loadLines);
  const [lines, setLines] = useState(storedLines);
  const [products, setProducts] = useState(() => new Map());
  const [attempt, setAttempt] = useState(0);
  const [loadResult, setLoadResult] = useState(null);

  useEffect(() => {
    if (!enabled || !storedLines.length) return;

    const controller = new AbortController();
    const { signal } = controller;
    Promise.all(storedLines.map(async ({ productId }) => {
      try {
        return await requestJson(`${PRODUCTS_PATH}/${productId}`, { signal });
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    })).then((loaded) => {
      if (signal.aborted) return;
      setProducts((previous) => new Map([
        ...loaded.filter(Boolean).map((product) => [product.id, product]),
        ...previous,
      ]));
      setLoadResult({ attempt, error: false });
    }).catch(() => {
      if (!signal.aborted) setLoadResult({ attempt, error: true });
    });

    return () => controller.abort();
  }, [enabled, storedLines, attempt]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // The current tab still keeps the draft if storage is unavailable.
    }
  }, [lines]);

  function addItem(product, quantity) {
    setProducts((previous) => new Map(previous).set(product.id, product));
    setLines((previous) => {
      const existing = previous.find((line) => line.productId === product.id);
      if (!existing) return [...previous, { productId: product.id, quantity }];
      return previous.map((line) => line === existing
        ? { ...line, quantity: line.quantity + quantity }
        : line);
    });
    return { ok: true };
  }

  function changeQuantity(itemId, quantity) {
    setLines((previous) => quantity <= 0
      ? previous.filter((line) => line.productId !== itemId)
      : previous.map((line) => line.productId === itemId ? { ...line, quantity } : line));
    return { ok: true };
  }

  const items = lines.flatMap(({ productId, quantity }) => {
    const product = products.get(productId);
    return product ? [{
      id: productId,
      product,
      quantity,
      available: true,
      line_total: product.price * quantity,
    }] : [];
  });

  const cartLoading = storedLines.length > 0 && loadResult?.attempt !== attempt;
  return {
    items,
    subtotal: items.reduce((total, item) => total + item.line_total, 0),
    cartLoading,
    cartLoadFailed: !cartLoading && Boolean(loadResult?.error),
    retryCartLoad: () => setAttempt((value) => value + 1),
    addItem,
    changeQuantity,
  };
}
